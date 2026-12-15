import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';

export interface ExecResult {
  insertId: number;
  affectedRows: number;
}

export interface DbTx {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  execute(sql: string, params?: unknown[]): Promise<ExecResult>;
}

export interface DbClient extends DbTx {
  dialect: 'mysql' | 'sqlite';
  transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export function toSqlDateTime(date = new Date()): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

function normalizeSqlParams(params: unknown[] = []): Array<string | number | null | Buffer> {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (p instanceof Date) return toSqlDateTime(p);
    if (typeof p === 'string' || typeof p === 'number' || p === null || Buffer.isBuffer(p)) {
      return p;
    }
    return JSON.stringify(p);
  });
}

class MySqlClient implements DbClient {
  public readonly dialect = 'mysql' as const;
  private pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const [rows] = await this.pool.execute<RowDataPacket[]>(sql, normalizeSqlParams(params));
    return rows as unknown as T[];
  }

  async execute(sql: string, params: unknown[] = []): Promise<ExecResult> {
    const [res] = await this.pool.execute<ResultSetHeader>(sql, normalizeSqlParams(params));
    return {
      insertId: Number(res.insertId || 0),
      affectedRows: Number(res.affectedRows || 0),
    };
  }

  async transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
    const conn: PoolConnection = await this.pool.getConnection();
    await conn.beginTransaction();
    try {
      const tx: DbTx = {
        query: async <R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<R[]> => {
          const [rows] = await conn.execute<RowDataPacket[]>(sql, normalizeSqlParams(params));
          return rows as unknown as R[];
        },
        execute: async (sql: string, params: unknown[] = []): Promise<ExecResult> => {
          const [res] = await conn.execute<ResultSetHeader>(sql, normalizeSqlParams(params));
          return {
            insertId: Number(res.insertId || 0),
            affectedRows: Number(res.affectedRows || 0),
          };
        },
      };
      const result = await fn(tx);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

interface SqliteDb {
  exec(sql: string): void;
  prepare(sql: string): {
    all(...params: unknown[]): unknown[];
    run(...params: unknown[]): { lastInsertRowid: number | bigint; changes: number | bigint };
  };
  close(): void;
}

class SqliteFallbackClient implements DbClient {
  public readonly dialect = 'sqlite' as const;
  private db: SqliteDb;
  private txChain: Promise<void> = Promise.resolve();

  constructor(db: SqliteDb) {
    this.db = db;
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...normalizeSqlParams(params));
    return rows as T[];
  }

  async execute(sql: string, params: unknown[] = []): Promise<ExecResult> {
    const stmt = this.db.prepare(sql);
    const info = stmt.run(...normalizeSqlParams(params));
    return {
      insertId: Number(info.lastInsertRowid || 0),
      affectedRows: Number(info.changes || 0),
    };
  }

  async transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
    const runTx = async (): Promise<T> => {
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn({
          query: (sql, params) => this.query(sql, params),
          execute: (sql, params) => this.execute(sql, params),
        });
        this.db.exec('COMMIT');
        return result;
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      }
    };

    const next = this.txChain.then(runTx, runTx);
    this.txChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

let cachedDbPromise: Promise<DbClient> | null = null;

async function tryCreateMySqlPool(): Promise<Pool | null> {
  const host = process.env['MYSQL_HOST']?.trim();
  const port = Number(process.env['MYSQL_PORT'] || 3306);
  const user = process.env['MYSQL_USER']?.trim() || 'root';
  const password = process.env['MYSQL_PASSWORD'] ?? '';
  const database = process.env['MYSQL_DATABASE']?.trim() || 'connectx_pro';

  if (!host) {
    return null;
  }

  try {
    // Ensure database exists without dropping anything
    const bootstrapConn = await mysql.createConnection({
      host,
      port,
      user,
      password,
      connectTimeout: 3000,
    });
    await bootstrapConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${database.replace(/`/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await bootstrapConn.end();

    const pool = mysql.createPool({
      host,
      port,
      user,
      password,
      database,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      connectTimeout: 4000,
    });
    const conn = await pool.getConnection();
    await conn.ping();
    conn.release();
    return pool;
  } catch (err) {
    console.warn(
      `[DB] MySQL at ${host}:${port} unavailable (${err instanceof Error ? err.message : String(err)}). Using local relational SQLite store for preview.`,
    );
    return null;
  }
}

export async function getDb(): Promise<DbClient> {
  if (!cachedDbPromise) {
    cachedDbPromise = (async () => {
      const mysqlPool = await tryCreateMySqlPool();
      if (mysqlPool) {
        console.log('[DB] Connected to MySQL via mysql2 pool.');
        return new MySqlClient(mysqlPool);
      }

      const sqliteModule = await import('node:sqlite');
      const dataDir = path.resolve('data');
      fs.mkdirSync(dataDir, { recursive: true });
      const dbPath = path.join(dataDir, 'connectx.db');
      const sqlite = new sqliteModule.DatabaseSync(dbPath) as unknown as SqliteDb;
      sqlite.exec('PRAGMA foreign_keys = ON;');
      sqlite.exec('PRAGMA journal_mode = WAL;');
      console.log(`[DB] Relational SQL store ready at ${dbPath}`);
      return new SqliteFallbackClient(sqlite);
    })();
  }
  return cachedDbPromise;
}

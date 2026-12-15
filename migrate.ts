import bcrypt from 'bcryptjs';
import { getDb, toSqlDateTime } from '../server/db.ts';
import type { DbClient } from '../server/db.ts';

const MYSQL_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(120) NOT NULL,
    username VARCHAR(50) NOT NULL,
    email VARCHAR(190) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    department VARCHAR(120) NOT NULL DEFAULT 'Product & Engineering',
    bio TEXT NULL,
    avatar_url VARCHAR(512) NULL,
    theme_preference VARCHAR(16) NOT NULL DEFAULT 'light',
    notify_messages TINYINT(1) NOT NULL DEFAULT 1,
    notify_requests TINYINT(1) NOT NULL DEFAULT 1,
    notify_calls TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_users_username (username),
    UNIQUE KEY uq_users_email (email),
    INDEX idx_users_full_name (full_name)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS friend_requests (
    id INT AUTO_INCREMENT PRIMARY KEY,
    sender_id INT NOT NULL,
    receiver_id INT NOT NULL,
    status ENUM('pending', 'accepted', 'rejected') NOT NULL DEFAULT 'pending',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_friend_pair (sender_id, receiver_id),
    INDEX idx_fr_receiver_status (receiver_id, status),
    INDEX idx_fr_sender_status (sender_id, status),
    CONSTRAINT fk_fr_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_fr_receiver FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS chats (
    id INT AUTO_INCREMENT PRIMARY KEY,
    is_group TINYINT(1) NOT NULL DEFAULT 0,
    direct_key VARCHAR(64) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_chats_direct_key (direct_key)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS chat_members (
    id INT AUTO_INCREMENT PRIMARY KEY,
    chat_id INT NOT NULL,
    user_id INT NOT NULL,
    joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_chat_member (chat_id, user_id),
    INDEX idx_cm_user_id (user_id),
    CONSTRAINT fk_cm_chat FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE,
    CONSTRAINT fk_cm_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    chat_id INT NOT NULL,
    sender_id INT NOT NULL,
    content TEXT NOT NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    read_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_msg_chat_created (chat_id, created_at),
    INDEX idx_msg_unread (chat_id, sender_id, is_read),
    CONSTRAINT fk_msg_chat FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE,
    CONSTRAINT fk_msg_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    actor_id INT NULL,
    type VARCHAR(40) NOT NULL,
    title VARCHAR(160) NOT NULL,
    body VARCHAR(500) NOT NULL,
    link_tab VARCHAR(40) NULL,
    reference_id INT NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_notif_user_read (user_id, is_read, created_at),
    CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_notif_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS integrations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    provider VARCHAR(32) NOT NULL,
    provider_account_id VARCHAR(190) NULL,
    provider_username VARCHAR(190) NULL,
    provider_email VARCHAR(190) NULL,
    access_token_enc TEXT NOT NULL,
    refresh_token_enc TEXT NULL,
    scope VARCHAR(500) NULL,
    expires_at DATETIME NULL,
    connected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_user_provider (user_id, provider),
    CONSTRAINT fk_int_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

const SQLITE_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    department TEXT NOT NULL DEFAULT 'Product & Engineering',
    bio TEXT,
    avatar_url TEXT,
    theme_preference TEXT NOT NULL DEFAULT 'light',
    notify_messages INTEGER NOT NULL DEFAULT 1,
    notify_requests INTEGER NOT NULL DEFAULT 1,
    notify_calls INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_users_full_name ON users(full_name)`,
  `CREATE TABLE IF NOT EXISTS friend_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id INTEGER NOT NULL,
    receiver_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'accepted', 'rejected')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(sender_id, receiver_id),
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_fr_receiver_status ON friend_requests(receiver_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_fr_sender_status ON friend_requests(sender_id, status)`,
  `CREATE TABLE IF NOT EXISTS chats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    is_group INTEGER NOT NULL DEFAULT 0,
    direct_key TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS chat_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(chat_id, user_id),
    FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cm_user_id ON chat_members(user_id)`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id INTEGER NOT NULL,
    sender_id INTEGER NOT NULL,
    content TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    read_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_msg_chat_created ON messages(chat_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_msg_unread ON messages(chat_id, sender_id, is_read)`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    actor_id INTEGER,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    link_tab TEXT,
    reference_id INTEGER,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_notif_user_read ON notifications(user_id, is_read, created_at)`,
  `CREATE TABLE IF NOT EXISTS integrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    provider TEXT NOT NULL,
    provider_account_id TEXT,
    provider_username TEXT,
    provider_email TEXT,
    access_token_enc TEXT NOT NULL,
    refresh_token_enc TEXT,
    scope TEXT,
    expires_at TEXT,
    connected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, provider),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
];

async function ensureColumn(
  db: DbClient,
  table: string,
  column: string,
  mysqlDef: string,
  sqliteDef: string,
): Promise<void> {
  if (db.dialect === 'mysql') {
    const dbName = process.env['MYSQL_DATABASE']?.trim() || 'connectx_pro';
    const existing = await db.query<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [dbName, table, column],
    );
    if (!existing[0] || Number(existing[0].cnt) === 0) {
      await db.execute(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${mysqlDef}`);
    }
  } else {
    const cols = await db.query<{ name: string }>(`PRAGMA table_info(${table})`);
    if (!cols.some((c) => c.name === column)) {
      await db.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${sqliteDef}`);
    }
  }
}

export async function runMigrations(dbArg?: DbClient): Promise<DbClient> {
  const db = dbArg ?? (await getDb());
  const statements = db.dialect === 'mysql' ? MYSQL_STATEMENTS : SQLITE_STATEMENTS;
  for (const stmt of statements) {
    await db.execute(stmt);
  }

  // Safe non-destructive additive column checks for existing databases
  await ensureColumn(db, 'users', 'theme_preference', "VARCHAR(16) NOT NULL DEFAULT 'light'", "TEXT NOT NULL DEFAULT 'light'");
  await ensureColumn(db, 'users', 'notify_messages', 'TINYINT(1) NOT NULL DEFAULT 1', 'INTEGER NOT NULL DEFAULT 1');
  await ensureColumn(db, 'users', 'notify_requests', 'TINYINT(1) NOT NULL DEFAULT 1', 'INTEGER NOT NULL DEFAULT 1');
  await ensureColumn(db, 'users', 'notify_calls', 'TINYINT(1) NOT NULL DEFAULT 1', 'INTEGER NOT NULL DEFAULT 1');
  await ensureColumn(db, 'chats', 'direct_key', 'VARCHAR(64) NULL', 'TEXT');
  await ensureColumn(db, 'messages', 'read_at', 'DATETIME NULL', 'TEXT');

  await seedInitialCollaborators(db);
  return db;
}

async function seedInitialCollaborators(db: DbClient): Promise<void> {
  const rows = await db.query<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users');
  if (rows[0] && Number(rows[0].cnt) > 0) {
    return;
  }

  const now = toSqlDateTime();
  const demoPasswordHash = await bcrypt.hash('ConnectX!2026', 10);
  const seedUsers = [
    {
      full_name: 'Maya Lin',
      username: 'maya_lin',
      email: 'maya.lin@connectx.studio',
      department: 'Product Design',
      bio: 'Principal Product Designer shaping calm collaborative interfaces and typographic design systems.',
      avatar_url: '/src/assets/images/avatar_maya_lin_1797342923548.jpg',
    },
    {
      full_name: 'Arjun Patel',
      username: 'arjun_patel',
      email: 'arjun.patel@connectx.studio',
      department: 'Platform Architecture',
      bio: 'Staff Systems Architect focused on distributed messaging, WebRTC media pipelines, and MySQL reliability.',
      avatar_url: '/src/assets/images/avatar_arjun_patel_1797342924989.jpg',
    },
    {
      full_name: 'Elena Rostova',
      username: 'elena_rostova',
      email: 'elena.rostova@connectx.studio',
      department: 'Applied AI',
      bio: 'Lead AI Research Engineer turning team conversations into crisp action plans and executive decisions.',
      avatar_url: '/src/assets/images/avatar_elena_rostova_1797342925572.jpg',
    },
    {
      full_name: 'Marcus Chen',
      username: 'marcus_chen',
      email: 'marcus.chen@connectx.studio',
      department: 'Engineering Management',
      bio: 'Engineering Manager coordinating cross-functional sprints, code reviews, and partner integrations.',
      avatar_url: '/src/assets/images/avatar_marcus_chen_1797342925222.jpg',
    },
  ];

  for (const u of seedUsers) {
    await db.execute(
      `INSERT INTO users (full_name, username, email, password_hash, department, bio, avatar_url, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [u.full_name, u.username, u.email, demoPasswordHash, u.department, u.bio, u.avatar_url, now, now],
    );
  }
}

// Allow running directly via `npm run migrate`
const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith('migrate.ts');

if (isDirectRun) {
  runMigrations()
    .then(async (db) => {
      console.log(`[Migrate] Completed safely on ${db.dialect} without dropping existing data.`);
      await db.close();
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Migrate] Failed:', err);
      process.exit(1);
    });
}

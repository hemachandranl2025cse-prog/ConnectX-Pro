import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { getDb, toSqlDateTime } from '../db.ts';
import { normalizeUsername, validateRegistrationInput } from '../logic.ts';
import {
  SESSION_COOKIE_NAME,
  requireAuth,
  signAuthToken,
  toPrivateUser,
  type AuthenticatedRequest,
  type UserRow,
} from '../middleware/auth.ts';
import type { Request, Response } from 'express';

const router = Router();

function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    path: '/',
  });
}

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again shortly.' },
});

async function getConnectionsCount(userId: number): Promise<number> {
  const db = await getDb();
  const rows = await db.query<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM friend_requests
     WHERE status = 'accepted' AND (sender_id = ? OR receiver_id = ?)`,
    [userId, userId],
  );
  return Number(rows[0]?.cnt ?? 0);
}

router.post('/register', authLimiter, async (req, res) => {
  try {
    const body = req.body ?? {};
    const validation = validateRegistrationInput({
      fullName: String(body.fullName ?? ''),
      username: String(body.username ?? ''),
      email: String(body.email ?? ''),
      password: String(body.password ?? ''),
      confirmPassword: String(body.confirmPassword ?? ''),
      department: typeof body.department === 'string' ? body.department : undefined,
    });

    if (!validation.valid || !validation.normalized) {
      res.status(400).json({
        error: Object.values(validation.errors)[0] || 'Invalid registration input.',
        fieldErrors: validation.errors,
      });
      return;
    }

    const { fullName, username, email, department } = validation.normalized;
    const db = await getDb();

    const existingUsername = await db.query<{ id: number }>(
      'SELECT id FROM users WHERE LOWER(username) = ? LIMIT 1',
      [username],
    );
    if (existingUsername[0]) {
      res.status(409).json({
        error: `Username @${username} is already taken.`,
        fieldErrors: { username: `Username @${username} is already taken.` },
      });
      return;
    }

    const existingEmail = await db.query<{ id: number }>(
      'SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1',
      [email],
    );
    if (existingEmail[0]) {
      res.status(409).json({
        error: 'An account with this email address already exists.',
        fieldErrors: { email: 'An account with this email address already exists.' },
      });
      return;
    }

    const passwordHash = await bcrypt.hash(String(body.password), 10);
    const now = toSqlDateTime();

    const insertRes = await db.execute(
      `INSERT INTO users (full_name, username, email, password_hash, department, bio, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [fullName, username, email, passwordHash, department, '', now, now],
    );

    const createdRows = await db.query<UserRow>('SELECT * FROM users WHERE id = ? LIMIT 1', [
      insertRes.insertId,
    ]);
    const user = createdRows[0];
    if (!user) {
      res.status(500).json({ error: 'Account creation failed.' });
      return;
    }

    const token = signAuthToken({ id: user.id, username: user.username });
    setSessionCookie(req, res, token);
    res.status(201).json({
      token,
      user: toPrivateUser(user, 0),
    });
  } catch (err) {
    console.error('[Auth] Register error:', err);
    res.status(500).json({ error: 'Unable to complete registration.' });
  }
});

router.post('/login', authLimiter, async (req, res) => {
  try {
    const identifierRaw = String(req.body?.identifier ?? req.body?.email ?? '').trim();
    const password = String(req.body?.password ?? '');

    if (!identifierRaw || !password) {
      res.status(400).json({ error: 'Email or username and password are required.' });
      return;
    }

    const normalizedEmail = identifierRaw.toLowerCase();
    const normalizedHandle = normalizeUsername(identifierRaw);

    const db = await getDb();
    const rows = await db.query<UserRow>(
      'SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1',
      [normalizedEmail, normalizedHandle],
    );
    const user = rows[0];
    if (!user) {
      res.status(401).json({ error: 'Invalid email/username or password.' });
      return;
    }

    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      res.status(401).json({ error: 'Invalid email/username or password.' });
      return;
    }

    const count = await getConnectionsCount(user.id);
    const token = signAuthToken({ id: user.id, username: user.username });
    setSessionCookie(req, res, token);
    res.json({
      token,
      user: toPrivateUser(user, count),
    });
  } catch (err) {
    console.error('[Auth] Login error:', err);
    res.status(500).json({ error: 'Unable to sign in.' });
  }
});

router.get('/session', async (req, res) => {
  try {
    const header = req.headers.authorization;
    const bearerToken = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const cookieToken =
      typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
        ? req.cookies[SESSION_COOKIE_NAME]
        : '';
    const token = bearerToken || cookieToken;
    if (!token) {
      res.json({ authenticated: false, user: null });
      return;
    }

    const { verifyAuthToken } = await import('../middleware/auth.ts');
    const payload = verifyAuthToken(token);
    if (!payload) {
      res.json({ authenticated: false, user: null });
      return;
    }

    const db = await getDb();
    const rows = await db.query<UserRow>('SELECT * FROM users WHERE id = ? LIMIT 1', [
      payload.userId,
    ]);
    const user = rows[0];
    if (!user) {
      res.json({ authenticated: false, user: null });
      return;
    }

    const count = await getConnectionsCount(user.id);
    const refreshedToken = signAuthToken({ id: user.id, username: user.username });
    res.json({
      authenticated: true,
      token: refreshedToken,
      user: toPrivateUser(user, count),
    });
  } catch (err) {
    console.error('[Auth] /session error:', err);
    res.json({ authenticated: false, user: null });
  }
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const user = req.user!;
    const count = await getConnectionsCount(user.id);
    const token = signAuthToken({ id: user.id, username: user.username });
    res.json({ token, user: toPrivateUser(user, count) });
  } catch (err) {
    console.error('[Auth] /me error:', err);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

router.post('/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

export default router;

import { Router } from 'express';
import { decryptSecret, encryptSecret } from '../crypto.ts';
import { getDb, toSqlDateTime } from '../db.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  OAUTH_NONCE_COOKIE,
  consumeOAuthState,
  createOAuthState,
  getOAuthRedirectUri,
  renderOAuthCallbackHtml,
} from '../oauthHelpers.ts';

const apiRouter = Router();
const callbackRouter = Router();

interface IntegrationRow {
  id: number;
  user_id: number;
  provider: 'github' | 'google_drive';
  provider_account_id: string | null;
  provider_username: string | null;
  provider_email: string | null;
  access_token_enc: string;
  refresh_token_enc: string | null;
  scope: string | null;
  connected_at: string;
  updated_at: string;
}

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  maxAge: 10 * 60 * 1000,
};

async function upsertIntegration(params: {
  userId: number;
  provider: 'github' | 'google_drive';
  accountId: string;
  username: string;
  email: string;
  accessToken: string;
  refreshToken?: string;
  scope: string;
}): Promise<void> {
  const db = await getDb();
  const now = toSqlDateTime();
  const encAccess = encryptSecret(params.accessToken);
  const encRefresh = params.refreshToken ? encryptSecret(params.refreshToken) : null;

  const existing = await db.query<{ id: number }>(
    'SELECT id FROM integrations WHERE user_id = ? AND provider = ? LIMIT 1',
    [params.userId, params.provider],
  );

  if (existing[0]) {
    await db.execute(
      `UPDATE integrations
       SET provider_account_id = ?, provider_username = ?, provider_email = ?,
           access_token_enc = ?, refresh_token_enc = COALESCE(?, refresh_token_enc),
           scope = ?, updated_at = ?
       WHERE id = ?`,
      [
        params.accountId,
        params.username,
        params.email,
        encAccess,
        encRefresh,
        params.scope,
        now,
        existing[0].id,
      ],
    );
  } else {
    await db.execute(
      `INSERT INTO integrations
         (user_id, provider, provider_account_id, provider_username, provider_email, access_token_enc, refresh_token_enc, scope, connected_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.userId,
        params.provider,
        params.accountId,
        params.username,
        params.email,
        encAccess,
        encRefresh,
        params.scope,
        now,
        now,
      ],
    );
  }
}

apiRouter.use(requireAuth);

apiRouter.get('/status', async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const db = await getDb();
    const rows = await db.query<IntegrationRow>(
      `SELECT provider, provider_account_id, provider_username, provider_email, scope, connected_at
       FROM integrations WHERE user_id = ?`,
      [userId],
    );

    const byProvider = new Map(rows.map((r) => [r.provider, r]));
    const githubRow = byProvider.get('github');
    const googleRow = byProvider.get('google_drive');

    const githubConfigured = Boolean(
      process.env['GITHUB_CLIENT_ID']?.trim() && process.env['GITHUB_CLIENT_SECRET']?.trim(),
    );
    const googleConfigured = Boolean(
      process.env['GOOGLE_CLIENT_ID']?.trim() && process.env['GOOGLE_CLIENT_SECRET']?.trim(),
    );

    res.json({
      github: {
        configured: githubConfigured,
        connected: Boolean(githubRow),
        username: githubRow?.provider_username ?? null,
        email: githubRow?.provider_email ?? null,
        connectedAt: githubRow?.connected_at ?? null,
        callbackUrl: getOAuthRedirectUri('github'),
      },
      google_drive: {
        configured: googleConfigured,
        connected: Boolean(googleRow),
        username: googleRow?.provider_username ?? null,
        email: googleRow?.provider_email ?? null,
        connectedAt: googleRow?.connected_at ?? null,
        callbackUrl: getOAuthRedirectUri('google_drive'),
      },
    });
  } catch (err) {
    console.error('[Integrations] Status error:', err);
    res.status(500).json({ error: 'Failed to load integration statuses.' });
  }
});

apiRouter.get('/github/url', (req: AuthenticatedRequest, res) => {
  const clientId = process.env['GITHUB_CLIENT_ID']?.trim();
  const clientSecret = process.env['GITHUB_CLIENT_SECRET']?.trim();
  if (!clientId || !clientSecret) {
    res.status(400).json({
      error: 'GitHub OAuth credentials (GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET) are not configured on the server.',
      callbackUrl: getOAuthRedirectUri('github'),
    });
    return;
  }

  const { state, nonce } = createOAuthState(req.user!.id, 'github');
  res.cookie(OAUTH_NONCE_COOKIE, nonce, {
    ...STATE_COOKIE_OPTIONS,
    path: '/auth/github/callback',
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getOAuthRedirectUri('github'),
    scope: 'read:user user:email repo',
    state,
  });

  res.json({ url: `https://github.com/login/oauth/authorize?${params.toString()}` });
});

apiRouter.get('/google/url', (req: AuthenticatedRequest, res) => {
  const clientId = process.env['GOOGLE_CLIENT_ID']?.trim();
  const clientSecret = process.env['GOOGLE_CLIENT_SECRET']?.trim();
  if (!clientId || !clientSecret) {
    res.status(400).json({
      error: 'Google OAuth credentials (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) are not configured on the server.',
      callbackUrl: getOAuthRedirectUri('google_drive'),
    });
    return;
  }

  const { state, nonce } = createOAuthState(req.user!.id, 'google_drive');
  res.cookie(OAUTH_NONCE_COOKIE, nonce, {
    ...STATE_COOKIE_OPTIONS,
    path: '/auth/google/callback',
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getOAuthRedirectUri('google_drive'),
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    scope:
      'https://www.googleapis.com/auth/drive.metadata.readonly https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile',
    state,
  });

  res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
});

apiRouter.get('/github/repos', async (req: AuthenticatedRequest, res) => {
  try {
    const db = await getDb();
    const rows = await db.query<IntegrationRow>(
      `SELECT access_token_enc FROM integrations WHERE user_id = ? AND provider = 'github' LIMIT 1`,
      [req.user!.id],
    );
    if (!rows[0]) {
      res.status(404).json({ error: 'GitHub account is not connected.' });
      return;
    }

    const token = decryptSecret(rows[0].access_token_enc);
    const ghRes = await fetch('https://api.github.com/user/repos?sort=updated&per_page=8', {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'ConnectX-Pro',
      },
    });
    if (!ghRes.ok) {
      res.status(ghRes.status).json({ error: 'Failed to fetch repositories from GitHub.' });
      return;
    }
    const repos = (await ghRes.json()) as Array<{
      id: number;
      full_name: string;
      html_url: string;
      private: boolean;
      updated_at: string;
      language: string | null;
    }>;

    res.json({
      repos: repos.map((r) => ({
        id: r.id,
        name: r.full_name,
        url: r.html_url,
        isPrivate: r.private,
        language: r.language,
        updatedAt: r.updated_at,
      })),
    });
  } catch (err) {
    console.error('[Integrations] GitHub repos error:', err);
    res.status(500).json({ error: 'Unable to query GitHub repositories.' });
  }
});

apiRouter.get('/google/files', async (req: AuthenticatedRequest, res) => {
  try {
    const db = await getDb();
    const rows = await db.query<IntegrationRow>(
      `SELECT access_token_enc FROM integrations WHERE user_id = ? AND provider = 'google_drive' LIMIT 1`,
      [req.user!.id],
    );
    if (!rows[0]) {
      res.status(404).json({ error: 'Google Drive is not connected.' });
      return;
    }

    const token = decryptSecret(rows[0].access_token_enc);
    const driveRes = await fetch(
      'https://www.googleapis.com/drive/v3/files?pageSize=8&fields=files(id,name,mimeType,modifiedTime,webViewLink)',
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    if (!driveRes.ok) {
      res.status(driveRes.status).json({ error: 'Failed to fetch files from Google Drive.' });
      return;
    }
    const data = (await driveRes.json()) as {
      files?: Array<{
        id: string;
        name: string;
        mimeType: string;
        modifiedTime: string;
        webViewLink?: string;
      }>;
    };

    res.json({ files: data.files ?? [] });
  } catch (err) {
    console.error('[Integrations] Google Drive files error:', err);
    res.status(500).json({ error: 'Unable to query Google Drive files.' });
  }
});

apiRouter.delete('/:provider', async (req: AuthenticatedRequest, res) => {
  try {
    const provider = req.params['provider'];
    if (provider !== 'github' && provider !== 'google_drive') {
      res.status(400).json({ error: 'Unsupported integration provider.' });
      return;
    }

    const db = await getDb();
    await db.execute('DELETE FROM integrations WHERE user_id = ? AND provider = ?', [
      req.user!.id,
      provider,
    ]);
    res.json({ ok: true });
  } catch (err) {
    console.error('[Integrations] Disconnect error:', err);
    res.status(500).json({ error: 'Failed to disconnect integration.' });
  }
});

// OAuth Callbacks (both with and without trailing slash)
callbackRouter.get(['/github/callback', '/github/callback/'], async (req, res) => {
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const nonce = req.cookies?.[OAUTH_NONCE_COOKIE] as string | undefined;

  res.clearCookie(OAUTH_NONCE_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/github/callback',
  });

  const check = consumeOAuthState(state, nonce, 'github');
  if (error || !code || !check.valid || !check.userId) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml('github', false, error || 'Invalid or expired OAuth state'));
    return;
  }

  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: process.env['GITHUB_CLIENT_ID'] || '',
        client_secret: process.env['GITHUB_CLIENT_SECRET'] || '',
        code,
        redirect_uri: getOAuthRedirectUri('github'),
      }),
    });

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      scope?: string;
      error_description?: string;
    };
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error_description || 'GitHub token exchange failed');
    }

    const userRes = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'ConnectX-Pro',
      },
    });
    const ghUser = (await userRes.json()) as {
      id: number;
      login: string;
      email: string | null;
    };

    await upsertIntegration({
      userId: check.userId,
      provider: 'github',
      accountId: String(ghUser.id),
      username: ghUser.login,
      email: ghUser.email ?? '',
      accessToken: tokenJson.access_token,
      scope: tokenJson.scope ?? 'read:user',
    });

    res.type('html').send(renderOAuthCallbackHtml('github', true));
  } catch (err) {
    console.error('[OAuth] GitHub callback error:', err);
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml('github', false, 'GitHub OAuth token exchange failed'));
  }
});

callbackRouter.get(['/google/callback', '/google/callback/'], async (req, res) => {
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const nonce = req.cookies?.[OAUTH_NONCE_COOKIE] as string | undefined;

  res.clearCookie(OAUTH_NONCE_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/google/callback',
  });

  const check = consumeOAuthState(state, nonce, 'google_drive');
  if (error || !code || !check.valid || !check.userId) {
    res
      .status(400)
      .type('html')
      .send(
        renderOAuthCallbackHtml('google_drive', false, error || 'Invalid or expired OAuth state'),
      );
    return;
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: process.env['GOOGLE_CLIENT_ID'] || '',
        client_secret: process.env['GOOGLE_CLIENT_SECRET'] || '',
        code,
        redirect_uri: getOAuthRedirectUri('google_drive'),
      }),
    });

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      scope?: string;
      error_description?: string;
    };
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error_description || 'Google token exchange failed');
    }

    const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profile = (await profileRes.json()) as {
      id: string;
      email?: string;
      name?: string;
    };

    await upsertIntegration({
      userId: check.userId,
      provider: 'google_drive',
      accountId: profile.id,
      username: profile.name || profile.email || 'Google Account',
      email: profile.email || '',
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token,
      scope: tokenJson.scope || 'drive.metadata.readonly',
    });

    res.type('html').send(renderOAuthCallbackHtml('google_drive', true));
  } catch (err) {
    console.error('[OAuth] Google callback error:', err);
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml('google_drive', false, 'Google OAuth token exchange failed'));
  }
});

export { apiRouter as integrationsApiRouter, callbackRouter as oauthCallbackRouter };

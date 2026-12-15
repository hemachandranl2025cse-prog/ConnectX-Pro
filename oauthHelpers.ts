import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;

export interface PendingOAuthState {
  nonceHash: string;
  userId: number;
  provider: 'github' | 'google_drive';
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __connectxOAuthStates?: Map<string, PendingOAuthState>;
};

const pendingStates = (globalStore.__connectxOAuthStates ??= new Map());

export const OAUTH_NONCE_COOKIE = 'connectx_oauth_nonce';

export function getAppUrl(): string {
  const raw = process.env['APP_URL']?.trim();
  if (!raw || raw === 'MY_APP_URL') {
    return `http://localhost:${process.env['PORT'] || 3000}`;
  }
  return raw.replace(/\/+$/, '');
}

export function getOAuthRedirectUri(provider: 'github' | 'google_drive'): string {
  const path = provider === 'github' ? '/auth/github/callback' : '/auth/google/callback';
  return `${getAppUrl()}${path}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(
  userId: number,
  provider: 'github' | 'google_drive',
): { state: string; nonce: string } {
  const now = Date.now();
  for (const [k, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    userId,
    provider,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
  expectedProvider: 'github' | 'google_drive',
): { valid: boolean; userId?: number } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState);

  if (entry.expiresAt <= Date.now() || entry.provider !== expectedProvider) {
    return { valid: false };
  }

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const matches =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);

  return matches ? { valid: true, userId: entry.userId } : { valid: false };
}

export function renderOAuthCallbackHtml(
  provider: 'github' | 'google_drive',
  success: boolean,
  errorMessage?: string,
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider }
    : {
        type: 'OAUTH_AUTH_ERROR',
        provider,
        error: errorMessage || 'Authentication failed',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const message = success
    ? 'Connection verified. This window will close automatically.'
    : 'Connection could not be completed. You may close this window.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>ConnectX OAuth</title></head>
  <body style="font-family: system-ui, sans-serif; background: #F3EEE4; color: #252525; padding: 32px;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${message}</p>
  </body>
</html>`;
}

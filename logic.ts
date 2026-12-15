export interface RegistrationInput {
  fullName: string;
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
  department?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  normalized?: {
    fullName: string;
    username: string;
    email: string;
    department: string;
  };
}

export type ConnectionRelation =
  | 'self'
  | 'none'
  | 'request_sent'
  | 'incoming_request'
  | 'connected';

export interface FriendRequestEdge {
  id: number;
  sender_id: number;
  receiver_id: number;
  status: 'pending' | 'accepted' | 'rejected';
}

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,30}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function sanitizeSearchQuery(raw: string): string {
  return raw.trim().replace(/^@+/, '').slice(0, 80);
}

export function validateRegistrationInput(input: RegistrationInput): ValidationResult {
  const errors: Record<string, string> = {};
  const fullName = (input.fullName || '').trim();
  const username = normalizeUsername(input.username || '');
  const email = (input.email || '').trim().toLowerCase();
  const department = (input.department || 'Product & Engineering').trim() || 'Product & Engineering';

  if (fullName.length < 2 || fullName.length > 100) {
    errors['fullName'] = 'Full name must be between 2 and 100 characters.';
  }

  if (!USERNAME_REGEX.test(username)) {
    errors['username'] =
      'Username must be 3–30 characters using only letters, numbers, and underscores.';
  }

  if (!EMAIL_REGEX.test(email)) {
    errors['email'] = 'Enter a valid email address.';
  }

  if (!input.password || input.password.length < 8) {
    errors['password'] = 'Password must be at least 8 characters long.';
  } else if (!/[A-Za-z]/.test(input.password) || !/[0-9]/.test(input.password)) {
    errors['password'] = 'Password must include at least one letter and one number.';
  }

  if (input.password !== input.confirmPassword) {
    errors['confirmPassword'] = 'Passwords do not match.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalized:
      Object.keys(errors).length === 0
        ? { fullName, username, email, department }
        : undefined,
  };
}

export function validatePasswordChange(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string,
): { valid: boolean; error?: string } {
  if (!currentPassword) {
    return { valid: false, error: 'Current password is required.' };
  }
  if (!newPassword || newPassword.length < 8) {
    return { valid: false, error: 'New password must be at least 8 characters long.' };
  }
  if (!/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
    return {
      valid: false,
      error: 'New password must include at least one letter and one number.',
    };
  }
  if (newPassword !== confirmPassword) {
    return { valid: false, error: 'New passwords do not match.' };
  }
  if (currentPassword === newPassword) {
    return { valid: false, error: 'New password must differ from current password.' };
  }
  return { valid: true };
}

export function buildDirectChatKey(userIdA: number, userIdB: number): string {
  if (!Number.isInteger(userIdA) || !Number.isInteger(userIdB) || userIdA <= 0 || userIdB <= 0) {
    throw new Error('User IDs must be positive integers');
  }
  if (userIdA === userIdB) {
    throw new Error('Cannot create a direct chat with yourself');
  }
  const [low, high] = userIdA < userIdB ? [userIdA, userIdB] : [userIdB, userIdA];
  return `dm:${low}:${high}`;
}

export function resolveConnectionStatus(
  currentUserId: number,
  targetUserId: number,
  edges: FriendRequestEdge[],
): { status: ConnectionRelation; requestId: number | null } {
  if (currentUserId === targetUserId) {
    return { status: 'self', requestId: null };
  }

  const relevant = edges.filter(
    (e) =>
      (e.sender_id === currentUserId && e.receiver_id === targetUserId) ||
      (e.sender_id === targetUserId && e.receiver_id === currentUserId),
  );

  const accepted = relevant.find((e) => e.status === 'accepted');
  if (accepted) {
    return { status: 'connected', requestId: accepted.id };
  }

  const sent = relevant.find(
    (e) => e.sender_id === currentUserId && e.status === 'pending',
  );
  if (sent) {
    return { status: 'request_sent', requestId: sent.id };
  }

  const incoming = relevant.find(
    (e) => e.receiver_id === currentUserId && e.status === 'pending',
  );
  if (incoming) {
    return { status: 'incoming_request', requestId: incoming.id };
  }

  return { status: 'none', requestId: null };
}

export function isValidAvatarUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/uploads/')) {
    return true;
  }
  if (trimmed.startsWith('data:image/')) {
    return trimmed.length <= 450_000;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export type AiAnalysisMode =
  | 'summary'
  | 'key_points'
  | 'action_items'
  | 'decisions'
  | 'insights';

export function buildConversationTranscript(
  messages: Array<{ senderName: string; senderUsername: string; content: string; createdAt: string }>,
): string {
  return messages
    .map(
      (m) =>
        `[${m.createdAt}] ${m.senderName} (@${m.senderUsername}): ${m.content}`,
    )
    .join('\n');
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export const DEFAULT_STUN_SERVERS: IceServerConfig[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const ICE_URI_PREFIXES = ['stun:', 'stuns:', 'turn:', 'turns:'];

function isValidIceUri(uri: unknown): uri is string {
  if (typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return ICE_URI_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

export function normalizeIceServers(
  rawServers:
    | Array<{
        url?: unknown;
        urls?: unknown;
        username?: unknown;
        credential?: unknown;
      }>
    | null
    | undefined,
): IceServerConfig[] {
  if (!Array.isArray(rawServers) || rawServers.length === 0) {
    return DEFAULT_STUN_SERVERS.map((s) => ({ ...s }));
  }

  const normalized: IceServerConfig[] = [];
  for (const entry of rawServers) {
    if (!entry || typeof entry !== 'object') continue;

    let urls: string | string[] | null = null;
    if (Array.isArray(entry.urls)) {
      const validList = entry.urls.filter(isValidIceUri).map((u) => u.trim());
      if (validList.length > 0) urls = validList;
    } else if (isValidIceUri(entry.urls)) {
      urls = entry.urls.trim();
    } else if (isValidIceUri(entry.url)) {
      urls = entry.url.trim();
    }

    if (!urls) continue;

    const item: IceServerConfig = { urls };
    if (typeof entry.username === 'string' && entry.username.trim()) {
      item.username = entry.username.trim();
    }
    if (typeof entry.credential === 'string' && entry.credential.trim()) {
      item.credential = entry.credential.trim();
    }
    normalized.push(item);
  }

  return normalized.length > 0
    ? normalized
    : DEFAULT_STUN_SERVERS.map((s) => ({ ...s }));
}

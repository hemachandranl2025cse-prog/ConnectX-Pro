import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConversationTranscript,
  buildDirectChatKey,
  DEFAULT_STUN_SERVERS,
  isValidAvatarUrl,
  normalizeIceServers,
  normalizeUsername,
  resolveConnectionStatus,
  sanitizeSearchQuery,
  validatePasswordChange,
  validateRegistrationInput,
} from './logic.ts';

test('normalizeUsername strips @ prefix and lowercases', () => {
  assert.equal(normalizeUsername('  @Maya_Lin '), 'maya_lin');
  assert.equal(normalizeUsername('arjun_01'), 'arjun_01');
});

test('sanitizeSearchQuery strips leading @ and trims', () => {
  assert.equal(sanitizeSearchQuery('  @@elena '), 'elena');
});

test('validateRegistrationInput accepts valid registration data', () => {
  const res = validateRegistrationInput({
    fullName: 'Ava Vance',
    username: '@Ava_Vance26',
    email: 'AVA@Example.COM',
    password: 'Password123',
    confirmPassword: 'Password123',
    department: 'Design Systems',
  });
  assert.equal(res.valid, true);
  assert.deepEqual(res.normalized, {
    fullName: 'Ava Vance',
    username: 'ava_vance26',
    email: 'ava@example.com',
    department: 'Design Systems',
  });
});

test('validateRegistrationInput rejects mismatched passwords and invalid usernames', () => {
  const res = validateRegistrationInput({
    fullName: 'A',
    username: 'bad-user!',
    email: 'invalid-email',
    password: 'short',
    confirmPassword: 'other',
  });
  assert.equal(res.valid, false);
  assert.ok(res.errors['fullName']);
  assert.ok(res.errors['username']);
  assert.ok(res.errors['email']);
  assert.ok(res.errors['password']);
  assert.ok(res.errors['confirmPassword']);
});

test('validatePasswordChange checks strength, match, and difference', () => {
  assert.equal(validatePasswordChange('OldPass123', 'NewPass123', 'NewPass123').valid, true);
  assert.equal(validatePasswordChange('OldPass123', 'OldPass123', 'OldPass123').valid, false);
  assert.equal(validatePasswordChange('OldPass123', 'NewPass123', 'Mismatch1').valid, false);
});

test('buildDirectChatKey orders user IDs deterministically and blocks self-chats', () => {
  assert.equal(buildDirectChatKey(12, 5), 'dm:5:12');
  assert.equal(buildDirectChatKey(5, 12), 'dm:5:12');
  assert.throws(() => buildDirectChatKey(7, 7));
});

test('resolveConnectionStatus resolves self, pending, incoming, accepted, and none', () => {
  assert.equal(resolveConnectionStatus(1, 1, []).status, 'self');
  assert.equal(resolveConnectionStatus(1, 2, []).status, 'none');

  const edges = [
    { id: 10, sender_id: 1, receiver_id: 2, status: 'pending' as const },
    { id: 11, sender_id: 3, receiver_id: 1, status: 'pending' as const },
    { id: 12, sender_id: 4, receiver_id: 1, status: 'accepted' as const },
    { id: 13, sender_id: 1, receiver_id: 5, status: 'rejected' as const },
  ];

  assert.deepEqual(resolveConnectionStatus(1, 2, edges), {
    status: 'request_sent',
    requestId: 10,
  });
  assert.deepEqual(resolveConnectionStatus(1, 3, edges), {
    status: 'incoming_request',
    requestId: 11,
  });
  assert.deepEqual(resolveConnectionStatus(1, 4, edges), {
    status: 'connected',
    requestId: 12,
  });
  assert.deepEqual(resolveConnectionStatus(1, 5, edges), {
    status: 'none',
    requestId: null,
  });
});

test('isValidAvatarUrl blocks javascript: URLs and accepts https and local assets', () => {
  assert.equal(isValidAvatarUrl('https://example.com/avatar.png'), true);
  assert.equal(isValidAvatarUrl('/src/assets/images/avatar_maya_lin_1.jpg'), true);
  assert.equal(isValidAvatarUrl('javascript:alert(1)'), false);
});

test('buildConversationTranscript formats messages chronologically', () => {
  const text = buildConversationTranscript([
    {
      senderName: 'Maya Lin',
      senderUsername: 'maya_lin',
      content: 'Ship the schema today.',
      createdAt: '2026-12-15 10:00',
    },
  ]);
  assert.equal(text, '[2026-12-15 10:00] Maya Lin (@maya_lin): Ship the schema today.');
});

test('normalizeIceServers converts Twilio url/urls entries and falls back to STUN', () => {
  assert.deepEqual(normalizeIceServers(undefined), DEFAULT_STUN_SERVERS);
  assert.deepEqual(normalizeIceServers([]), DEFAULT_STUN_SERVERS);

  const normalized = normalizeIceServers([
    { url: 'stun:global.stun.twilio.com:3478' },
    {
      url: 'turn:global.turn.twilio.com:3478?transport=udp',
      username: 'user123',
      credential: 'cred456',
    },
    { urls: 'https://invalid.example.com' },
  ]);

  assert.deepEqual(normalized, [
    { urls: 'stun:global.stun.twilio.com:3478' },
    {
      urls: 'turn:global.turn.twilio.com:3478?transport=udp',
      username: 'user123',
      credential: 'cred456',
    },
  ]);
});

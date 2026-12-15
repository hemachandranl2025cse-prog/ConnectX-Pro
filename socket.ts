import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import type { Socket } from 'socket.io';
import { verifyAuthToken } from './middleware/auth.ts';
import { getDb, toSqlDateTime } from './db.ts';

interface AuthenticatedSocket extends Socket {
  data: {
    userId?: number;
    username?: string;
  };
}

const onlineUsers = new Map<number, Set<string>>();
let ioInstance: SocketIOServer | null = null;

export function getIO(): SocketIOServer | null {
  return ioInstance;
}

export function isUserOnline(userId: number): boolean {
  const sockets = onlineUsers.get(userId);
  return Boolean(sockets && sockets.size > 0);
}

export function getOnlineUserIds(): number[] {
  return Array.from(onlineUsers.entries())
    .filter(([, sockets]) => sockets.size > 0)
    .map(([userId]) => userId);
}

export function initSocketServer(httpServer: HttpServer, allowedOrigins: string[]): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(null, true);
        }
      },
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  io.use((socket: AuthenticatedSocket, next) => {
    const token =
      typeof socket.handshake.auth?.['token'] === 'string'
        ? socket.handshake.auth['token']
        : '';
    if (!token) {
      next(new Error('Unauthorized'));
      return;
    }
    const payload = verifyAuthToken(token);
    if (!payload) {
      next(new Error('Invalid token'));
      return;
    }
    socket.data.userId = payload.userId;
    socket.data.username = payload.username;
    next();
  });

  io.on('connection', async (socket: AuthenticatedSocket) => {
    const userId = socket.data.userId;
    if (!userId) {
      socket.disconnect(true);
      return;
    }

    const wasOnline = isUserOnline(userId);
    if (!onlineUsers.has(userId)) {
      onlineUsers.set(userId, new Set());
    }
    onlineUsers.get(userId)!.add(socket.id);

    socket.join(`user:${userId}`);

    try {
      const db = await getDb();
      const memberships = await db.query<{ chat_id: number }>(
        'SELECT chat_id FROM chat_members WHERE user_id = ?',
        [userId],
      );
      for (const m of memberships) {
        socket.join(`chat:${m.chat_id}`);
      }
    } catch (err) {
      console.error('[Socket] Failed to join chat rooms:', err);
    }

    socket.emit('presence:init', { onlineUserIds: getOnlineUserIds() });
    if (!wasOnline) {
      io.emit('presence:update', { userId, online: true });
    }

    socket.on('chat:join', async (payload: { chatId?: number }) => {
      const chatId = Number(payload?.chatId);
      if (!Number.isInteger(chatId) || chatId <= 0) return;
      try {
        const db = await getDb();
        const rows = await db.query<{ id: number }>(
          'SELECT id FROM chat_members WHERE chat_id = ? AND user_id = ? LIMIT 1',
          [chatId, userId],
        );
        if (rows[0]) {
          socket.join(`chat:${chatId}`);
        }
      } catch (err) {
        console.error('[Socket] chat:join error:', err);
      }
    });

    socket.on('typing:start', (payload: { chatId?: number }) => {
      const chatId = Number(payload?.chatId);
      if (!Number.isInteger(chatId) || chatId <= 0) return;
      if (!socket.rooms.has(`chat:${chatId}`)) return;
      socket.to(`chat:${chatId}`).emit('typing:update', {
        chatId,
        userId,
        isTyping: true,
      });
    });

    socket.on('typing:stop', (payload: { chatId?: number }) => {
      const chatId = Number(payload?.chatId);
      if (!Number.isInteger(chatId) || chatId <= 0) return;
      if (!socket.rooms.has(`chat:${chatId}`)) return;
      socket.to(`chat:${chatId}`).emit('typing:update', {
        chatId,
        userId,
        isTyping: false,
      });
    });

    socket.on('message:read', async (payload: { chatId?: number }) => {
      const chatId = Number(payload?.chatId);
      if (!Number.isInteger(chatId) || chatId <= 0) return;
      try {
        const db = await getDb();
        const member = await db.query<{ id: number }>(
          'SELECT id FROM chat_members WHERE chat_id = ? AND user_id = ? LIMIT 1',
          [chatId, userId],
        );
        if (!member[0]) return;
        const now = toSqlDateTime();
        const res = await db.execute(
          'UPDATE messages SET is_read = 1, read_at = ? WHERE chat_id = ? AND sender_id != ? AND is_read = 0',
          [now, chatId, userId],
        );
        if (res.affectedRows > 0) {
          io.to(`chat:${chatId}`).emit('message:read', {
            chatId,
            readerId: userId,
            readAt: now,
          });
        }
      } catch (err) {
        console.error('[Socket] message:read error:', err);
      }
    });

    // WebRTC 1:1 Voice & Video Call Signaling
    socket.on(
      'call:initiate',
      async (payload: {
        targetUserId?: number;
        chatId?: number;
        callType?: 'audio' | 'video';
        offer?: unknown;
      }) => {
        const targetUserId = Number(payload?.targetUserId);
        const chatId = Number(payload?.chatId);
        const callType = payload?.callType === 'video' ? 'video' : 'audio';
        if (!Number.isInteger(targetUserId) || targetUserId <= 0 || targetUserId === userId) {
          return;
        }

        try {
          const db = await getDb();
          // Verify caller and target share a chat membership
          const shared = await db.query<{ chat_id: number }>(
            `SELECT cm1.chat_id
             FROM chat_members cm1
             JOIN chat_members cm2 ON cm1.chat_id = cm2.chat_id
             WHERE cm1.user_id = ? AND cm2.user_id = ?
             LIMIT 1`,
            [userId, targetUserId],
          );
          if (!shared[0]) {
            socket.emit('call:error', { message: 'You can only call connected colleagues.' });
            return;
          }

          if (!isUserOnline(targetUserId)) {
            socket.emit('call:unavailable', {
              targetUserId,
              reason: 'User is currently offline.',
            });
            return;
          }

          const callerRows = await db.query<{
            id: number;
            full_name: string;
            username: string;
            avatar_url: string | null;
          }>('SELECT id, full_name, username, avatar_url FROM users WHERE id = ? LIMIT 1', [userId]);

          const caller = callerRows[0];
          if (!caller) return;

          io.to(`user:${targetUserId}`).emit('call:incoming', {
            caller: {
              id: caller.id,
              fullName: caller.full_name,
              username: caller.username,
              avatarUrl: caller.avatar_url ?? '',
            },
            chatId: shared[0].chat_id || chatId,
            callType,
            offer: payload.offer,
          });
        } catch (err) {
          console.error('[Socket] call:initiate error:', err);
          socket.emit('call:error', { message: 'Unable to initiate call.' });
        }
      },
    );

    socket.on('call:accept', (payload: { callerId?: number; answer?: unknown }) => {
      const callerId = Number(payload?.callerId);
      if (!Number.isInteger(callerId) || callerId <= 0) return;
      io.to(`user:${callerId}`).emit('call:accepted', {
        accepterId: userId,
        answer: payload.answer,
      });
    });

    socket.on('call:reject', (payload: { callerId?: number; reason?: string }) => {
      const callerId = Number(payload?.callerId);
      if (!Number.isInteger(callerId) || callerId <= 0) return;
      io.to(`user:${callerId}`).emit('call:rejected', {
        rejecterId: userId,
        reason: payload.reason || 'Call declined.',
      });
    });

    socket.on('call:ice-candidate', (payload: { targetUserId?: number; candidate?: unknown }) => {
      const targetUserId = Number(payload?.targetUserId);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) return;
      io.to(`user:${targetUserId}`).emit('call:ice-candidate', {
        fromUserId: userId,
        candidate: payload.candidate,
      });
    });

    socket.on('call:end', (payload: { targetUserId?: number }) => {
      const targetUserId = Number(payload?.targetUserId);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) return;
      io.to(`user:${targetUserId}`).emit('call:ended', {
        endedBy: userId,
      });
    });

    socket.on('disconnect', () => {
      const set = onlineUsers.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          onlineUsers.delete(userId);
          io.emit('presence:update', { userId, online: false });
        }
      }
    });
  });

  ioInstance = io;
  return io;
}

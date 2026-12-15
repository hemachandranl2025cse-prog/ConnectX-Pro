import { Router } from 'express';
import { getDb, toSqlDateTime } from '../db.ts';
import {
  requireAuth,
  toPublicUser,
  type AuthenticatedRequest,
  type UserRow,
} from '../middleware/auth.ts';
import { getIO, isUserOnline } from '../socket.ts';

const router = Router();
router.use(requireAuth);

async function isChatMember(chatId: number, userId: number): Promise<boolean> {
  const db = await getDb();
  const rows = await db.query<{ id: number }>(
    'SELECT id FROM chat_members WHERE chat_id = ? AND user_id = ? LIMIT 1',
    [chatId, userId],
  );
  return Boolean(rows[0]);
}

router.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const db = await getDb();

    const chats = await db.query<{
      chat_id: number;
      created_at: string;
      peer_id: number;
      full_name: string;
      username: string;
      department: string;
      bio: string | null;
      avatar_url: string | null;
      user_created_at: string;
    }>(
      `SELECT c.id AS chat_id, c.created_at,
              u.id AS peer_id, u.full_name, u.username, u.department, u.bio, u.avatar_url, u.created_at AS user_created_at
       FROM chats c
       JOIN chat_members cm_self ON cm_self.chat_id = c.id AND cm_self.user_id = ?
       JOIN chat_members cm_peer ON cm_peer.chat_id = c.id AND cm_peer.user_id != ?
       JOIN users u ON u.id = cm_peer.user_id
       ORDER BY c.created_at DESC`,
      [userId, userId],
    );

    const chatIds = chats.map((c) => c.chat_id);
    if (chatIds.length === 0) {
      res.json({ chats: [] });
      return;
    }

    const placeholders = chatIds.map(() => '?').join(',');
    const lastMessages = await db.query<{
      id: number;
      chat_id: number;
      sender_id: number;
      content: string;
      is_read: number;
      created_at: string;
    }>(
      `SELECT m.id, m.chat_id, m.sender_id, m.content, m.is_read, m.created_at
       FROM messages m
       JOIN (
         SELECT chat_id, MAX(id) AS max_id
         FROM messages
         WHERE chat_id IN (${placeholders})
         GROUP BY chat_id
       ) latest ON latest.max_id = m.id`,
      chatIds,
    );

    const unreadRows = await db.query<{ chat_id: number; cnt: number }>(
      `SELECT chat_id, COUNT(*) AS cnt
       FROM messages
       WHERE chat_id IN (${placeholders}) AND sender_id != ? AND is_read = 0
       GROUP BY chat_id`,
      [...chatIds, userId],
    );

    const lastMsgMap = new Map(lastMessages.map((m) => [m.chat_id, m]));
    const unreadMap = new Map(unreadRows.map((u) => [u.chat_id, Number(u.cnt)]));

    const enriched = chats
      .map((c) => {
        const lastMsg = lastMsgMap.get(c.chat_id);
        return {
          id: c.chat_id,
          createdAt: c.created_at,
          peer: {
            ...toPublicUser({
              id: c.peer_id,
              full_name: c.full_name,
              username: c.username,
              department: c.department,
              bio: c.bio,
              avatar_url: c.avatar_url,
              created_at: c.user_created_at,
            }),
            online: isUserOnline(c.peer_id),
          },
          lastMessage: lastMsg
            ? {
                id: lastMsg.id,
                senderId: lastMsg.sender_id,
                content: lastMsg.content,
                isRead: Boolean(lastMsg.is_read),
                createdAt: lastMsg.created_at,
              }
            : null,
          unreadCount: unreadMap.get(c.chat_id) ?? 0,
        };
      })
      .sort((a, b) => {
        const aTime = a.lastMessage?.createdAt ?? a.createdAt;
        const bTime = b.lastMessage?.createdAt ?? b.createdAt;
        return bTime.localeCompare(aTime);
      });

    res.json({ chats: enriched });
  } catch (err) {
    console.error('[Chats] List error:', err);
    res.status(500).json({ error: 'Failed to load conversations.' });
  }
});

router.get('/:chatId/messages', async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const chatId = Number(req.params['chatId']);
    if (!Number.isInteger(chatId) || chatId <= 0) {
      res.status(400).json({ error: 'Invalid chat ID.' });
      return;
    }

    if (!(await isChatMember(chatId, userId))) {
      res.status(403).json({ error: 'You do not have access to this conversation.' });
      return;
    }

    const limit = Math.min(Math.max(Number(req.query['limit'] || 50), 1), 100);
    const beforeId = Number(req.query['beforeId'] || 0);
    const db = await getDb();

    const rows =
      beforeId > 0
        ? await db.query<{
            id: number;
            chat_id: number;
            sender_id: number;
            content: string;
            is_read: number;
            read_at: string | null;
            created_at: string;
            sender_name: string;
            sender_username: string;
            sender_avatar: string | null;
          }>(
            `SELECT m.id, m.chat_id, m.sender_id, m.content, m.is_read, m.read_at, m.created_at,
                    u.full_name AS sender_name, u.username AS sender_username, u.avatar_url AS sender_avatar
             FROM messages m
             JOIN users u ON u.id = m.sender_id
             WHERE m.chat_id = ? AND m.id < ?
             ORDER BY m.id DESC
             LIMIT ?`,
            [chatId, beforeId, limit],
          )
        : await db.query<{
            id: number;
            chat_id: number;
            sender_id: number;
            content: string;
            is_read: number;
            read_at: string | null;
            created_at: string;
            sender_name: string;
            sender_username: string;
            sender_avatar: string | null;
          }>(
            `SELECT m.id, m.chat_id, m.sender_id, m.content, m.is_read, m.read_at, m.created_at,
                    u.full_name AS sender_name, u.username AS sender_username, u.avatar_url AS sender_avatar
             FROM messages m
             JOIN users u ON u.id = m.sender_id
             WHERE m.chat_id = ?
             ORDER BY m.id DESC
             LIMIT ?`,
            [chatId, limit],
          );

    const chronological = rows.reverse().map((m) => ({
      id: m.id,
      chatId: m.chat_id,
      senderId: m.sender_id,
      senderName: m.sender_name,
      senderUsername: m.sender_username,
      senderAvatar: m.sender_avatar ?? '',
      content: m.content,
      isRead: Boolean(m.is_read),
      readAt: m.read_at,
      createdAt: m.created_at,
    }));

    res.json({
      messages: chronological,
      hasMore: rows.length === limit,
    });
  } catch (err) {
    console.error('[Chats] Fetch messages error:', err);
    res.status(500).json({ error: 'Failed to load messages.' });
  }
});

router.post('/:chatId/messages', async (req: AuthenticatedRequest, res) => {
  try {
    const sender = req.user!;
    const chatId = Number(req.params['chatId']);
    const content = String(req.body?.content ?? '').trim();

    if (!Number.isInteger(chatId) || chatId <= 0) {
      res.status(400).json({ error: 'Invalid chat ID.' });
      return;
    }
    if (!content) {
      res.status(400).json({ error: 'Message content cannot be empty.' });
      return;
    }
    if (content.length > 4000) {
      res.status(400).json({ error: 'Message exceeds 4,000 character limit.' });
      return;
    }

    if (!(await isChatMember(chatId, sender.id))) {
      res.status(403).json({ error: 'You are not a member of this conversation.' });
      return;
    }

    const db = await getDb();
    const now = toSqlDateTime();

    const insertRes = await db.execute(
      `INSERT INTO messages (chat_id, sender_id, content, is_read, created_at)
       VALUES (?, ?, ?, 0, ?)`,
      [chatId, sender.id, content, now],
    );

    const peers = await db.query<UserRow>(
      `SELECT u.id, u.full_name, u.username, u.notify_messages
       FROM chat_members cm
       JOIN users u ON u.id = cm.user_id
       WHERE cm.chat_id = ? AND cm.user_id != ?`,
      [chatId, sender.id],
    );

    const messagePayload = {
      id: insertRes.insertId,
      chatId,
      senderId: sender.id,
      senderName: sender.full_name,
      senderUsername: sender.username,
      senderAvatar: sender.avatar_url ?? '',
      content,
      isRead: false,
      readAt: null,
      createdAt: now,
    };

    const preview = content.length > 90 ? `${content.slice(0, 87)}...` : content;
    for (const peer of peers) {
      if (peer.notify_messages) {
        await db.execute(
          `INSERT INTO notifications (user_id, actor_id, type, title, body, link_tab, reference_id, is_read, created_at)
           VALUES (?, ?, 'new_message', ?, ?, 'messages', ?, 0, ?)`,
          [
            peer.id,
            sender.id,
            `New message from ${sender.full_name}`,
            preview,
            chatId,
            now,
          ],
        );
      }
    }

    const io = getIO();
    if (io) {
      io.to(`chat:${chatId}`).emit('message:new', messagePayload);
      for (const peer of peers) {
        io.to(`user:${peer.id}`).emit('chat:updated', { chatId, lastMessage: messagePayload });
        if (peer.notify_messages) {
          io.to(`user:${peer.id}`).emit('notification:new', {
            type: 'new_message',
            title: `New message from ${sender.full_name}`,
            body: preview,
          });
        }
      }
    }

    res.status(201).json({ message: messagePayload });
  } catch (err) {
    console.error('[Chats] Send message error:', err);
    res.status(500).json({ error: 'Failed to send message.' });
  }
});

router.post('/:chatId/read', async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const chatId = Number(req.params['chatId']);
    if (!Number.isInteger(chatId) || chatId <= 0) {
      res.status(400).json({ error: 'Invalid chat ID.' });
      return;
    }

    if (!(await isChatMember(chatId, userId))) {
      res.status(403).json({ error: 'You do not have access to this conversation.' });
      return;
    }

    const db = await getDb();
    const now = toSqlDateTime();
    const updateRes = await db.execute(
      'UPDATE messages SET is_read = 1, read_at = ? WHERE chat_id = ? AND sender_id != ? AND is_read = 0',
      [now, chatId, userId],
    );

    if (updateRes.affectedRows > 0) {
      const io = getIO();
      if (io) {
        io.to(`chat:${chatId}`).emit('message:read', {
          chatId,
          readerId: userId,
          readAt: now,
        });
      }
    }

    res.json({ ok: true, updatedCount: updateRes.affectedRows });
  } catch (err) {
    console.error('[Chats] Mark read error:', err);
    res.status(500).json({ error: 'Failed to mark messages as read.' });
  }
});

export default router;

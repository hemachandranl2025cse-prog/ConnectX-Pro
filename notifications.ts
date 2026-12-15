import { Router } from 'express';
import { getDb } from '../db.ts';
import {
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { isUserOnline } from '../socket.ts';

const router = Router();
router.use(requireAuth);

router.get('/notifications', async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const db = await getDb();

    const rows = await db.query<{
      id: number;
      type: string;
      title: string;
      body: string;
      link_tab: string | null;
      reference_id: number | null;
      is_read: number;
      created_at: string;
      actor_id: number | null;
      actor_name: string | null;
      actor_username: string | null;
      actor_avatar: string | null;
    }>(
      `SELECT n.id, n.type, n.title, n.body, n.link_tab, n.reference_id, n.is_read, n.created_at,
              u.id AS actor_id, u.full_name AS actor_name, u.username AS actor_username, u.avatar_url AS actor_avatar
       FROM notifications n
       LEFT JOIN users u ON u.id = n.actor_id
       WHERE n.user_id = ?
       ORDER BY n.created_at DESC, n.id DESC
       LIMIT 60`,
      [userId],
    );

    const unreadCount = rows.filter((r) => !r.is_read).length;

    res.json({
      unreadCount,
      notifications: rows.map((r) => ({
        id: r.id,
        type: r.type,
        title: r.title,
        body: r.body,
        linkTab: r.link_tab,
        referenceId: r.reference_id,
        isRead: Boolean(r.is_read),
        createdAt: r.created_at,
        actor: r.actor_id
          ? {
              id: r.actor_id,
              fullName: r.actor_name ?? '',
              username: r.actor_username ?? '',
              avatarUrl: r.actor_avatar ?? '',
            }
          : null,
      })),
    });
  } catch (err) {
    console.error('[Notifications] List error:', err);
    res.status(500).json({ error: 'Failed to load activity notifications.' });
  }
});

router.post('/notifications/:id/read', async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const notifId = Number(req.params['id']);
    if (!Number.isInteger(notifId) || notifId <= 0) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }

    const db = await getDb();
    const result = await db.execute(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
      [notifId, userId],
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[Notifications] Mark read error:', err);
    res.status(500).json({ error: 'Failed to mark notification as read.' });
  }
});

router.post('/notifications/read-all', async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const db = await getDb();
    await db.execute('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', [
      userId,
    ]);
    res.json({ ok: true });
  } catch (err) {
    console.error('[Notifications] Read all error:', err);
    res.status(500).json({ error: 'Failed to mark notifications as read.' });
  }
});

router.get('/dashboard', async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const db = await getDb();

    const [connRows, incRows, outRows, unreadMsgRows, unreadNotifRows] = await Promise.all([
      db.query<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM friend_requests
         WHERE status = 'accepted' AND (sender_id = ? OR receiver_id = ?)`,
        [userId, userId],
      ),
      db.query<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM friend_requests WHERE receiver_id = ? AND status = 'pending'`,
        [userId],
      ),
      db.query<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM friend_requests WHERE sender_id = ? AND status = 'pending'`,
        [userId],
      ),
      db.query<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt
         FROM messages m
         JOIN chat_members cm ON cm.chat_id = m.chat_id AND cm.user_id = ?
         WHERE m.sender_id != ? AND m.is_read = 0`,
        [userId, userId],
      ),
      db.query<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0`,
        [userId],
      ),
    ]);

    const recentChats = await db.query<{
      chat_id: number;
      peer_id: number;
      full_name: string;
      username: string;
      department: string;
      avatar_url: string | null;
      last_content: string | null;
      last_time: string | null;
    }>(
      `SELECT c.id AS chat_id, u.id AS peer_id, u.full_name, u.username, u.department, u.avatar_url,
              (SELECT m.content FROM messages m WHERE m.chat_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_content,
              (SELECT m.created_at FROM messages m WHERE m.chat_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_time
       FROM chats c
       JOIN chat_members cm_self ON cm_self.chat_id = c.id AND cm_self.user_id = ?
       JOIN chat_members cm_peer ON cm_peer.chat_id = c.id AND cm_peer.user_id != ?
       JOIN users u ON u.id = cm_peer.user_id
       ORDER BY COALESCE(last_time, c.created_at) DESC
       LIMIT 4`,
      [userId, userId],
    );

    const recentActivity = await db.query<{
      id: number;
      type: string;
      title: string;
      body: string;
      is_read: number;
      created_at: string;
    }>(
      `SELECT id, type, title, body, is_read, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT 5`,
      [userId],
    );

    res.json({
      stats: {
        totalConnections: Number(connRows[0]?.cnt ?? 0),
        pendingIncoming: Number(incRows[0]?.cnt ?? 0),
        pendingOutgoing: Number(outRows[0]?.cnt ?? 0),
        unreadMessages: Number(unreadMsgRows[0]?.cnt ?? 0),
        unreadNotifications: Number(unreadNotifRows[0]?.cnt ?? 0),
      },
      recentConversations: recentChats.map((c) => ({
        chatId: c.chat_id,
        peer: {
          id: c.peer_id,
          fullName: c.full_name,
          username: c.username,
          department: c.department,
          avatarUrl: c.avatar_url ?? '',
          online: isUserOnline(c.peer_id),
        },
        lastMessage: c.last_content,
        lastMessageAt: c.last_time,
      })),
      recentActivity: recentActivity.map((a) => ({
        id: a.id,
        type: a.type,
        title: a.title,
        body: a.body,
        isRead: Boolean(a.is_read),
        createdAt: a.created_at,
      })),
    });
  } catch (err) {
    console.error('[Dashboard] Summary error:', err);
    res.status(500).json({ error: 'Failed to load workspace dashboard.' });
  }
});

export default router;

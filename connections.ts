import { Router } from 'express';
import { getDb, toSqlDateTime } from '../db.ts';
import { buildDirectChatKey } from '../logic.ts';
import {
  requireAuth,
  toPublicUser,
  type AuthenticatedRequest,
  type UserRow,
} from '../middleware/auth.ts';
import { getIO, isUserOnline } from '../socket.ts';

const router = Router();
router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const db = await getDb();

    const incomingRows = await db.query<
      UserRow & { request_id: number; request_created_at: string }
    >(
      `SELECT fr.id AS request_id, fr.created_at AS request_created_at,
              u.id, u.full_name, u.username, u.department, u.bio, u.avatar_url, u.created_at
       FROM friend_requests fr
       JOIN users u ON u.id = fr.sender_id
       WHERE fr.receiver_id = ? AND fr.status = 'pending'
       ORDER BY fr.created_at DESC`,
      [userId],
    );

    const outgoingRows = await db.query<
      UserRow & { request_id: number; request_created_at: string; request_status: string }
    >(
      `SELECT fr.id AS request_id, fr.created_at AS request_created_at, fr.status AS request_status,
              u.id, u.full_name, u.username, u.department, u.bio, u.avatar_url, u.created_at
       FROM friend_requests fr
       JOIN users u ON u.id = fr.receiver_id
       WHERE fr.sender_id = ? AND fr.status = 'pending'
       ORDER BY fr.created_at DESC`,
      [userId],
    );

    const connectedRows = await db.query<UserRow & { request_id: number; connected_at: string }>(
      `SELECT fr.id AS request_id, fr.updated_at AS connected_at,
              u.id, u.full_name, u.username, u.department, u.bio, u.avatar_url, u.created_at
       FROM friend_requests fr
       JOIN users u ON u.id = CASE WHEN fr.sender_id = ? THEN fr.receiver_id ELSE fr.sender_id END
       WHERE (fr.sender_id = ? OR fr.receiver_id = ?) AND fr.status = 'accepted'
       ORDER BY u.full_name ASC`,
      [userId, userId, userId],
    );

    res.json({
      incoming: incomingRows.map((r) => ({
        requestId: r.request_id,
        createdAt: r.request_created_at,
        user: { ...toPublicUser(r), online: isUserOnline(r.id) },
      })),
      outgoing: outgoingRows.map((r) => ({
        requestId: r.request_id,
        status: r.request_status,
        createdAt: r.request_created_at,
        user: { ...toPublicUser(r), online: isUserOnline(r.id) },
      })),
      connections: connectedRows.map((r) => ({
        requestId: r.request_id,
        connectedAt: r.connected_at,
        user: { ...toPublicUser(r), online: isUserOnline(r.id) },
      })),
    });
  } catch (err) {
    console.error('[Connections] List error:', err);
    res.status(500).json({ error: 'Failed to load connections.' });
  }
});

router.post('/request', async (req: AuthenticatedRequest, res) => {
  try {
    const sender = req.user!;
    const receiverId = Number(req.body?.receiverId);
    if (!Number.isInteger(receiverId) || receiverId <= 0) {
      res.status(400).json({ error: 'Valid receiver ID is required.' });
      return;
    }
    if (receiverId === sender.id) {
      res.status(400).json({ error: 'You cannot send a connection request to yourself.' });
      return;
    }

    const db = await getDb();
    const targetRows = await db.query<UserRow>(
      'SELECT id, full_name, username, notify_requests FROM users WHERE id = ? LIMIT 1',
      [receiverId],
    );
    const receiver = targetRows[0];
    if (!receiver) {
      res.status(404).json({ error: 'Recipient user not found.' });
      return;
    }

    const existing = await db.query<{
      id: number;
      sender_id: number;
      receiver_id: number;
      status: string;
    }>(
      `SELECT id, sender_id, receiver_id, status FROM friend_requests
       WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)`,
      [sender.id, receiverId, receiverId, sender.id],
    );

    const active = existing.find((e) => e.status === 'accepted' || e.status === 'pending');
    if (active) {
      if (active.status === 'accepted') {
        res.status(409).json({ error: 'You are already connected with this user.' });
        return;
      }
      if (active.sender_id === sender.id) {
        res.status(409).json({ error: 'Connection request already sent.' });
        return;
      }
      res.status(409).json({
        error: 'This user has already sent you a connection request. Please accept it.',
      });
      return;
    }

    const now = toSqlDateTime();
    let requestId: number;

    const priorRejected = existing.find(
      (e) => e.sender_id === sender.id && e.status === 'rejected',
    );
    if (priorRejected) {
      await db.execute(
        `UPDATE friend_requests SET status = 'pending', updated_at = ? WHERE id = ?`,
        [now, priorRejected.id],
      );
      requestId = priorRejected.id;
    } else {
      const insertRes = await db.execute(
        `INSERT INTO friend_requests (sender_id, receiver_id, status, created_at, updated_at)
         VALUES (?, ?, 'pending', ?, ?)`,
        [sender.id, receiverId, now, now],
      );
      requestId = insertRes.insertId;
    }

    if (receiver.notify_requests) {
      await db.execute(
        `INSERT INTO notifications (user_id, actor_id, type, title, body, link_tab, reference_id, is_read, created_at)
         VALUES (?, ?, 'friend_request', ?, ?, 'people', ?, 0, ?)`,
        [
          receiverId,
          sender.id,
          'New connection request',
          `${sender.full_name} (@${sender.username}) wants to connect with you.`,
          requestId,
          now,
        ],
      );
    }

    const io = getIO();
    if (io) {
      io.to(`user:${receiverId}`).emit('connection:updated', {
        type: 'request_received',
        requestId,
        fromUserId: sender.id,
      });
      io.to(`user:${receiverId}`).emit('notification:new', {
        type: 'friend_request',
        title: 'New connection request',
        body: `${sender.full_name} (@${sender.username}) wants to connect with you.`,
      });
    }

    res.status(201).json({
      requestId,
      status: 'request_sent',
    });
  } catch (err) {
    console.error('[Connections] Send request error:', err);
    res.status(500).json({ error: 'Failed to send connection request.' });
  }
});

router.post('/:requestId/accept', async (req: AuthenticatedRequest, res) => {
  try {
    const currentUser = req.user!;
    const requestId = Number(req.params['requestId']);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      res.status(400).json({ error: 'Invalid request ID.' });
      return;
    }

    const db = await getDb();
    const result = await db.transaction(async (tx) => {
      const rows = await tx.query<{
        id: number;
        sender_id: number;
        receiver_id: number;
        status: string;
      }>('SELECT id, sender_id, receiver_id, status FROM friend_requests WHERE id = ? LIMIT 1', [
        requestId,
      ]);

      const reqRow = rows[0];
      if (!reqRow) {
        return { errorStatus: 404, error: 'Connection request not found.' } as const;
      }
      if (reqRow.receiver_id !== currentUser.id) {
        return {
          errorStatus: 403,
          error: 'You are not authorized to accept this connection request.',
        } as const;
      }
      if (reqRow.status !== 'pending') {
        return {
          errorStatus: 409,
          error: `This request has already been ${reqRow.status}.`,
        } as const;
      }

      const now = toSqlDateTime();
      await tx.execute(
        `UPDATE friend_requests SET status = 'accepted', updated_at = ? WHERE id = ?`,
        [now, requestId],
      );

      // Remove any inverse pending/rejected request to keep edges clean
      await tx.execute(
        `DELETE FROM friend_requests
         WHERE sender_id = ? AND receiver_id = ? AND id != ?`,
        [currentUser.id, reqRow.sender_id, requestId],
      );

      const directKey = buildDirectChatKey(reqRow.sender_id, reqRow.receiver_id);
      const existingChats = await tx.query<{ id: number }>(
        'SELECT id FROM chats WHERE direct_key = ? LIMIT 1',
        [directKey],
      );

      let chatId: number;
      if (existingChats[0]) {
        chatId = existingChats[0].id;
      } else {
        const chatInsert = await tx.execute(
          'INSERT INTO chats (is_group, direct_key, created_at) VALUES (0, ?, ?)',
          [directKey, now],
        );
        chatId = chatInsert.insertId;
      }

      // Ensure both users are in chat_members
      const existingMembers = await tx.query<{ user_id: number }>(
        'SELECT user_id FROM chat_members WHERE chat_id = ?',
        [chatId],
      );
      const memberIds = new Set(existingMembers.map((m) => Number(m.user_id)));

      if (!memberIds.has(reqRow.sender_id)) {
        await tx.execute(
          'INSERT INTO chat_members (chat_id, user_id, joined_at) VALUES (?, ?, ?)',
          [chatId, reqRow.sender_id, now],
        );
      }
      if (!memberIds.has(reqRow.receiver_id)) {
        await tx.execute(
          'INSERT INTO chat_members (chat_id, user_id, joined_at) VALUES (?, ?, ?)',
          [chatId, reqRow.receiver_id, now],
        );
      }

      const senderRows = await tx.query<UserRow>(
        'SELECT id, full_name, username, notify_requests FROM users WHERE id = ? LIMIT 1',
        [reqRow.sender_id],
      );
      if (senderRows[0]?.notify_requests) {
        await tx.execute(
          `INSERT INTO notifications (user_id, actor_id, type, title, body, link_tab, reference_id, is_read, created_at)
           VALUES (?, ?, 'request_accepted', ?, ?, 'messages', ?, 0, ?)`,
          [
            reqRow.sender_id,
            currentUser.id,
            'Connection accepted',
            `${currentUser.full_name} (@${currentUser.username}) accepted your connection request. Start chatting now.`,
            chatId,
            now,
          ],
        );
      }

      return {
        errorStatus: null,
        chatId,
        senderId: reqRow.sender_id,
        receiverId: reqRow.receiver_id,
      } as const;
    });

    if (result.errorStatus) {
      res.status(result.errorStatus).json({ error: result.error });
      return;
    }

    const io = getIO();
    if (io) {
      io.in(`user:${result.senderId}`).socketsJoin(`chat:${result.chatId}`);
      io.in(`user:${result.receiverId}`).socketsJoin(`chat:${result.chatId}`);

      const payload = {
        chatId: result.chatId,
        senderId: result.senderId,
        receiverId: result.receiverId,
      };
      io.to(`user:${result.senderId}`).emit('connection:accepted', payload);
      io.to(`user:${result.receiverId}`).emit('connection:accepted', payload);
      io.to(`user:${result.senderId}`).emit('chat:created', { chatId: result.chatId });
      io.to(`user:${result.receiverId}`).emit('chat:created', { chatId: result.chatId });
      io.to(`user:${result.senderId}`).emit('notification:new', {
        type: 'request_accepted',
        title: 'Connection accepted',
        body: `${currentUser.full_name} (@${currentUser.username}) accepted your connection request.`,
      });
    }

    res.json({
      ok: true,
      chatId: result.chatId,
      status: 'connected',
    });
  } catch (err) {
    console.error('[Connections] Accept error:', err);
    res.status(500).json({ error: 'Failed to accept connection request.' });
  }
});

router.post('/:requestId/reject', async (req: AuthenticatedRequest, res) => {
  try {
    const currentUser = req.user!;
    const requestId = Number(req.params['requestId']);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      res.status(400).json({ error: 'Invalid request ID.' });
      return;
    }

    const db = await getDb();
    const rows = await db.query<{
      id: number;
      sender_id: number;
      receiver_id: number;
      status: string;
    }>('SELECT id, sender_id, receiver_id, status FROM friend_requests WHERE id = ? LIMIT 1', [
      requestId,
    ]);

    const reqRow = rows[0];
    if (!reqRow) {
      res.status(404).json({ error: 'Connection request not found.' });
      return;
    }
    if (reqRow.receiver_id !== currentUser.id) {
      res.status(403).json({
        error: 'You are not authorized to reject this connection request.',
      });
      return;
    }
    if (reqRow.status !== 'pending') {
      res.status(409).json({ error: `This request has already been ${reqRow.status}.` });
      return;
    }

    await db.execute(
      `UPDATE friend_requests SET status = 'rejected', updated_at = ? WHERE id = ?`,
      [toSqlDateTime(), requestId],
    );

    const io = getIO();
    if (io) {
      io.to(`user:${reqRow.sender_id}`).emit('connection:updated', {
        type: 'request_rejected',
        requestId,
      });
    }

    res.json({ ok: true, status: 'rejected' });
  } catch (err) {
    console.error('[Connections] Reject error:', err);
    res.status(500).json({ error: 'Failed to reject connection request.' });
  }
});

export default router;

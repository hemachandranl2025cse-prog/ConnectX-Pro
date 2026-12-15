import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import twilio from 'twilio';
import { DEFAULT_STUN_SERVERS, normalizeIceServers } from '../logic.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';

const router = Router();

const turnLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many TURN credential requests. Please wait a moment.' },
});

router.get(
  '/turn-credentials',
  requireAuth,
  turnLimiter,
  async (_req: AuthenticatedRequest, res) => {
    const accountSid = process.env['TWILIO_ACCOUNT_SID']?.trim();
    const apiKey = process.env['TWILIO_API_KEY']?.trim();
    const apiSecret = process.env['TWILIO_API_SECRET']?.trim();

    if (!accountSid || !apiKey || !apiSecret) {
      res.json({
        ice_servers: DEFAULT_STUN_SERVERS,
        source: 'stun-fallback',
      });
      return;
    }

    try {
      const client = twilio(apiKey, apiSecret, { accountSid });
      const token = await client.tokens.create({ ttl: 3600 });
      const iceServers = normalizeIceServers(token.iceServers);

      res.json({
        ice_servers: iceServers,
        ttl: Number(token.ttl) || 3600,
        source: 'twilio',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown Twilio NTS error';
      console.error('[TURN] Failed to generate Twilio NTS token:', message);
      res.status(502).json({
        error: 'Unable to generate Twilio Network Traversal credentials.',
      });
    }
  },
);

export default router;

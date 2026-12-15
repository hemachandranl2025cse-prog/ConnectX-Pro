import http from 'node:http';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import 'dotenv/config';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { runMigrations } from './database/migrate.ts';
import { getAppUrl } from './server/oauthHelpers.ts';
import aiRouter from './server/routes/ai.ts';
import authRouter from './server/routes/auth.ts';
import chatsRouter from './server/routes/chats.ts';
import connectionsRouter from './server/routes/connections.ts';
import { integrationsApiRouter, oauthCallbackRouter } from './server/routes/integrations.ts';
import notificationsRouter from './server/routes/notifications.ts';
import turnRouter from './server/routes/turn.ts';
import usersRouter from './server/routes/users.ts';
import { initSocketServer } from './server/socket.ts';

async function bootstrap() {
  const db = await runMigrations();
  console.log(`[Server] Database schema ready (${db.dialect}).`);

  const app = express();
  app.set('trust proxy', 1);

  const appOrigin = new URL(getAppUrl()).origin;
  const allowedOrigins = Array.from(
    new Set([appOrigin, 'http://localhost:3000', 'http://127.0.0.1:3000']),
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, dialect: db.dialect });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/connections', connectionsRouter);
  app.use('/api/chats', chatsRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/integrations', integrationsApiRouter);
  app.use('/api', turnRouter);
  app.use('/api', notificationsRouter);
  app.use('/auth', oauthCallbackRouter);

  const httpServer = http.createServer(app);
  initSocketServer(httpServer, allowedOrigins);

  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`ConnectX server listening on http://0.0.0.0:${port}`);
  });
}

bootstrap().catch((err) => {
  console.error('[Server] Fatal startup error:', err);
  process.exit(1);
});

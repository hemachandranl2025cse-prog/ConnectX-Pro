# ConnectX Pro

**Connect. Collaborate. Create.**

ConnectX Pro is a full-stack social collaboration platform built with React, Vite, Express, Socket.IO, MySQL (`mysql2`), WebRTC, Google Gemini API, and OAuth 2.0 integrations for GitHub and Google Drive.

---

## Core Features

- **Authentication & Sessions**: Registration with full name, unique `@username` (letters, numbers, underscores), email, and bcrypt-hashed password; login via email or `@username`; JWT authentication with `HttpOnly` session cookies and rate-limited auth endpoints.
- **Workspace Dashboard**: Real-time summary of total connections, pending incoming/outgoing requests, unread messages, recent conversations, recent activity, and quick navigation.
- **People Discovery & Connection Requests**: Search users by `@username`, username, or full name; inspect profiles; send connection requests; accept or reject incoming requests; atomic SQL transaction automatically creates a private `chats` record and `chat_members` entries upon acceptance.
- **Real-Time Messaging**: 1:1 Socket.IO messaging persisted in MySQL with message history pagination, read receipts, typing indicators, online/offline presence, unread counts, auto-scroll, and an emoji picker.
- **Voice & Video Calls (WebRTC)**: 1:1 audio and video calls signaled over Socket.IO with microphone/camera permission handling, local video preview, remote video/audio playback, mute/unmute, camera toggle, dynamic ephemeral TURN/STUN credentials from Twilio Network Traversal Service (`/api/turn-credentials`) with STUN fallback, and strict MediaStream/RTCPeerConnection cleanup.
- **AI Studio (Google Gemini)**: Server-side `@google/genai` Interactions API integration (`gemini-4-hydrogen`) analyzing real conversation transcripts for summaries, important points, action items, decision logs, and workspace insights.
- **Integrations (OAuth 2.0)**: Popup-based OAuth flows for **GitHub** and **Google Drive** with browser-bound CSRF state verification, AES-256-GCM encrypted token storage in `integrations`, live repo/file previews, and clean disconnect.
- **Activity Center & Settings**: Real database notifications with unread badges and mark-read controls; profile editing, avatar upload/URL, password change, notification toggles, and persistent Light/Dark theme support.

---

## 1. Configure MySQL

Ensure MySQL 8.0+ (or MariaDB 10.6+) is running locally or remotely.

The relational schema lives in `database/schema.sql` and defines:
- `users`
- `friend_requests`
- `chats`
- `chat_members`
- `messages`
- `notifications`
- `integrations`

With primary keys, foreign keys (`ON DELETE CASCADE` / `ON DELETE SET NULL`), unique constraints (`uq_users_username`, `uq_users_email`, `uq_friend_pair`, `uq_chats_direct_key`, `uq_chat_member`, `uq_user_provider`), and query indexes.

To initialize or safely migrate an existing database **without dropping tables or removing existing data**:

```bash
npm run migrate
```

You can also inspect or apply `database/schema.sql` directly in MySQL:

```bash
mysql -u root -p connectx_pro < database/schema.sql
```

> Note: If a MySQL host is unavailable in a local sandbox preview, ConnectX automatically falls back to an embedded relational SQLite file (`data/connectx.db`) using the same relational table structure so you can still preview the application. Set `MYSQL_HOST` in `.env` to run against MySQL.

---

## 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your credentials:

```bash
cp .env.example .env
```

Key variables:
- `PORT="3000"`
- `APP_URL="http://localhost:3000"` (or your hosted HTTPS URL)
- `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`
- `JWT_SECRET` (strong random secret for signing JWT sessions)
- `TOKEN_ENCRYPTION_KEY` (32+ char key for AES-256-GCM encrypting OAuth tokens at rest)
- `GEMINI_API_KEY` (Google Gemini API key for AI Studio)
- `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` (Callback URL: `${APP_URL}/auth/github/callback`)
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (Callback URL: `${APP_URL}/auth/google/callback`)
- Twilio Network Traversal Service (NTS) for ephemeral WebRTC TURN credentials (backend-only):
  - `TWILIO_ACCOUNT_SID`
  - `TWILIO_API_KEY`
  - `TWILIO_API_SECRET`

---

## 3. Install Dependencies

```bash
npm install
```

---

## 4. Start the Backend & Frontend

ConnectX serves both the Express + Socket.IO backend and the Vite React frontend from a unified server on port `3000`:

**Development mode:**
```bash
npm run dev
```

**Production build & start:**
```bash
npm run build
npm start
```

**Run unit tests:**
```bash
npm test
```

---

## 5. Access ConnectX Locally

Open your browser to:

```
http://localhost:3000
```

Register a new account or sign in with one of the seeded colleague accounts (password: `ConnectX!2026`, e.g. `@maya_lin`, `@arjun_patel`, `@elena_rostova`, `@marcus_chen`) in a second browser window to test live connection requests, real-time messaging, and WebRTC calls.

---

## API Reference

### Authentication (`/api/auth`)
- `POST /api/auth/register` — Create account (`fullName`, `username`, `email`, `password`, `confirmPassword`, `department`)
- `POST /api/auth/login` — Authenticate by `identifier` (email or `@username`) and `password`
- `GET /api/auth/me` — Verify session and return private user profile + refreshed token
- `POST /api/auth/logout` — Clear session cookie

### Users & Discovery (`/api/users`)
- `GET /api/users/discover?q=...` — Search users by `@username`, full name, or department (excludes current user)
- `GET /api/users/:id` — View public profile and connection relation
- `PUT /api/users/me` — Update `fullName`, `department`, `bio`, `avatarUrl`
- `PUT /api/users/me/password` — Change password (`currentPassword`, `newPassword`, `confirmPassword`)
- `PUT /api/users/me/preferences` — Update `themePreference`, `notifyMessages`, `notifyRequests`, `notifyCalls`

### Connection Requests (`/api/connections`)
- `GET /api/connections` — List `incoming`, `outgoing`, and accepted `connections`
- `POST /api/connections/request` — Send request (`{ receiverId }`)
- `POST /api/connections/:requestId/accept` — Accept request (recipient only); atomically creates private chat + `chat_members`
- `POST /api/connections/:requestId/reject` — Reject request (recipient only)

### Chats & Messaging (`/api/chats`)
- `GET /api/chats` — List authenticated user's private chats with peer info, last message, and unread count
- `GET /api/chats/:chatId/messages?limit=50&beforeId=...` — Paginated message history (members only)
- `POST /api/chats/:chatId/messages` — Send message (`{ content }`, members only)
- `POST /api/chats/:chatId/read` — Mark unread incoming messages as read

### Dashboard & Notifications (`/api`)
- `GET /api/dashboard` — Aggregated workspace counts, recent conversations, and recent activity
- `GET /api/notifications` — List activity notifications and unread count
- `POST /api/notifications/:id/read` — Mark single notification as read
- `POST /api/notifications/read-all` — Mark all notifications as read

### AI Studio (`/api/ai`)
- `GET /api/ai/status` — Check whether `GEMINI_API_KEY` is configured on the server
- `POST /api/ai/analyze` — Analyze real messages (`{ chatId, mode }`) via Gemini `interactions.create`

### Integrations & OAuth (`/api/integrations`, `/auth`)
- `GET /api/integrations/status` — Connection status and configured callback URLs
- `GET /api/integrations/github/url` & `GET /auth/github/callback` — GitHub OAuth flow
- `GET /api/integrations/google/url` & `GET /auth/google/callback` — Google Drive OAuth flow
- `GET /api/integrations/github/repos` — Fetch connected user's GitHub repositories
- `GET /api/integrations/google/files` — Fetch connected user's Google Drive files
- `DELETE /api/integrations/:provider` — Disconnect `github` or `google_drive`

### WebRTC TURN Credentials (`/api/turn-credentials`)
- `GET /api/turn-credentials` — Authenticated endpoint generating ephemeral Twilio NTS `ice_servers` (with public STUN fallback if Twilio secrets are unconfigured)

### Socket.IO Events
- Client → Server: `chat:join`, `typing:start`, `typing:stop`, `message:read`, `call:initiate`, `call:accept`, `call:reject`, `call:ice-candidate`, `call:end`
- Server → Client: `presence:init`, `presence:update`, `message:new`, `message:read`, `typing:update`, `chat:created`, `chat:updated`, `connection:accepted`, `connection:updated`, `notification:new`, `call:incoming`, `call:accepted`, `call:rejected`, `call:ice-candidate`, `call:ended`, `call:unavailable`

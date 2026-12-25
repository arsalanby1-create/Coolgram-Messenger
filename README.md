# CoolGram Messenger

CoolGram is a modern, multilingual (Persian, English, and Arabic) web messenger built with React, Vite, Express, Firebase (Auth & Firestore), and optional server-side Gemini audio transcription.

## Key Features

- **Real-time Messaging**: Direct messages, saved messages, group chats, public/private channels, replies, edits, deletes, pins, reactions, read receipts, typing indicators, and scheduled messages.
- **Media & Voice Messages**: Images, files, audio/music tracks, voice recording with waveform playback, playback speed control, and post-send voice-to-text transcription (authenticated server-side via Gemini with automatic language detection).
- **Privacy & Encryption**: Client-side shared-key AES-256-GCM encryption (v2) with strictly in-memory key storage, PBKDF2-SHA256 passcode lock with exponential lockout, and privacy controls. E2EE voice transcripts are never persisted to Firestore.
- **Stars & Collectible Gifts**: Stars balance ledger, P2P Stars transfers, channel boosts, giveaways, dice duels, collectible NFT gifts, and timed auctions.
- **Admin & Moderation**: Verified Firebase Custom Claims (`{ admin: true }`) + `admins/{uid}` role registry, user/channel verification, moderation controls, and global announcements.
- **PWA Support**: Installable Progressive Web App with offline shell caching and responsive desktop/mobile layouts.

> **Note on Firebase Storage**: CoolGram does **not** use Firebase Storage. Media attachments are stored chunked inside Firestore subcollections under the same security rules as their parent messages, stories, and profile music tracks.

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS 4, Motion, Lucide Icons, Lottie Web
- **Backend**: Node.js 22+, Express 4, `@google/genai`, `firebase-admin`
- **Database & Auth**: Firebase Authentication (Google Sign-In) and Cloud Firestore
- **Testing & Linting**: TypeScript (`tsc --noEmit`), ESLint with `@firebase/eslint-plugin-security-rules`, Node `assert` test suites via `tsx`, and Firebase Firestore Emulator tests (`@firebase/rules-unit-testing`)

## Prerequisites

- **Node.js** `22.x` (CI baseline; note that upstream `@firebase/*` v13 packages currently print `EBADENGINE` warnings asking for `>=24.12.0` on Node 22)
- **npm** `10+`
- **Java 21+** (required only for running the live Firebase Firestore Emulator security rules test suite)
- A **Firebase** project with Google Sign-In and Cloud Firestore enabled
- A **Gemini API Key** (required only for server-side voice message transcription on `POST /api/transcribe`)

## Local Development

1. Install dependencies cleanly:
   ```bash
   npm ci
   ```

2. Copy environment variables:
   ```bash
   cp .env.example .env
   ```
   Fill in `GEMINI_API_KEY` if you want to test voice message transcription locally.

3. Configure Firebase:
   Ensure `firebase-applet-config.json` contains your Firebase web configuration (`projectId`, `appId`, `apiKey`, `authDomain`, `firestoreDatabaseId`, etc.).

4. Start the development server (Express + Vite middleware):
   ```bash
   npm run dev
   ```
   The app serves on `http://localhost:3000`.

## Environment Variables

See `.env.example` for the full list. Never prefix server-only secrets with `VITE_`.

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | For voice transcription | Server-side Gemini API key used by `POST /api/transcribe`. |
| `APP_URL` | Optional | Public URL of the deployed app. |
| `PORT` | Optional | HTTP port (defaults to `3000`). |
| `TRUST_PROXY` | Optional | Express `trust proxy` value (`0`/`false` locally, `1` behind a single reverse proxy like Cloud Run, or explicit trusted proxy IP/CIDR list). Never set to wildcard `true`. |
| `RATE_LIMIT_REDIS_URL` | **Required in production** | Upstash/Redis REST **HTTPS** URL for atomic Sliding Window Log rate limiting (`EVAL`). |
| `RATE_LIMIT_REDIS_TOKEN` | **Required in production** | Bearer token matching `RATE_LIMIT_REDIS_URL`. |

> **Fail-Closed Production Rate Limiting**: When `NODE_ENV=production`, `POST /api/transcribe` **fails closed with HTTP `503` (`rate_limiter_unavailable`)** if Redis is unconfigured, not `https://`, unreachable, or returns an error. In non-production development, an explicit bounded `dev-memory` sliding window is used when Redis is omitted.

## Available Scripts

- `npm run dev` — Start Express + Vite dev server (`tsx server.ts`).
- `npm run build` — Build frontend production bundle into `dist/`.
- `npm start` — Run production server (`node server.ts`).
- `npm run lint` — Frontend TypeScript check (`tsc --noEmit`).
- `npm run test:unit` — Run crypto/passcode/E2EE tests and backend security/rate-limiter unit tests.
- `npm run test:rules` — Run live `@firebase/rules-unit-testing` assertions against the Firestore Emulator (requires `FIRESTORE_EMULATOR_HOST`).
- `npx eslint firestore.rules` — Lint Firestore security rules.

Run the Firestore Emulator test suite locally (requires Java 21+):
```bash
npx --yes firebase-tools emulators:exec --only firestore --project demo-coolgram "npm run test:rules"
```

## API Endpoints

- `GET /api/health` — Returns server readiness status (`authConfigured`, `transcriptionConfigured`, `rateLimiter`, `productionFailClosed`) without exposing secrets.
- `POST /api/transcribe` — Requires `Authorization: Bearer <Firebase ID Token>` (verified email). Validates JSON `Content-Type`, audio MIME allowlist, size limit (12 MB decoded), and binary audio magic bytes before calling `gemini-3.5-transcribe`. Enforces per-IP and per-user atomic Sliding Window Log rate limits.

## Security & Admin Migration

- See [`SECURITY.md`](SECURITY.md) for vulnerability reporting and security architecture details.
- See [`CONTRIBUTING.md`](CONTRIBUTING.md) for setup and PR verification requirements.
- See [`docs/MIGRATION_SERVER_ECONOMY.md`](docs/MIGRATION_SERVER_ECONOMY.md) for:
  - Assigning/revoking `{ admin: true }` Custom Claims via `scripts/manage-admin-claim.ts`
  - Removing the transitional bootstrap admin email fallback from `firestore.rules`
  - Enabling `verifyIdToken(token, true)` token revocation checks
  - Moving Dice Duel RNG and Stars economy mutations to server-side transactions

## Mobile Companion

The `mobile-expo/` directory contains a separate Expo / React Native companion project with its own dependencies (`mobile-expo/package.json`).

## License

No `LICENSE` file is included yet. The repository owner should select and add an explicit license file before public open-source distribution.

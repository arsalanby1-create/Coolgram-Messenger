# CoolGram Messenger

CoolGram is a modern, multilingual (Persian, English, and Arabic) web messenger built with React, Vite, Express, Firebase (Auth & Firestore), and optional server-side Gemini audio transcription.

## Key Features

- **Real-time Messaging**: Direct messages, saved messages, group chats, public/private channels, replies, edits, deletes, pins, reactions, read receipts, typing indicators, and scheduled messages.
- **Media & Voice Messages**: Images, files, audio/music tracks, voice recording with waveform playback, playback speed control, and post-send voice-to-text transcription (authenticated server-side via Gemini with automatic language detection).
- **Privacy & Encryption**: Client-side shared-key AES-256-GCM encryption (v2) with strictly in-memory key storage, PBKDF2-SHA256 passcode lock with exponential lockout, and privacy controls. E2EE voice transcripts are never persisted to Firestore.
- **Stars & Collectible Gifts**: Stars balance ledger, P2P Stars transfers, channel boosts, giveaways, dice duels, collectible NFT gifts, and timed auctions.
- **Admin & Moderation**: Role-based admin registry (`admins/{uid}`), user/channel verification, moderation controls, and global announcements.
- **PWA Support**: Installable Progressive Web App with offline shell caching and responsive desktop/mobile layouts.

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS 4, Motion, Lucide Icons, Lottie Web
- **Backend**: Node.js 22+, Express 4, `@google/genai`, `firebase-admin`
- **Database & Auth**: Firebase Authentication (Google Sign-In) and Cloud Firestore
- **Testing & Linting**: TypeScript (`tsc --noEmit`), ESLint with `@firebase/eslint-plugin-security-rules`, Node `assert` test suites via `tsx`

## Prerequisites

- **Node.js** `>= 22.14` (required for native TypeScript execution in `node server.ts`)
- A **Firebase** project with Google Sign-In and Cloud Firestore enabled
- A **Gemini API Key** (only required for server-side voice message transcription on `POST /api/transcribe`)

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
   *(or `bun install` if using Bun)*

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
| `RATE_LIMIT_REDIS_URL` | Optional | Upstash/Redis REST HTTPS URL for distributed rate limiting across multiple instances. |
| `RATE_LIMIT_REDIS_TOKEN` | Optional | Bearer token for `RATE_LIMIT_REDIS_URL`. |

## Available Scripts

- `npm run dev` — Start Express + Vite dev server (`tsx server.ts`).
- `npm run build` — Build frontend production bundle into `dist/`.
- `npm start` — Run production server (`node server.ts`).
- `npm run lint` — TypeScript check (`tsc --noEmit`).
- `npx eslint firestore.rules` — Lint Firestore security rules.
- `npx tsx tests/security.unit.test.ts` — Run crypto/passcode/E2EE unit tests.
- `npx tsx tests/server.security.test.ts` — Run backend auth, validation, rate limiter, and rules invariant tests.

## API Endpoints

- `GET /api/health` — Returns server readiness status without exposing secrets.
- `POST /api/transcribe` — Requires `Authorization: Bearer <Firebase ID Token>` (verified email). Validates JSON `Content-Type`, audio MIME allowlist, size limit (12 MB decoded), and binary audio magic bytes before calling `gemini-3.5-transcribe`. Enforces per-IP and per-user rate limits.

## Security & Deployment Considerations

- **API Authentication**: `POST /api/transcribe` verifies Firebase ID tokens via `firebase-admin/auth` (`verifyIdToken(token)`), which works with `projectId` only and does not require service-account IAM privileges.
- **Revocation Checks & Server-Side Game Logic**: Checking revoked ID tokens (`verifyIdToken(token, true)`), moving Dice Duel RNG/payout settlement fully server-side, and replacing the bootstrap admin email in `firestore.rules` with Firebase Custom Claims require a **user-owned Google Cloud / Firebase project** with Cloud Functions or IAM roles (`roles/firebaseauth.viewer`, `roles/datastore.user`).
- **Distributed Rate Limiting**: Without `RATE_LIMIT_REDIS_URL` and `RATE_LIMIT_REDIS_TOKEN`, rate limiting uses a bounded in-memory sliding window per server process. Configure Redis/Upstash for multi-instance production deployments.
- **Firestore Rules**: Privileged profile fields (`isVerified`, `isBanned`, `isPremiumDemo`, `starsBalance`) are restricted by `firestore.rules`. Always review and re-deploy rules after any schema change, and verify them against the Firebase Local Emulator Suite before broad public launch.
- **Secrets Management**: Keep `GEMINI_API_KEY` and `RATE_LIMIT_REDIS_TOKEN` strictly in your hosting platform's secret manager (never commit `.env` files). Note that Firebase web config (`firebase-applet-config.json`) contains public browser identifiers; protect data access with Firestore Security Rules and Auth.

## Mobile Companion

The `mobile-expo/` directory contains a separate Expo / React Native companion project with its own dependencies (`mobile-expo/package.json`).

## License

No license file is included yet. Add a `LICENSE` file after deciding on the appropriate license and copyright holder terms for this repository.

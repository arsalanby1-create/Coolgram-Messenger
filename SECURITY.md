# Security Policy

## Supported Versions

Security fixes are applied to the latest commit on the default branch (`main`).

| Version | Supported |
| --- | --- |
| `v2.6.x` | Yes |
| `< v2.6.0` | No (please upgrade) |

## Reporting a Vulnerability

If you discover a security vulnerability in CoolGram Messenger:

1. **Do not open a public GitHub issue** with exploit details, leaked credentials, or affected user IDs.
2. Report it privately using GitHub Security Advisories (**Security → Advisories → Report a vulnerability**) on the repository, or contact the repository maintainer directly.
3. Include:
   - Affected component (`firestore.rules`, `server.ts`, `server/security.ts`, frontend, etc.)
   - Steps to reproduce or a minimal proof of concept
   - Expected vs. actual behavior and potential impact

We aim to acknowledge reports promptly and release fixes once verified.

## Security Architecture Summary

- **Authentication**: Firebase Authentication (Google Sign-In). Protected backend endpoints (`POST /api/transcribe`) verify Firebase ID tokens server-side with `firebase-admin/auth` and require `email_verified === true`.
- **Authorization & RBAC**:
  - Client-side data access is governed by `firestore.rules` (default deny safety net).
  - Admin privileges accept verified Firebase Custom Claims (`request.auth.token.admin == true`), entries in `admins/{uid}`, and a transitional bootstrap email fallback that should be removed once Custom Claims are provisioned on a user-owned Firebase project.
  - See `scripts/manage-admin-claim.ts` and `docs/MIGRATION_SERVER_ECONOMY.md`.
- **Rate Limiting**: `server/security.ts` implements an atomic Sliding Window Log Lua script over Redis/Upstash REST (`EVAL`). In production (`NODE_ENV=production`), requests fail closed with HTTP `503` if Redis is unconfigured or unreachable. Non-production development uses an explicit bounded `dev-memory` fallback.
- **Privacy & Client Encryption**:
  - Sensitive account metadata (`email`, `passcodeEnabled`) is isolated under `/users/{uid}/private/info` (owner/admin only).
  - Optional shared-key AES-256-GCM (v2) chat encryption stores passphrases strictly in memory and never persists E2EE voice transcripts to Firestore.
- **Secrets**: Never commit `.env` files, service account credentials, `GEMINI_API_KEY`, or `RATE_LIMIT_REDIS_TOKEN`. Never prefix server-only secrets with `VITE_`.

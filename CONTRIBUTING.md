# Contributing to CoolGram Messenger

Thank you for contributing to CoolGram Messenger!

## Prerequisites

- **Node.js** `22.x` (note: some upstream `@firebase/*` v13 packages emit `EBADENGINE` warnings on Node 22 requesting `>=24.12.0`; Node 22 is the tested CI baseline in this repo)
- **npm** `10+`
- **Java 21+** (only required to run the live Firebase Firestore Emulator security test suite locally)

## Local Setup

1. Install dependencies cleanly:
   ```bash
   npm ci
   ```
   Do **not** add `--force` or `--legacy-peer-deps` to work around dependency conflicts; resolve peer dependencies directly in `package.json` and update `package-lock.json`.

2. Copy environment template:
   ```bash
   cp .env.example .env
   ```

3. Start the development server:
   ```bash
   npm run dev
   ```

## Required Checks Before Opening a PR

Run the same checks enforced by `.github/workflows/ci.yml`:

```bash
npm run lint
npx tsc --ignoreConfig --noEmit --target ES2022 --module ESNext --moduleResolution bundler --allowImportingTsExtensions --skipLibCheck --types node server.ts server/security.ts scripts/manage-admin-claim.ts
npx eslint firestore.rules
npm run test:unit
npm run build
```

If you modify `firestore.rules` or security-sensitive data flows, also run the real Firestore Emulator tests:

```bash
npx --yes firebase-tools emulators:exec --only firestore --project demo-coolgram "npm run test:rules"
```

## Security & Code Guidelines

- Never commit `.env` files, API keys, service account JSON files, or personal tokens.
- Keep `firestore.rules` least-privilege and update `firestore.rules.test.ts` whenever adding collections, fields, or authorization branches.
- Bump the semver string in `src/lib/version.ts` (for example `v2.6.0` → `v2.6.1`) for release updates; do not append timestamps.
- Keep pull requests focused, preserve existing UI design and multilingual support (Persian, English, Arabic), and include clear test notes describing which checks actually ran.

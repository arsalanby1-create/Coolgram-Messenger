# Migration Guide: Custom Claims RBAC, Revocation Checks & Server-Side Economy

## Why This Migration Is Separated

On hosted Starter Tier Firebase deployments without confirmed owner IAM roles, the server-side `firebase-admin` SDK can perform local JWT verification (`verifyIdToken(token)` with `projectId` only), **but** privileged Admin SDK calls fail with `7 PERMISSION_DENIED` / HTTP `403`:

- `admin.auth().setCustomUserClaims()`
- `admin.auth().revokeRefreshTokens()`
- `admin.auth().verifyIdToken(token, true)` (revocation check)
- Admin SDK Firestore reads/writes (needed for server-authoritative Stars & Dice Duel settlement)

Because of this, CoolGram currently keeps client-verified Firestore rules active alongside a transitional bootstrap email check so existing administrators are never locked out.

---

## Step 1: Upgrade to a User-Owned Firebase / GCP Project

1. Ensure you own the Firebase project and enable Blaze/Cloud Functions or Cloud Run service account IAM.
2. Assign minimal IAM roles to the runtime/operator identity:
   - `roles/firebaseauth.viewer` — required on the web server for `verifyIdToken(token, true)`.
   - `roles/firebaseauth.admin` — required **only** by the trusted operator running `scripts/manage-admin-claim.ts` (never assign to the public web server).
   - `roles/datastore.user` — required by Cloud Functions / trusted economy backend for atomic server-side transactions.

---

## Step 2: Provision `{ admin: true }` Custom Claims & Remove Bootstrap Email

1. Grant the claim to the primary owner account from a trusted workstation with Application Default Credentials:
   ```bash
   PROJECT_ID=your-project-id npx tsx scripts/manage-admin-claim.ts grant <OWNER_UID> --confirm
   ```
2. Verify the claim is set:
   ```bash
   PROJECT_ID=your-project-id npx tsx scripts/manage-admin-claim.ts inspect <OWNER_UID>
   ```
3. Have the owner sign out and sign back in so the refreshed ID token includes `admin: true`.
4. Confirm admin features work in production and via `npm run test:rules`.
5. **Only after confirming Step 4**, remove `isBootstrappedAdmin()` from `firestore.rules` (leaving verified Custom Claims `request.auth.token.admin == true` and `admins/{uid}`), update `tests/server.security.test.ts`, and redeploy rules.

To revoke an admin later:
```bash
PROJECT_ID=your-project-id npx tsx scripts/manage-admin-claim.ts revoke <UID> --confirm
```
The script automatically calls `revokeRefreshTokens(uid)`.

---

## Step 3: Enable Server-Side ID Token Revocation Checks

Once the server runtime has `roles/firebaseauth.viewer`:

1. Update `verifyAuthenticatedUser` in `server.ts` from:
   ```ts
   const decoded = await adminAuth.verifyIdToken(token);
   ```
   to:
   ```ts
   const decoded = await adminAuth.verifyIdToken(token, true);
   ```
2. Handle `auth/id-token-revoked` with HTTP `401` and code `auth_revoked` so the frontend immediately clears local session caches and signs out.

---

## Step 4: Move Stars Economy & Dice Duel Settlement Server-Side

Currently, `firestore.rules` enforces atomic balance conservation, deterministic Dice Duel winner math, and write-once claim records, **but** client-initiated randomness (`Math.random` / `crypto.getRandomValues`) cannot be trusted against a determined attacker choosing favorable rolls or aborting unfavorable ones.

Recommended target endpoints (Cloud Functions v2 or authenticated Express routes with `roles/datastore.user`):

| Endpoint | Responsibility |
| --- | --- |
| `POST /api/economy/duels` | Debit creator stake in a Firestore transaction and generate `creatorRoll` server-side using `node:crypto.randomInt`. |
| `POST /api/economy/duels/:id/accept` | Debit challenger stake, generate `challengerRoll` server-side, compute `winnerId`, and credit payout atomically (no client claim step). |
| `POST /api/economy/giveaways/:id/draw` | Select winners server-side with `crypto.randomInt` and disburse escrow prizes in a transaction. |
| `POST /api/economy/stars/transfer` | Perform P2P Stars transfers, paid post unlocks, NFT mints/upgrades, and auction settlements solely on the server. |

Once those routes are deployed and the frontend calls them:

1. Remove all direct client write branches for `starsBalance`, `diceDuels`, `giveaways` winner selection, `nftGifts` mint/transfer, `nftAuctions` settlement, and `starTransactions` creation from `firestore.rules`.
2. Set those collections to read-only for clients (`allow write: if false;`), keeping Admin SDK as the sole writer.
3. Add Emulator tests verifying that direct client writes to economy balances and duel outcomes fail with `PERMISSION_DENIED`.

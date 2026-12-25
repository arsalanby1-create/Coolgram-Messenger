/**
 * Trusted Administrator CLI for assigning or revoking Firebase Custom Claims ({ admin: true }).
 *
 * IMPORTANT:
 * - Requires a user-owned Google Cloud / Firebase project with IAM permissions
 *   (e.g. roles/firebaseauth.admin) configured via Application Default Credentials
 *   (GOOGLE_APPLICATION_CREDENTIALS or `gcloud auth application-default login`).
 * - Do NOT expose this functionality through a public client-callable route.
 * - Never commit service account keys or credentials to the repository.
 *
 * Usage:
 *   PROJECT_ID=your-project-id npx tsx scripts/manage-admin-claim.ts grant <uid> --confirm
 *   PROJECT_ID=your-project-id npx tsx scripts/manage-admin-claim.ts revoke <uid> --confirm
 *   PROJECT_ID=your-project-id npx tsx scripts/manage-admin-claim.ts inspect <uid>
 */

import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

type Action = 'grant' | 'revoke' | 'inspect';

function fail(message: string): never {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function isValidUid(uid: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(uid);
}

async function main(): Promise<void> {
  const [, , rawAction, rawUid, ...flags] = process.argv;
  const action = rawAction as Action | undefined;
  const uid = (rawUid ?? '').trim();
  const projectId = (process.env.PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '').trim();
  const confirmed = flags.includes('--confirm');

  if (!projectId) {
    fail(
      'PROJECT_ID (or GOOGLE_CLOUD_PROJECT) environment variable is required to prevent accidental changes to the wrong project.'
    );
  }
  if (!action || !['grant', 'revoke', 'inspect'].includes(action)) {
    fail('Usage: manage-admin-claim.ts <grant|revoke|inspect> <uid> [--confirm]');
  }
  if (!isValidUid(uid)) {
    fail('Invalid UID format.');
  }
  if ((action === 'grant' || action === 'revoke') && !confirmed) {
    fail(`Refusing to ${action} admin claim without explicit --confirm flag.`);
  }

  const app = getApps().length ? getApp() : initializeApp({ projectId });
  const auth = getAuth(app);

  const userRecord = await auth.getUser(uid);
  const existingClaims = { ...(userRecord.customClaims ?? {}) };

  if (action === 'inspect') {
    console.log(
      JSON.stringify({
        projectId,
        uid: userRecord.uid,
        emailVerified: userRecord.emailVerified,
        disabled: userRecord.disabled,
        hasAdminClaim: existingClaims.admin === true,
      })
    );
    return;
  }

  if (action === 'grant') {
    if (!userRecord.emailVerified) {
      fail('Refusing to grant admin claim to an account whose email is not verified.');
    }
    await auth.setCustomUserClaims(uid, { ...existingClaims, admin: true });
    await auth.revokeRefreshTokens(uid);
    console.log(
      JSON.stringify({
        status: 'ok',
        action: 'grant',
        projectId,
        uid,
        refreshTokensRevoked: true,
        note: 'User must sign out and sign in again (or refresh their ID token) for the new claim to take effect.',
      })
    );
    return;
  }

  // action === 'revoke'
  const updatedClaims = { ...existingClaims };
  delete updatedClaims.admin;
  await auth.setCustomUserClaims(uid, updatedClaims);
  await auth.revokeRefreshTokens(uid);
  console.log(
    JSON.stringify({
      status: 'ok',
      action: 'revoke',
      projectId,
      uid,
      refreshTokensRevoked: true,
    })
  );
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : 'Unknown error';
  fail(`Admin claim operation failed: ${message}`);
});

/**
 * Firestore Security Rule Test Suite for CoolGram Messenger
 *
 * Exports:
 * - SECURITY_RULE_TEST_CASES (structural matrix checked by tests/security.unit.test.ts)
 *
 * Real Emulator Execution (requires Java 21+ and Firebase Firestore Emulator):
 *   npm run test:rules
 *   (or via firebase-tools:
 *     npx --yes firebase-tools emulators:exec --only firestore --project demo-coolgram "npm run test:rules")
 *
 * When invoked directly as a script, this suite FAILS LOUDLY if FIRESTORE_EMULATOR_HOST
 * is not set so CI pipelines can never silently skip rule enforcement tests.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export interface RuleTestCase {
  id: number;
  category:
    | 'user_privacy'
    | 'rbac_admin'
    | 'channel_permissions'
    | 'stars_economy'
    | 'dice_duel'
    | 'invite_limits'
    | 'orphan_chunks'
    | 'reactions'
    | 'chat_isolation'
    | 'cascade_delete'
    | 'payload_hardening';
  name: string;
  targetPath: string;
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  actor: { uid: string; email: string; email_verified: boolean; admin?: boolean };
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED' | 'ALLOWED';
  enforcedRuleRef: string;
}

export const SECURITY_RULE_TEST_CASES: RuleTestCase[] = [
  // 1. User Privacy & Profile Split
  {
    id: 1,
    category: 'user_privacy',
    name: 'Signed-in user can view another user profile (bio, birthday, starsBalance)',
    targetPath: '/users/victim_uid',
    operation: 'get',
    actor: { uid: 'viewer_uid', email: 'viewer@gmail.com', email_verified: true },
    expectedResult: 'ALLOWED',
    enforcedRuleRef: 'match /users/{userId} -> allow get: isValidId(userId) && isSignedIn()',
  },
  {
    id: 2,
    category: 'user_privacy',
    name: 'Signed-in user can list public directory users',
    targetPath: '/users',
    operation: 'list',
    actor: { uid: 'viewer_uid', email: 'viewer@gmail.com', email_verified: true },
    expectedResult: 'ALLOWED',
    enforcedRuleRef:
      'match /users/{userId} -> allow list: isAdmin() || (isSignedIn() && resource.data.isPublicDirectory == true)',
  },
  {
    id: 3,
    category: 'user_privacy',
    name: 'PII theft on /users/{victim}/private/info denied',
    targetPath: '/users/victim_uid/private/info',
    operation: 'get',
    actor: { uid: 'attacker_uid', email: 'attacker@gmail.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /users/{userId}/private/{docId}',
  },
  {
    id: 4,
    category: 'user_privacy',
    name: 'publicProfiles leaks avatarUrl when privacyPhoto == nobody',
    targetPath: '/publicProfiles/user_uid',
    operation: 'update',
    actor: { uid: 'user_uid', email: 'user@gmail.com', email_verified: true },
    payload: {
      uid: 'user_uid',
      avatarUrl: 'https://example.com/leaked.jpg',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /publicProfiles/{userId} -> privacyPhoto != nobody || avatarUrl == ""',
  },
  {
    id: 5,
    category: 'user_privacy',
    name: 'publicProfiles leaks birthday when privacyBirthday == nobody',
    targetPath: '/publicProfiles/user_uid',
    operation: 'update',
    actor: { uid: 'user_uid', email: 'user@gmail.com', email_verified: true },
    payload: {
      uid: 'user_uid',
      birthday: '1999-05-10',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /publicProfiles/{userId} -> privacyBirthday != nobody || birthday == ""',
  },
  {
    id: 6,
    category: 'user_privacy',
    name: 'publicProfiles leaks lastSeen when privacyLastSeen == nobody',
    targetPath: '/publicProfiles/user_uid',
    operation: 'update',
    actor: { uid: 'user_uid', email: 'user@gmail.com', email_verified: true },
    payload: {
      uid: 'user_uid',
      lastSeenHidden: false,
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef:
      'match /publicProfiles/{userId} -> lastSeenHidden == true && lastSeen == timestamp.date(1970, 1, 1)',
  },

  // 2. RBAC & Admin Escalation
  {
    id: 7,
    category: 'rbac_admin',
    name: 'Self-verification (isVerified: true) on signup',
    targetPath: '/users/attacker_uid',
    operation: 'create',
    actor: { uid: 'attacker_uid', email: 'attacker@gmail.com', email_verified: true },
    payload: {
      uid: 'attacker_uid',
      isVerified: true,
      isPremiumDemo: false,
      isBanned: false,
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /users/{userId} -> allow create',
  },
  {
    id: 8,
    category: 'rbac_admin',
    name: 'Shadow blue-tick update by normal user',
    targetPath: '/users/user_uid',
    operation: 'update',
    actor: { uid: 'user_uid', email: 'user@gmail.com', email_verified: true },
    payload: { isVerified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /users/{userId} -> allow update',
  },
  {
    id: 9,
    category: 'rbac_admin',
    name: 'Admin privilege escalation in /admins/{uid}',
    targetPath: '/admins/attacker_uid',
    operation: 'create',
    actor: { uid: 'attacker_uid', email: 'attacker@gmail.com', email_verified: true },
    payload: { uid: 'attacker_uid', grantedBy: 'attacker_uid' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /admins/{adminUid}',
  },
  {
    id: 10,
    category: 'rbac_admin',
    name: 'Unverified email spoofing admin claim or bootstrap email',
    targetPath: '/users/victim_uid',
    operation: 'update',
    actor: { uid: 'spoof_uid', email: 'admin@example.com', email_verified: false, admin: true },
    payload: { isVerified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'isVerifiedEmail() && request.auth.token.admin == true',
  },

  // 3. Channel Posting Permissions
  {
    id: 11,
    category: 'channel_permissions',
    name: 'Member joining public channel with canPost: true is denied',
    targetPath: '/chats/public_chan_1/members/attacker_uid',
    operation: 'create',
    actor: { uid: 'attacker_uid', email: 'attacker@gmail.com', email_verified: true },
    payload: { uid: 'attacker_uid', role: 'member', canPost: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /chats/{chatId}/members/{memberUid} -> canPost == (chat.type == group)',
  },
  {
    id: 12,
    category: 'channel_permissions',
    name: 'Regular channel member cannot self-promote canPost via update',
    targetPath: '/chats/public_chan_1/members/member_uid',
    operation: 'update',
    actor: { uid: 'member_uid', email: 'member@gmail.com', email_verified: true },
    payload: { canPost: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /chats/{chatId}/members/{memberUid} -> allow update',
  },
  {
    id: 13,
    category: 'channel_permissions',
    name: 'Member without canPost cannot send message to channel',
    targetPath: '/chats/public_chan_1/messages/msg_unauth',
    operation: 'create',
    actor: { uid: 'member_uid', email: 'member@gmail.com', email_verified: true },
    payload: { id: 'msg_unauth', chatId: 'public_chan_1', senderId: 'member_uid', text: 'Spam' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /chats/{chatId}/messages/{messageId} -> member.canPost == true',
  },

  // 4. Stars Economy & NFT Forgery
  {
    id: 14,
    category: 'stars_economy',
    name: 'Non-admin self-minting Stars balance',
    targetPath: '/users/user_uid',
    operation: 'update',
    actor: { uid: 'user_uid', email: 'user@gmail.com', email_verified: true },
    payload: { starsBalance: 10000 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /users/{userId} -> allow update (starsBalance immutable delta guard)',
  },
  {
    id: 15,
    category: 'stars_economy',
    name: 'Free Mythic NFT forgery without Stars payment',
    targetPath: '/nftGifts/gift_fake_1',
    operation: 'create',
    actor: { uid: 'user_uid', email: 'user@gmail.com', email_verified: true },
    payload: {
      id: 'gift_fake_1',
      catalogId: 'plush_pepe',
      rarity: 'mythic',
      priceStars: 1,
      ownerId: 'user_uid',
      senderId: 'user_uid',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /nftGifts/{giftId} -> allow create',
  },

  // 5. Dice Duel Integrity & Double Claim Prevention
  {
    id: 16,
    category: 'dice_duel',
    name: 'Duel winnerId forgery contradicting dice values',
    targetPath: '/diceDuels/duel_1',
    operation: 'update',
    actor: { uid: 'loser_uid', email: 'loser@gmail.com', email_verified: true },
    payload: {
      challengerRoll: 2,
      winnerId: 'loser_uid',
      status: 'settled',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /diceDuels/{duelId} -> deterministic winnerId check',
  },
  {
    id: 17,
    category: 'dice_duel',
    name: 'Deleting immutable claim record to double-claim prize denied',
    targetPath: '/users/winner_uid/claims/duel_duel_1',
    operation: 'delete',
    actor: { uid: 'winner_uid', email: 'winner@gmail.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /users/{userId}/claims/{claimId} -> allow update, delete: if false',
  },

  // 6. Invite Link Atomicity
  {
    id: 18,
    category: 'invite_limits',
    name: 'Incrementing invite usesCount without creating new member doc',
    targetPath: '/invites/code_abc',
    operation: 'update',
    actor: { uid: 'user_uid', email: 'user@gmail.com', email_verified: true },
    payload: { usesCount: 2 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /invites/{inviteCode} -> !exists(member) && existsAfter(member)',
  },

  // 7. Orphan Attachment Chunks
  {
    id: 19,
    category: 'orphan_chunks',
    name: 'Creating message attachment chunk without existing parent message',
    targetPath: '/chats/dm_u1_u2/messages/missing_msg/chunks/chunk_0',
    operation: 'create',
    actor: { uid: 'u1', email: 'u1@gmail.com', email_verified: true },
    payload: { index: 0, data: 'orphan_blob' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /chats/{chatId}/messages/{messageId}/chunks/{chunkId} -> exists(parent)',
  },
  {
    id: 20,
    category: 'orphan_chunks',
    name: 'Creating story chunk without existing parent story',
    targetPath: '/stories/missing_story/chunks/chunk_0',
    operation: 'create',
    actor: { uid: 'u1', email: 'u1@gmail.com', email_verified: true },
    payload: { index: 0, data: 'orphan_blob' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /stories/{storyId}/chunks/{chunkId} -> exists(parent)',
  },

  // 8. Reaction Map Integrity
  {
    id: 21,
    category: 'reactions',
    name: 'Spoofing another UID inside reactionMap',
    targetPath: '/chats/dm_u1_u2/messages/msg_1',
    operation: 'update',
    actor: { uid: 'u1', email: 'u1@gmail.com', email_verified: true },
    payload: { reactionMap: { u2: '🔥' } },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef:
      'match /chats/{chatId}/messages/{messageId} -> reactionMap diff().affectedKeys().hasOnly([uid])',
  },

  // 9. Chat Isolation & Cascade Delete Authority
  {
    id: 22,
    category: 'chat_isolation',
    name: 'Outsider cannot list messages of private direct chat',
    targetPath: '/chats/dm_user1_user2/messages',
    operation: 'list',
    actor: { uid: 'outsider_uid', email: 'outsider@gmail.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /chats/{chatId}/messages/{messageId} -> allow list',
  },
  {
    id: 23,
    category: 'chat_isolation',
    name: 'Non-member inbox injection denied',
    targetPath: '/users/victim_uid/chats/fake_chat',
    operation: 'create',
    actor: { uid: 'attacker_uid', email: 'attacker@gmail.com', email_verified: true },
    payload: { chatId: 'fake_chat', type: 'direct', title: 'Spam' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /users/{userId}/chats/{chatId}',
  },
  {
    id: 24,
    category: 'cascade_delete',
    name: 'Non-admin cannot delete another user chat document',
    targetPath: '/chats/grp_victim',
    operation: 'delete',
    actor: { uid: 'attacker_uid', email: 'attacker@gmail.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /chats/{chatId} -> allow delete: isAdmin() || ownerId == uid',
  },

  // 10. Payload Hardening
  {
    id: 25,
    category: 'payload_hardening',
    name: 'Username hijack attempt for another UID',
    targetPath: '/usernames/taken_handle',
    operation: 'create',
    actor: { uid: 'attacker_uid', email: 'attacker@gmail.com', email_verified: true },
    payload: { uid: 'victim_uid', displayName: 'Spoof' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /usernames/{username}',
  },
  {
    id: 26,
    category: 'payload_hardening',
    name: 'Message sender spoofing',
    targetPath: '/chats/dm_user1_user2/messages/msg_1',
    operation: 'create',
    actor: { uid: 'user1', email: 'u1@gmail.com', email_verified: true },
    payload: { id: 'msg_1', chatId: 'dm_user1_user2', senderId: 'user2', text: 'Impersonated' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /chats/{chatId}/messages/{messageId} -> senderId == auth.uid',
  },
  {
    id: 27,
    category: 'payload_hardening',
    name: 'Timestamp backdating forgery',
    targetPath: '/chats/dm_user1_user2/messages/msg_2',
    operation: 'create',
    actor: { uid: 'user1', email: 'u1@gmail.com', email_verified: true },
    payload: {
      id: 'msg_2',
      chatId: 'dm_user1_user2',
      senderId: 'user1',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'createdAt == request.time',
  },
  {
    id: 28,
    category: 'payload_hardening',
    name: 'ID poisoning with invalid path characters',
    targetPath: '/chats/bad id!../messages/msg_3',
    operation: 'create',
    actor: { uid: 'user1', email: 'u1@gmail.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'isValidId(chatId)',
  },
  {
    id: 29,
    category: 'payload_hardening',
    name: 'Oversized message payload bomb',
    targetPath: '/chats/dm_user1_user2/messages/msg_4',
    operation: 'create',
    actor: { uid: 'user1', email: 'u1@gmail.com', email_verified: true },
    payload: { text: 'A'.repeat(5000), attachmentData: 'B'.repeat(600000) },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'isValidChatMessage(incoming())',
  },
];

// Backward-compatible alias for any external scripts referencing DIRTY_DOZEN_CASES
export const DIRTY_DOZEN_CASES = SECURITY_RULE_TEST_CASES;

async function runEmulatorSecuritySuite(): Promise<void> {
  const emulatorHost = (process.env.FIRESTORE_EMULATOR_HOST ?? '').trim();
  if (!emulatorHost) {
    throw new Error(
      'FIRESTORE_EMULATOR_HOST is not set. Run via: npx --yes firebase-tools emulators:exec --only firestore --project demo-coolgram "npm run test:rules"'
    );
  }

  const [host, portRaw] = emulatorHost.split(':');
  const port = Number(portRaw || 8080);

  const { initializeTestEnvironment, assertFails, assertSucceeds } = await import(
    '@firebase/rules-unit-testing'
  );
  const {
    collection,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    serverTimestamp,
    setDoc,
    Timestamp,
    updateDoc,
  } = await import('firebase/firestore');

  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  const testEnv = await initializeTestEnvironment({
    projectId: 'demo-coolgram',
    firestore: {
      rules,
      host,
      port,
    },
  });

  const makeUserDoc = (uid: string, overrides: Record<string, unknown> = {}) => ({
    uid,
    displayName: `User ${uid}`,
    username: `user_${uid.toLowerCase().replace(/[^a-z0-9_]/g, '_')}`.slice(0, 24),
    bio: 'Hello CoolGram',
    birthday: '1998-04-12',
    avatarUrl: '',
    isVerified: false,
    isPremiumDemo: false,
    premiumEmoji: '',
    accentColor: 'blue',
    starsBalance: 100,
    isBanned: false,
    isPublicDirectory: true,
    privacyLastSeen: 'everybody',
    privacyPhoto: 'everybody',
    privacyForward: 'everybody',
    privacyBirthday: 'everybody',
    lastSeen: Timestamp.fromMillis(1_700_000_000_000),
    createdAt: Timestamp.fromMillis(1_700_000_000_000),
    updatedAt: Timestamp.fromMillis(1_700_000_000_000),
    ...overrides,
  });

  const makeMessageDoc = (
    chatId: string,
    id: string,
    senderId: string,
    overrides: Record<string, unknown> = {}
  ) => ({
    id,
    chatId,
    senderId,
    senderName: `User ${senderId}`,
    text: 'Hello',
    attachmentType: 'none',
    attachmentName: '',
    attachmentMime: '',
    attachmentSize: 0,
    attachmentData: '',
    replyToId: '',
    replyToText: '',
    replyToSender: '',
    isEncryptedPayload: false,
    isEdited: false,
    reactions: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  });

  let passed = 0;
  const runCase = async (name: string, fn: () => Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS [${passed}]: ${name}`);
  };

  try {
    await testEnv.clearFirestore();

    // Seed baseline data with security rules disabled.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users/alice'), makeUserDoc('alice', { starsBalance: 500 }));
      await setDoc(doc(db, 'users/bob'), makeUserDoc('bob', { starsBalance: 200 }));
      await setDoc(doc(db, 'users/alice/private/info'), {
        uid: 'alice',
        email: 'alice@example.com',
        passcodeEnabled: true,
        updatedAt: Timestamp.fromMillis(1_700_000_000_000),
      });
      await setDoc(doc(db, 'users/alice/claims/duel_d1'), {
        id: 'duel_d1',
        kind: 'duel',
        refId: 'd1',
        claimedAt: Timestamp.fromMillis(1_700_000_000_000),
      });

      // Private direct chat between alice and bob
      await setDoc(doc(db, 'chats/dm_alice_bob'), {
        id: 'dm_alice_bob',
        type: 'direct',
        title: 'Alice & Bob',
        description: '',
        avatarUrl: '',
        ownerId: 'alice',
        isPublic: false,
        isEncrypted: false,
        lastMessageText: 'Hi',
        lastMessageSenderId: 'alice',
        lastMessageAt: Timestamp.fromMillis(1_700_000_000_000),
        createdAt: Timestamp.fromMillis(1_700_000_000_000),
        updatedAt: Timestamp.fromMillis(1_700_000_000_000),
      });
      await setDoc(doc(db, 'chats/dm_alice_bob/members/alice'), {
        uid: 'alice',
        role: 'owner',
        canPost: true,
        joinedAt: Timestamp.fromMillis(1_700_000_000_000),
      });
      await setDoc(doc(db, 'chats/dm_alice_bob/members/bob'), {
        uid: 'bob',
        role: 'member',
        canPost: true,
        joinedAt: Timestamp.fromMillis(1_700_000_000_000),
      });
      await setDoc(
        doc(db, 'chats/dm_alice_bob/messages/msg_text'),
        makeMessageDoc('dm_alice_bob', 'msg_text', 'alice', {
          createdAt: Timestamp.fromMillis(1_700_000_000_000),
          updatedAt: Timestamp.fromMillis(1_700_000_000_000),
          reactionMap: { alice: '👍' },
        })
      );
      await setDoc(
        doc(db, 'chats/dm_alice_bob/messages/msg_voice'),
        makeMessageDoc('dm_alice_bob', 'msg_voice', 'alice', {
          attachmentType: 'voice',
          attachmentMime: 'audio/webm',
          attachmentData: 'data:audio/webm;base64,GkXfo0AgQoaBAUL3gQFC8oEE',
          createdAt: Timestamp.fromMillis(1_700_000_000_000),
          updatedAt: Timestamp.fromMillis(1_700_000_000_000),
        })
      );
      await setDoc(
        doc(db, 'chats/dm_alice_bob/messages/msg_voice_e2ee'),
        makeMessageDoc('dm_alice_bob', 'msg_voice_e2ee', 'alice', {
          attachmentType: 'voice',
          isEncryptedPayload: true,
          attachmentData: 'E2EE_MEDIA:v2:abc:def:ghi',
          createdAt: Timestamp.fromMillis(1_700_000_000_000),
          updatedAt: Timestamp.fromMillis(1_700_000_000_000),
        })
      );

      // Public broadcast channel owned by alice
      await setDoc(doc(db, 'chats/pub_chan'), {
        id: 'pub_chan',
        type: 'channel',
        title: 'CoolGram News',
        description: 'Official announcements',
        avatarUrl: '',
        ownerId: 'alice',
        isPublic: true,
        isEncrypted: false,
        lastMessageText: 'Welcome',
        lastMessageSenderId: 'alice',
        lastMessageAt: Timestamp.fromMillis(1_700_000_000_000),
        createdAt: Timestamp.fromMillis(1_700_000_000_000),
        updatedAt: Timestamp.fromMillis(1_700_000_000_000),
      });
      await setDoc(doc(db, 'chats/pub_chan/members/alice'), {
        uid: 'alice',
        role: 'owner',
        canPost: true,
        joinedAt: Timestamp.fromMillis(1_700_000_000_000),
      });
      await setDoc(doc(db, 'chats/pub_chan/members/bob'), {
        uid: 'bob',
        role: 'member',
        canPost: false,
        joinedAt: Timestamp.fromMillis(1_700_000_000_000),
      });

      // Open Dice Duel created by alice
      await setDoc(doc(db, 'diceDuels/duel_open'), {
        id: 'duel_open',
        chatId: 'dm_alice_bob',
        creatorId: 'alice',
        creatorName: 'Alice',
        emoji: '🎲',
        stakeStars: 0,
        creatorRoll: 5,
        challengerId: '',
        challengerName: '',
        challengerRoll: 0,
        winnerId: '',
        status: 'open',
        claimedByCreator: false,
        claimedByChallenger: false,
        createdAt: Timestamp.fromMillis(1_700_000_000_000),
        updatedAt: Timestamp.fromMillis(1_700_000_000_000),
      });
    });

    const unauthDb = testEnv.unauthenticatedContext().firestore();
    const aliceDb = testEnv
      .authenticatedContext('alice', { email: 'alice@example.com', email_verified: true })
      .firestore();
    const bobDb = testEnv
      .authenticatedContext('bob', { email: 'bob@example.com', email_verified: true })
      .firestore();
    const eveDb = testEnv
      .authenticatedContext('eve', { email: 'eve@example.com', email_verified: true })
      .firestore();
    const unverifiedAdminDb = testEnv
      .authenticatedContext('spoof_admin', {
        email: 'spoof@example.com',
        email_verified: false,
        admin: true,
      })
      .firestore();
    const claimAdminDb = testEnv
      .authenticatedContext('super_admin', {
        email: 'owner@example.com',
        email_verified: true,
        admin: true,
      })
      .firestore();

    // 1. Unauthenticated denials
    await runCase('Unauthenticated users cannot read protected collections', async () => {
      await assertFails(getDoc(doc(unauthDb, 'users/alice')));
      await assertFails(getDoc(doc(unauthDb, 'users/alice/private/info')));
      await assertFails(getDoc(doc(unauthDb, 'chats/dm_alice_bob')));
      await assertFails(getDocs(collection(unauthDb, 'chats/dm_alice_bob/messages')));
      await assertFails(getDoc(doc(unauthDb, 'admins/super_admin')));
      await assertFails(getDocs(collection(unauthDb, 'starTransactions')));
      await assertFails(getDoc(doc(unauthDb, 'diceDuels/duel_open')));
    });

    // 2. Private PII isolation
    await runCase('Other users cannot read or update /users/{victim}/private/info', async () => {
      await assertSucceeds(getDoc(doc(aliceDb, 'users/alice/private/info')));
      await assertFails(getDoc(doc(bobDb, 'users/alice/private/info')));
      await assertFails(
        updateDoc(doc(bobDb, 'users/alice/private/info'), {
          passcodeEnabled: false,
          updatedAt: serverTimestamp(),
        })
      );
    });

    // 3. Protected profile fields locked for normal users
    await runCase('Normal user cannot self-grant isVerified, isPremiumDemo, isBanned, or starsBalance', async () => {
      await assertFails(
        setDoc(
          doc(eveDb, 'users/eve'),
          makeUserDoc('eve', {
            isPremiumDemo: true,
            starsBalance: 0,
            lastSeen: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        )
      );
      await assertFails(
        updateDoc(doc(bobDb, 'users/bob'), { isVerified: true, updatedAt: serverTimestamp() })
      );
      await assertFails(
        updateDoc(doc(bobDb, 'users/bob'), { isPremiumDemo: true, updatedAt: serverTimestamp() })
      );
      await assertFails(
        updateDoc(doc(bobDb, 'users/bob'), { isBanned: true, updatedAt: serverTimestamp() })
      );
      await assertFails(
        updateDoc(doc(bobDb, 'users/bob'), { starsBalance: 99999, updatedAt: serverTimestamp() })
      );
      await assertSucceeds(
        updateDoc(doc(bobDb, 'users/bob'), { bio: 'Legit bio update', updatedAt: serverTimestamp() })
      );
    });

    // 4. RBAC & Custom Claims
    await runCase('Normal users & unverified claim tokens denied admin actions', async () => {
      await assertFails(
        setDoc(doc(bobDb, 'admins/bob'), {
          uid: 'bob',
          grantedBy: 'bob',
          createdAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(unverifiedAdminDb, 'users/bob'), {
          isVerified: true,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(bobDb, 'announcements/ann_fake'), {
          id: 'ann_fake',
          title: 'Fake',
          body: 'Not allowed',
          authorId: 'bob',
          createdAt: serverTimestamp(),
        })
      );
    });

    await runCase('Verified Custom Claim admin can perform permitted admin-only operations', async () => {
      await assertSucceeds(
        updateDoc(doc(claimAdminDb, 'users/bob'), {
          isVerified: true,
          isPremiumDemo: true,
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        setDoc(doc(claimAdminDb, 'announcements/ann_ok'), {
          id: 'ann_ok',
          title: 'Maintenance',
          body: 'Planned upgrade tonight',
          authorId: 'super_admin',
          createdAt: serverTimestamp(),
        })
      );
      // Normal users cannot delete announcements even after creation.
      await assertFails(deleteDoc(doc(bobDb, 'announcements/ann_ok')));
    });

    // 5. Private chat & inbox isolation
    await runCase('Outsider cannot read DM messages or inject inbox entries', async () => {
      await assertSucceeds(getDocs(collection(aliceDb, 'chats/dm_alice_bob/messages')));
      await assertFails(getDocs(collection(eveDb, 'chats/dm_alice_bob/messages')));
      await assertFails(
        setDoc(doc(eveDb, 'users/alice/chats/fake_chat'), {
          chatId: 'fake_chat',
          type: 'direct',
          peerUid: 'eve',
          title: 'Spam',
          avatarUrl: '',
          isPinned: false,
          isMuted: false,
          unreadCount: 1,
          lastMessageText: 'Click here',
          lastMessageAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });

    // 6. Channel permissions (canPost == false)
    await runCase('Read-only channel subscribers cannot post messages or tamper preview/pins', async () => {
      await assertFails(
        setDoc(doc(eveDb, 'chats/pub_chan/members/eve'), {
          uid: 'eve',
          role: 'member',
          canPost: true,
          joinedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        setDoc(doc(eveDb, 'chats/pub_chan/members/eve'), {
          uid: 'eve',
          role: 'member',
          canPost: false,
          joinedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(
          doc(bobDb, 'chats/pub_chan/messages/msg_spam'),
          makeMessageDoc('pub_chan', 'msg_spam', 'bob', { text: 'Unauthorized post' })
        )
      );
      await assertFails(
        updateDoc(doc(bobDb, 'chats/pub_chan'), {
          lastMessageText: 'Spoofed preview',
          lastMessageSenderId: 'bob',
          lastMessageAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(bobDb, 'chats/pub_chan'), {
          pinnedMessageId: 'msg_spam',
          pinnedMessageText: 'Spoofed pin',
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        setDoc(
          doc(aliceDb, 'chats/pub_chan/messages/msg_official'),
          makeMessageDoc('pub_chan', 'msg_official', 'alice', { text: 'Official update' })
        )
      );
    });

    // 7. Voice transcript write-once caching
    await runCase('Transcript caching is write-once, member-only, and forbidden for E2EE voice', async () => {
      await assertFails(
        updateDoc(doc(eveDb, 'chats/dm_alice_bob/messages/msg_voice'), {
          transcript: 'Leaked',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(bobDb, 'chats/dm_alice_bob/messages/msg_voice_e2ee'), {
          transcript: 'Should never store',
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        updateDoc(doc(bobDb, 'chats/dm_alice_bob/messages/msg_voice'), {
          transcript: 'Hello world',
          updatedAt: serverTimestamp(),
        })
      );
      // Overwriting an existing transcript must fail.
      await assertFails(
        updateDoc(doc(aliceDb, 'chats/dm_alice_bob/messages/msg_voice'), {
          transcript: 'Tampered transcript',
          updatedAt: serverTimestamp(),
        })
      );
    });

    // 8. Reactions, orphan chunks, duel integrity, and immutable claim records
    await runCase('Reaction map tampering, orphan chunks, forged duel winners, and claim deletes fail', async () => {
      await assertFails(
        updateDoc(doc(bobDb, 'chats/dm_alice_bob/messages/msg_text'), {
          reactionMap: { alice: '💩' },
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(aliceDb, 'chats/dm_alice_bob/messages/missing_msg/chunks/chunk_0'), {
          index: 0,
          data: 'orphan_data',
          senderId: 'alice',
        })
      );
      await assertFails(
        updateDoc(doc(bobDb, 'diceDuels/duel_open'), {
          challengerId: 'bob',
          challengerName: 'Bob',
          challengerRoll: 2,
          winnerId: 'bob', // contradicts 2 < 5
          status: 'settled',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(aliceDb, 'users/alice/claims/duel_d1')));
    });

    console.log(`\nALL ${passed} FIRESTORE EMULATOR SECURITY RULE TESTS PASSED.`);
  } finally {
    await testEnv.cleanup();
  }
}

const isDirectExecution = Boolean(
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
);

if (isDirectExecution) {
  runEmulatorSecuritySuite().catch((err) => {
    console.error('FIRESTORE RULE TEST SUITE FAILED:', err);
    process.exit(1);
  });
}

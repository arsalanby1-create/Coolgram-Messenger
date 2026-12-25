/**
 * Security Rule Test Suite for CoolGram Messenger
 *
 * Covers adversarial payloads against firestore.rules across all hardened areas:
 * - User PII isolation (`users/{uid}` vs `publicProfiles/{uid}`)
 * - Privacy enforcement (`privacyPhoto`, `privacyBirthday`, `privacyLastSeen`)
 * - Admin privilege escalation & unverified-email admin spoof
 * - Channel public/invite join `canPost` tampering
 * - Stars balance self-minting & negative balance prevention
 * - Dice Duel deterministic winner forgery & double-claim prevention
 * - Invite link `maxUses` bypass without new member creation
 * - Orphan attachment chunk creation without parent document
 * - Reaction map tampering for another user's UID
 * - Unauthorized private chat reads & non-member inbox injection
 * - Unauthorized admin delete / cascade operations
 *
 * NOTE: Executing live rule assertions requires the Firebase Firestore Emulator Suite
 * (Java 17+ and `@firebase/rules-unit-testing`). In environments without Java, this file
 * documents the full test matrix and is validated structurally by `tests/security.unit.test.ts`.
 *
 * Local execution once Java & emulator are installed:
 *   npm i -D @firebase/rules-unit-testing
 *   firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"
 */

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
  actor: { uid: string; email: string; email_verified: boolean };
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
      displayName: 'Attacker',
      username: 'attacker',
      bio: '',
      birthday: '',
      avatarUrl: '',
      isVerified: true,
      isPremiumDemo: false,
      premiumEmoji: '',
      accentColor: 'blue',
      isBanned: false,
      isPublicDirectory: true,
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
    payload: { displayName: 'Legit Name', isVerified: true },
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
    name: 'Unverified email spoofing bootstrapped admin email',
    targetPath: '/users/victim_uid',
    operation: 'update',
    actor: { uid: 'spoof_uid', email: 'badcooling66@gmail.com', email_verified: false },
    payload: { isVerified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'isVerifiedEmail() && isAdmin()',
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
      challengerDice: 6,
      opponentDice: 2,
      winnerId: 'loser_uid',
      status: 'finished',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /diceDuels/{duelId} -> deterministic winnerId check',
  },
  {
    id: 17,
    category: 'dice_duel',
    name: 'Deleting or mutating immutable claim record to double-claim prize',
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
    targetPath: '/chats/grp_1/invites/code_abc',
    operation: 'update',
    actor: { uid: 'user_uid', email: 'user@gmail.com', email_verified: true },
    payload: { usesCount: 2 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedRuleRef: 'match /chats/{chatId}/invites/{code} -> !exists(member) && existsAfter(member)',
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
    enforcedRuleRef: 'isValidMessage(incoming())',
  },
];

// Backward-compatible alias for any external scripts referencing DIRTY_DOZEN_CASES
export const DIRTY_DOZEN_CASES = SECURITY_RULE_TEST_CASES;

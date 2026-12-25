/**
 * Runnable Security Unit Tests for CoolGram crypto & rules matrix.
 * Execute with: npx tsx tests/security.unit.test.ts
 */

import {
  clearAllInMemoryChatKeys,
  clearInMemoryChatKey,
  computeLockoutDurationMs,
  decryptAttachmentData,
  decryptMessageText,
  encryptAttachmentData,
  encryptMessageText,
  getInMemoryChatKey,
  getKeyFingerprint,
  hashPasscode,
  isEncryptedMediaPayload,
  isEncryptedTextPayload,
  isValidEncryptedPayload,
  setInMemoryChatKey,
  verifyPasscode,
} from '../src/lib/crypto.ts';
import { SECURITY_RULE_TEST_CASES } from '../firestore.rules.test.ts';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function assertEqual<T>(actual: T, expected: T, msg: string): void {
  if (actual !== expected) {
    throw new Error(`ASSERTION FAILED: ${msg} (expected=${String(expected)}, actual=${String(actual)})`);
  }
}

async function legacySha256Hex(pin: string, uid: string): Promise<string> {
  const bytes = new TextEncoder().encode(`tg-lock:${uid}:${pin}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function encryptLegacyV1(plainText: string, passphrase: string, chatId: string): Promise<string> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, [
    'deriveKey',
  ]);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode(`tg-e2ee:${chatId}`), iterations: 100000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plainText))
  );
  const combined = new Uint8Array(iv.length + cipher.length);
  combined.set(iv);
  combined.set(cipher, iv.length);
  let bin = '';
  for (let i = 0; i < combined.length; i++) bin += String.fromCharCode(combined[i]);
  return `E2EE:${btoa(bin)}`;
}

async function runTests(): Promise<void> {
  let passed = 0;
  const test = async (name: string, fn: () => Promise<void> | void) => {
    await fn();
    passed += 1;
    console.log(`PASS [${passed}]: ${name}`);
  };

  // 1. Passcode PBKDF2-SHA256 hashing & verification
  await test('PBKDF2-SHA256 passcode hash uses unique random salt per call', async () => {
    const h1 = await hashPasscode('4829', 'uid_alpha');
    const h2 = await hashPasscode('4829', 'uid_alpha');
    assert(h1.startsWith('cgpin:v2:'), 'hash must use cgpin:v2: prefix');
    assert(h1 !== h2, 'salted hashes must differ for same PIN');
  });

  await test('verifyPasscode accepts correct PIN and rejects wrong PIN or wrong UID', async () => {
    const stored = await hashPasscode('7391', 'uid_alice');
    const ok = await verifyPasscode('7391', 'uid_alice', stored);
    assertEqual(ok.valid, true, 'correct PIN must pass');
    assertEqual(ok.needsUpgrade, false, 'v2 hash should not need upgrade');

    const badPin = await verifyPasscode('7392', 'uid_alice', stored);
    assertEqual(badPin.valid, false, 'wrong PIN must fail');

    const badUid = await verifyPasscode('7391', 'uid_bob', stored);
    assertEqual(badUid.valid, false, 'different UID must fail');
  });

  await test('verifyPasscode upgrades legacy SHA-256 hash automatically', async () => {
    const legacy = await legacySha256Hex('2468', 'uid_legacy');
    const ok = await verifyPasscode('2468', 'uid_legacy', legacy);
    assertEqual(ok.valid, true, 'legacy PIN must verify');
    assertEqual(ok.needsUpgrade, true, 'legacy hash must request upgrade');

    const wrong = await verifyPasscode('0000', 'uid_legacy', legacy);
    assertEqual(wrong.valid, false, 'wrong legacy PIN must fail');
    assertEqual(wrong.needsUpgrade, false, 'failed legacy check must not request upgrade');
  });

  // 2. Exponential lockout curve
  await test('computeLockoutDurationMs enforces exact exponential curve', () => {
    assertEqual(computeLockoutDurationMs(0), 0, '0 fails -> 0ms');
    assertEqual(computeLockoutDurationMs(4), 0, '4 fails -> 0ms');
    assertEqual(computeLockoutDurationMs(5), 30_000, '5 fails -> 30s');
    assertEqual(computeLockoutDurationMs(6), 60_000, '6 fails -> 60s');
    assertEqual(computeLockoutDurationMs(7), 120_000, '7 fails -> 2m');
    assertEqual(computeLockoutDurationMs(8), 300_000, '8 fails -> 5m');
    assertEqual(computeLockoutDurationMs(9), 900_000, '9 fails -> 15m');
    assertEqual(computeLockoutDurationMs(20), 900_000, '20 fails capped at 15m');
  });

  // 3. E2EE v2 Text Encryption
  await test('AES-256-GCM v2 text roundtrip uses random salt & IV', async () => {
    const plain = 'سلام کولگرام! Secret #123';
    const c1 = await encryptMessageText(plain, 'strong-shared-key', 'dm_a_b');
    const c2 = await encryptMessageText(plain, 'strong-shared-key', 'dm_a_b');
    assert(c1.startsWith('E2EE:v2:'), 'text must have E2EE:v2: prefix');
    assert(c1 !== c2, 'two encryptions of same text must produce distinct ciphertexts');
    assert(isEncryptedTextPayload(c1), 'isEncryptedTextPayload must detect v2');
    assert(isValidEncryptedPayload(c1), 'isValidEncryptedPayload must accept v2');

    const dec = await decryptMessageText(c1, 'strong-shared-key', 'dm_a_b');
    assertEqual(dec.decrypted, true, 'decryption must succeed');
    assertEqual(dec.text, plain, 'plaintext must match');
  });

  await test('AES-256-GCM v2 text rejects wrong key, wrong chatId AAD, and tampered ciphertext', async () => {
    const cipher = await encryptMessageText('Sensitive payload', 'correct-key', 'dm_u1_u2');

    const wrongKey = await decryptMessageText(cipher, 'wrong-key', 'dm_u1_u2');
    assertEqual(wrongKey.decrypted, false, 'wrong key must fail');

    const wrongAad = await decryptMessageText(cipher, 'correct-key', 'dm_u1_u3');
    assertEqual(wrongAad.decrypted, false, 'different chatId AAD must fail');

    const tampered = cipher.slice(0, -4) + (cipher.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    const tamperRes = await decryptMessageText(tampered, 'correct-key', 'dm_u1_u2');
    assertEqual(tamperRes.decrypted, false, 'tampered ciphertext must fail');
  });

  await test('Legacy v1 E2EE text decrypts cleanly for backward compatibility', async () => {
    const legacy = await encryptLegacyV1('Legacy message', 'old-pass', 'dm_old_1');
    assert(isEncryptedTextPayload(legacy), 'legacy prefix detected');
    const dec = await decryptMessageText(legacy, 'old-pass', 'dm_old_1');
    assertEqual(dec.decrypted, true, 'legacy v1 must decrypt');
    assertEqual(dec.text, 'Legacy message', 'legacy plaintext must match');
  });

  // 4. E2EE v2 Media Encryption
  await test('AES-256-GCM v2 media encrypt/decrypt roundtrip and failure modes', async () => {
    const sampleDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
    const encMedia = await encryptAttachmentData(sampleDataUrl, 'media-key', 'dm_m1_m2');
    assert(encMedia.startsWith('E2EE_MEDIA:v2:'), 'media must use E2EE_MEDIA:v2: prefix');
    assert(isEncryptedMediaPayload(encMedia), 'media detector must match');
    assert(isValidEncryptedPayload(encMedia), 'media format validator must match');

    const ok = await decryptAttachmentData(encMedia, 'media-key', 'dm_m1_m2');
    assertEqual(ok.ok, true, 'media decrypt ok');
    assertEqual(ok.value, sampleDataUrl, 'media dataUrl must match');

    const wrongKey = await decryptAttachmentData(encMedia, 'bad-key', 'dm_m1_m2');
    assertEqual(wrongKey.ok, false, 'media wrong key rejected');
    assertEqual(wrongKey.value, '', 'failed media value must be empty');

    const wrongChat = await decryptAttachmentData(encMedia, 'media-key', 'dm_other');
    assertEqual(wrongChat.ok, false, 'media wrong chatId AAD rejected');
  });

  // 5. Key store isolation & fingerprint
  await test('In-memory key store isolates per chat and clears cleanly', async () => {
    setInMemoryChatKey('chat_1', '  key_one  ');
    setInMemoryChatKey('chat_2', 'key_two');
    assertEqual(getInMemoryChatKey('chat_1'), 'key_one', 'trimmed key retrieved');
    assertEqual(getInMemoryChatKey('chat_2'), 'key_two', 'isolated key retrieved');
    clearInMemoryChatKey('chat_1');
    assertEqual(getInMemoryChatKey('chat_1'), '', 'cleared single chat key');
    assertEqual(getInMemoryChatKey('chat_2'), 'key_two', 'other chat key retained');
    clearAllInMemoryChatKeys();
    assertEqual(getInMemoryChatKey('chat_2'), '', 'all keys cleared');

    const fp1 = await getKeyFingerprint('secret', 'chat_a');
    const fp2 = await getKeyFingerprint('secret', 'chat_b');
    assert(fp1 !== fp2, 'fingerprint must bind to chatId');
    assert(/^[0-9A-F]{2}(:[0-9A-F]{2}){5}$/.test(fp1), 'fingerprint format valid');
  });

  // 6. Security rules test matrix completeness
  await test('SECURITY_RULE_TEST_CASES covers all required categories', () => {
    const required = [
      'user_privacy',
      'rbac_admin',
      'channel_permissions',
      'stars_economy',
      'dice_duel',
      'invite_limits',
      'orphan_chunks',
      'reactions',
      'chat_isolation',
      'cascade_delete',
      'payload_hardening',
    ];
    const present = new Set(SECURITY_RULE_TEST_CASES.map((c) => c.category));
    for (const cat of required) {
      assert(present.has(cat as never), `missing security rule category: ${cat}`);
    }
    assert(SECURITY_RULE_TEST_CASES.length >= 25, 'expected comprehensive test matrix (>=25 cases)');
  });

  console.log(`\nALL ${passed} SECURITY UNIT TESTS PASSED.`);
}

runTests().catch((err) => {
  console.error(err);
  throw err;
});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  createRateLimiter,
  extractBearerToken,
  hasValidAudioMagicBytes,
  normalizeAudioMime,
  parseAudioDataUrl,
  parseTrustProxy,
} from '../server/security.ts';

let passed = 0;

function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed += 1;
      console.log(`PASS [${passed}]: ${name}`);
    });
}

async function run(): Promise<void> {
  await test('parseTrustProxy rejects unsafe wildcard true and defaults safely', () => {
    assert.equal(parseTrustProxy(undefined, false), false);
    assert.equal(parseTrustProxy(undefined, true), 1);
    assert.equal(parseTrustProxy('false', true), false);
    assert.equal(parseTrustProxy('0', true), false);
    assert.equal(parseTrustProxy('true', false), false);
    assert.equal(parseTrustProxy('true', true), 1);
    assert.equal(parseTrustProxy('*', true), 1);
    assert.equal(parseTrustProxy('2', true), 2);
    assert.equal(parseTrustProxy('99', true), 5); // capped
    assert.equal(parseTrustProxy('10.0.0.0/8', true), '10.0.0.0/8');
    assert.deepEqual(parseTrustProxy('loopback, 10.0.0.1', true), ['loopback', '10.0.0.1']);
  });

  await test('extractBearerToken accepts valid Bearer tokens and rejects malformed headers', () => {
    assert.equal(extractBearerToken(undefined), null);
    assert.equal(extractBearerToken(''), null);
    assert.equal(extractBearerToken('Basic dXNlcjpwYXNz'), null);
    assert.equal(extractBearerToken('Bearer short'), null);
    assert.equal(extractBearerToken('Bearer token with spaces inside here'), null);
    const valid = 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sig';
    assert.equal(extractBearerToken(`Bearer ${valid}`), valid);
    assert.equal(extractBearerToken(`bearer ${valid}`), valid);
  });

  await test('normalizeAudioMime and parseAudioDataUrl enforce strict audio MIME allowlist', () => {
    assert.equal(normalizeAudioMime('audio/webm;codecs=opus'), 'audio/webm');
    assert.equal(normalizeAudioMime('audio/m4a'), 'audio/mp4');
    assert.equal(normalizeAudioMime('audio/mp3'), 'audio/mpeg');
    assert.equal(normalizeAudioMime('text/html'), null);
    assert.equal(normalizeAudioMime('image/png'), null);
    assert.equal(normalizeAudioMime('application/javascript'), null);

    const htmlPayload = `data:text/html;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`;
    assert.equal(parseAudioDataUrl(htmlPayload), null);

    const goodPayload = `data:audio/webm;codecs=opus;base64,${Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]).toString('base64')}`;
    const parsed = parseAudioDataUrl(goodPayload);
    assert.ok(parsed);
    assert.equal(parsed.mimeType, 'audio/webm');
  });

  await test('hasValidAudioMagicBytes accepts real audio signatures and blocks spoofed files', () => {
    // WebM EBML
    assert.equal(hasValidAudioMagicBytes(Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0, 0, 0, 0, 0, 0, 0])), true);
    // Ogg
    assert.equal(hasValidAudioMagicBytes(Uint8Array.from([0x4f, 0x67, 0x67, 0x53, 0, 2, 0, 0, 0, 0, 0, 0])), true);
    // WAV RIFF....WAVE
    assert.equal(hasValidAudioMagicBytes(Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'latin1')), true);
    // FLAC
    assert.equal(hasValidAudioMagicBytes(Buffer.from('fLaC\x00\x00\x00\x22\x10\x00\x10\x00', 'latin1')), true);
    // MP3 ID3
    assert.equal(hasValidAudioMagicBytes(Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00\x00\x00', 'latin1')), true);
    // MP4 ftyp
    assert.equal(hasValidAudioMagicBytes(Buffer.from('\x00\x00\x00\x20ftypM4A \x00\x00\x00\x00', 'latin1')), true);

    // Spoofed payloads must be rejected
    assert.equal(hasValidAudioMagicBytes(Buffer.from('<script>alert(1)</script>', 'utf8')), false);
    assert.equal(hasValidAudioMagicBytes(Buffer.from('\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR', 'latin1')), false);
    assert.equal(hasValidAudioMagicBytes(Buffer.from('short')), false);
  });

  await test('createRateLimiter enforces sliding window limit, retryAfterSec, and resets after window', async () => {
    let clock = 1_000_000;
    const limiter = createRateLimiter({ maxMemoryEntries: 50, now: () => clock });

    const r1 = await limiter.check('uid:alice', 2, 60_000);
    const r2 = await limiter.check('uid:alice', 2, 60_000);
    const r3 = await limiter.check('uid:alice', 2, 60_000);
    const rBob = await limiter.check('uid:bob', 2, 60_000);

    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 1);
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 0);
    assert.equal(r3.allowed, false);
    assert.ok(r3.retryAfterSec >= 59);
    assert.equal(rBob.allowed, true);

    clock += 61_000;
    const rAfter = await limiter.check('uid:alice', 2, 60_000);
    assert.equal(rAfter.allowed, true);
  });

  await test('firestore.rules enforces privileged field locks, channel canPost, and safe transcript caching', () => {
    const rules = fs.readFileSync('firestore.rules', 'utf8');
    // Default deny safety net
    assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
    // isPremiumDemo locked on create and update for non-admins
    assert.match(rules, /incoming\(\)\.isPremiumDemo == false/);
    assert.match(rules, /incoming\(\)\.isPremiumDemo == existing\(\)\.isPremiumDemo/);
    // isVerified, isBanned, starsBalance locked on owner profile update
    assert.match(rules, /incoming\(\)\.isVerified == existing\(\)\.isVerified/);
    assert.match(rules, /incoming\(\)\.isBanned == existing\(\)\.isBanned/);
    assert.match(rules, /currentStars\(incoming\(\)\) == currentStars\(existing\(\)\)/);
    // Owner profile update allowlist must not include isPremiumDemo
    const ownerUpdateBlock = rules.slice(
      rules.indexOf('incoming().isPremiumDemo == existing().isPremiumDemo'),
      rules.indexOf('incoming().isPremiumDemo == existing().isPremiumDemo') + 700
    );
    const affectedList = ownerUpdateBlock.slice(ownerUpdateBlock.indexOf('hasOnly(['));
    assert.equal(affectedList.includes("'isPremiumDemo'"), false);
    // Read-only channel subscribers cannot update lastMessage/pinned fields
    assert.match(
      rules,
      /isChatMember\(chatId\)\s*&&\s*get\(\/databases\/\$\(database\)\/documents\/chats\/\$\(chatId\)\/members\/\$\(request\.auth\.uid\)\)\.data\.canPost == true\s*&&\s*incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\[\s*'lastMessageText'/
    );
    // Transcript update restricted to admins/members and non-encrypted voice only
    assert.match(rules, /\(isAdmin\(\) \|\| isChatMember\(chatId\)\)\s*&&\s*incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\['transcript', 'updatedAt'\]\)/);
    assert.match(rules, /existing\(\)\.attachmentType == 'voice'/);
    assert.match(rules, /existing\(\)\.isEncryptedPayload == false/);
    // Isolated private info subcollection owner/admin only
    assert.match(rules, /match \/private\/\{docId\}[\s\S]{0,200}isOwner\(userId\) \|\| isAdmin\(\)/);
    // No wild allow true
    assert.equal(/allow\s+(read|write|get|list|create|update|delete)\s*:\s*if\s+true\s*;/.test(rules), false);
  });

  await test('server.ts verifies Firebase ID tokens before calling Gemini transcription', () => {
    const serverSrc = fs.readFileSync('server.ts', 'utf8');
    assert.match(serverSrc, /verifyIdToken\(token\)/);
    assert.match(serverSrc, /decoded\.email_verified !== true/);
    assert.match(serverSrc, /hasValidAudioMagicBytes\(decoded\)/);
    assert.match(serverSrc, /parseTrustProxy\(process\.env\.TRUST_PROXY/);
    assert.match(serverSrc, /createRateLimiter\(/);
    assert.equal(serverSrc.includes("app.set('trust proxy', 1)"), false);
    assert.equal(serverSrc.includes("app.set('trust proxy', true)"), false);
  });

  console.log(`ALL ${passed} SERVER & SECURITY RULE TESTS PASSED.`);
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});

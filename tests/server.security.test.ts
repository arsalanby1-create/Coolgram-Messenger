import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  createRateLimiter,
  extractBearerToken,
  hasValidAudioMagicBytes,
  isVerifiedAdminToken,
  normalizeAudioMime,
  parseAudioDataUrl,
  parseTrustProxy,
  SLIDING_WINDOW_LUA_SCRIPT,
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

  await test('isVerifiedAdminToken requires uid, verified email, and admin custom claim', () => {
    assert.equal(isVerifiedAdminToken(null), false);
    assert.equal(isVerifiedAdminToken({ uid: 'u1', email_verified: true }), false);
    assert.equal(isVerifiedAdminToken({ uid: 'u1', email_verified: true, admin: false }), false);
    assert.equal(isVerifiedAdminToken({ uid: 'u1', email_verified: false, admin: true }), false);
    assert.equal(isVerifiedAdminToken({ uid: '', email_verified: true, admin: true }), false);
    assert.equal(isVerifiedAdminToken({ uid: 'u1', email_verified: true, admin: 'true' }), false);
    assert.equal(isVerifiedAdminToken({ uid: 'u1', email_verified: true, admin: true }), true);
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
    assert.equal(hasValidAudioMagicBytes(Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0, 0, 0, 0, 0, 0, 0])), true);
    assert.equal(hasValidAudioMagicBytes(Uint8Array.from([0x4f, 0x67, 0x67, 0x53, 0, 2, 0, 0, 0, 0, 0, 0])), true);
    assert.equal(hasValidAudioMagicBytes(Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'latin1')), true);
    assert.equal(hasValidAudioMagicBytes(Buffer.from('fLaC\x00\x00\x00\x22\x10\x00\x10\x00', 'latin1')), true);
    assert.equal(hasValidAudioMagicBytes(Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00\x00\x00', 'latin1')), true);
    assert.equal(hasValidAudioMagicBytes(Buffer.from('\x00\x00\x00\x20ftypM4A \x00\x00\x00\x00', 'latin1')), true);

    assert.equal(hasValidAudioMagicBytes(Buffer.from('<script>alert(1)</script>', 'utf8')), false);
    assert.equal(hasValidAudioMagicBytes(Buffer.from('\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR', 'latin1')), false);
    assert.equal(hasValidAudioMagicBytes(Buffer.from('short')), false);
  });

  await test('createRateLimiter uses explicit dev-memory sliding window only outside production', async () => {
    let clock = 1_000_000;
    const limiter = createRateLimiter({ isProd: false, maxMemoryEntries: 50, now: () => clock });
    assert.equal(limiter.backend, 'dev-memory');
    assert.equal(limiter.failClosed, false);

    const r1 = await limiter.check('uid:alice', 2, 60_000);
    const r2 = await limiter.check('uid:alice', 2, 60_000);
    const r3 = await limiter.check('uid:alice', 2, 60_000);
    const rBob = await limiter.check('uid:bob', 2, 60_000);

    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 1);
    assert.equal(r1.backend, 'dev-memory');
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 0);
    assert.equal(r3.allowed, false);
    assert.ok(r3.retryAfterSec >= 59);
    assert.equal(rBob.allowed, true);

    clock += 61_000;
    const rAfter = await limiter.check('uid:alice', 2, 60_000);
    assert.equal(rAfter.allowed, true);
  });

  await test('createRateLimiter fails closed in production when Redis is missing or non-HTTPS', async () => {
    const missing = createRateLimiter({ isProd: true });
    assert.equal(missing.backend, 'unavailable');
    assert.equal(missing.failClosed, true);
    const res1 = await missing.check('ip:1.2.3.4', 10, 60_000);
    assert.equal(res1.allowed, false);
    assert.equal(res1.unavailable, true);
    assert.equal(res1.backend, 'unavailable');
    assert.ok(res1.retryAfterSec >= 1);

    const insecureHttp = createRateLimiter({
      isProd: true,
      redisUrl: 'http://redis.internal',
      redisToken: 'tok_123',
    });
    assert.equal(insecureHttp.backend, 'unavailable');
    const res2 = await insecureHttp.check('ip:1.2.3.4', 10, 60_000);
    assert.equal(res2.unavailable, true);
    assert.equal(res2.allowed, false);
  });

  await test('createRateLimiter sends atomic Sliding Window Log Lua EVAL script to Redis REST', async () => {
    const calls: Array<{ url: string; auth: string; body: unknown[] }> = [];
    let callIndex = 0;
    const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      const parsedBody = JSON.parse(String(init?.body ?? '[]')) as unknown[];
      calls.push({
        url: String(url),
        auth: headers.Authorization,
        body: parsedBody,
      });
      callIndex += 1;
      if (callIndex === 1) {
        return new Response(JSON.stringify({ result: [1, 11, 0] }), { status: 200 });
      }
      return new Response(JSON.stringify({ result: [0, 0, 42] }), { status: 200 });
    }) as typeof fetch;

    const limiter = createRateLimiter({
      isProd: true,
      redisUrl: 'https://redis.example.com/',
      redisToken: 'secret-token',
      now: () => 1_700_000_000_000,
      fetchImpl: mockFetch,
    });
    assert.equal(limiter.backend, 'redis');

    const ok = await limiter.check('uid:alice', 12, 60_000);
    assert.equal(ok.allowed, true);
    assert.equal(ok.remaining, 11);
    assert.equal(ok.backend, 'redis');
    assert.equal(ok.unavailable, undefined);

    const blocked = await limiter.check('uid:alice', 12, 60_000);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.remaining, 0);
    assert.equal(blocked.retryAfterSec, 42);
    assert.equal(blocked.backend, 'redis');

    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, 'https://redis.example.com');
    assert.equal(calls[0].auth, 'Bearer secret-token');
    assert.equal(calls[0].body[0], 'EVAL');
    assert.equal(calls[0].body[1], SLIDING_WINDOW_LUA_SCRIPT);
    assert.equal(calls[0].body[2], '1');
    assert.equal(calls[0].body[3], 'coolgram:rl:sw:uid:alice');
    assert.equal(calls[0].body[4], '1700000000000');
    assert.equal(calls[0].body[5], '60000');
    assert.equal(calls[0].body[6], '12');
    assert.match(String(calls[0].body[7]), /^1700000000000:/);
    assert.match(SLIDING_WINDOW_LUA_SCRIPT, /ZREMRANGEBYSCORE/);
    assert.match(SLIDING_WINDOW_LUA_SCRIPT, /ZCARD/);
    assert.match(SLIDING_WINDOW_LUA_SCRIPT, /ZADD/);
    assert.match(SLIDING_WINDOW_LUA_SCRIPT, /PEXPIRE/);
  });

  await test('createRateLimiter fails closed in production on Redis HTTP 500, error JSON, or network failure', async () => {
    const http500 = createRateLimiter({
      isProd: true,
      redisUrl: 'https://redis.example.com',
      redisToken: 'tok',
      fetchImpl: (async () => new Response('down', { status: 500 })) as typeof fetch,
    });
    const r500 = await http500.check('ip:1.1.1.1', 5, 60_000);
    assert.equal(r500.allowed, false);
    assert.equal(r500.unavailable, true);

    const errJson = createRateLimiter({
      isProd: true,
      redisUrl: 'https://redis.example.com',
      redisToken: 'tok',
      fetchImpl: (async () =>
        new Response(JSON.stringify({ error: 'WRONGTYPE' }), { status: 200 })) as typeof fetch,
    });
    const rErr = await errJson.check('ip:1.1.1.1', 5, 60_000);
    assert.equal(rErr.allowed, false);
    assert.equal(rErr.unavailable, true);

    const networkDown = createRateLimiter({
      isProd: true,
      redisUrl: 'https://redis.example.com',
      redisToken: 'tok',
      fetchImpl: (async () => {
        throw new Error('ECONNREFUSED');
      }) as typeof fetch,
    });
    const rNet = await networkDown.check('ip:1.1.1.1', 5, 60_000);
    assert.equal(rNet.allowed, false);
    assert.equal(rNet.unavailable, true);
  });

  await test('firestore.rules enforces custom claims, privileged field locks, channel canPost, and safe transcript caching', () => {
    const rules = fs.readFileSync('firestore.rules', 'utf8');
    assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
    // Custom claim admin check gated on verified email
    assert.match(rules, /isVerifiedEmail\(\)\s*&&\s*request\.auth\.token\.admin == true/);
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

  await test('server.ts verifies Firebase ID tokens, fails closed with 503, and avoids unsafe trust proxy', () => {
    const serverSrc = fs.readFileSync('server.ts', 'utf8');
    assert.match(serverSrc, /verifyIdToken\(token\)/);
    assert.match(serverSrc, /decoded\.email_verified !== true/);
    assert.match(serverSrc, /hasValidAudioMagicBytes\(decoded\)/);
    assert.match(serverSrc, /parseTrustProxy\(process\.env\.TRUST_PROXY/);
    assert.match(serverSrc, /rate_limiter_unavailable/);
    assert.match(serverSrc, /productionFailClosed:\s*IS_PROD/);
    assert.match(serverSrc, /isVerifiedAdminToken/);
    assert.equal(serverSrc.includes("app.set('trust proxy', 1)"), false);
    assert.equal(serverSrc.includes("app.set('trust proxy', true)"), false);
  });

  console.log(`ALL ${passed} SERVER & SECURITY RULE TESTS PASSED.`);
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});

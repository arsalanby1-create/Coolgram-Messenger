export const MAX_AUDIO_BYTES = 12 * 1024 * 1024; // 12 MB decoded limit
export const MAX_TRANSCRIPT_LENGTH = 4000;

export const ALLOWED_AUDIO_MIMES = new Set<string>([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
  'audio/flac',
  'audio/amr',
  'audio/3gpp',
  'video/webm',
]);

export function parseTrustProxy(
  raw: string | undefined,
  isProd: boolean
): boolean | number | string | string[] {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return isProd ? 1 : false;
  }
  const lower = trimmed.toLowerCase();
  if (lower === 'false' || lower === '0' || lower === 'no' || lower === 'off') {
    return false;
  }
  // Never blindly trust all proxy hops ('true') because clients can spoof X-Forwarded-For.
  if (lower === 'true' || lower === '*') {
    return isProd ? 1 : false;
  }
  if (/^\d+$/.test(trimmed)) {
    const hops = Number(trimmed);
    return Math.min(Math.max(0, hops), 5);
  }
  const entries = trimmed
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s.length <= 64);
  if (entries.length === 0) return isProd ? 1 : false;
  return entries.length === 1 ? entries[0] : entries;
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  if (!match) return null;
  const token = match[1];
  if (token.length < 20 || token.length > 8192) return null;
  return token;
}

export function normalizeAudioMime(rawMime: string): string | null {
  const base = rawMime.split(';')[0].split('|')[0].trim().toLowerCase();
  if (base === 'audio/m4a' || base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/x-wav') return 'audio/wav';
  if (base === 'video/webm') return 'audio/webm';
  if (base === 'audio/mp3') return 'audio/mpeg';
  if (ALLOWED_AUDIO_MIMES.has(base)) return base;
  return null;
}

export function parseAudioDataUrl(
  audioDataUrl: string,
  fallbackMime?: string
): { base64: string; mimeType: string } | null {
  if (typeof audioDataUrl !== 'string') return null;
  const trimmed = audioDataUrl.trim();
  if (!trimmed) return null;

  const dataUrlMatch = /^data:([^;,]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/.exec(trimmed);
  if (dataUrlMatch) {
    const rawMime = dataUrlMatch[1].trim().toLowerCase();
    if (
      !rawMime.startsWith('audio/') &&
      rawMime !== 'video/webm' &&
      rawMime !== 'application/octet-stream'
    ) {
      return null;
    }
    const base64 = dataUrlMatch[2].replace(/\s+/g, '');
    if (!base64) return null;
    const effectiveMime =
      rawMime === 'application/octet-stream' ? fallbackMime || 'audio/webm' : rawMime;
    const normalized = normalizeAudioMime(effectiveMime);
    if (!normalized) return null;
    return { base64, mimeType: normalized };
  }

  // Raw base64 payload fallback only when caller explicitly supplies an allowed audio MIME type
  if (/^[A-Za-z0-9+/=]+$/.test(trimmed) && fallbackMime) {
    const normalized = normalizeAudioMime(fallbackMime);
    if (!normalized) return null;
    return { base64: trimmed, mimeType: normalized };
  }

  return null;
}

export function hasValidAudioMagicBytes(buffer: Uint8Array): boolean {
  if (!buffer || buffer.length < 12) return false;

  // WebM / Matroska EBML header: 1A 45 DF A3
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return true;
  }

  // Ogg container: "OggS"
  if (
    buffer[0] === 0x4f &&
    buffer[1] === 0x67 &&
    buffer[2] === 0x67 &&
    buffer[3] === 0x53
  ) {
    return true;
  }

  // WAV container: "RIFF"...."WAVE"
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x41 &&
    buffer[10] === 0x56 &&
    buffer[11] === 0x45
  ) {
    return true;
  }

  // FLAC: "fLaC"
  if (
    buffer[0] === 0x66 &&
    buffer[1] === 0x4c &&
    buffer[2] === 0x61 &&
    buffer[3] === 0x43
  ) {
    return true;
  }

  // MP4 / M4A / 3GPP ISO BMFF: "ftyp" at offset 4
  if (
    buffer[4] === 0x66 &&
    buffer[5] === 0x74 &&
    buffer[6] === 0x79 &&
    buffer[7] === 0x70
  ) {
    return true;
  }

  // MP3 ID3v2 header: "ID3"
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
    return true;
  }

  // MP3 MPEG frame sync or AAC ADTS sync
  if (buffer[0] === 0xff && ((buffer[1] & 0xe0) === 0xe0 || (buffer[1] & 0xf6) === 0xf0)) {
    return true;
  }

  // AMR: "#!AMR"
  if (
    buffer[0] === 0x23 &&
    buffer[1] === 0x21 &&
    buffer[2] === 0x41 &&
    buffer[3] === 0x4d &&
    buffer[4] === 0x52
  ) {
    return true;
  }

  return false;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
  backend: 'redis' | 'memory';
}

export interface RateLimiter {
  backend: 'redis' | 'memory';
  check: (key: string, maxRequests: number, windowMs: number) => Promise<RateLimitResult>;
}

export function createRateLimiter(options?: {
  redisUrl?: string;
  redisToken?: string;
  maxMemoryEntries?: number;
  now?: () => number;
}): RateLimiter {
  const rawUrl = (options?.redisUrl ?? '').trim().replace(/\/+$/, '');
  const token = (options?.redisToken ?? '').trim();
  const useRedis = Boolean(rawUrl.startsWith('https://') && token);
  const maxEntries = options?.maxMemoryEntries ?? 2000;
  const nowFn = options?.now ?? (() => Date.now());
  const buckets = new Map<string, number[]>();

  const checkMemory = (key: string, maxRequests: number, windowMs: number): RateLimitResult => {
    const now = nowFn();
    const existing = buckets.get(key) || [];
    const fresh = existing.filter((ts) => now - ts < windowMs);

    if (fresh.length >= maxRequests) {
      buckets.set(key, fresh);
      const oldest = fresh[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec,
        backend: 'memory',
      };
    }

    fresh.push(now);
    buckets.set(key, fresh);

    if (buckets.size > maxEntries) {
      for (const [k, list] of buckets.entries()) {
        const active = list.filter((ts) => now - ts < windowMs);
        if (active.length === 0) buckets.delete(k);
        else buckets.set(k, active);
        if (buckets.size <= maxEntries * 0.8) break;
      }
      if (buckets.size > maxEntries) {
        const firstKey = buckets.keys().next().value;
        if (firstKey) buckets.delete(firstKey);
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - fresh.length),
      retryAfterSec: 0,
      backend: 'memory',
    };
  };

  const checkRedis = async (
    key: string,
    maxRequests: number,
    windowMs: number
  ): Promise<RateLimitResult> => {
    const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
    const bucketId = Math.floor(nowFn() / windowMs);
    const redisKey = `coolgram:rl:${key}:${bucketId}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(`${rawUrl}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          ['INCR', redisKey],
          ['EXPIRE', redisKey, String(windowSec), 'NX'],
        ]),
        signal: controller.signal,
      });

      if (!res.ok) {
        return checkMemory(key, maxRequests, windowMs);
      }

      const data = (await res.json()) as Array<{ result?: number }>;
      const count = Number(data?.[0]?.result ?? 0);
      if (!Number.isFinite(count) || count <= 0) {
        return checkMemory(key, maxRequests, windowMs);
      }

      const allowed = count <= maxRequests;
      return {
        allowed,
        remaining: Math.max(0, maxRequests - count),
        retryAfterSec: allowed ? 0 : windowSec,
        backend: 'redis',
      };
    } catch {
      // Fall back to bounded in-memory limiter instead of failing open.
      return checkMemory(key, maxRequests, windowMs);
    } finally {
      clearTimeout(timer);
    }
  };

  return {
    backend: useRedis ? 'redis' : 'memory',
    check: useRedis
      ? checkRedis
      : async (key, maxRequests, windowMs) => checkMemory(key, maxRequests, windowMs),
  };
}

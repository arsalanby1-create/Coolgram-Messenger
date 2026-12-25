export const QUICK_REACTIONS = ['❤️', '👍', '🔥', '😂', '😮', '😢', '🎉', '🙏'];

export const PREMIUM_STATUS_EMOJIS = ['⭐', '💎', '👑', '🔥', '🚀', '⚡', '🦋', '🌌'];

export const NFT_COLLECTIBLE_EMOJIS = ['⭐', '💎', '🎉', '❄️', '🐱', '🌹', '🔮', '🧢', '⌚', '👑', '🐉', '🐸'];

export const TELEGRAM_STICKER_PACKS = [
  {
    id: 'tg_expressive',
    label: 'احساسات زنده',
    stickers: [
      '😂', '😍', '🤩', '🥳', '🥹', '😭', '🤯', '😎',
      '🫠', '🫡', '🤔', '😡', '😱', '😴', '🫶', '❤️‍🔥',
    ],
  },
  {
    id: 'tg_reactions',
    label: 'محبوب و جشن',
    stickers: [
      '❤️', '🔥', '🎉', '✨', '🚀', '👑', '💎', '⚡',
      '👍', '👏', '🙏', '💯', '🏆', '🦋', '🌹', '👻',
    ],
  },
];

export const EMOJI_CATEGORIES = [
  {
    id: 'smileys',
    label: 'احساسات',
    emojis: [
      '😀', '😂', '🥰', '😍', '🤩', '😎', '🥳', '🥹',
      '😭', '🤯', '🤔', '🫡', '🤫', '🫠', '😴', '🤒',
      '😇', '🤪', '😡', '😱', '🫣', '🫶', '🤝', '👏',
    ],
  },
  {
    id: 'hearts',
    label: 'قلب و واکنش',
    emojis: [
      '❤️', '🩷', '🩵', '💙', '💜', '🖤', '🤍', '❤️‍🔥',
      '✨', '🔥', '⚡', '💥', '🎉', '🎊', '🏆', '🥇',
      '👍', '👎', '👌', '✌️', '🤞', '🙏', '💪', '👀',
    ],
  },
  {
    id: 'objects',
    label: 'نمادها',
    emojis: [
      '🚀', '🛸', '💎', '👑', '🛡️', '🔒', '🔑', '📱',
      '💻', '🎧', '📸', '🎬', '☕', '🍕', '🌹', '🌙',
      '⭐', '🌟', '🌈', '🦋', '🐾', '🎵', '📌', '✅',
    ],
  },
];

// Detect messages containing strictly 1 to 3 emojis for Telegram-style giant animated emojis
export function isEmojiOnlyMessage(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 28) return false;
  const graphemes = splitGraphemes(trimmed);
  if (graphemes.length === 0 || graphemes.length > 3) return false;

  const emojiRegex = /\p{Extended_Pictographic}/u;
  return graphemes.every((g) => emojiRegex.test(g));
}

export function splitGraphemes(text: string): string[] {
  const trimmed = text.trim();
  const segmenter =
    typeof Intl !== 'undefined' && 'Segmenter' in Intl
      ? new Intl.Segmenter('en', { granularity: 'grapheme' })
      : null;
  return segmenter
    ? Array.from(segmenter.segment(trimmed)).map((s) => s.segment).filter((g) => g.trim() !== '')
    : Array.from(trimmed).filter((g) => g.trim() !== '');
}

export function getEmojiNotoUrls(emoji: string): string[] {
  const rawCps: string[] = [];
  const cleanCps: string[] = [];
  for (const ch of emoji) {
    const cp = ch.codePointAt(0);
    if (!cp) continue;
    const hex = cp.toString(16).toLowerCase();
    rawCps.push(hex);
    if (hex !== 'fe0f' && hex !== 'fe0e') {
      cleanCps.push(hex);
    }
  }
  const candidates = new Set<string>();
  if (cleanCps.length > 0) {
    candidates.add(`https://fonts.gstatic.com/s/e/notoemoji/latest/${cleanCps.join('_')}/512.webp`);
  }
  if (rawCps.length > 0) {
    candidates.add(`https://fonts.gstatic.com/s/e/notoemoji/latest/${rawCps.join('_')}/512.webp`);
  }
  return Array.from(candidates);
}

export function getEmojiLottieUrls(emoji: string): string[] {
  const rawCps: string[] = [];
  const cleanCps: string[] = [];
  for (const ch of emoji) {
    const cp = ch.codePointAt(0);
    if (!cp) continue;
    const hex = cp.toString(16).toLowerCase();
    rawCps.push(hex);
    if (hex !== 'fe0f' && hex !== 'fe0e') {
      cleanCps.push(hex);
    }
  }
  const candidates = new Set<string>();
  if (cleanCps.length > 0) {
    candidates.add(`https://fonts.gstatic.com/s/e/notoemoji/latest/${cleanCps.join('_')}/lottie.json`);
  }
  if (rawCps.length > 0) {
    candidates.add(`https://fonts.gstatic.com/s/e/notoemoji/latest/${rawCps.join('_')}/lottie.json`);
  }
  return Array.from(candidates);
}

const LOTTIE_CACHE_NAME = 'cg-noto-lottie-v1';
const FAILED_SESSION_KEY = 'cg_failed_lottie_v1';
const lottieDataCache = new Map<string, Record<string, unknown>>();
const failedLottieCache = new Set<string>(loadFailedFromSession());
const inFlightLottie = new Map<string, Promise<Record<string, unknown> | null>>();
type LottiePlayerModule = typeof import('lottie-web/build/player/lottie_light').default;
let lottiePlayerSync: LottiePlayerModule | null = null;
let lottiePlayerPromise: Promise<LottiePlayerModule> | null = null;
let cacheStoragePromise: Promise<Cache | null> | null = null;
let prewarmStarted = false;

function loadFailedFromSession(): string[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.sessionStorage.getItem(FAILED_SESSION_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function markEmojiLottieFailed(emoji: string): void {
  if (failedLottieCache.has(emoji)) return;
  failedLottieCache.add(emoji);
  try {
    if (typeof window !== 'undefined') {
      const compact = Array.from(failedLottieCache).slice(-120);
      window.sessionStorage.setItem(FAILED_SESSION_KEY, JSON.stringify(compact));
    }
  } catch {
    // Ignore storage quota
  }
}

function getCacheStorage(): Promise<Cache | null> {
  if (!cacheStoragePromise) {
    cacheStoragePromise = (async () => {
      try {
        if (typeof window !== 'undefined' && 'caches' in window) {
          return await window.caches.open(LOTTIE_CACHE_NAME);
        }
      } catch {
        // CacheStorage unavailable (e.g. restricted context)
      }
      return null;
    })();
  }
  return cacheStoragePromise;
}

export function getSyncLottiePlayer(): LottiePlayerModule | null {
  return lottiePlayerSync;
}

export function loadLottiePlayer(): Promise<LottiePlayerModule> {
  if (lottiePlayerSync) return Promise.resolve(lottiePlayerSync);
  if (!lottiePlayerPromise) {
    lottiePlayerPromise = import('lottie-web/build/player/lottie_light').then((mod) => {
      lottiePlayerSync = mod.default;
      return mod.default;
    });
  }
  return lottiePlayerPromise;
}

export function getCachedEmojiLottie(emoji: string): Record<string, unknown> | null {
  return lottieDataCache.get(emoji) || null;
}

export function isEmojiLottieFailed(emoji: string): boolean {
  return failedLottieCache.has(emoji);
}

async function fetchLottieJsonWithTimeout(
  url: string,
  cacheStorage: Cache | null,
  timeoutMs = 3500
): Promise<Record<string, unknown> | null> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      mode: 'cors',
      cache: 'force-cache',
      signal: controller?.signal,
    });
    if (!res.ok) return null;
    if (cacheStorage) {
      void cacheStorage.put(url, res.clone()).catch(() => {});
    }
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

export async function loadEmojiLottieData(
  emoji: string
): Promise<Record<string, unknown> | null> {
  const mem = lottieDataCache.get(emoji);
  if (mem) return mem;
  if (failedLottieCache.has(emoji)) return null;

  const existing = inFlightLottie.get(emoji);
  if (existing) return existing;

  const promise = (async (): Promise<Record<string, unknown> | null> => {
    const urls = getEmojiLottieUrls(emoji);
    if (urls.length === 0) {
      markEmojiLottieFailed(emoji);
      return null;
    }

    const cacheStorage = await getCacheStorage();
    if (cacheStorage) {
      try {
        const hits = await Promise.all(urls.map((url) => cacheStorage.match(url)));
        for (const hit of hits) {
          if (hit && hit.ok) {
            const json = (await hit.json()) as Record<string, unknown>;
            lottieDataCache.set(emoji, json);
            return json;
          }
        }
      } catch {
        // Proceed to network fetch
      }
    }

    // Try candidate URLs in parallel (clean + raw codepoints) so we don't pay sequential 404 latency
    if (urls.length === 1) {
      const json = await fetchLottieJsonWithTimeout(urls[0], cacheStorage);
      if (json) {
        lottieDataCache.set(emoji, json);
        return json;
      }
    } else {
      const results = await Promise.all(
        urls.map((url) => fetchLottieJsonWithTimeout(url, cacheStorage))
      );
      const found = results.find((r): r is Record<string, unknown> => r !== null);
      if (found) {
        lottieDataCache.set(emoji, found);
        return found;
      }
    }

    markEmojiLottieFailed(emoji);
    return null;
  })().finally(() => {
    inFlightLottie.delete(emoji);
  });

  inFlightLottie.set(emoji, promise);
  return promise;
}

export async function preloadEmojiAnimations(
  emojis: string[],
  concurrency = 8
): Promise<void> {
  void loadLottiePlayer().catch(() => {});
  const queue = Array.from(new Set(emojis)).filter(
    (em) => !lottieDataCache.has(em) && !failedLottieCache.has(em)
  );
  if (queue.length === 0) return;

  let idx = 0;
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (idx < queue.length) {
      const current = queue[idx++];
      if (current) {
        await loadEmojiLottieData(current);
      }
    }
  });
  await Promise.all(workers);
}

export function preloadStickerPacksAndPremium(): void {
  if (prewarmStarted) return;
  prewarmStarted = true;
  const priority = [
    ...QUICK_REACTIONS,
    ...PREMIUM_STATUS_EMOJIS,
    ...TELEGRAM_STICKER_PACKS[0].stickers,
  ];
  const secondary = [
    ...NFT_COLLECTIBLE_EMOJIS,
    ...TELEGRAM_STICKER_PACKS.slice(1).flatMap((p) => p.stickers),
  ];

  void preloadEmojiAnimations(priority, 8).then(() => {
    if (secondary.length > 0) {
      void preloadEmojiAnimations(secondary, 6).catch(() => {});
    }
  });
}

export type TelegramEmojiAnimKind =
  | 'heartbeat'
  | 'fire'
  | 'laugh'
  | 'cry'
  | 'celebrate'
  | 'rocket'
  | 'shock'
  | 'sparkle'
  | 'gesture'
  | 'bounce';

export function getEmojiAnimationProfile(emoji: string): {
  kind: TelegramEmojiAnimKind;
  glow: string;
  burstSet: string[];
} {
  if (['❤️', '❤️‍🔥', '🩷', '🩵', '💙', '💜', '🫶', '💔'].includes(emoji)) {
    return {
      kind: 'heartbeat',
      glow: 'rgba(244, 63, 94, 0.35)',
      burstSet: [emoji, '✨', '💖', '💕', '✨'],
    };
  }
  if (['🔥', '💥', '⚡'].includes(emoji)) {
    return {
      kind: 'fire',
      glow: 'rgba(249, 115, 22, 0.36)',
      burstSet: [emoji, '✨', '💥', '⚡', '🌟'],
    };
  }
  if (['😂', '🤣', '🤪', '😀', '😍', '🥰', '🤩'].includes(emoji)) {
    return {
      kind: 'laugh',
      glow: 'rgba(250, 204, 21, 0.32)',
      burstSet: [emoji, '✨', '⭐', '💫', '💛'],
    };
  }
  if (['😭', '😢', '🥹', '🫠'].includes(emoji)) {
    return {
      kind: 'cry',
      glow: 'rgba(56, 189, 248, 0.32)',
      burstSet: [emoji, '💧', '💦', '🩵', '✨'],
    };
  }
  if (['🎉', '🎊', '🥳', '🏆', '🥇', '💯'].includes(emoji)) {
    return {
      kind: 'celebrate',
      glow: 'rgba(168, 85, 247, 0.34)',
      burstSet: ['🎉', '🎊', '✨', '⭐', '🎈'],
    };
  }
  if (['🚀', '🛸', '🦋', '👻', '🌈'].includes(emoji)) {
    return {
      kind: 'rocket',
      glow: 'rgba(59, 130, 246, 0.34)',
      burstSet: [emoji, '✨', '💫', '⭐', '🌟'],
    };
  }
  if (['🤯', '😱', '😡', '💀'].includes(emoji)) {
    return {
      kind: 'shock',
      glow: 'rgba(239, 68, 68, 0.32)',
      burstSet: [emoji, '💥', '⚡', '💫', '💢'],
    };
  }
  if (['✨', '⭐', '🌟', '💎', '👑', '🌹', '🔮'].includes(emoji)) {
    return {
      kind: 'sparkle',
      glow: 'rgba(234, 179, 8, 0.35)',
      burstSet: [emoji, '✨', '🌟', '💫', '⭐'],
    };
  }
  if (['❄️'].includes(emoji)) {
    return {
      kind: 'sparkle',
      glow: 'rgba(34, 211, 238, 0.36)',
      burstSet: ['❄️', '✨', '💎', '💠', '🌟'],
    };
  }
  if (['🐉'].includes(emoji)) {
    return {
      kind: 'fire',
      glow: 'rgba(239, 68, 68, 0.36)',
      burstSet: ['🐉', '🔥', '✨', '⚡', '💥'],
    };
  }
  if (['🐸', '🐱', '🧢', '⌚'].includes(emoji)) {
    return {
      kind: 'bounce',
      glow: 'rgba(16, 185, 129, 0.34)',
      burstSet: [emoji, '✨', '⭐', '💫', '🎉'],
    };
  }
  if (['👍', '👎', '👏', '🙏', '🤝', '🫡', '💪', '👌', '✌️', '🤞'].includes(emoji)) {
    return {
      kind: 'gesture',
      glow: 'rgba(16, 185, 129, 0.28)',
      burstSet: [emoji, '✨', '⭐', '💫', '🔥'],
    };
  }
  return {
    kind: 'bounce',
    glow: 'rgba(51, 144, 236, 0.28)',
    burstSet: [emoji, '✨', '⭐', '💫', '✨'],
  };
}

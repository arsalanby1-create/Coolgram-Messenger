import type { AppLanguage } from '../types/messenger';

export interface TranslationResult {
  translatedText: string;
  detectedSourceLang: string;
}

const translationCache = new Map<string, TranslationResult>();

export async function translateMessageText(
  text: string,
  targetLang: AppLanguage
): Promise<TranslationResult> {
  const clean = (text || '').trim();
  if (!clean) {
    throw new Error('Empty text');
  }

  const cacheKey = `${targetLang}::${clean}`;
  const cached = translationCache.get(cacheKey);
  if (cached) return cached;

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);

  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
      targetLang
    )}&dt=t&q=${encodeURIComponent(clean)}`;

    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Translation request failed (${res.status})`);
    }

    const data: unknown = await res.json();
    if (!Array.isArray(data) || !Array.isArray(data[0])) {
      throw new Error('Invalid translation response');
    }

    const segments = data[0] as unknown[];
    const translatedText = segments
      .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
      .join('')
      .trim();

    if (!translatedText) {
      throw new Error('Empty translation result');
    }

    const detectedSourceLang =
      typeof data[2] === 'string' && data[2] ? data[2] : 'auto';

    const result: TranslationResult = {
      translatedText,
      detectedSourceLang,
    };

    if (translationCache.size > 300) {
      const firstKey = translationCache.keys().next().value;
      if (firstKey) translationCache.delete(firstKey);
    }
    translationCache.set(cacheKey, result);
    return result;
  } finally {
    window.clearTimeout(timeout);
  }
}

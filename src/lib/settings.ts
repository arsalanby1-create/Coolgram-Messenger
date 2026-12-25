import type { AppLanguage, AppSettings, ScheduledMessageItem } from '../types/messenger';

export function readStoredLanguage(): AppLanguage {
  try {
    const val = localStorage.getItem('tg_language');
    if (val === 'fa' || val === 'en' || val === 'ar') return val;
  } catch {
    // Ignore
  }
  return 'fa';
}

export function writeStoredLanguage(lang: AppLanguage): void {
  try {
    localStorage.setItem('tg_language', lang);
  } catch {
    // Ignore
  }
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  language: 'fa',
  textSize: 14,
  bubbleRadius: 16,
  wallpaper: 'classic',
  chatWallpapers: {},
  sendWithEnter: true,
  largeEmojis: true,
  inAppSounds: true,
  browserNotifications: false,
  showNotificationPreview: true,
  autoDownloadImages: true,
  autoDownloadVoice: true,
  autoDownloadFiles: false,
  autoLockMinutes: 0,
  inactivityDeleteMonths: 6,
  blockedUids: [],
  folders: [],
  autoThemeEnabled: false,
  autoThemeDarkStart: 20,
  autoThemeDarkEnd: 6,
  customAccentHex: '',
  hiddenChatIds: [],
};

export function loadAppSettings(uid: string): AppSettings {
  try {
    const raw = localStorage.getItem(`cg_settings_${uid}`);
    if (!raw) return { ...DEFAULT_APP_SETTINGS, language: readStoredLanguage() };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_APP_SETTINGS,
      ...parsed,
      language:
        parsed.language === 'fa' || parsed.language === 'en' || parsed.language === 'ar'
          ? parsed.language
          : readStoredLanguage(),
      chatWallpapers:
        parsed.chatWallpapers && typeof parsed.chatWallpapers === 'object' && !Array.isArray(parsed.chatWallpapers)
          ? parsed.chatWallpapers
          : {},
      blockedUids: Array.isArray(parsed.blockedUids) ? parsed.blockedUids : [],
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      autoThemeEnabled: Boolean(parsed.autoThemeEnabled),
      autoThemeDarkStart:
        typeof parsed.autoThemeDarkStart === 'number' &&
        parsed.autoThemeDarkStart >= 0 &&
        parsed.autoThemeDarkStart <= 23
          ? Math.floor(parsed.autoThemeDarkStart)
          : 20,
      autoThemeDarkEnd:
        typeof parsed.autoThemeDarkEnd === 'number' &&
        parsed.autoThemeDarkEnd >= 0 &&
        parsed.autoThemeDarkEnd <= 23
          ? Math.floor(parsed.autoThemeDarkEnd)
          : 6,
      customAccentHex:
        typeof parsed.customAccentHex === 'string' &&
        /^#[0-9a-fA-F]{6}$/.test(parsed.customAccentHex)
          ? parsed.customAccentHex.toLowerCase()
          : '',
      hiddenChatIds: Array.isArray(parsed.hiddenChatIds)
        ? parsed.hiddenChatIds.filter((id): id is string => typeof id === 'string')
        : [],
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS, language: readStoredLanguage() };
  }
}

export function saveAppSettings(uid: string, settings: AppSettings): void {
  try {
    localStorage.setItem(`cg_settings_${uid}`, JSON.stringify(settings));
  } catch {
    // Ignore quota errors
  }
}

export function loadScheduledMessages(uid: string): ScheduledMessageItem[] {
  try {
    const raw = localStorage.getItem(`cg_scheduled_${uid}`);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveScheduledMessages(uid: string, items: ScheduledMessageItem[]): void {
  try {
    localStorage.setItem(`cg_scheduled_${uid}`, JSON.stringify(items));
  } catch {
    // Ignore
  }
}

export function playTelegramSound(type: 'send' | 'receive'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const now = ctx.currentTime;
    if (type === 'send') {
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(840, now + 0.08);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    } else {
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(1020, now + 0.09);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.18);
    }
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 300);
  } catch {
    // Audio playback blocked before interaction
  }
}

export function showBrowserNotification(
  title: string,
  body: string,
  showPreview: boolean,
  lang: AppLanguage = 'fa'
): void {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible') return;
  const hiddenText =
    lang === 'en'
      ? 'New message received'
      : lang === 'ar'
      ? 'تم استلام رسالة جديدة'
      : 'یک پیام جدید دریافت شد';
  try {
    new Notification(title, {
      body: showPreview ? body : hiddenText,
      silent: false,
    });
  } catch {
    // Ignore if browser blocks Notification constructor
  }
}

export async function estimateStorageUsage(): Promise<{
  totalBytes: number;
  localStorageBytes: number;
  cacheBytes: number;
}> {
  let localStorageBytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      const v = localStorage.getItem(k) || '';
      localStorageBytes += (k.length + v.length) * 2;
    }
  } catch {
    // Ignore
  }

  let cacheBytes = 0;
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      cacheBytes = est.usage || 0;
    }
  } catch {
    // Ignore
  }

  return {
    totalBytes: localStorageBytes + cacheBytes,
    localStorageBytes,
    cacheBytes,
  };
}

export async function clearAppMediaCache(uid: string): Promise<void> {
  try {
    const preserveKeys = new Set([
      'tg_theme',
      'tg_language',
      `tg_passcode_${uid}`,
      `cg_settings_${uid}`,
      `cg_scheduled_${uid}`,
      `cg_needs_lang_${uid}`,
      `cg_left_${uid}_official_telegram_news`,
    ]);
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && !preserveKeys.has(key) && !key.startsWith('firebase:')) {
        toRemove.push(key);
      }
    }
    toRemove.forEach((k) => localStorage.removeItem(k));

    if ('caches' in window) {
      const names = await caches.keys();
      await Promise.all(names.map((n) => caches.delete(n)));
    }
  } catch {
    // Non-fatal
  }
}

export function formatLastSeenText(
  ts: { toDate: () => Date } | null | undefined,
  privacy: 'everybody' | 'nobody' = 'everybody',
  lang: AppLanguage = 'fa'
): string {
  if (privacy === 'nobody' || !ts || typeof ts.toDate !== 'function') {
    return lang === 'en'
      ? 'Last seen recently'
      : lang === 'ar'
      ? 'آخر ظهور مؤخراً'
      : 'آخرین بازدید اخیراً';
  }
  const date = ts.toDate();
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 120) {
    return lang === 'en' ? 'Online' : lang === 'ar' ? 'متصل الآن' : 'آنلاین';
  }
  if (diffSec < 3600) {
    const mins = Math.floor(diffSec / 60);
    return lang === 'en'
      ? `Last seen ${mins}m ago`
      : lang === 'ar'
      ? `آخر ظهور قبل ${mins} دقيقة`
      : `آخرین بازدید ${mins} دقیقه پیش`;
  }
  const locale = lang === 'en' ? 'en-US' : lang === 'ar' ? 'ar-SA' : 'fa-IR';
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();
  if (isToday) {
    const timeStr = date.toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
    });
    return lang === 'en'
      ? `Last seen today at ${timeStr}`
      : lang === 'ar'
      ? `آخر ظهور اليوم الساعة ${timeStr}`
      : `آخرین بازدید امروز ساعت ${timeStr}`;
  }
  const dateStr = date.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
  });
  return lang === 'en'
    ? `Last seen ${dateStr}`
    : lang === 'ar'
    ? `آخر ظهور ${dateStr}`
    : `آخرین بازدید ${dateStr}`;
}

export function getDeviceSessionLabel(lang: AppLanguage = 'fa'): {
  browser: string;
  os: string;
} {
  const ua = navigator.userAgent;
  let browser =
    lang === 'en' ? 'Web Browser' : lang === 'ar' ? 'متصفح الويب' : 'مرورگر وب';
  if (ua.includes('Edg')) browser = 'Microsoft Edge';
  else if (ua.includes('Chrome')) browser = 'Google Chrome';
  else if (ua.includes('Firefox')) browser = 'Mozilla Firefox';
  else if (ua.includes('Safari')) browser = 'Apple Safari';

  let os = lang === 'en' ? 'Web Device' : lang === 'ar' ? 'جهاز ويب' : 'دستگاه وب';
  if (ua.includes('Windows')) os = 'Windows';
  else if (ua.includes('Mac')) os = 'macOS';
  else if (ua.includes('Android')) os = 'Android';
  else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS';
  else if (ua.includes('Linux')) os = 'Linux';

  return { browser, os };
}

export function isScheduledDarkHour(
  hour: number,
  startHour = 20,
  endHour = 6
): boolean {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  const s = ((Math.floor(startHour) % 24) + 24) % 24;
  const e = ((Math.floor(endHour) % 24) + 24) % 24;
  if (s === e) return false;
  if (s < e) return h >= s && h < e;
  return h >= s || h < e;
}

function darkenHex(hex: string, factor = 0.86): string {
  const clean = hex.replace('#', '');
  const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function applyCustomAccentTheme(
  customHex: string | undefined,
  fallbackPreset: string
): void {
  const root = document.documentElement;
  if (customHex && /^#[0-9a-fA-F]{6}$/.test(customHex)) {
    const normalized = customHex.toLowerCase();
    root.removeAttribute('data-accent');
    root.style.setProperty('--tg-accent', normalized);
    root.style.setProperty('--tg-accent-hover', darkenHex(normalized, 0.86));
    root.style.setProperty('--tg-accent-soft', hexToRgba(normalized, 0.14));
  } else {
    root.style.removeProperty('--tg-accent');
    root.style.removeProperty('--tg-accent-hover');
    root.style.removeProperty('--tg-accent-soft');
    root.setAttribute('data-accent', fallbackPreset || 'blue');
  }
}

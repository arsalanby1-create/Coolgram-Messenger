import React, { useMemo } from 'react';
import { ExternalLink, Globe } from 'lucide-react';
import { useTranslation } from '../lib/i18n';

const URL_EXTRACT_REGEX = /(https?:\/\/[^\s<>"'`)\]]+)/i;

function parseFirstSafeUrl(text: string): {
  href: string;
  host: string;
  pathLabel: string;
  brand: { label: string; colorClass: string };
} | null {
  if (!text) return null;
  const match = text.match(URL_EXTRACT_REGEX);
  if (!match) return null;
  const raw = match[1].replace(/[.,!?;:]+$/, '');
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.replace(/^www\./, '');
    const lower = host.toLowerCase();
    let brand = { label: 'WEB', colorClass: 'bg-[var(--tg-accent)]' };
    if (lower.includes('youtube.com') || lower === 'youtu.be') {
      brand = { label: 'YT', colorClass: 'bg-rose-600' };
    } else if (lower.includes('github.com')) {
      brand = { label: 'GH', colorClass: 'bg-slate-800 dark:bg-slate-600' };
    } else if (lower === 't.me' || lower.includes('telegram.org')) {
      brand = { label: 'TG', colorClass: 'bg-sky-500' };
    } else if (lower === 'x.com' || lower.includes('twitter.com')) {
      brand = { label: 'X', colorClass: 'bg-neutral-900 dark:bg-neutral-700' };
    } else if (lower.includes('instagram.com')) {
      brand = { label: 'IG', colorClass: 'bg-pink-600' };
    }
    const cleanPath =
      parsed.pathname && parsed.pathname !== '/'
        ? `${parsed.pathname}${parsed.search}`.slice(0, 72)
        : parsed.origin;

    return {
      href: parsed.toString(),
      host,
      pathLabel: cleanPath,
      brand,
    };
  } catch {
    return null;
  }
}

export function LinkPreviewCard({ text }: { text: string }) {
  const { t } = useTranslation();
  const info = useMemo(() => parseFirstSafeUrl(text), [text]);
  if (!info) return null;

  return (
    <a
      href={info.href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      dir="ltr"
      className="mt-1.5 flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl border-s-2 border-[var(--tg-accent)] bg-black/5 dark:bg-white/6 hover:bg-black/10 dark:hover:bg-white/10 transition-colors text-start group"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className={`w-8 h-8 rounded-lg ${info.brand.colorClass} text-white text-[10px] font-bold flex items-center justify-center shrink-0`}
        >
          {info.brand.label === 'WEB' ? <Globe className="w-4 h-4" /> : info.brand.label}
        </div>
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[var(--tg-accent)] truncate">
            {info.host}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] truncate font-latin">
            {info.pathLabel}
          </div>
        </div>
      </div>
      <span
        title={t.openLink}
        className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 group-hover:text-[var(--tg-accent)] shrink-0"
      >
        <ExternalLink className="w-3.5 h-3.5" />
      </span>
    </a>
  );
}

import React, { useState } from 'react';
import { useTranslation } from '../lib/i18n';

interface Token {
  type: 'text' | 'bold' | 'italic' | 'code' | 'spoiler' | 'link';
  value: string;
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let lastIndex = 0;
  // Clean safer regex for ||spoiler||, **bold**, __italic__, `code`, URLs
  const rx = /(\|\|[^|\n]+?\|\||\*\*[^*\n]+?\*\*|__[^_\n]+?__|`[^`\n]+?`|https?:\/\/[^\s<]+)/g;
  let match: RegExpExecArray | null;
  while ((match = rx.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: input.slice(lastIndex, match.index) });
    }
    const m = match[0];
    if (m.startsWith('||') && m.endsWith('||') && m.length > 4) {
      tokens.push({ type: 'spoiler', value: m.slice(2, -2) });
    } else if (m.startsWith('**') && m.endsWith('**') && m.length > 4) {
      tokens.push({ type: 'bold', value: m.slice(2, -2) });
    } else if (m.startsWith('__') && m.endsWith('__') && m.length > 4) {
      tokens.push({ type: 'italic', value: m.slice(2, -2) });
    } else if (m.startsWith('`') && m.endsWith('`') && m.length > 2) {
      tokens.push({ type: 'code', value: m.slice(1, -1) });
    } else if (m.startsWith('http://') || m.startsWith('https://')) {
      const cleaned = m.replace(/[.,!?;:)\]]+$/, '');
      const trailing = m.slice(cleaned.length);
      try {
        const parsed = new URL(cleaned);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          tokens.push({ type: 'link', value: parsed.toString() });
        } else {
          tokens.push({ type: 'text', value: cleaned });
        }
      } catch {
        tokens.push({ type: 'text', value: cleaned });
      }
      if (trailing) {
        tokens.push({ type: 'text', value: trailing });
      }
    } else {
      tokens.push({ type: 'text', value: m });
    }
    lastIndex = match.index + m.length;
  }
  if (lastIndex < input.length) {
    tokens.push({ type: 'text', value: input.slice(lastIndex) });
  }
  return tokens;
}

function SpoilerSpan({ text }: { text: string }) {
  const [revealed, setRevealed] = useState(false);
  const { t } = useTranslation();
  return (
    <span
      onClick={(e) => {
        e.stopPropagation();
        setRevealed((v) => !v);
      }}
      title={revealed ? t.hideSpoilerTitle : t.revealSpoilerTitle}
      className={`tg-spoiler ${revealed ? 'revealed' : ''}`}
    >
      {text}
    </span>
  );
}

export function TelegramRichText({
  text,
  fontSize = 14,
}: {
  text: string;
  fontSize?: number;
}) {
  const { t } = useTranslation();
  const tokens = React.useMemo(() => tokenize(text), [text]);

  return (
    <p
      className="leading-relaxed whitespace-pre-wrap break-words"
      style={{ fontSize: `${fontSize}px` }}
    >
      {tokens.map((tok, i) => {
        if (tok.type === 'bold') {
          return (
            <strong key={i} className="font-bold">
              {tok.value}
            </strong>
          );
        }
        if (tok.type === 'italic') {
          return (
            <em key={i} className="italic">
              {tok.value}
            </em>
          );
        }
        if (tok.type === 'code') {
          return (
            <code
              key={i}
              onClick={(e) => {
                e.stopPropagation();
                navigator.clipboard?.writeText(tok.value).catch(() => {});
              }}
              title={t.copyCodeTitle}
              dir="ltr"
              className="px-1.5 py-0.5 rounded bg-black/8 dark:bg-white/12 font-mono-nums text-[0.9em] cursor-pointer"
            >
              {tok.value}
            </code>
          );
        }
        if (tok.type === 'spoiler') {
          return <SpoilerSpan key={i} text={tok.value} />;
        }
        if (tok.type === 'link') {
          return (
            <a
              key={i}
              href={tok.value}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              dir="ltr"
              className="underline text-[var(--tg-accent)] hover:opacity-80 break-all"
            >
              {tok.value}
            </a>
          );
        }
        return <React.Fragment key={i}>{tok.value}</React.Fragment>;
      })}
    </p>
  );
}

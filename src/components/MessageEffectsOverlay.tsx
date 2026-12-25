import React, { useEffect, useMemo } from 'react';
import { MessageEffectId } from '../types/messenger';

export interface MessageEffectMeta {
  id: MessageEffectId;
  emoji: string;
  labelKey: 'effectHearts' | 'effectSnow' | 'effectFireworks' | 'effectConfetti' | 'effectSparkles';
}

export const MESSAGE_EFFECTS: MessageEffectMeta[] = [
  { id: 'hearts', emoji: '❤️', labelKey: 'effectHearts' },
  { id: 'fireworks', emoji: '🎆', labelKey: 'effectFireworks' },
  { id: 'confetti', emoji: '🎉', labelKey: 'effectConfetti' },
  { id: 'sparkles', emoji: '✨', labelKey: 'effectSparkles' },
  { id: 'snow', emoji: '❄️', labelKey: 'effectSnow' },
];

export function getEffectEmoji(effect?: MessageEffectId): string {
  return MESSAGE_EFFECTS.find((e) => e.id === effect)?.emoji || '✨';
}

interface ParticleSpec {
  id: number;
  char: string;
  leftPct: number;
  topPct: number;
  dx: number;
  dy: number;
  delayMs: number;
  durationMs: number;
  scale: number;
  rotDeg: number;
}

const CHAR_POOLS: Record<MessageEffectId, string[]> = {
  hearts: ['❤️', '💖', '💕', '💗', '💓'],
  snow: ['❄️', '❅', '❆', '🤍', '❄️'],
  fireworks: ['🎆', '✨', '💥', '🌟', '🎇'],
  confetti: ['🎉', '🎊', '🎈', '✨', '🟡'],
  sparkles: ['✨', '🌟', '💫', '⭐', '🪄'],
};

interface MessageEffectsOverlayProps {
  active: { id: string; effect: MessageEffectId } | null;
  onComplete: () => void;
}

export const MessageEffectsOverlay: React.FC<MessageEffectsOverlayProps> = ({
  active,
  onComplete,
}) => {
  useEffect(() => {
    if (!active) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(onComplete, reduced ? 400 : 2300);
    return () => window.clearTimeout(timer);
  }, [active, onComplete]);

  const particles = useMemo<ParticleSpec[]>(() => {
    if (!active) return [];
    const pool = CHAR_POOLS[active.effect] || CHAR_POOLS.sparkles;
    const count = active.effect === 'snow' ? 34 : 30;
    return Array.from({ length: count }, (_, idx) => {
      const seed = (idx * 37 + active.id.length * 13) % 100;
      const isFalling = active.effect === 'snow' || active.effect === 'confetti';
      const isBurst = active.effect === 'fireworks' || active.effect === 'sparkles';
      const angle = (idx / count) * Math.PI * 2;
      const radius = isBurst ? 110 + (seed % 140) : 40 + (seed % 60);

      return {
        id: idx,
        char: pool[idx % pool.length],
        leftPct: isBurst ? 50 + ((seed % 24) - 12) : 6 + ((idx * 19 + seed) % 88),
        topPct: isFalling ? -8 - (seed % 18) : isBurst ? 48 + ((seed % 20) - 10) : 88 + (seed % 12),
        dx: isBurst ? Math.round(Math.cos(angle) * radius) : Math.round(((seed % 30) - 15) * 3),
        dy: isFalling
          ? Math.round(420 + (seed % 240))
          : isBurst
          ? Math.round(Math.sin(angle) * radius)
          : -Math.round(360 + (seed % 240)),
        delayMs: (idx * 45) % 420,
        durationMs: 1450 + ((seed * 7) % 650),
        scale: 0.85 + ((seed % 6) * 0.14),
        rotDeg: ((seed % 12) - 6) * 28,
      };
    });
  }, [active]);

  if (!active) return null;

  return (
    <div
      key={active.id}
      aria-hidden="true"
      className="fixed inset-0 z-[75] pointer-events-none overflow-hidden select-none"
    >
      {particles.map((p) => (
        <span
          key={p.id}
          className="tg-effect-particle absolute inline-block will-change-transform"
          style={
            {
              left: `${p.leftPct}%`,
              top: `${p.topPct}%`,
              fontSize: `${Math.round(22 * p.scale)}px`,
              animationDelay: `${p.delayMs}ms`,
              animationDuration: `${p.durationMs}ms`,
              '--tg-dx': `${p.dx}px`,
              '--tg-dy': `${p.dy}px`,
              '--tg-rot': `${p.rotDeg}deg`,
            } as React.CSSProperties
          }
        >
          {p.char}
        </span>
      ))}
    </div>
  );
};

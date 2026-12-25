import React, { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import type { DiceEmoji } from '../types/messenger';

export function decodeSlotReels(value: number): [string, string, string] {
  const symbols = ['🍒', '🍋', '🍇', '7️⃣'];
  const v = Math.max(0, (value || 1) - 1);
  return [
    symbols[Math.floor(v / 16) % 4],
    symbols[Math.floor(v / 4) % 4],
    symbols[v % 4],
  ];
}

let sharedGameAudioCtx: AudioContext | null = null;
function getGameAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedGameAudioCtx || sharedGameAudioCtx.state === 'closed') {
    sharedGameAudioCtx = new Ctx();
  }
  if (sharedGameAudioCtx.state === 'suspended') {
    sharedGameAudioCtx.resume().catch(() => {});
  }
  return sharedGameAudioCtx;
}

export function playGameCue(kind: 'tick' | 'win' | 'lose'): void {
  const ctx = getGameAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const playTone = (freq: number, start: number, dur: number, type: OscillatorType, gainVal: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainVal, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  };

  if (kind === 'tick') {
    playTone(540 + Math.random() * 140, now, 0.045, 'triangle', 0.035);
  } else if (kind === 'win') {
    playTone(523.25, now, 0.12, 'triangle', 0.07);
    playTone(659.25, now + 0.08, 0.14, 'triangle', 0.07);
    playTone(783.99, now + 0.16, 0.24, 'sine', 0.08);
  } else {
    playTone(290, now, 0.14, 'sine', 0.045);
    playTone(220, now + 0.11, 0.18, 'sine', 0.04);
  }
}

const DIE_PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

function DiceStage({
  value,
  rolling,
  replayNonce,
  size,
}: {
  value: number;
  rolling: boolean;
  replayNonce: number;
  size: 'sm' | 'lg';
}) {
  const gradId = useId();
  const targetFace = Math.max(1, Math.min(6, value || 1));
  const [displayFace, setDisplayFace] = useState(targetFace);

  useEffect(() => {
    if (!rolling) {
      setDisplayFace(targetFace);
      return;
    }
    let step = 0;
    const seq = [((targetFace + 1) % 6) + 1, ((targetFace + 3) % 6) + 1, ((targetFace + 4) % 6) + 1, ((targetFace + 2) % 6) + 1, targetFace];
    setDisplayFace(seq[0]);
    const id = window.setInterval(() => {
      step += 1;
      if (step < seq.length) {
        setDisplayFace(seq[step]);
      } else {
        setDisplayFace(targetFace);
      }
    }, 175);
    return () => window.clearInterval(id);
  }, [rolling, targetFace, replayNonce]);

  const pips = DIE_PIPS[displayFace] || DIE_PIPS[1];
  const isSix = !rolling && targetFace === 6;
  const dim = size === 'sm' ? 'w-14 h-14' : 'w-20 h-20';
  const dieDim = size === 'sm' ? 'w-10 h-10' : 'w-14 h-14';

  return (
    <div
      className={`relative ${dim} rounded-2xl overflow-hidden flex items-center justify-center shrink-0 border ${
        isSix
          ? 'bg-gradient-to-br from-[#0F5132] via-[#13653F] to-[#0A3622] border-amber-400/70 shadow-md shadow-amber-500/20'
          : 'bg-gradient-to-br from-[#0F5132] via-[#10462D] to-[#0A2E1E] border-emerald-400/25'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_35%_30%,rgba(255,255,255,0.16),transparent_65%)]"
      />
      <motion.div
        key={`${replayNonce}_${rolling ? 'r' : 's'}`}
        initial={rolling ? { y: -14, rotate: -140, scale: 0.72 } : { scale: 0.92 }}
        animate={
          rolling
            ? {
                y: [0, -10, 4, -5, 0],
                rotate: [0, 120, 250, 340, 360],
                scale: [0.88, 1.12, 0.96, 1.05, 1],
              }
            : { y: 0, rotate: 0, scale: [1.08, 0.98, 1] }
        }
        transition={{ duration: rolling ? 0.9 : 0.25, ease: [0.16, 1, 0.3, 1] }}
        className={`${dieDim} relative`}
      >
        <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-md">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#E2E8F0" />
            </linearGradient>
          </defs>
          <rect
            x="6"
            y="6"
            width="88"
            height="88"
            rx="20"
            fill={`url(#${gradId})`}
            stroke={isSix ? '#F59E0B' : '#CBD5E1'}
            strokeWidth={isSix ? '4' : '2.5'}
          />
          {pips.map(([cx, cy], idx) => (
            <circle
              key={idx}
              cx={cx}
              cy={cy}
              r={displayFace === 1 ? 11.5 : 8.5}
              fill={displayFace === 1 || isSix ? '#DC2626' : '#0F172A'}
            />
          ))}
        </svg>
      </motion.div>
    </div>
  );
}

const REEL_SYMBOLS = ['🍒', '🍋', '🍇', '7️⃣'];

function SlotReelColumn({
  targetSymbol,
  spinning,
  delayStopMs,
  replayNonce,
  compact,
}: {
  targetSymbol: string;
  spinning: boolean;
  delayStopMs: number;
  replayNonce: number;
  compact: boolean;
}) {
  const [stopped, setStopped] = useState(!spinning);
  const [tickIdx, setTickIdx] = useState(0);

  useEffect(() => {
    if (!spinning) {
      setStopped(true);
      return;
    }
    setStopped(false);
    const spinTimer = window.setInterval(() => {
      setTickIdx((n) => (n + 1) % REEL_SYMBOLS.length);
    }, 95);
    const stopTimer = window.setTimeout(() => {
      window.clearInterval(spinTimer);
      setStopped(true);
    }, delayStopMs);
    return () => {
      window.clearInterval(spinTimer);
      window.clearTimeout(stopTimer);
    };
  }, [spinning, delayStopMs, replayNonce]);

  const shown = stopped ? targetSymbol : REEL_SYMBOLS[tickIdx];

  return (
    <div
      className={`relative overflow-hidden rounded-lg bg-gradient-to-b from-slate-900 via-white to-slate-200 dark:from-slate-950 dark:via-slate-800 dark:to-slate-900 border border-amber-400/35 flex items-center justify-center shadow-inner ${
        compact ? 'w-5 h-7 text-xs' : 'w-9 h-12 text-xl'
      }`}
    >
      <motion.span
        key={`${shown}_${stopped ? 'done' : tickIdx}`}
        initial={stopped ? { y: -12, scale: 1.15 } : { y: -10, opacity: 0.7 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        transition={{ duration: stopped ? 0.22 : 0.08 }}
        className="leading-none select-none"
      >
        {shown}
      </motion.span>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-2 bg-gradient-to-b from-black/25 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-2 bg-gradient-to-t from-black/25 to-transparent"
      />
    </div>
  );
}

function SlotStage({
  value,
  rolling,
  replayNonce,
  size,
}: {
  value: number;
  rolling: boolean;
  replayNonce: number;
  size: 'sm' | 'lg';
}) {
  const [r1, r2, r3] = decodeSlotReels(value);
  const compact = size === 'sm';
  const isJackpot = !rolling && r1 === r2 && r2 === r3;

  return (
    <div
      className={`relative rounded-2xl border overflow-hidden flex items-center gap-1 shrink-0 ${
        compact ? 'px-1.5 py-2' : 'px-2.5 py-2.5'
      } ${
        isJackpot
          ? 'bg-gradient-to-br from-[#3B0764] via-[#4C1D95] to-[#1E1B4B] border-amber-400 shadow-md shadow-amber-500/25'
          : 'bg-gradient-to-br from-[#1E293B] via-[#0F172A] to-[#020617] border-amber-400/35'
      }`}
    >
      <div className="flex items-center gap-1">
        <SlotReelColumn
          targetSymbol={r1}
          spinning={rolling}
          delayStopMs={420}
          replayNonce={replayNonce}
          compact={compact}
        />
        <SlotReelColumn
          targetSymbol={r2}
          spinning={rolling}
          delayStopMs={700}
          replayNonce={replayNonce}
          compact={compact}
        />
        <SlotReelColumn
          targetSymbol={r3}
          spinning={rolling}
          delayStopMs={960}
          replayNonce={replayNonce}
          compact={compact}
        />
      </div>
      {!compact && (
        <motion.div
          key={`lever_${replayNonce}`}
          animate={rolling ? { rotate: [0, 36, -6, 0] } : { rotate: 0 }}
          transition={{ duration: 0.45 }}
          style={{ transformOrigin: 'bottom center' }}
          className="ms-0.5 flex flex-col items-center"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500 border border-rose-200 shadow-xs" />
          <span className="w-1 h-6 rounded-full bg-slate-400" />
        </motion.div>
      )}
    </div>
  );
}

function DartStage({
  value,
  rolling,
  replayNonce,
  size,
}: {
  value: number;
  rolling: boolean;
  replayNonce: number;
  size: 'sm' | 'lg';
}) {
  const score = Math.max(1, Math.min(6, value || 1));
  const hitCoords: Record<number, { x: number; y: number }> = {
    1: { x: 84, y: 24 },
    2: { x: 74, y: 69 },
    3: { x: 30, y: 64 },
    4: { x: 64, y: 40 },
    5: { x: 58, y: 48 },
    6: { x: 50, y: 50 },
  };
  const target = hitCoords[score];
  const dim = size === 'sm' ? 'w-14 h-14' : 'w-20 h-20';
  const isBullseye = !rolling && score === 6;

  return (
    <div
      className={`relative ${dim} rounded-2xl overflow-hidden flex items-center justify-center shrink-0 border ${
        isBullseye
          ? 'bg-gradient-to-br from-[#0F172A] to-[#1E293B] border-amber-400/70 shadow-md shadow-amber-500/20'
          : 'bg-gradient-to-br from-[#0F172A] to-[#1E293B] border-slate-600/50'
      }`}
    >
      <svg viewBox="0 0 100 100" className="w-[88%] h-[88%]">
        <circle cx="50" cy="50" r="44" fill="#0F172A" stroke="#CBD5E1" strokeWidth="2.5" />
        <circle cx="50" cy="50" r="36" fill="#F8FAFC" />
        <circle cx="50" cy="50" r="28" fill="#DC2626" />
        <circle cx="50" cy="50" r="20" fill="#F8FAFC" />
        <circle cx="50" cy="50" r="12" fill="#10B981" />
        <circle cx="50" cy="50" r="5.5" fill="#DC2626" />

        {/* Crosshair wire accents */}
        <line x1="50" y1="6" x2="50" y2="94" stroke="rgba(15,23,42,0.22)" strokeWidth="1" />
        <line x1="6" y1="50" x2="94" y2="50" stroke="rgba(15,23,42,0.22)" strokeWidth="1" />

        {/* Animated Dart */}
        <motion.g
          key={`dart_${replayNonce}_${score}`}
          initial={{ x: -34, y: -38, scale: 1.9, opacity: 0.25 }}
          animate={
            rolling
              ? { x: [target.x - 36, target.x + 4, target.x], y: [target.y - 38, target.y - 4, target.y], scale: [1.75, 0.92, 1], opacity: 1 }
              : { x: target.x, y: target.y, scale: 1, opacity: 1 }
          }
          transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
        >
          <circle cx="0" cy="0" r="3.2" fill="#0F172A" />
          <line x1="0" y1="0" x2="12" y2="-13" stroke="#F59E0B" strokeWidth="3.2" strokeLinecap="round" />
          <polygon points="9,-10 17,-12 13,-18" fill="#38BDF8" />
          <polygon points="9,-10 11,-19 16,-15" fill="#0284C7" />
        </motion.g>

        {isBullseye && (
          <motion.circle
            cx="50"
            cy="50"
            r="9"
            fill="none"
            stroke="#F59E0B"
            strokeWidth="2.5"
            initial={{ scale: 0.6, opacity: 1 }}
            animate={{ scale: 2.2, opacity: 0 }}
            transition={{ duration: 0.75, repeat: Infinity }}
          />
        )}
      </svg>
    </div>
  );
}

function BowlingStage({
  value,
  rolling,
  replayNonce,
  size,
}: {
  value: number;
  rolling: boolean;
  replayNonce: number;
  size: 'sm' | 'lg';
}) {
  const score = Math.max(1, Math.min(6, value || 1));
  const knockedCount = score === 6 ? 10 : score === 5 ? 8 : score === 4 ? 6 : score === 3 ? 4 : score === 2 ? 2 : 1;
  const pins = [
    { x: 50, y: 38 },
    { x: 42, y: 30 },
    { x: 58, y: 30 },
    { x: 34, y: 22 },
    { x: 50, y: 22 },
    { x: 66, y: 22 },
    { x: 26, y: 14 },
    { x: 42, y: 14 },
    { x: 58, y: 14 },
    { x: 74, y: 14 },
  ];
  const dim = size === 'sm' ? 'w-14 h-14' : 'w-20 h-20';
  const isStrike = !rolling && score === 6;

  return (
    <div
      className={`relative ${dim} rounded-2xl overflow-hidden flex items-center justify-center shrink-0 border ${
        isStrike
          ? 'bg-gradient-to-b from-[#3E2723] to-[#5D4037] border-amber-400/75 shadow-md shadow-amber-500/20'
          : 'bg-gradient-to-b from-[#1E293B] to-[#3E2723] border-amber-300/30'
      }`}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full">
        {/* Bowling lane perspective */}
        <polygon points="18,6 82,6 96,98 4,98" fill="#D97706" opacity="0.28" />
        <polygon points="24,6 76,6 88,98 12,98" fill="#FDE68A" opacity="0.22" />
        <line x1="50" y1="36" x2="50" y2="94" stroke="rgba(255,255,255,0.22)" strokeDasharray="4 4" strokeWidth="1.5" />

        {/* Pins */}
        {pins.map((pin, idx) => {
          const isDown = idx < knockedCount;
          const scatterX = idx % 2 === 0 ? -14 - idx * 1.4 : 14 + idx * 1.4;
          const scatterY = -10 - (idx % 3) * 3;
          const scatterRot = idx % 2 === 0 ? -55 : 55;
          return (
            <motion.g
              key={`${replayNonce}_pin_${idx}`}
              initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
              animate={
                isDown
                  ? { x: scatterX, y: scatterY, rotate: scatterRot, opacity: 0.28 }
                  : { x: 0, y: 0, rotate: 0, opacity: 1 }
              }
              transition={{ delay: rolling ? 0.48 : 0.35, duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
              style={{ transformOrigin: `${pin.x}px ${pin.y}px` }}
            >
              <ellipse cx={pin.x} cy={pin.y} rx="3.4" ry="5.2" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="0.9" />
              <rect x={pin.x - 2.6} y={pin.y - 2.2} width="5.2" height="1.6" fill="#DC2626" />
            </motion.g>
          );
        })}

        {/* Bowling Ball */}
        <motion.g
          key={`ball_${replayNonce}_${score}`}
          initial={{ y: 42, scale: 1.35 }}
          animate={{ y: 0, scale: 0.72 }}
          transition={{ duration: 0.68, ease: [0.22, 1, 0.36, 1] }}
        >
          <circle
            cx={score === 1 ? 66 : 50}
            cy={46}
            r="10"
            fill="#0F172A"
            stroke="#38BDF8"
            strokeWidth="2"
          />
          <circle cx={(score === 1 ? 66 : 50) - 2} cy={43} r="1.4" fill="#E2E8F0" />
          <circle cx={(score === 1 ? 66 : 50) + 2} cy={43} r="1.4" fill="#E2E8F0" />
          <circle cx={score === 1 ? 66 : 50} cy={47} r="1.4" fill="#E2E8F0" />
        </motion.g>
      </svg>
    </div>
  );
}

function SoccerStage({
  value,
  rolling,
  replayNonce,
  size,
}: {
  value: number;
  rolling: boolean;
  replayNonce: number;
  size: 'sm' | 'lg';
}) {
  const score = Math.max(1, Math.min(5, value || 1));
  const isGoal = score >= 4;
  const ballTarget =
    score === 5
      ? { x: 72, y: 27 }
      : score === 4
      ? { x: 26, y: 31 }
      : score === 3
      ? { x: 50, y: 32 }
      : score === 2
      ? { x: 14, y: 18 }
      : { x: 84, y: 14 };
  const keeperTargetX = isGoal ? (score === 5 ? -14 : 14) : ballTarget.x - 50;
  const dim = size === 'sm' ? 'w-14 h-14' : 'w-20 h-20';

  return (
    <div
      className={`relative ${dim} rounded-2xl overflow-hidden flex items-center justify-center shrink-0 border ${
        !rolling && isGoal
          ? 'bg-gradient-to-b from-[#064E3B] to-[#0F5132] border-emerald-400/75 shadow-md shadow-emerald-500/20'
          : 'bg-gradient-to-b from-[#0F5132] to-[#0A3622] border-emerald-400/30'
      }`}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full">
        {/* Goal Net */}
        <rect x="16" y="16" width="68" height="34" fill="rgba(255,255,255,0.08)" stroke="#FFFFFF" strokeWidth="3" rx="2" />
        <line x1="33" y1="16" x2="33" y2="50" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
        <line x1="50" y1="16" x2="50" y2="50" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
        <line x1="67" y1="16" x2="67" y2="50" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
        <line x1="16" y1="33" x2="84" y2="33" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />

        {/* Penalty line */}
        <line x1="8" y1="86" x2="92" y2="86" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" />

        {/* Keeper */}
        <motion.g
          key={`keeper_${replayNonce}_${score}`}
          initial={{ x: 0, y: 0 }}
          animate={{ x: keeperTargetX, y: isGoal ? 2 : -4 }}
          transition={{ delay: 0.25, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        >
          <circle cx="50" cy="36" r="4.5" fill="#FDE047" />
          <rect x="44" y="41" width="12" height="11" rx="3" fill="#F59E0B" />
        </motion.g>

        {/* Soccer Ball */}
        <motion.g
          key={`soccer_${replayNonce}_${score}`}
          initial={{ x: 50, y: 84, scale: 1.35, rotate: 0 }}
          animate={{
            x: ballTarget.x,
            y: ballTarget.y,
            scale: 0.78,
            rotate: isGoal ? 360 : -180,
          }}
          transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
        >
          <circle cx="0" cy="0" r="8.5" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.5" />
          <polygon points="0,-4 3.8,-1.2 2.4,3.2 -2.4,3.2 -3.8,-1.2" fill="#0F172A" />
        </motion.g>
      </svg>
    </div>
  );
}

interface GameStageVisualProps {
  emoji: DiceEmoji;
  value: number;
  rolling: boolean;
  replayNonce: number;
  size?: 'sm' | 'lg';
}

export function GameStageVisual({
  emoji,
  value,
  rolling,
  replayNonce,
  size = 'lg',
}: GameStageVisualProps) {
  const prevRollingRef = useRef(rolling);

  useEffect(() => {
    prevRollingRef.current = rolling;
  }, [rolling]);

  if (emoji === '🎰') {
    return <SlotStage value={value} rolling={rolling} replayNonce={replayNonce} size={size} />;
  }
  if (emoji === '🎯') {
    return <DartStage value={value} rolling={rolling} replayNonce={replayNonce} size={size} />;
  }
  if (emoji === '🎳') {
    return <BowlingStage value={value} rolling={rolling} replayNonce={replayNonce} size={size} />;
  }
  if (emoji === '⚽') {
    return <SoccerStage value={value} rolling={rolling} replayNonce={replayNonce} size={size} />;
  }
  return <DiceStage value={value} rolling={rolling} replayNonce={replayNonce} size={size} />;
}

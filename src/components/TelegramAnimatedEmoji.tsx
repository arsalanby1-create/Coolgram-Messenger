import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { getEmojiAnimationProfile } from '../lib/emoji';
import { NotoLottiePlayer } from './NotoLottiePlayer';

interface TelegramAnimatedEmojiProps {
  emoji: string;
  size?: 'sticker' | 'double' | 'triple' | 'picker';
  onTap?: (emoji: string) => void;
  delayIndex?: number;
}

const SIZE_CLASSES: Record<NonNullable<TelegramAnimatedEmojiProps['size']>, string> = {
  sticker: 'w-24 h-24 sm:w-28 sm:h-28 text-[76px] sm:text-[88px]',
  double: 'w-16 h-16 sm:w-20 sm:h-20 text-[52px] sm:text-[62px]',
  triple: 'w-12 h-12 sm:w-14 sm:h-14 text-[40px] sm:text-[46px]',
  picker: 'w-11 h-11 text-[34px]',
};

export function TelegramAnimatedEmoji({
  emoji,
  size = 'sticker',
  onTap,
  delayIndex = 0,
}: TelegramAnimatedEmojiProps) {
  const profile = useMemo(() => getEmojiAnimationProfile(emoji), [emoji]);
  const [tapBurstKey, setTapBurstKey] = useState(0);

  const showAura = size === 'sticker' || size === 'double';

  const handleTrigger = (e: React.MouseEvent) => {
    if (!onTap) return;
    e.stopPropagation();
    setTapBurstKey((k) => k + 1);
    onTap(emoji);
  };

  return (
    <motion.div
      initial={size === 'picker' ? false : { scale: 0.78, opacity: 1 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{
        type: 'spring',
        stiffness: 520,
        damping: 26,
      }}
      whileHover={{ scale: 1.1 }}
      whileTap={{ scale: 0.86 }}
      onClick={handleTrigger}
      className={`relative inline-flex items-center justify-center select-none shrink-0 ${
        onTap ? 'cursor-pointer' : ''
      } ${SIZE_CLASSES[size]}`}
    >
      {/* Subtle Telegram ambient glow behind active stickers */}
      {showAura && (
        <span
          aria-hidden="true"
          style={{ backgroundColor: profile.glow }}
          className={`pointer-events-none absolute inset-2 rounded-full blur-xl opacity-55 ${
            profile.kind === 'heartbeat' ? 'animate-pulse' : ''
          }`}
        />
      )}

      {/* Expanding heart/sparkle ring for expressive Telegram stickers */}
      {size === 'sticker' && (profile.kind === 'heartbeat' || profile.kind === 'celebrate') && (
        <span
          aria-hidden="true"
          style={{ borderColor: profile.glow }}
          className="pointer-events-none absolute inset-3 rounded-full border-2 opacity-40 animate-ping"
        />
      )}

      {/* Fast Cached Noto Vector Lottie + Instant Kinetic Fallback */}
      <NotoLottiePlayer
        emoji={emoji}
        delayIndex={delayIndex}
        eagerWebpFallback={size !== 'picker'}
        className={`drop-shadow-md ${tapBurstKey > 0 ? 'tg-anim-tap-pop' : ''}`}
      />

      {/* Interactive Telegram Tap Particle Explosion */}
      {tapBurstKey > 0 && (
        <TelegramStickerBurst
          key={`burst-${tapBurstKey}`}
          particles={profile.burstSet}
        />
      )}
    </motion.div>
  );
}

function TelegramStickerBurst({ particles }: { particles: string[] }) {
  const vectors = [
    { x: -48, y: -56, r: -35, s: 1.1 },
    { x: 0, y: -68, r: 10, s: 1.25 },
    { x: 48, y: -56, r: 35, s: 1.1 },
    { x: -64, y: -14, r: -45, s: 0.95 },
    { x: 64, y: -14, r: 45, s: 0.95 },
    { x: -42, y: 38, r: -25, s: 0.85 },
    { x: 42, y: 38, r: 25, s: 0.85 },
    { x: 0, y: 52, r: 18, s: 0.9 },
  ];

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
      {vectors.map((v, i) => (
        <motion.span
          key={i}
          initial={{ opacity: 1, x: 0, y: 0, scale: 0.4, rotate: 0 }}
          animate={{ opacity: 0, x: v.x, y: v.y, scale: v.s, rotate: v.r }}
          transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
          className="absolute text-xl sm:text-2xl select-none"
        >
          {particles[i % particles.length]}
        </motion.span>
      ))}
    </div>
  );
}

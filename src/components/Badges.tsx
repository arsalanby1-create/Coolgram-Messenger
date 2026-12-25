import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Bookmark, Megaphone, Users } from 'lucide-react';
import type { ChatType } from '../types/messenger';
import { useTranslation } from '../lib/i18n';
import { getEmojiAnimationProfile } from '../lib/emoji';
import { NotoLottiePlayer } from './NotoLottiePlayer';

export function VerifiedBadge({ size = 16 }: { size?: number }) {
  const { t } = useTranslation();
  return (
    <span
      title={t.verifiedByAdmin}
      className="inline-flex items-center justify-center shrink-0 select-none"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label={t.verifiedBadgeAria}
      >
        <path
          d="M12 2L14.65 4.2L18.08 3.92L19.16 7.18L22 9.15L21.1 12.46L22 15.77L19.16 17.74L18.08 21L14.65 20.72L12 22.92L9.35 20.72L5.92 21L4.84 17.74L2 15.77L2.9 12.46L2 9.15L4.84 7.18L5.92 3.92L9.35 4.2L12 2Z"
          fill="#3390EC"
        />
        <path
          d="M9.7 12.4L11.3 14L15.1 10.2"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function PremiumBadge({
  emoji = '⭐',
  size = 16,
}: {
  emoji?: string;
  size?: number;
}) {
  const { t } = useTranslation();
  const cleanEmoji = emoji || '⭐';
  const profile = useMemo(() => getEmojiAnimationProfile(cleanEmoji), [cleanEmoji]);
  const [popKey, setPopKey] = useState(0);
  const boxSize = Math.max(16, size + 4);

  return (
    <motion.span
      whileHover={{ scale: 1.24 }}
      whileTap={{ scale: 0.88 }}
      onClick={(e) => {
        e.stopPropagation();
        setPopKey((k) => k + 1);
      }}
      title={t.premiumDemoActiveTitle}
      className="relative inline-flex items-center justify-center shrink-0 align-middle select-none cursor-pointer"
      style={{ width: boxSize, height: boxSize }}
    >
      {/* Subtle Telegram Premium glow aura behind status sticker */}
      <span
        aria-hidden="true"
        style={{ backgroundColor: profile.glow }}
        className="pointer-events-none absolute inset-0 rounded-full blur-[5px] opacity-60"
      />

      <NotoLottiePlayer
        emoji={cleanEmoji}
        fallbackFontStyle={{ fontSize: size }}
        className={popKey > 0 ? 'tg-anim-tap-pop' : ''}
      />
    </motion.span>
  );
}

const AVATAR_GRADIENTS = [
  'from-[#5299E5] to-[#2B7CD3]',
  'from-[#8E68F3] to-[#6B46C1]',
  'from-[#3CC38C] to-[#1D9A6C]',
  'from-[#F28C48] to-[#D96528]',
  'from-[#E85D75] to-[#C83B55]',
  'from-[#47B5D8] to-[#288DAE]',
];

function getGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

export function Avatar({
  src,
  name,
  seed = name,
  size = 'md',
  chatType,
  isPremium = false,
}: {
  src?: string;
  name: string;
  seed?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  chatType?: ChatType;
  isPremium?: boolean;
}) {
  const { t } = useTranslation();
  const sizeClasses = {
    xs: 'w-7 h-7 text-xs',
    sm: 'w-9 h-9 text-sm',
    md: 'w-12 h-12 text-base',
    lg: 'w-16 h-16 text-xl',
    xl: 'w-24 h-24 text-3xl',
  }[size];

  const ringClass = isPremium
    ? 'ring-2 ring-offset-2 ring-[#8B5CF6] dark:ring-offset-[#17212B]'
    : '';

  if (chatType === 'saved') {
    return (
      <div
        className={`${sizeClasses} ${ringClass} rounded-full bg-gradient-to-br from-[#4CA5F8] to-[#2979D1] text-white flex items-center justify-center shrink-0 shadow-xs`}
      >
        <Bookmark className="w-1/2 h-1/2 fill-current" />
      </div>
    );
  }

  if (src && src.trim().length > 0) {
    return (
      <img
        src={src}
        alt={name}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className={`${sizeClasses} ${ringClass} rounded-full object-cover shrink-0 bg-slate-200 dark:bg-slate-700`}
      />
    );
  }

  const initial = (name || t.avatarFallbackChar).trim().charAt(0).toUpperCase();
  const gradient = getGradient(seed || 'tg');

  return (
    <div
      className={`${sizeClasses} ${ringClass} rounded-full bg-gradient-to-br ${gradient} text-white font-semibold flex items-center justify-center shrink-0 select-none`}
    >
      {chatType === 'channel' ? (
        <Megaphone className="w-1/2 h-1/2" />
      ) : chatType === 'group' ? (
        <Users className="w-1/2 h-1/2" />
      ) : (
        initial
      )}
    </div>
  );
}

import React, { useId, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { getCatalogItemByEmoji, NFT_BACKDROPS } from '../lib/starsCatalog';
import { getEmojiAnimationProfile } from '../lib/emoji';
import type { NftRarity } from '../types/messenger';
import { NotoLottiePlayer } from './NotoLottiePlayer';

export function StarEmblem({
  size = 18,
  animated = true,
  className = '',
}: {
  size?: number;
  animated?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const gradId = `cgStarGrad_${uid}`;
  const highlightId = `cgStarShine_${uid}`;
  const showSparkles = animated && size >= 14;
  const [burstKey, setBurstKey] = useState(0);

  return (
    <motion.span
      whileHover={animated ? { scale: 1.24, rotate: 14 } : undefined}
      whileTap={animated ? { scale: 0.84, rotate: -14 } : undefined}
      onClick={
        animated && size >= 20
          ? (e) => {
              e.stopPropagation();
              setBurstKey((k) => k + 1);
            }
          : undefined
      }
      className={`relative inline-flex items-center justify-center shrink-0 align-middle select-none ${
        animated ? 'cg-star-animate' : ''
      } ${className}`}
      style={{ width: size, height: size }}
    >
      {/* Radiant golden halo behind star */}
      {animated && size >= 15 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1 rounded-full bg-amber-400/45 blur-[5px] animate-pulse"
        />
      )}

      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="relative z-10 w-full h-full overflow-visible"
      >
        <defs>
          <linearGradient id={gradId} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF59D" />
            <stop offset="45%" stopColor="#FFB703" />
            <stop offset="100%" stopColor="#F97316" />
          </linearGradient>
          <linearGradient id={highlightId} x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
            <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            {animated && (
              <animateTransform
                attributeName="gradientTransform"
                type="translate"
                values="-22 -22; 26 26; -22 -22"
                dur="1.95s"
                repeatCount="indefinite"
              />
            )}
          </linearGradient>
        </defs>

        <path
          d="M12 2.2L14.9 8.15L21.45 9.1L16.7 13.72L17.85 20.25L12 17.15L6.15 20.25L7.3 13.72L2.55 9.1L9.1 8.15L12 2.2Z"
          fill={`url(#${gradId})`}
          stroke="#FFF9DF"
          strokeWidth="0.95"
          strokeLinejoin="round"
        />
        {/* 3D Star facets */}
        <path
          d="M12 2.2L12 12.2L14.9 8.15Z M12 12.2L21.45 9.1L16.7 13.72Z M12 12.2L12 17.15L6.15 20.25Z"
          fill="#FFFFFF"
          fillOpacity="0.22"
        />
        <path
          d="M12 2.2L14.9 8.15L21.45 9.1L16.7 13.72L17.85 20.25L12 17.15L6.15 20.25L7.3 13.72L2.55 9.1L9.1 8.15L12 2.2Z"
          fill={`url(#${highlightId})`}
        />

        {/* Twinkling 4-point Telegram starlight glints */}
        {showSparkles && (
          <>
            <path
              d="M20.4 1.6 L21 3.3 L22.7 3.9 L21 4.5 L20.4 6.2 L19.8 4.5 L18.1 3.9 L19.8 3.3 Z"
              fill="#FFFDF0"
              className="cg-twinkle-1 origin-[20.4px_3.9px]"
            />
            <path
              d="M3.2 17.6 L3.7 18.9 L5 19.4 L3.7 19.9 L3.2 21.2 L2.7 19.9 L1.4 19.4 L2.7 18.9 Z"
              fill="#FFE57F"
              className="cg-twinkle-2 origin-[3.2px_19.4px]"
            />
            {size >= 22 && (
              <path
                d="M3.5 2.5 L3.9 3.6 L5 4 L3.9 4.4 L3.5 5.5 L3.1 4.4 L2 4 L3.1 3.6 Z"
                fill="#FFFFFF"
                className="cg-twinkle-3 origin-[3.5px_4px]"
              />
            )}
          </>
        )}
      </svg>

      {burstKey > 0 && (
        <div
          key={`star-burst-${burstKey}`}
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
        >
          {[
            { x: -18, y: -18 },
            { x: 18, y: -18 },
            { x: -20, y: 14 },
            { x: 20, y: 14 },
            { x: 0, y: -22 },
          ].map((v, idx) => (
            <motion.span
              key={idx}
              initial={{ opacity: 1, x: 0, y: 0, scale: 0.4 }}
              animate={{ opacity: 0, x: v.x, y: v.y, scale: 1 }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              className="absolute text-[10px] leading-none"
            >
              {idx % 2 === 0 ? '✨' : '⭐'}
            </motion.span>
          ))}
        </div>
      )}
    </motion.span>
  );
}

function getNftMotionConfig(emoji: string, rarity: NftRarity) {
  switch (emoji) {
    case '❄️':
      return {
        animate: {
          y: [0, -6, 0, -3, 0],
          rotate: [0, 14, -14, 8, 0],
          scale: [1, 1.13, 0.98, 1.09, 1],
        },
        duration: 2.3,
      };
    case '🐸':
      return {
        animate: {
          y: [0, -8, 0, -4, 0],
          scaleX: [1, 0.93, 1.09, 0.97, 1],
          scaleY: [1, 1.12, 0.91, 1.06, 1],
          rotate: [0, -8, 8, -4, 0],
        },
        duration: 2.0,
      };
    case '🐉':
      return {
        animate: {
          y: [0, -6, -1, -5, 0],
          rotate: [-7, 9, -6, 4, 0],
          scale: [1, 1.13, 1.02, 1.1, 1],
        },
        duration: 2.1,
      };
    case '👑':
      return {
        animate: {
          y: [0, -5.5, 0],
          rotate: [-5, 5, -5],
          scale: [1, 1.12, 1],
        },
        duration: 2.2,
      };
    case '💎':
      return {
        animate: {
          y: [0, -5, 0],
          rotate: [-5, 5, -5],
          scale: [1, 1.14, 1.02, 1.11, 1],
        },
        duration: 1.9,
      };
    case '🎉':
      return {
        animate: {
          y: [0, -7, 0, -4, 0],
          rotate: [-11, 11, -7, 0],
          scale: [1, 1.15, 0.96, 1.08, 1],
        },
        duration: 1.85,
      };
    case '⭐':
      return {
        animate: {
          y: [0, -5.5, 0],
          rotate: [-9, 9, -9],
          scale: [1, 1.13, 1],
        },
        duration: 2.1,
      };
    case '🐱':
      return {
        animate: {
          y: [0, -6, 0],
          rotate: [-8, 8, -5, 0],
          scale: [1, 1.1, 1],
        },
        duration: 2.1,
      };
    case '🌹':
      return {
        animate: {
          y: [0, -4.5, 0],
          rotate: [-9, 9, -9],
          scale: [1, 1.11, 1],
        },
        duration: 2.4,
      };
    case '🔮':
      return {
        animate: {
          y: [0, -6.5, 0],
          rotate: [-7, 7, -7],
          scale: [1, 1.1, 1],
        },
        duration: 2.2,
      };
    case '🧢':
      return {
        animate: {
          y: [0, -6, 0],
          rotate: [-10, 8, -10],
          scale: [1, 1.1, 1],
        },
        duration: 2.0,
      };
    case '⌚':
      return {
        animate: {
          y: [0, -3.5, 0],
          rotate: [-7, 7, -7, 7, 0],
          scale: [1, 1.09, 1],
        },
        duration: 1.9,
      };
    default:
      return {
        animate: {
          y: [0, -5, 0],
          rotate: rarity === 'mythic' ? [-7, 7, -7] : [-4, 4, -4],
          scale: [1, 1.1, 1],
        },
        duration: 2.2,
      };
  }
}

export function NftArtwork({
  emoji,
  backdrop,
  rarity,
  serialNumber,
  upgradeLevel = 0,
  size = 'md',
  animated = true,
  interactive = true,
  className = '',
}: {
  emoji: string;
  backdrop: string;
  rarity: NftRarity;
  serialNumber?: number;
  upgradeLevel?: number;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  animated?: boolean;
  interactive?: boolean;
  className?: string;
}) {
  const theme = NFT_BACKDROPS[backdrop] || NFT_BACKDROPS.amber_sun;
  const profile = useMemo(() => getEmojiAnimationProfile(emoji), [emoji]);
  const motionConfig = useMemo(() => getNftMotionConfig(emoji, rarity), [emoji, rarity]);
  const [burstKey, setBurstKey] = useState(0);

  const boxDims =
    size === 'xs'
      ? 'w-11 h-11 rounded-xl'
      : size === 'sm'
      ? 'w-16 h-16 rounded-2xl'
      : size === 'lg'
      ? 'w-28 h-28 rounded-3xl'
      : 'w-20 h-20 rounded-2xl';

  const artworkDims =
    size === 'xs'
      ? 'w-7 h-7 text-[22px]'
      : size === 'sm'
      ? 'w-11 h-11 text-[32px]'
      : size === 'lg'
      ? 'w-20 h-20 text-[58px]'
      : 'w-14 h-14 text-[42px]';

  const fallbackFontPx =
    size === 'xs' ? 22 : size === 'sm' ? 32 : size === 'lg' ? 56 : 40;

  const isEpicPlus = rarity === 'epic' || rarity === 'legendary' || rarity === 'mythic' || upgradeLevel > 0;
  const isHolo = rarity === 'legendary' || rarity === 'mythic' || upgradeLevel >= 2;
  const isMythic = rarity === 'mythic';

  return (
    <motion.div
      whileHover={interactive ? { scale: 1.09, rotate: -2, y: -2 } : undefined}
      whileTap={interactive ? { scale: 0.9, rotate: 2 } : undefined}
      onClick={(e) => {
        if (!interactive) return;
        e.stopPropagation();
        setBurstKey((k) => k + 1);
      }}
      className={`relative ${boxDims} bg-gradient-to-br ${theme.gradientClass} ${
        animated && isHolo ? 'cg-holo-bg' : ''
      } ring-2 ${theme.ringClass} shadow-lg flex items-center justify-center overflow-hidden select-none shrink-0 ${className}`}
    >
      {/* Dynamic rotating conic holographic rays */}
      {animated && (rarity !== 'common' || upgradeLevel > 0) && (
        <div
          aria-hidden="true"
          style={{
            background: isMythic
              ? 'conic-gradient(from 0deg, transparent 0deg, rgba(255,255,255,0.34) 45deg, transparent 105deg, rgba(167,243,208,0.28) 180deg, transparent 245deg, rgba(255,255,255,0.28) 315deg, transparent 360deg)'
              : 'conic-gradient(from 0deg, transparent 0deg, rgba(255,255,255,0.24) 70deg, transparent 150deg, rgba(255,255,255,0.2) 240deg, transparent 360deg)',
          }}
          className={`pointer-events-none absolute -inset-5 ${
            isMythic ? 'cg-conic-spin-fast opacity-85' : 'cg-conic-spin opacity-70'
          }`}
        />
      )}

      {/* Animated geometric Telegram collectible star/orb backdrop pattern */}
      <svg
        viewBox="0 0 100 100"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <g className={animated ? 'cg-orb-1 origin-center' : ''}>
          <circle cx="18" cy="20" r="8" fill={theme.patternColor} />
          <circle cx="80" cy="80" r="9" fill={theme.patternColor} />
        </g>
        <g className={animated ? 'cg-orb-2 origin-center' : ''}>
          <circle cx="84" cy="22" r="5" fill={theme.patternColor} />
          <circle cx="20" cy="82" r="5" fill={theme.patternColor} />
          <path
            d="M50 7 L53 15 L61 15 L55 20 L57 28 L50 23 L43 28 L45 20 L39 15 L47 15 Z"
            fill={theme.patternColor}
          />
        </g>
      </svg>

      {/* Glass / Holographic Foil Sheen Sweep across ALL NFTs */}
      {animated && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 w-12 bg-gradient-to-r from-transparent ${
            isMythic
              ? 'via-white/65'
              : isHolo
              ? 'via-white/50'
              : isEpicPlus
              ? 'via-white/38'
              : 'via-white/28'
          } to-transparent cg-foil-sweep`}
        />
      )}

      {/* Twinkling starlight corners */}
      {animated && size !== 'xs' && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1.5 start-2 text-[10px] leading-none text-white cg-twinkle-1"
          >
            ✦
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 end-2 text-[8px] leading-none text-white/95 cg-twinkle-2"
          >
            ✦
          </span>
          {(isEpicPlus || isMythic) && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-4 start-2 text-[9px] leading-none text-amber-100 cg-twinkle-3"
            >
              ✦
            </span>
          )}
          {isMythic && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-4 end-2.5 text-[9px] leading-none text-cyan-100 cg-twinkle-1"
            >
              ✦
            </span>
          )}
        </>
      )}

      {/* Collectible center aura */}
      <div
        className={`absolute inset-2 rounded-full blur-md pointer-events-none ${
          isMythic ? 'bg-white/30 animate-pulse' : 'bg-white/20'
        }`}
      />

      {/* Live Animated Lottie + Tailored Per-NFT Choreography */}
      <motion.div
        animate={animated ? motionConfig.animate : undefined}
        transition={
          animated
            ? { duration: motionConfig.duration, repeat: Infinity, ease: 'easeInOut' }
            : undefined
        }
        className={`relative z-10 flex items-center justify-center drop-shadow-[0_6px_12px_rgba(0,0,0,0.38)] ${artworkDims}`}
      >
        <NotoLottiePlayer
          emoji={emoji}
          eagerWebpFallback={size !== 'xs'}
          fallbackFontStyle={{ fontSize: fallbackFontPx }}
          className={burstKey > 0 ? 'tg-anim-tap-pop' : ''}
        />
      </motion.div>

      {/* Rich 8-particle burst on tap */}
      {burstKey > 0 && (
        <div
          key={`nft-burst-${burstKey}`}
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
        >
          {[
            { x: -26, y: -28, s: 0.95, r: -25 },
            { x: 26, y: -28, s: 0.95, r: 25 },
            { x: -30, y: 18, s: 0.85, r: -15 },
            { x: 30, y: 18, s: 0.85, r: 15 },
            { x: 0, y: -34, s: 1.1, r: 0 },
            { x: -32, y: -4, s: 0.75, r: -35 },
            { x: 32, y: -4, s: 0.75, r: 35 },
            { x: 0, y: 26, s: 0.8, r: 18 },
          ].map((v, idx) => (
            <motion.span
              key={idx}
              initial={{ opacity: 1, x: 0, y: 0, scale: 0.35, rotate: 0 }}
              animate={{ opacity: 0, x: v.x, y: v.y, scale: v.s, rotate: v.r }}
              transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
              className="absolute text-sm leading-none"
            >
              {profile.burstSet[idx % profile.burstSet.length]}
            </motion.span>
          ))}
        </div>
      )}

      {upgradeLevel > 0 && size !== 'xs' && (
        <span
          dir="ltr"
          className="absolute z-10 top-1 end-1.5 text-[9px] font-mono-nums font-extrabold text-amber-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)] pointer-events-none"
        >
          +{upgradeLevel}
        </span>
      )}

      {serialNumber && serialNumber > 0 && size !== 'xs' && (
        <span
          dir="ltr"
          className="absolute z-10 bottom-1 inset-x-1 text-center text-[9px] font-mono-nums font-bold text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)] tracking-tight pointer-events-none"
        >
          #{serialNumber}
        </span>
      )}
    </motion.div>
  );
}

export function FeaturedGiftBadge({
  emoji,
  title,
  size = 15,
}: {
  emoji: string;
  title?: string;
  size?: number;
}) {
  const [popKey, setPopKey] = useState(0);
  const catalogMatch = useMemo(() => getCatalogItemByEmoji(emoji), [emoji]);
  const theme = useMemo(
    () =>
      catalogMatch
        ? NFT_BACKDROPS[catalogMatch.backdrop] || NFT_BACKDROPS.amber_sun
        : NFT_BACKDROPS.amber_sun,
    [catalogMatch]
  );
  const isMythic = catalogMatch?.rarity === 'mythic';
  const boxSize = Math.max(18, size + 5);
  const innerSize = Math.max(12, size - 1);

  return (
    <motion.span
      animate={{
        y: [0, -1.5, 0],
        rotate: [-4, 4, -4],
        scale: [1, 1.07, 1],
      }}
      transition={{ duration: 2.3, repeat: Infinity, ease: 'easeInOut' }}
      whileHover={{ scale: 1.28, rotate: 10 }}
      whileTap={{ scale: 0.85 }}
      onClick={(e) => {
        e.stopPropagation();
        setPopKey((k) => k + 1);
      }}
      title={title || emoji}
      className={`relative inline-flex items-center justify-center shrink-0 align-middle rounded-[6px] bg-gradient-to-br ${
        theme.gradientClass
      } ${isMythic ? 'cg-holo-bg ring-1 ring-cyan-200/75 shadow-sm' : 'ring-1 ring-white/40'} overflow-hidden select-none cursor-pointer`}
      style={{ width: boxSize, height: boxSize }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-white/15 animate-pulse"
      />
      <span
        className="relative z-10 inline-flex items-center justify-center leading-none"
        style={{ width: innerSize, height: innerSize }}
      >
        <NotoLottiePlayer
          emoji={emoji}
          fallbackFontStyle={{ fontSize: Math.max(11, innerSize - 1), lineHeight: 1 }}
          className={popKey > 0 ? 'tg-anim-tap-pop' : ''}
        />
      </span>
    </motion.span>
  );
}

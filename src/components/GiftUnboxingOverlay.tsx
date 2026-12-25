import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Palette, Pin, Sparkles, X } from 'lucide-react';
import type { GiftUnboxingPayload, UserProfile } from '../types/messenger';
import { getRarityBadgeStyle, NFT_BACKDROPS } from '../lib/starsCatalog';
import { setProfileThemeBackdrop, togglePinNftGift } from '../lib/messengerService';
import { useTranslation } from '../lib/i18n';
import { NftArtwork, StarEmblem } from './NftArtwork';

interface GiftUnboxingOverlayProps {
  payload: GiftUnboxingPayload | null;
  currentUser: UserProfile;
  onClose: () => void;
  onProfileUpdated?: (partial: Partial<UserProfile>) => void;
}

export function GiftUnboxingOverlay({
  payload,
  currentUser,
  onClose,
  onProfileUpdated,
}: GiftUnboxingOverlayProps) {
  const { t } = useTranslation();
  const [pinBusy, setPinBusy] = useState(false);
  const [themeBusy, setThemeBusy] = useState(false);
  const [isPinned, setIsPinned] = useState<boolean>(Boolean(payload?.gift?.isPinnedOnProfile));
  const [themeApplied, setThemeApplied] = useState(false);

  const confettiPieces = useMemo(
    () =>
      Array.from({ length: 24 }, (_, idx) => {
        const angle = (idx / 24) * Math.PI * 2;
        const radius = 110 + (idx % 4) * 38;
        return {
          id: idx,
          x: Math.cos(angle) * radius,
          y: Math.sin(angle) * radius - 20,
          rotate: (idx % 2 === 0 ? 1 : -1) * (120 + idx * 15),
          color: ['#FACC15', '#38BDF8', '#F472B6', '#34D399', '#A78BFA', '#FB923C'][idx % 6],
          delay: (idx % 5) * 0.035,
        };
      }),
    []
  );

  if (!payload) return null;

  const backdrop = NFT_BACKDROPS[payload.backdrop] || NFT_BACKDROPS.amber_sun;
  const rarityStyle = getRarityBadgeStyle(payload.rarity);
  const isOwnedNft = Boolean(payload.gift && payload.gift.ownerId === currentUser.uid);

  const handleTogglePin = async () => {
    if (!payload.gift || !isOwnedNft || pinBusy) return;
    setPinBusy(true);
    try {
      const next = await togglePinNftGift(currentUser, {
        ...payload.gift,
        isPinnedOnProfile: isPinned,
      });
      setIsPinned(next);
      onProfileUpdated?.({
        featuredGiftEmoji: next ? payload.gift.emoji : '',
        featuredGiftTitle: next ? payload.gift.title : '',
      });
    } finally {
      setPinBusy(false);
    }
  };

  const handleApplyTheme = async () => {
    if (!payload.backdrop || themeBusy) return;
    setThemeBusy(true);
    try {
      await setProfileThemeBackdrop(currentUser.uid, payload.backdrop);
      setThemeApplied(true);
      onProfileUpdated?.({ profileThemeBackdrop: payload.backdrop });
    } finally {
      setThemeBusy(false);
    }
  };

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.72, y: 24 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.85, y: 16 }}
          transition={{ type: 'spring', damping: 18, stiffness: 280 }}
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-sm rounded-3xl bg-white dark:bg-[#17212B] border border-slate-200/80 dark:border-slate-700/80 shadow-2xl overflow-hidden text-center p-6"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="absolute top-3.5 right-3.5 z-20 p-2 rounded-full bg-black/10 dark:bg-white/10 hover:bg-black/20 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 transition"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Animated backdrop aura */}
          <div
            className={`absolute inset-x-0 top-0 h-44 bg-gradient-to-br ${backdrop.gradientClass} opacity-90`}
          >
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(255,255,255,0.4),transparent_65%)]" />
          </div>

          {/* Bursting confetti particles */}
          <div className="pointer-events-none relative flex items-center justify-center mt-4 mb-3">
            {confettiPieces.map((p) => (
              <motion.span
                key={p.id}
                initial={{ opacity: 1, x: 0, y: 0, scale: 0.4, rotate: 0 }}
                animate={{ opacity: 0, x: p.x, y: p.y, scale: 1.15, rotate: p.rotate }}
                transition={{ duration: 1.05, delay: p.delay, ease: 'easeOut' }}
                className="absolute w-2.5 h-2.5 rounded-sm motion-reduce:hidden"
                style={{ backgroundColor: p.color }}
              />
            ))}

            <motion.div
              initial={{ scale: 0.45, rotate: -14 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', damping: 12, stiffness: 230, delay: 0.06 }}
              className="relative z-10 drop-shadow-[0_14px_28px_rgba(0,0,0,0.35)]"
            >
              {payload.emoji === '⭐' && !payload.gift ? (
                <div className="w-28 h-28 rounded-3xl bg-gradient-to-br from-amber-400 via-orange-500 to-amber-600 flex items-center justify-center ring-4 ring-white/40 shadow-xl">
                  <StarEmblem size={68} animated />
                </div>
              ) : (
                <NftArtwork
                  emoji={payload.emoji}
                  rarity={payload.rarity}
                  backdrop={payload.backdrop}
                  size="lg"
                  animated
                />
              )}
            </motion.div>
          </div>

          <div className="relative z-10 mt-3 space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/12 border border-amber-400/30 text-amber-600 dark:text-amber-300 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{payload.subtitle || t.unboxingCelebrateTitle}</span>
            </div>

            <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
              {payload.title}
            </h3>

            <div className="flex items-center justify-center gap-2 flex-wrap">
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${rarityStyle.bg} ${rarityStyle.text} ${rarityStyle.border}`}
              >
                {payload.rarity.toUpperCase()}
              </span>
              {typeof payload.serialNumber === 'number' && payload.serialNumber > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  #{payload.serialNumber}
                </span>
              )}
              {typeof payload.priceStars === 'number' && payload.priceStars > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-300">
                  <StarEmblem size={12} animated />
                  {payload.priceStars.toLocaleString()}
                </span>
              )}
            </div>

            {payload.senderName && (
              <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                {t.fromLabel} <span className="font-semibold text-slate-700 dark:text-slate-200">{payload.senderName}</span>
              </p>
            )}

            {payload.note && (
              <div className="mt-2 px-3.5 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800/80 text-xs text-slate-700 dark:text-slate-200 italic">
                “{payload.note}”
              </div>
            )}

            <div className="pt-3 flex flex-col gap-2">
              {isOwnedNft && (
                <button
                  type="button"
                  onClick={handleTogglePin}
                  disabled={pinBusy}
                  className="w-full py-2.5 px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <Pin className="w-3.5 h-3.5" />
                  {isPinned ? t.unpinFromProfileBtn : t.pinOnProfileBtn}
                </button>
              )}

              <button
                type="button"
                onClick={handleApplyTheme}
                disabled={themeBusy || themeApplied}
                className="w-full py-2.5 px-4 rounded-xl bg-sky-500/12 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 text-xs font-bold flex items-center justify-center gap-1.5 transition disabled:opacity-75"
              >
                {themeApplied ? <Check className="w-3.5 h-3.5" /> : <Palette className="w-3.5 h-3.5" />}
                {themeApplied ? t.profileThemeSyncedBadge : t.syncProfileThemeBtn}
              </button>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#3390EC] to-sky-500 hover:brightness-105 text-white text-sm font-bold shadow-md transition"
              >
                {t.unboxingCloseBtn}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

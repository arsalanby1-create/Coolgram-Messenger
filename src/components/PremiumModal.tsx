import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  Crown,
  FileUp,
  Palette,
  Pin,
  Sparkles,
  Type,
  X,
  Loader2,
} from 'lucide-react';
import type { AccentColor, UserProfile } from '../types/messenger';
import { togglePremiumDemo, updatePremiumPreferences } from '../lib/messengerService';
import { PREMIUM_STATUS_EMOJIS } from '../lib/emoji';
import { useTranslation } from '../lib/i18n';
import { PremiumBadge } from './Badges';

export function PremiumModal({
  open,
  currentUser,
  isAdmin = false,
  onClose,
}: {
  open: boolean;
  currentUser: UserProfile;
  isAdmin?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [selectedEmoji, setSelectedEmoji] = useState(
    currentUser.premiumEmoji || '⭐'
  );
  const [selectedAccent, setSelectedAccent] = useState<AccentColor>(
    currentUser.accentColor || 'blue'
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const accentOptions: { id: AccentColor; label: string; swatch: string }[] = [
    { id: 'blue', label: t.accentBlue, swatch: '#3390EC' },
    { id: 'violet', label: t.accentViolet, swatch: '#8B5CF6' },
    { id: 'emerald', label: t.accentEmerald, swatch: '#10B981' },
    { id: 'amber', label: t.accentAmber, swatch: '#F59E0B' },
    { id: 'rose', label: t.accentRose, swatch: '#F43F5E' },
  ];

  const canTogglePremium = isAdmin;
  const canCustomize = isAdmin || Boolean(currentUser.isPremiumDemo);

  const handleApply = async (enable: boolean) => {
    setSaving(true);
    setError('');
    try {
      if (canTogglePremium) {
        await togglePremiumDemo(
          currentUser.uid,
          enable,
          selectedEmoji,
          enable ? selectedAccent : 'blue'
        );
      } else if (currentUser.isPremiumDemo) {
        await updatePremiumPreferences(
          currentUser.uid,
          selectedEmoji,
          selectedAccent
        );
      } else {
        setError(
          'Premium status is managed by administrators to keep account privileges secure.'
        );
        return;
      }
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t.saveChangesErr);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 14 }}
            className="relative w-full max-w-md bg-white dark:bg-[#17212B] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden z-10 max-h-[90vh] flex flex-col"
          >
            {/* Header Gradient */}
            <div className="relative p-6 bg-gradient-to-br from-[#6D5BFF] via-[#8B5CF6] to-[#EC4899] text-white text-center">
              <button
                onClick={onClose}
                className="absolute top-4 end-4 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <motion.div
                animate={{ rotate: [0, 8, -8, 0], scale: [1, 1.08, 1] }}
                transition={{ duration: 3, repeat: Infinity }}
                className="w-16 h-16 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center mx-auto mb-3 shadow-lg"
              >
                <Crown className="w-8 h-8 text-amber-200" />
              </motion.div>
              <h3 className="text-xl font-bold">{t.premiumTitle}</h3>
              <p className="text-xs text-white/85 mt-1">
                {t.premiumSub}
              </p>
            </div>

            <div className="p-5 space-y-5 overflow-y-auto">
              {/* Feature Highlights */}
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <FeatureBox
                  icon={<Type className="w-4 h-4 text-violet-500" />}
                  title={t.premLongMsgs}
                  desc={t.premLongMsgsDesc}
                />
                <FeatureBox
                  icon={<FileUp className="w-4 h-4 text-emerald-500" />}
                  title={t.premLargeFiles}
                  desc={t.premLargeFilesDesc}
                />
                <FeatureBox
                  icon={<Pin className="w-4 h-4 text-amber-500" />}
                  title={t.premMorePins}
                  desc={t.premMorePinsDesc}
                />
                <FeatureBox
                  icon={<Sparkles className="w-4 h-4 text-pink-500" />}
                  title={t.premFrame}
                  desc={t.premFrameDesc}
                />
              </div>

              {/* Custom Emoji Status */}
              <div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  {t.premEmojiStatus}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {PREMIUM_STATUS_EMOJIS.map((em) => (
                    <motion.button
                      key={em}
                      type="button"
                      whileHover={{ scale: 1.2 }}
                      whileTap={{ scale: 0.9 }}
                      onClick={() => setSelectedEmoji(em)}
                      className={`w-11 h-11 rounded-xl flex items-center justify-center cursor-pointer border transition-colors ${
                        selectedEmoji === em
                          ? 'border-violet-500 bg-violet-500/12 shadow-xs'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#202B36]'
                      }`}
                    >
                      <PremiumBadge emoji={em} size={22} />
                    </motion.button>
                  ))}
                </div>
              </div>

              {/* Custom App Theme Accent */}
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  <Palette className="w-3.5 h-3.5 text-violet-500" />
                  <span>{t.premAccentTitle}</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {accentOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedAccent(opt.id)}
                      className={`px-3 py-1.5 rounded-xl border text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                        selectedAccent === opt.id
                          ? 'border-slate-900 dark:border-white bg-slate-100 dark:bg-[#242F3D] font-semibold'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full"
                        style={{ backgroundColor: opt.swatch }}
                      />
                      <span className="text-slate-700 dark:text-slate-200">
                        {opt.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs">
                  {error}
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                {canTogglePremium && currentUser.isPremiumDemo && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleApply(false)}
                    className="px-4 h-11 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    {t.disable}
                  </button>
                )}
                {canCustomize ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleApply(true)}
                    className="flex-1 h-11 rounded-xl bg-gradient-to-r from-[#6D5BFF] to-[#EC4899] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-md cursor-pointer"
                  >
                    {saving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <Check className="w-4 h-4" />
                        <span>
                          {currentUser.isPremiumDemo
                            ? t.savePremium
                            : t.enablePremium}
                        </span>
                      </>
                    )}
                  </button>
                ) : (
                  <div className="flex-1 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0E1621] border border-slate-200 dark:border-slate-700 text-[11.5px] text-center text-slate-600 dark:text-slate-300">
                    {t.premiumSub}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function FeatureBox({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-100 dark:border-slate-800">
      <div className="mb-1.5">{icon}</div>
      <div className="font-semibold text-slate-900 dark:text-white">{title}</div>
      <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] mt-0.5">
        {desc}
      </div>
    </div>
  );
}

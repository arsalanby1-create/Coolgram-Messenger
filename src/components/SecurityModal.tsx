import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2, KeyRound, Lock, ShieldCheck, Unlock, X } from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db, execWithServerAck } from '../lib/firebase';
import { hashPasscode, resetPasscodeLockout } from '../lib/crypto';
import { useTranslation } from '../lib/i18n';

interface SecurityModalProps {
  open: boolean;
  uid: string;
  hasPasscode: boolean;
  onPasscodeChanged: (newHash: string | null) => void;
  onLockNow: () => void;
  onClose: () => void;
}

export function SecurityModal({
  open,
  uid,
  hasPasscode,
  onPasscodeChanged,
  onLockNow,
  onClose,
}: SecurityModalProps) {
  const { t } = useTranslation();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSetPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin)) {
      setError(t.pinError);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const hashed = await hashPasscode(pin, uid);
      await execWithServerAck(
        () =>
          updateDoc(doc(db, 'users', uid, 'private', 'info'), {
            passcodeEnabled: true,
            updatedAt: serverTimestamp(),
          }),
        { timeoutMs: 15000, maxAttempts: 3 }
      );
      localStorage.setItem(`tg_passcode_${uid}`, hashed);
      resetPasscodeLockout(uid);
      onPasscodeChanged(hashed);
      setPin('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t.saveChangesErr);
    } finally {
      setSaving(false);
    }
  };

  const handleDisablePasscode = async () => {
    setSaving(true);
    setError('');
    try {
      await execWithServerAck(
        () =>
          updateDoc(doc(db, 'users', uid, 'private', 'info'), {
            passcodeEnabled: false,
            updatedAt: serverTimestamp(),
          }),
        { timeoutMs: 15000, maxAttempts: 3 }
      );
      localStorage.removeItem(`tg_passcode_${uid}`);
      resetPasscodeLockout(uid);
      onPasscodeChanged(null);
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
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            className="relative w-full max-w-md bg-white dark:bg-[#17212B] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden z-10"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-500" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {t.drawerPrivacy}
                </h3>
              </div>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Session Verification Card */}
              <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                    {t.googleAuthVerified}
                  </div>
                  <div className="text-emerald-700 dark:text-emerald-300/80 font-latin mt-0.5" dir="ltr">
                    {auth.currentUser?.email}
                  </div>
                </div>
              </div>

              {/* Passcode Lock */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[var(--tg-accent)]" />
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {t.passcodeLock}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500">
                    {hasPasscode ? t.active : t.inactive}
                  </span>
                </div>

                {hasPasscode ? (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          onClose();
                          onLockNow();
                        }}
                        className="flex-1 h-10 rounded-xl bg-[var(--tg-accent)] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>{t.lockNow}</span>
                      </button>
                      <button
                        disabled={saving}
                        onClick={handleDisablePasscode}
                        className="px-4 h-10 rounded-xl border border-rose-300 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        <span>{t.removePasscode}</span>
                      </button>
                    </div>
                    {error && <div className="text-xs text-rose-500">{error}</div>}
                  </div>
                ) : (
                  <form onSubmit={handleSetPasscode} className="space-y-2.5">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      dir="ltr"
                      value={pin}
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                      placeholder={t.pinPlaceholder}
                      className="w-full h-10 px-3.5 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-sm font-mono-nums text-center text-slate-900 dark:text-white focus:outline-none"
                    />
                    {error && <div className="text-xs text-rose-500">{error}</div>}
                    <button
                      type="submit"
                      disabled={saving}
                      className="w-full h-10 rounded-xl bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] text-white text-xs font-medium cursor-pointer"
                    >
                      {t.enablePasscode}
                    </button>
                  </form>
                )}
              </div>

              {/* E2EE Guide */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 flex items-start gap-3">
                <KeyRound className="w-5 h-5 text-[var(--tg-accent)] shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  <div className="font-semibold text-slate-900 dark:text-white mb-0.5">
                    {t.e2eeGuideTitle}
                  </div>
                  {t.e2eeGuideDesc}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

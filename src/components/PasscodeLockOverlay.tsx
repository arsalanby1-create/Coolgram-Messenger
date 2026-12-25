import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Lock, LogOut, ShieldCheck } from 'lucide-react';
import {
  getPasscodeLockoutState,
  hashPasscode,
  recordPasscodeFailure,
  resetPasscodeLockout,
  verifyPasscode,
} from '../lib/crypto';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { useTranslation } from '../lib/i18n';

export function PasscodeLockOverlay({
  uid,
  storedHash,
  onUnlock,
}: {
  uid: string;
  storedHash: string;
  onUnlock: () => void;
}) {
  const { lang, t } = useTranslation();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [remainingSec, setRemainingSec] = useState(() =>
    Math.ceil(getPasscodeLockoutState(uid).remainingMs / 1000)
  );

  useEffect(() => {
    if (remainingSec <= 0) return;
    const timer = window.setInterval(() => {
      const nextSec = Math.ceil(getPasscodeLockoutState(uid).remainingMs / 1000);
      setRemainingSec(nextSec);
      if (nextSec <= 0) {
        setError('');
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [uid, remainingSec]);

  const isLockedOut = remainingSec > 0;

  const lockoutText = (sec: number) =>
    lang === 'en'
      ? `Too many attempts. Try again in ${sec}s.`
      : lang === 'ar'
      ? `محاولات كثيرة. حاول بعد ${sec} ثانية.`
      : `تلاش‌های ناموفق زیاد. ${sec} ثانیه صبر کنید.`;

  const handleDigit = async (digit: string) => {
    if (pin.length >= 4 || checking || isLockedOut) return;
    const next = pin + digit;
    setPin(next);
    setError('');

    if (next.length === 4) {
      setChecking(true);
      try {
        const result = await verifyPasscode(next, uid, storedHash);
        if (result.valid) {
          resetPasscodeLockout(uid);
          if (result.needsUpgrade) {
            try {
              const upgraded = await hashPasscode(next, uid);
              localStorage.setItem(`tg_passcode_${uid}`, upgraded);
            } catch {
              // Non-fatal auto-upgrade failure
            }
          }
          onUnlock();
        } else {
          const nextLock = recordPasscodeFailure(uid);
          if (nextLock.remainingMs > 0) {
            const sec = Math.ceil(nextLock.remainingMs / 1000);
            setRemainingSec(sec);
            setError(lockoutText(sec));
          } else {
            setError(t.wrongPasscode);
          }
          window.setTimeout(() => setPin(''), 350);
        }
      } finally {
        setChecking(false);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#E7EBF0] dark:bg-[#0E1621] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-xs bg-white dark:bg-[#17212B] rounded-3xl border border-slate-200 dark:border-slate-800 p-7 text-center shadow-xl"
      >
        <div className="w-14 h-14 rounded-full bg-[#3390EC]/12 text-[#3390EC] flex items-center justify-center mx-auto mb-4">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-1">
          {t.appLocked}
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#7F91A4] mb-6">
          {t.enter4DigitPin}
        </p>

        {/* Pin Dots */}
        <div className="flex items-center justify-center gap-4 mb-4" dir="ltr">
          {[0, 1, 2, 3].map((i) => (
            <motion.div
              key={i}
              animate={{ scale: pin.length > i ? 1.15 : 1 }}
              className={`w-3.5 h-3.5 rounded-full transition-colors ${
                pin.length > i
                  ? 'bg-[#3390EC]'
                  : 'bg-slate-200 dark:bg-slate-700'
              }`}
            />
          ))}
        </div>

        <div className="h-6 mb-3">
          {isLockedOut ? (
            <span className="text-xs text-amber-600 dark:text-amber-400">
              {lockoutText(remainingSec)}
            </span>
          ) : error ? (
            <span className="text-xs text-rose-500">{error}</span>
          ) : null}
        </div>

        <div className="grid grid-cols-3 gap-2.5 mb-5" dir="ltr">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              disabled={isLockedOut || checking}
              onClick={() => void handleDigit(d)}
              className="h-12 rounded-2xl bg-slate-100 dark:bg-[#202B36] hover:bg-slate-200 dark:hover:bg-[#2B3745] disabled:opacity-45 text-base font-semibold font-mono-nums text-slate-800 dark:text-white transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {d}
            </button>
          ))}
          <button
            onClick={() => signOut(auth)}
            title={t.signOutAccount}
            className="h-12 rounded-2xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
          <button
            disabled={isLockedOut || checking}
            onClick={() => void handleDigit('0')}
            className="h-12 rounded-2xl bg-slate-100 dark:bg-[#202B36] hover:bg-slate-200 dark:hover:bg-[#2B3745] disabled:opacity-45 text-base font-semibold font-mono-nums text-slate-800 dark:text-white transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            0
          </button>
          <button
            disabled={isLockedOut || checking}
            onClick={() => setPin((p) => p.slice(0, -1))}
            className="h-12 rounded-2xl text-xs font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-[#202B36] disabled:opacity-45 cursor-pointer"
          >
            {t.delDigit}
          </button>
        </div>

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-[#3390EC]" />
          <span>{t.shaProtected}</span>
        </div>
      </motion.div>
    </div>
  );
}

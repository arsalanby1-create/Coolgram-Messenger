import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useTranslation } from '../lib/i18n';

interface PWAInstallButtonProps {
  variant?: 'drawer' | 'card';
  onAfterTrigger?: () => void;
}

export function PWAInstallButton({
  variant = 'drawer',
  onAfterTrigger,
}: PWAInstallButtonProps) {
  const { t } = useTranslation();
  const { canInstall, isInstalled, isIOS, triggerInstall } = usePWAInstall();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  if (isInstalled) return null;
  if (!canInstall && !isIOS) return null;

  const handleClick = async () => {
    if (canInstall) {
      await triggerInstall();
      onAfterTrigger?.();
    } else if (isIOS) {
      setIosGuideOpen(true);
    }
  };

  return (
    <>
      {variant === 'drawer' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full px-5 py-3 flex items-center gap-4 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#202B36] transition-colors cursor-pointer text-start"
        >
          <span className="text-[var(--tg-accent)]">
            <Download className="w-5 h-5" />
          </span>
          <span>{t.installApp}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="w-full p-3.5 rounded-2xl bg-[var(--tg-accent-soft)] border border-[var(--tg-accent)]/25 flex items-center justify-between gap-3 text-start cursor-pointer hover:brightness-98 transition"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--tg-accent)] text-white flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {t.installApp}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] truncate">
                {t.installAppSub}
              </div>
            </div>
          </div>
          <span className="px-3 py-1.5 rounded-xl bg-[var(--tg-accent)] text-white text-xs font-semibold shrink-0">
            {t.installAction}
          </span>
        </button>
      )}

      {iosGuideOpen && (
        <div
          onClick={() => setIosGuideOpen(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-[var(--tg-accent)]" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t.installIosTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIosGuideOpen(false)}
                aria-label={t.close}
                className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed flex items-start gap-2">
              <Share className="w-4 h-4 text-[var(--tg-accent)] shrink-0 mt-0.5" />
              <span>{t.installIosSteps}</span>
            </p>
            <button
              type="button"
              onClick={() => setIosGuideOpen(false)}
              className="w-full h-10 rounded-xl bg-[var(--tg-accent)] text-white text-xs font-medium cursor-pointer"
            >
              {t.gotIt}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

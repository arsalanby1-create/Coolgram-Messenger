import React from 'react';
import { motion } from 'motion/react';
import { useTranslation } from '../lib/i18n';
import { CoolGramLogoMark } from './BrandMark';

export function LoadingScreen() {
  const { t } = useTranslation();

  return (
    <div className="fixed inset-0 h-[100dvh] w-full overflow-hidden flex flex-col items-center justify-between cg-entry-backdrop px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] select-none">
      <div aria-hidden="true" className="h-4" />

      <div className="relative z-10 flex flex-col items-center text-center">
        <motion.div
          animate={{ y: [0, -3, 0] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          className="mb-5"
        >
          <CoolGramLogoMark size="lg" />
        </motion.div>

        <h1 className="text-[21px] font-bold tracking-tight text-slate-900 dark:text-white">
          {t.appName}
        </h1>

        <p className="mt-1.5 text-xs font-medium text-slate-500 dark:text-[#8BA0B4]">
          {t.loadingApp}
        </p>

        <div
          dir="ltr"
          className="mt-5 w-[156px] h-1 rounded-full bg-[#1A84FF]/18 dark:bg-white/10 overflow-hidden"
        >
          <div className="h-full w-14 rounded-full bg-gradient-to-r from-[#1A84FF] to-[#0044CC] tg-loading-sweep" />
        </div>
      </div>

      <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500 font-latin tracking-wide">
        CoolGram Cloud Messenger
      </p>
    </div>
  );
}

import React from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, Moon, Sun } from 'lucide-react';
import type { AppLanguage } from '../types/messenger';
import { LANGUAGE_OPTIONS, useTranslation } from '../lib/i18n';
import { CoolGramLogoMark } from './BrandMark';

interface LanguageSetupScreenProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onConfirm: (selectedLang: AppLanguage) => void;
}

export function LanguageSetupScreen({
  isDark,
  onToggleTheme,
  onConfirm,
}: LanguageSetupScreenProps) {
  const { lang, isRtl, t, setLanguage } = useTranslation();

  return (
    <div className="min-h-[100dvh] w-full flex flex-col cg-entry-backdrop relative overflow-x-hidden transition-colors">
      <header className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-[max(0.875rem,env(safe-area-inset-top))] pb-2 flex items-center justify-end z-20">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={t.toggleTheme}
          className="min-w-[44px] min-h-[44px] rounded-xl bg-white/85 dark:bg-[#17212B]/90 border border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-slate-200 flex items-center justify-center shadow-xs backdrop-blur-md hover:bg-white dark:hover:bg-[#1E2B38] active:scale-95 transition-all cursor-pointer"
        >
          {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
      </header>

      <main className="flex-1 w-full px-4 sm:px-6 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md bg-white/95 dark:bg-[#17212B]/95 backdrop-blur-md rounded-3xl border border-slate-200/80 dark:border-white/10 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.12)] dark:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.45)] p-6 sm:p-8"
        >
          <div className="text-center mb-6">
            <CoolGramLogoMark size="md" className="mx-auto mb-4" />
            <p className="text-[11px] font-medium text-[var(--tg-accent)] mb-1.5">
              انتخاب زبان • Choose Language • اختر اللغة
            </p>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              {t.chooseLangTitle}
            </h1>
            <p className="text-xs text-slate-500 dark:text-[#8BA0B4] mt-1.5 leading-relaxed">
              {t.chooseLangSub}
            </p>
          </div>

          <div className="space-y-2.5 mb-6">
            {LANGUAGE_OPTIONS.map((opt) => {
              const active = lang === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLanguage(opt.code)}
                  className={`w-full min-h-[60px] p-3.5 rounded-2xl border-2 flex items-center justify-between gap-3 text-start transition-all cursor-pointer ${
                    active
                      ? 'border-[#3390EC] bg-[#3390EC]/8 dark:bg-[#3390EC]/12 shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1621]/60 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {opt.nativeName}
                      </span>
                      <span className="text-[11px] text-slate-400 dark:text-[#8BA0B4]">
                        ({opt.englishName})
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#8BA0B4] mt-0.5">
                      {opt.hint}
                    </div>
                  </div>

                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      active
                        ? 'bg-[#3390EC] text-white'
                        : 'border border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {active && <Check className="w-3.5 h-3.5" />}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onConfirm(lang)}
            className="w-full min-h-[52px] rounded-2xl bg-gradient-to-r from-[#1A84FF] to-[#0052CC] hover:brightness-105 active:scale-[0.985] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-lg shadow-[#0B6EEF]/30 cursor-pointer"
          >
            <span>{t.continueWithLang}</span>
            {isRtl ? (
              <ArrowLeft className="w-4 h-4" />
            ) : (
              <ArrowRight className="w-4 h-4" />
            )}
          </button>
        </motion.div>
      </main>
    </div>
  );
}

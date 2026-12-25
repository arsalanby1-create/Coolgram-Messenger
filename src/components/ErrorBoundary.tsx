import React from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';
import { TRANSLATIONS } from '../lib/i18n';
import { readStoredLanguage } from '../lib/settings';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    const t = TRANSLATIONS[readStoredLanguage()];
    return {
      hasError: true,
      errorMessage: error.message || t.errUnexpected,
    };
  }

  render() {
    if (this.state.hasError) {
      const t = TRANSLATIONS[readStoredLanguage()];
      let parsedMsg = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed && parsed.error) {
          parsedMsg = `${parsed.error} (${parsed.operationType} @ ${parsed.path})`;
        }
      } catch {
        // Keep original string
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0E1621] p-4">
          <div className="max-w-md w-full bg-white dark:bg-[#17212B] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center shadow-sm">
            <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto mb-4">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
              {t.errServerConn}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mb-5 break-words leading-relaxed">
              {parsedMsg}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#3390EC] hover:bg-[#2B7CD3] text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t.retryBtn}</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

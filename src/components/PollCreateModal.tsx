import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { BarChart3, Check, Plus, Trash2, X } from 'lucide-react';
import { useTranslation } from '../lib/i18n';

export interface NewPollPayload {
  question: string;
  options: string[];
  anonymous: boolean;
  multiple: boolean;
  correctIndex: number; // -1 for regular poll
  explanation: string;
}

export function PollCreateModal({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (poll: NewPollPayload) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [anonymous, setAnonymous] = useState(true);
  const [multiple, setMultiple] = useState(false);
  const [isQuiz, setIsQuiz] = useState(false);
  const [correctIndex, setCorrectIndex] = useState(0);
  const [explanation, setExplanation] = useState('');
  const [sending, setSending] = useState(false);

  const validOptions = options.map((o) => o.trim()).filter(Boolean);
  const canSubmit = question.trim().length > 0 && validOptions.length >= 2 && !sending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSending(true);
    try {
      await onSubmit({
        question: question.trim(),
        options: validOptions.slice(0, 8),
        anonymous,
        multiple: isQuiz ? false : multiple,
        correctIndex: isQuiz ? Math.min(correctIndex, validOptions.length - 1) : -1,
        explanation: isQuiz ? explanation.trim() : '',
      });
      setQuestion('');
      setOptions(['', '']);
      setExplanation('');
      setIsQuiz(false);
      onClose();
    } finally {
      setSending(false);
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
            className="relative w-full max-w-md bg-white dark:bg-[#17212B] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden z-10 max-h-[90vh] flex flex-col"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-[var(--tg-accent)]" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {t.newPoll}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {t.pollQuestion}
                </label>
                <input
                  type="text"
                  required
                  maxLength={250}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder={t.pollQuestionPlaceholder}
                  className="w-full h-10 px-3.5 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-sm text-slate-900 dark:text-white focus:outline-none"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.pollOptionsLabel} ({isQuiz ? t.pollCheckCorrect : t.pollMin2})
                </label>
                {options.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    {isQuiz && (
                      <button
                        type="button"
                        onClick={() => setCorrectIndex(idx)}
                        className={`w-7 h-7 rounded-full border flex items-center justify-center shrink-0 cursor-pointer ${
                          correctIndex === idx
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {correctIndex === idx && <Check className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    <input
                      type="text"
                      maxLength={80}
                      value={opt}
                      onChange={(e) => {
                        const copy = [...options];
                        copy[idx] = e.target.value;
                        setOptions(copy);
                      }}
                      placeholder={`${t.optionPrefix} ${idx + 1}`}
                      className="flex-1 h-9 px-3 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs text-slate-900 dark:text-white focus:outline-none"
                    />
                    {options.length > 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          setOptions((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
                {options.length < 8 && (
                  <button
                    type="button"
                    onClick={() => setOptions((prev) => [...prev, ''])}
                    className="w-full h-9 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-[var(--tg-accent)] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.addOption}</span>
                  </button>
                )}
              </div>

              <div className="space-y-2 p-3 rounded-2xl bg-slate-50 dark:bg-[#0E1621] text-xs">
                <label className="flex items-center justify-between cursor-pointer py-1">
                  <span className="text-slate-700 dark:text-slate-200">{t.anonymousVoting}</span>
                  <input
                    type="checkbox"
                    checked={anonymous}
                    onChange={(e) => setAnonymous(e.target.checked)}
                    className="w-4 h-4 accent-[var(--tg-accent)]"
                  />
                </label>
                {!isQuiz && (
                  <label className="flex items-center justify-between cursor-pointer py-1">
                    <span className="text-slate-700 dark:text-slate-200">{t.multipleChoice}</span>
                    <input
                      type="checkbox"
                      checked={multiple}
                      onChange={(e) => setMultiple(e.target.checked)}
                      className="w-4 h-4 accent-[var(--tg-accent)]"
                    />
                  </label>
                )}
                <label className="flex items-center justify-between cursor-pointer py-1">
                  <span className="text-slate-700 dark:text-slate-200">{t.quizMode}</span>
                  <input
                    type="checkbox"
                    checked={isQuiz}
                    onChange={(e) => setIsQuiz(e.target.checked)}
                    className="w-4 h-4 accent-violet-500"
                  />
                </label>
                {isQuiz && (
                  <input
                    type="text"
                    maxLength={250}
                    value={explanation}
                    onChange={(e) => setExplanation(e.target.value)}
                    placeholder={t.quizExplanationPlaceholder}
                    className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#17212B] text-xs text-slate-900 dark:text-white mt-1"
                  />
                )}
              </div>

              <button
                type="submit"
                disabled={!canSubmit}
                className="w-full h-11 rounded-xl bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
              >
                {sending ? t.sendingText : t.sendPoll}
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

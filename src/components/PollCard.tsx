import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { BarChart3, Check, HelpCircle, Lightbulb, Lock } from 'lucide-react';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { ChatMessage, PollVote, UserProfile } from '../types/messenger';
import { castPollVote } from '../lib/messengerService';
import { useTranslation } from '../lib/i18n';

export function PollCard({
  chatId,
  msg,
  currentUser,
}: {
  chatId: string;
  msg: ChatMessage;
  currentUser: UserProfile;
}) {
  const { t } = useTranslation();
  const [votes, setVotes] = useState<PollVote[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const options = msg.pollOptions || [];
  const isQuiz = typeof msg.pollCorrectIndex === 'number' && msg.pollCorrectIndex >= 0;
  const isAnonymous = msg.pollAnonymous !== false;
  const isMultiple = Boolean(msg.pollMultiple) && !isQuiz;

  useEffect(() => {
    const q = query(
      collection(db, 'chats', chatId, 'messages', msg.id, 'votes'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setVotes(snap.docs.map((d) => d.data() as PollVote));
      },
      () => {
        // Ignore if message deleted
      }
    );
    return unsub;
  }, [chatId, msg.id]);

  const myVote = votes.find((v) => v.uid === currentUser.uid);
  const mySelected = myVote?.options || [];
  const hasVoted = mySelected.length > 0;
  const totalVoters = votes.length;

  const counts = options.map((_, idx) =>
    votes.filter((v) => v.options.includes(idx)).length
  );

  const handleSelectOption = async (idx: number) => {
    if (submitting) return;
    if (isQuiz && hasVoted) return; // Quiz answers lock after selection like Telegram

    let next: number[];
    if (isMultiple) {
      next = mySelected.includes(idx)
        ? mySelected.filter((i) => i !== idx)
        : [...mySelected, idx];
    } else {
      next = mySelected.includes(idx) ? [] : [idx];
    }

    setSubmitting(true);
    try {
      await castPollVote({
        chatId,
        messageId: msg.id,
        uid: currentUser.uid,
        voterName: currentUser.displayName,
        options: next,
      });
    } catch (err) {
      console.error('Poll vote failed:', err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="min-w-[235px] sm:min-w-[270px] space-y-2 py-0.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="font-bold text-sm text-slate-900 dark:text-white leading-snug">
          {msg.text}
        </div>
        {isQuiz ? (
          <HelpCircle className="w-4 h-4 text-violet-500 shrink-0 mt-0.5" />
        ) : (
          <BarChart3 className="w-4 h-4 text-[var(--tg-accent)] shrink-0 mt-0.5" />
        )}
      </div>

      <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] flex items-center gap-1.5">
        {isAnonymous && <Lock className="w-3 h-3" />}
        <span>
          {isQuiz
            ? t.quizLabel
            : isAnonymous
            ? t.anonPollLabel
            : t.publicPollLabel}
          {isMultiple ? ` • ${t.multiChoiceTag}` : ''}
        </span>
      </div>

      <div className="space-y-1.5 pt-1">
        {options.map((opt, idx) => {
          const count = counts[idx] || 0;
          const pct = totalVoters > 0 ? Math.round((count / totalVoters) * 100) : 0;
          const selected = mySelected.includes(idx);
          const isCorrect = isQuiz && idx === msg.pollCorrectIndex;
          const isWrongSelected = isQuiz && hasVoted && selected && !isCorrect;

          return (
            <button
              key={idx}
              type="button"
              disabled={submitting || (isQuiz && hasVoted)}
              onClick={() => handleSelectOption(idx)}
              className={`relative w-full text-start overflow-hidden rounded-xl border px-3 py-2 text-xs transition-colors cursor-pointer ${
                isCorrect && hasVoted
                  ? 'border-emerald-500 bg-emerald-500/10'
                  : isWrongSelected
                  ? 'border-rose-500 bg-rose-500/10'
                  : selected
                  ? 'border-[var(--tg-accent)] bg-[var(--tg-accent-soft)]'
                  : 'border-black/10 dark:border-white/12 hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              {hasVoted && (
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.35 }}
                  className={`absolute inset-y-0 start-0 opacity-20 ${
                    isCorrect
                      ? 'bg-emerald-500'
                      : isWrongSelected
                      ? 'bg-rose-500'
                      : 'bg-[var(--tg-accent)]'
                  }`}
                />
              )}

              <div className="relative z-10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      selected
                        ? isWrongSelected
                          ? 'bg-rose-500 border-rose-500 text-white'
                          : isCorrect && hasVoted
                          ? 'bg-emerald-500 border-emerald-500 text-white'
                          : 'bg-[var(--tg-accent)] border-[var(--tg-accent)] text-white'
                        : isCorrect && hasVoted
                        ? 'border-emerald-500 text-emerald-500'
                        : 'border-slate-400/60'
                    }`}
                  >
                    {(selected || (isCorrect && hasVoted)) && (
                      <Check className="w-2.5 h-2.5" />
                    )}
                  </span>
                  <span className="font-medium text-slate-900 dark:text-white truncate">
                    {opt}
                  </span>
                </div>

                {hasVoted && (
                  <span className="font-mono-nums text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                    {pct}%
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {isQuiz && hasVoted && msg.pollExplanation && (
        <div className="p-2.5 rounded-xl bg-amber-500/12 text-amber-800 dark:text-amber-200 text-[11px] flex items-start gap-2">
          <Lightbulb className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
          <span>{msg.pollExplanation}</span>
        </div>
      )}

      <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] font-mono-nums pt-0.5">
        {totalVoters === 0 ? t.noVotesYet : `${totalVoters} ${t.votesRecorded}`}
      </div>
    </div>
  );
}

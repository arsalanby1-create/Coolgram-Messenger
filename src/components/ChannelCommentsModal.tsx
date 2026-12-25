import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Loader2, MessageSquare, Send, Trash2, X } from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { ChannelComment, ChatMessage, UserProfile } from '../types/messenger';
import { deleteChannelComment, sendChannelComment } from '../lib/messengerService';
import { Avatar, VerifiedBadge } from './Badges';
import { useTranslation } from '../lib/i18n';

export function ChannelCommentsModal({
  open,
  chatId,
  chatOwnerId,
  message,
  currentUser,
  isAdmin,
  onClose,
}: {
  open: boolean;
  chatId: string;
  chatOwnerId?: string;
  message: ChatMessage | null;
  currentUser: UserProfile;
  isAdmin: boolean;
  onClose: () => void;
}) {
  const { t, locale } = useTranslation();
  const [comments, setComments] = useState<ChannelComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !chatId || !message?.id) {
      setComments([]);
      return;
    }
    setLoading(true);
    setErrMsg('');
    const q = query(
      collection(db, 'chats', chatId, 'messages', message.id, 'comments'),
      orderBy('createdAt', 'asc'),
      limit(80)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setComments(
          snap.docs.map((d) => d.data({ serverTimestamps: 'estimate' }) as ChannelComment)
        );
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );
    return unsub;
  }, [open, chatId, message?.id]);

  useEffect(() => {
    if (comments.length > 0) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [comments.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message || !replyText.trim() || sending || currentUser.isBanned) return;
    setSending(true);
    setErrMsg('');
    try {
      await sendChannelComment({
        chatId,
        messageId: message.id,
        author: currentUser,
        text: replyText,
      });
      setReplyText('');
    } catch (err: unknown) {
      setErrMsg(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setSending(false);
    }
  };

  return (
    <AnimatePresence>
      {open && message && (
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
            className="relative w-full max-w-md bg-white dark:bg-[#17212B] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden z-10 flex flex-col max-h-[85vh]"
          >
            {/* Header */}
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[var(--tg-accent)]" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t.commentsLabel} ({comments.length})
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

            {/* Original Post Snippet */}
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#202B36] border-b border-slate-100 dark:border-slate-800 text-xs shrink-0">
              <div className="font-semibold text-[var(--tg-accent)] mb-0.5 truncate">
                {message.senderName}
              </div>
              <div className="text-slate-600 dark:text-slate-300 line-clamp-2">
                {message.text || message.attachmentName || t.msgWord}
              </div>
            </div>

            {/* Comments Feed */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[200px]">
              {loading ? (
                <div className="py-10 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-[var(--tg-accent)]" />
                </div>
              ) : comments.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 dark:text-[#7F91A4]">
                  {t.noCommentsYet}
                </div>
              ) : (
                comments.map((c) => {
                  const canDelete =
                    c.authorId === currentUser.uid ||
                    chatOwnerId === currentUser.uid ||
                    isAdmin;
                  return (
                    <div key={c.id} className="flex items-start gap-2.5 group">
                      <Avatar src={c.authorAvatar} name={c.authorName} size="sm" />
                      <div className="flex-1 min-w-0 bg-slate-100 dark:bg-[#242F3D] rounded-2xl px-3 py-2">
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="text-xs font-semibold text-[var(--tg-accent)] truncate">
                              {c.authorName}
                            </span>
                            {c.authorVerified && <VerifiedBadge size={12} />}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] font-mono-nums text-slate-400">
                              {c.createdAt
                                ? c.createdAt.toDate().toLocaleTimeString(locale, {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : '...'}
                            </span>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  void deleteChannelComment({
                                    chatId,
                                    messageId: message.id,
                                    commentId: c.id,
                                    currentCount: message.commentsCount ?? comments.length,
                                  }).catch((err: unknown) => {
                                    setErrMsg(err instanceof Error ? err.message : t.errUnexpected);
                                  })
                                }
                                title={t.deleteLabel}
                                className="text-slate-400 hover:text-rose-500 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words">
                          {c.text}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            {errMsg && (
              <div className="px-4 pb-1 text-xs text-rose-500">{errMsg}</div>
            )}

            {/* Reply Input */}
            {!currentUser.isBanned && (
              <form
                onSubmit={handleSubmit}
                className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 shrink-0 bg-white dark:bg-[#17212B]"
              >
                <input
                  type="text"
                  maxLength={1000}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={t.commentPlaceholder}
                  className="flex-1 h-10 px-3.5 rounded-full bg-slate-100 dark:bg-[#242F3D] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--tg-accent)]/35"
                />
                <button
                  type="submit"
                  disabled={sending || !replyText.trim()}
                  aria-label={t.sendComment}
                  className="w-10 h-10 rounded-full bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] disabled:opacity-50 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

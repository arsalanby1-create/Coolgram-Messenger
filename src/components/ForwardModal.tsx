import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Forward, Loader2, Search, X } from 'lucide-react';
import type { UserChatInbox, UserProfile } from '../types/messenger';
import { Avatar } from './Badges';
import { useTranslation } from '../lib/i18n';

export function ForwardModal({
  open,
  inboxChats,
  peerProfiles,
  onClose,
  onForward,
}: {
  open: boolean;
  inboxChats: UserChatInbox[];
  peerProfiles: Record<string, UserProfile>;
  onClose: () => void;
  onForward: (target: UserChatInbox, hideSenderName: boolean) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [hideSenderName, setHideSenderName] = useState(false);
  const [forwardingId, setForwardingId] = useState<string | null>(null);

  const filtered = inboxChats.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const peer = c.peerUid ? peerProfiles[c.peerUid] : undefined;
    const name = (peer?.displayName || c.title).toLowerCase();
    return name.includes(q);
  });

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
            className="relative w-full max-w-md bg-white dark:bg-[#17212B] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden z-10 max-h-[85vh] flex flex-col"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Forward className="w-5 h-5 text-[var(--tg-accent)]" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {t.forwardTo}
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

            <div className="p-4 space-y-3 border-b border-slate-100 dark:border-slate-800">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute start-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t.searchChatPlaceholder}
                  className="w-full h-9 ps-9 pe-3 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs text-slate-900 dark:text-white focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideSenderName}
                  onChange={(e) => setHideSenderName(e.target.checked)}
                  className="w-4 h-4 accent-[var(--tg-accent)]"
                />
                <span>{t.hideSenderName}</span>
              </label>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filtered.map((c) => {
                const peer = c.peerUid ? peerProfiles[c.peerUid] : undefined;
                const title = peer?.displayName || c.title;
                const avatar = peer?.avatarUrl ?? c.avatarUrl;
                const busy = forwardingId === c.chatId;
                return (
                  <button
                    key={c.chatId}
                    type="button"
                    disabled={Boolean(forwardingId)}
                    onClick={async () => {
                      setForwardingId(c.chatId);
                      try {
                        await onForward(c, hideSenderName);
                        onClose();
                      } finally {
                        setForwardingId(null);
                      }
                    }}
                    className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-[#202B36] text-start transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        src={avatar}
                        name={title}
                        seed={c.chatId}
                        size="sm"
                        chatType={c.type}
                      />
                      <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {title}
                      </span>
                    </div>
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--tg-accent)] shrink-0" />
                    ) : (
                      <span className="text-xs text-[var(--tg-accent)] font-medium shrink-0">
                        {t.sendBtn}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

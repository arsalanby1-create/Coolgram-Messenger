import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  File as FileIcon,
  Image as ImageIcon,
  Link2,
  Loader2,
  Mic,
  Search,
  X,
} from 'lucide-react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Chat, ChatMessage, UserChatInbox, UserProfile } from '../types/messenger';
import { useTranslation } from '../lib/i18n';

type SearchContentFilter = 'all' | 'image' | 'file' | 'voice' | 'link';
type SearchDateFilter = 'any' | 'today' | '7d' | '30d';

interface SearchIndexItem {
  chatId: string;
  chatTitle: string;
  chatType: UserChatInbox['type'];
  msgId: string;
  senderId: string;
  senderName: string;
  text: string;
  attachmentType: ChatMessage['attachmentType'];
  attachmentName: string;
  hasLink: boolean;
  createdAtMs: number;
}

const URL_REGEX = /(https?:\/\/[^\s]+|www\.[^\s]+)/i;

export function GlobalSearchModal({
  open,
  inboxChats,
  peerProfiles,
  chatProfiles,
  hiddenChatIds,
  onSelectResult,
  onClose,
}: {
  open: boolean;
  inboxChats: UserChatInbox[];
  peerProfiles: Record<string, UserProfile>;
  chatProfiles: Record<string, Chat>;
  hiddenChatIds: string[];
  onSelectResult: (chatId: string, msgId: string) => void;
  onClose: () => void;
}) {
  const { t, locale } = useTranslation();
  const [term, setTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<SearchContentFilter>('all');
  const [dateFilter, setDateFilter] = useState<SearchDateFilter>('any');
  const [senderFilter, setSenderFilter] = useState<string>('all');
  const [loading, setLoading] = useState(false);
  const [indexed, setIndexed] = useState<SearchIndexItem[]>([]);
  const loadedChatKeyRef = useRef('');

  const searchableChats = useMemo(
    () =>
      inboxChats
        .filter((c) => !hiddenChatIds.includes(c.chatId))
        .slice(0, 20),
    [inboxChats, hiddenChatIds]
  );
  const chatKey = searchableChats.map((c) => c.chatId).join('|');

  useEffect(() => {
    if (!open || !chatKey) return;
    if (loadedChatKeyRef.current === chatKey && indexed.length > 0) return;
    let cancelled = false;
    setLoading(true);

    (async () => {
      try {
        const batches = await Promise.all(
          searchableChats.map(async (c) => {
            try {
              const snap = await getDocs(
                query(
                  collection(db, 'chats', c.chatId, 'messages'),
                  orderBy('createdAt', 'desc'),
                  limit(35)
                )
              );
              const title =
                (c.peerUid && peerProfiles[c.peerUid]?.displayName) ||
                chatProfiles[c.chatId]?.title ||
                c.title;
              return snap.docs.map((d): SearchIndexItem => {
                const m = d.data() as ChatMessage;
                const rawText = m.isEncryptedPayload ? '' : m.text || '';
                return {
                  chatId: c.chatId,
                  chatTitle: title,
                  chatType: c.type,
                  msgId: m.id || d.id,
                  senderId: m.senderId || '',
                  senderName: m.senderName || '',
                  text: rawText,
                  attachmentType: m.attachmentType || 'none',
                  attachmentName: m.attachmentName || '',
                  hasLink: URL_REGEX.test(rawText),
                  createdAtMs: m.createdAt?.toMillis?.() || 0,
                };
              });
            } catch {
              return [] as SearchIndexItem[];
            }
          })
        );
        if (cancelled) return;
        const flat = batches
          .flat()
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setIndexed(flat);
        loadedChatKeyRef.current = chatKey;
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, chatKey, searchableChats, peerProfiles, chatProfiles, indexed.length]);

  const senders = useMemo(() => {
    const map = new Map<string, string>();
    indexed.forEach((it) => {
      if (it.senderId && it.senderName && !map.has(it.senderId)) {
        map.set(it.senderId, it.senderName);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [indexed]);

  const results = useMemo(() => {
    const q = term.trim().toLowerCase();
    const now = Date.now();
    const minMs =
      dateFilter === 'today'
        ? (() => {
            const d = new Date();
            d.setHours(0, 0, 0, 0);
            return d.getTime();
          })()
        : dateFilter === '7d'
        ? now - 7 * 86_400_000
        : dateFilter === '30d'
        ? now - 30 * 86_400_000
        : 0;

    return indexed
      .filter((it) => {
        if (minMs > 0 && it.createdAtMs < minMs) return false;
        if (senderFilter !== 'all' && it.senderId !== senderFilter) return false;
        if (typeFilter === 'image' && it.attachmentType !== 'image') return false;
        if (typeFilter === 'file' && it.attachmentType !== 'file') return false;
        if (
          typeFilter === 'voice' &&
          it.attachmentType !== 'voice' &&
          it.attachmentType !== 'audio'
        ) {
          return false;
        }
        if (typeFilter === 'link' && !it.hasLink) return false;
        if (!q) return true;
        return (
          it.text.toLowerCase().includes(q) ||
          it.attachmentName.toLowerCase().includes(q) ||
          it.chatTitle.toLowerCase().includes(q) ||
          it.senderName.toLowerCase().includes(q)
        );
      })
      .slice(0, 60);
  }, [indexed, term, typeFilter, dateFilter, senderFilter]);

  if (!open) return null;

  const hasActiveFilter =
    Boolean(term.trim()) ||
    typeFilter !== 'all' ||
    dateFilter !== 'any' ||
    senderFilter !== 'all';

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-6">
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/50 backdrop-blur-xs"
      />
      <motion.div
        initial={{ opacity: 0, y: -12, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="relative w-full max-w-xl max-h-[88dvh] bg-white dark:bg-[#17212B] rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden z-10"
      >
        {/* Header & Search Input */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3 shrink-0">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Search className="w-4 h-4 text-[var(--tg-accent)]" />
              <span>{t.globalSearchTitle}</span>
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-3 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder={t.globalSearchPlaceholder}
              className="w-full h-10 ps-10 pe-8 rounded-2xl bg-[#F4F4F5] dark:bg-[#242F3D] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--tg-accent)]/40"
            />
            {term && (
              <button
                type="button"
                onClick={() => setTerm('')}
                className="absolute end-2.5 top-2.5 w-5 h-5 rounded-full bg-slate-300 dark:bg-slate-600 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Content Type Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'all', label: t.globalSearchFilterAll },
                { id: 'image', label: t.globalSearchFilterImage, icon: <ImageIcon className="w-3 h-3" /> },
                { id: 'file', label: t.globalSearchFilterFile, icon: <FileIcon className="w-3 h-3" /> },
                { id: 'voice', label: t.globalSearchFilterVoice, icon: <Mic className="w-3 h-3" /> },
                { id: 'link', label: t.globalSearchFilterLink, icon: <Link2 className="w-3 h-3" /> },
              ] as Array<{ id: SearchContentFilter; label: string; icon?: React.ReactNode }>
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setTypeFilter(chip.id)}
                className={`h-7 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                  typeFilter === chip.id
                    ? 'bg-[var(--tg-accent)] text-white'
                    : 'bg-slate-100 dark:bg-[#242F3D] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#2B3848]'
                }`}
              >
                {chip.icon}
                <span>{chip.label}</span>
              </button>
            ))}
          </div>

          {/* Sender & Date Dropdowns */}
          <div className="grid grid-cols-2 gap-2">
            <select
              value={senderFilter}
              onChange={(e) => setSenderFilter(e.target.value)}
              className="h-8 px-2.5 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs text-slate-700 dark:text-slate-200 focus:outline-none"
            >
              <option value="all">{t.globalSearchSenderAll}</option>
              {senders.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as SearchDateFilter)}
              className="h-8 px-2.5 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs text-slate-700 dark:text-slate-200 focus:outline-none"
            >
              <option value="any">{t.globalSearchDateAny}</option>
              <option value="today">{t.globalSearchDateToday}</option>
              <option value="7d">{t.globalSearchDate7d}</option>
              <option value="30d">{t.globalSearchDate30d}</option>
            </select>
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          {loading ? (
            <div className="py-12 flex flex-col items-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--tg-accent)]" />
              <span>{t.globalSearchSearching}</span>
            </div>
          ) : !hasActiveFilter ? (
            <div className="py-12 text-center text-xs text-slate-400">{t.globalSearchHint}</div>
          ) : results.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              {t.globalSearchNoResults}
            </div>
          ) : (
            results.map((r) => {
              const dt = r.createdAtMs ? new Date(r.createdAtMs) : null;
              const dateStr = dt
                ? dt.toLocaleDateString(locale, { month: 'short', day: 'numeric' })
                : '';
              const preview =
                r.text || r.attachmentName || r.attachmentType.toUpperCase();
              return (
                <button
                  key={`${r.chatId}_${r.msgId}`}
                  type="button"
                  onClick={() => {
                    onSelectResult(r.chatId, r.msgId);
                    onClose();
                  }}
                  className="w-full text-start px-3 py-2.5 rounded-2xl hover:bg-slate-100 dark:hover:bg-[#202B36] transition-colors cursor-pointer flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white truncate">
                      <span className="truncate">{r.chatTitle}</span>
                      {r.senderName && (
                        <span className="text-[10px] font-medium text-[var(--tg-accent)] shrink-0">
                          • {r.senderName}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 flex items-center gap-1.5">
                      {r.attachmentType === 'image' && (
                        <ImageIcon className="w-3 h-3 text-emerald-500 shrink-0" />
                      )}
                      {(r.attachmentType === 'voice' || r.attachmentType === 'audio') && (
                        <Mic className="w-3 h-3 text-violet-500 shrink-0" />
                      )}
                      {r.attachmentType === 'file' && (
                        <FileIcon className="w-3 h-3 text-amber-500 shrink-0" />
                      )}
                      {r.hasLink && r.attachmentType === 'none' && (
                        <Link2 className="w-3 h-3 text-sky-500 shrink-0" />
                      )}
                      <span className="truncate">{preview}</span>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono-nums text-slate-400 shrink-0 pt-0.5">
                    {dateStr}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </motion.div>
    </div>
  );
}

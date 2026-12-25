import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Eye, EyeOff, KeyRound, Lock, LockKeyhole, X } from 'lucide-react';
import type { Chat, UserChatInbox, UserProfile } from '../types/messenger';
import { hashPasscode, verifyPasscode } from '../lib/crypto';
import { resolveDirectPeerUid } from '../lib/messengerService';
import { Avatar, VerifiedBadge } from './Badges';
import { useTranslation } from '../lib/i18n';

export function getHiddenPinKey(uid: string): string {
  return `cg_hidden_pin_${uid}`;
}

export function hasHiddenChatsPin(uid: string): boolean {
  try {
    return Boolean(localStorage.getItem(getHiddenPinKey(uid)));
  } catch {
    return false;
  }
}

export function HiddenChatsModal({
  open,
  uid,
  mode,
  inboxChats,
  hiddenChatIds,
  peerProfiles,
  chatProfiles,
  onSelectChat,
  onToggleHideChat,
  onPinSetupDone,
  onClose,
}: {
  open: boolean;
  uid: string;
  mode: 'vault' | 'setup-for-hide';
  inboxChats: UserChatInbox[];
  hiddenChatIds: string[];
  peerProfiles: Record<string, UserProfile>;
  chatProfiles: Record<string, Chat>;
  onSelectChat: (chatId: string) => void;
  onToggleHideChat: (chatId: string) => void;
  onPinSetupDone?: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [hasPin, setHasPin] = useState(() => hasHiddenChatsPin(uid));
  const [unlocked, setUnlocked] = useState(false);
  const [changingPin, setChangingPin] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      const exists = hasHiddenChatsPin(uid);
      setHasPin(exists);
      setUnlocked(false);
      setChangingPin(!exists || mode === 'setup-for-hide');
      setPinInput('');
      setError('');
    }
  }, [open, uid, mode]);

  if (!open) return null;

  const hiddenChats = inboxChats.filter((c) => hiddenChatIds.includes(c.chatId));

  const handleSubmitPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinInput)) {
      setError(t.hiddenPinFormatErr);
      return;
    }
    setError('');
    if (!hasPin || changingPin) {
      const hashed = await hashPasscode(pinInput, `${uid}:hidden`);
      try {
        localStorage.setItem(getHiddenPinKey(uid), hashed);
      } catch {
        // Ignore storage quota
      }
      setHasPin(true);
      setChangingPin(false);
      setPinInput('');
      if (mode === 'setup-for-hide') {
        onPinSetupDone?.();
        onClose();
        return;
      }
      setUnlocked(true);
      return;
    }

    const stored = localStorage.getItem(getHiddenPinKey(uid)) || '';
    const check = await verifyPasscode(pinInput, `${uid}:hidden`, stored);
    if (check.valid) {
      if (check.needsUpgrade) {
        try {
          const upgraded = await hashPasscode(pinInput, `${uid}:hidden`);
          localStorage.setItem(getHiddenPinKey(uid), upgraded);
        } catch {
          // Ignore storage quota
        }
      }
      setUnlocked(true);
      setPinInput('');
    } else {
      setError(t.hiddenPinWrongErr);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-xs"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="relative w-full max-w-sm bg-white dark:bg-[#17212B] rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden z-10"
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <LockKeyhole className="w-4 h-4 text-[var(--tg-accent)]" />
            <span>
              {!hasPin || changingPin ? t.hiddenPinSetupTitle : t.hiddenChatsTitle}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5">
          {!unlocked || changingPin ? (
            <form onSubmit={handleSubmitPin} className="space-y-4 text-center">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--tg-accent-soft)] text-[var(--tg-accent)] flex items-center justify-center">
                {changingPin ? <KeyRound className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
              </div>
              <p className="text-xs text-slate-500 dark:text-[#7F91A4] leading-relaxed">
                {!hasPin || changingPin ? t.hiddenPinSetupDesc : t.hiddenPinUnlockDesc}
              </p>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                dir="ltr"
                autoFocus
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-36 h-12 mx-auto text-center text-xl tracking-[0.45em] font-mono-nums rounded-2xl bg-[#F4F4F5] dark:bg-[#242F3D] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--tg-accent)]"
              />
              {error && <div className="text-xs text-rose-500 font-medium">{error}</div>}
              <button
                type="submit"
                className="w-full h-10 rounded-xl bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] text-white text-xs font-bold cursor-pointer"
              >
                {t.hiddenPinConfirmBtn}
              </button>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setChangingPin(true);
                    setPinInput('');
                    setError('');
                  }}
                  className="text-[11px] font-medium text-[var(--tg-accent)] hover:underline cursor-pointer flex items-center gap-1"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{t.hiddenChatsChangePin}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUnlocked(false);
                    onClose();
                  }}
                  className="text-[11px] font-medium text-rose-500 hover:underline cursor-pointer flex items-center gap-1"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{t.hiddenChatsLockNow}</span>
                </button>
              </div>

              {hiddenChats.length === 0 ? (
                <div className="py-8 text-center space-y-1.5">
                  <EyeOff className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600" />
                  <div className="text-xs font-medium text-slate-500 dark:text-[#7F91A4]">
                    {t.hiddenChatsEmpty}
                  </div>
                  <div className="text-[11px] text-slate-400">{t.hiddenChatsResetNote}</div>
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto space-y-1">
                  {hiddenChats.map((chat) => {
                    const rUid =
                      chat.type === 'direct'
                        ? resolveDirectPeerUid(chat.chatId, uid, chat.peerUid)
                        : chat.peerUid;
                    const peer = rUid ? peerProfiles[rUid] : undefined;
                    const groupChat =
                      chat.type === 'group' || chat.type === 'channel'
                        ? chatProfiles[chat.chatId]
                        : undefined;
                    const title = peer?.displayName || groupChat?.title || chat.title;
                    const avatar = peer?.avatarUrl ?? groupChat?.avatarUrl ?? chat.avatarUrl;
                    const isVerified = Boolean(peer?.isVerified || groupChat?.isVerified);
                    return (
                      <div
                        key={chat.chatId}
                        className="flex items-center gap-2.5 px-2.5 py-2 rounded-2xl hover:bg-slate-100 dark:hover:bg-[#202B36] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectChat(chat.chatId);
                            onClose();
                          }}
                          className="flex-1 min-w-0 flex items-center gap-2.5 text-start cursor-pointer"
                        >
                          <Avatar
                            src={avatar}
                            name={title}
                            seed={chat.chatId}
                            size="sm"
                            chatType={chat.type}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1 text-xs font-semibold text-slate-900 dark:text-white truncate">
                              <span className="truncate">{title}</span>
                              {isVerified && <VerifiedBadge size={13} />}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {chat.lastMessageText}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          title={t.unhideChatAction}
                          aria-label={t.unhideChatAction}
                          onClick={() => onToggleHideChat(chat.chatId)}
                          className="w-8 h-8 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 hover:text-[var(--tg-accent)] flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { GroupAnalyticsModal } from './GroupAnalyticsModal';
import {
  Archive,
  BarChart3,
  Bell,
  BellOff,
  Bot,
  Camera,
  Check,
  Copy,
  Edit3,
  Eye,
  Globe,
  Hash,
  Link2,
  Loader2,
  Lock,
  Palette,
  Plus,
  RefreshCw,
  ShieldCheck,
  Timer,
  Trash2,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type {
  ChannelAnalyticsSummary,
  ChannelBoost,
  Chat,
  ChatMember,
  ChatTopic,
  InviteLink,
  UserChatInbox,
  UserProfile,
  WallpaperId,
} from '../types/messenger';
import {
  adminToggleChatBlueTick,
  boostChannelWithStars,
  createCustomInviteLink,
  ensureChatInviteCode,
  getUserProfile,
  loadChannelAnalytics,
  loadChannelBoosts,
  loadChatInviteLinks,
  loadChatMembers,
  parseChatTopics,
  resetChatInviteCode,
  revokeInviteLink,
  toggleArchiveInboxChat,
  toggleMuteInboxChat,
  updateChatAutoDelete,
  updateChatBotModeration,
  updateChatInfo,
  updateChatTopics,
} from '../lib/messengerService';
import { getChannelBoostLevel } from '../lib/starsCatalog';
import { compressImageFile } from '../lib/media';
import { Avatar, VerifiedBadge } from './Badges';
import { StarEmblem } from './NftArtwork';
import { useTranslation } from '../lib/i18n';
import { SharedMediaTabs } from './SharedMediaTabs';

export function ChatInfoModal({
  open,
  chat,
  inboxEntry,
  currentUser,
  isAdmin,
  activeChatWallpaper,
  onSetChatWallpaper,
  onInspectProfile,
  onChatVerifiedChanged,
  onClose,
}: {
  open: boolean;
  chat: Chat | null;
  inboxEntry: UserChatInbox | null;
  currentUser: UserProfile;
  isAdmin: boolean;
  activeChatWallpaper?: WallpaperId | null;
  onSetChatWallpaper?: (wp: WallpaperId | null) => void;
  onInspectProfile: (user: UserProfile) => void;
  onChatVerifiedChanged?: (chatId: string, isVerified: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [members, setMembers] = useState<(ChatMember & { profile?: UserProfile | null })[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [saving, setSaving] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [infoError, setInfoError] = useState('');
  const [togglingVerify, setTogglingVerify] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [savingAutoDelete, setSavingAutoDelete] = useState(false);

  // Group Topics state
  const [topicsEnabled, setTopicsEnabled] = useState(false);
  const [topicsList, setTopicsList] = useState<ChatTopic[]>([]);
  const [newTopicEmoji, setNewTopicEmoji] = useState('💬');
  const [newTopicTitle, setNewTopicTitle] = useState('');
  const [savingTopics, setSavingTopics] = useState(false);

  // Custom Invite Links state
  const [customInvites, setCustomInvites] = useState<InviteLink[]>([]);
  const [customInviteLabel, setCustomInviteLabel] = useState('');
  const [customInviteMaxUses, setCustomInviteMaxUses] = useState<number>(0);
  const [customInviteExpiryHours, setCustomInviteExpiryHours] = useState<number>(0);
  const [creatingCustomInvite, setCreatingCustomInvite] = useState(false);
  const [copiedCustomCode, setCopiedCustomCode] = useState('');

  // Channel Analytics state
  const [analytics, setAnalytics] = useState<ChannelAnalyticsSummary | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsModalOpen, setAnalyticsModalOpen] = useState(false);

  // Channel & Group Boosts state
  const [boosts, setBoosts] = useState<ChannelBoost[]>([]);
  const [boostingAmount, setBoostingAmount] = useState<number | null>(null);
  const [boostError, setBoostError] = useState('');
  const [boostSuccess, setBoostSuccess] = useState('');
  const [localBoostCount, setLocalBoostCount] = useState<number | null>(null);
  const [localBoostStars, setLocalBoostStars] = useState<number | null>(null);

  // Group Moderation Bot state
  const [botAntiLink, setBotAntiLink] = useState(false);
  const [botWelcomeEnabled, setBotWelcomeEnabled] = useState(false);
  const [botWelcomeText, setBotWelcomeText] = useState('');
  const [savingBotModeration, setSavingBotModeration] = useState(false);
  const [botModerationSaved, setBotModerationSaved] = useState(false);

  const canManage =
    Boolean(chat) && (chat!.ownerId === currentUser.uid || isAdmin);

  useEffect(() => {
    if (!open || !chat) return;
    setEditing(false);
    setTitle(chat.title);
    setDescription(chat.description);
    setAvatarUrl(chat.avatarUrl || '');
    setIsPublic(chat.isPublic);
    setInviteCode(chat.inviteCode || '');
    setInviteCopied(false);
    setAvatarError('');
    setInfoError('');
    setTopicsEnabled(Boolean(chat.topicsEnabled));
    setTopicsList(parseChatTopics(chat.topics));
    setNewTopicTitle('');
    setCustomInviteLabel('');
    setCustomInviteMaxUses(0);
    setCustomInviteExpiryHours(0);
    setBoostError('');
    setBoostSuccess('');
    setLocalBoostCount(null);
    setLocalBoostStars(null);
    setBotAntiLink(Boolean(chat.botAntiLink));
    setBotWelcomeEnabled(Boolean(chat.botWelcomeEnabled));
    setBotWelcomeText(chat.botWelcomeText || '');
    setBotModerationSaved(false);

    let cancelled = false;
    setLoadingMembers(true);
    loadChatMembers(chat.id)
      .then(async (list) => {
        const enriched = await Promise.all(
          list.map(async (m) => ({
            ...m,
            profile: await getUserProfile(m.uid).catch(() => null),
          }))
        );
        if (!cancelled) setMembers(enriched);
      })
      .catch(() => {
        if (!cancelled) setMembers([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingMembers(false);
      });

    if (chat.type === 'group' || chat.type === 'channel') {
      loadChannelBoosts(chat.id)
        .then((res) => {
          if (!cancelled) setBoosts(res);
        })
        .catch(() => {});
    } else {
      setBoosts([]);
    }

    if ((chat.type === 'group' || chat.type === 'channel') && (chat.ownerId === currentUser.uid || isAdmin)) {
      loadChatInviteLinks(chat.id)
        .then((res) => {
          if (!cancelled) setCustomInvites(res);
        })
        .catch(() => {});
    } else {
      setCustomInvites([]);
    }

    if (chat.type === 'channel') {
      setLoadingAnalytics(true);
      loadChannelAnalytics(chat.id)
        .then((res) => {
          if (!cancelled) setAnalytics(res);
        })
        .catch(() => {
          if (!cancelled) setAnalytics(null);
        })
        .finally(() => {
          if (!cancelled) setLoadingAnalytics(false);
        });
    } else {
      setAnalytics(null);
    }

    return () => {
      cancelled = true;
    };
  }, [open, chat?.id, chat?.inviteCode, chat?.topicsEnabled]);

  const handleCopyInvite = async () => {
    if (!chat || inviteLoading) return;
    setInviteLoading(true);
    setInfoError('');
    try {
      const code = inviteCode || (await ensureChatInviteCode(chat, currentUser.uid));
      setInviteCode(code);
      const url = `${window.location.origin}/?join=${code}`;
      await navigator.clipboard?.writeText(url);
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 1800);
    } catch (err: unknown) {
      setInfoError(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setInviteLoading(false);
    }
  };

  const handleResetInvite = async () => {
    if (!chat || inviteLoading || !canManage) return;
    setInviteLoading(true);
    setInfoError('');
    try {
      const code = await resetChatInviteCode(chat, currentUser.uid);
      setInviteCode(code);
    } catch (err: unknown) {
      setInfoError(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setInviteLoading(false);
    }
  };

  const handleAvatarPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !chat) return;
    setAvatarError('');
    setInfoError('');
    try {
      const compressed = await compressImageFile(file, 360, 45000);
      setAvatarUrl(compressed.dataUrl);
      if (!editing) {
        setSaving(true);
        try {
          await updateChatInfo(
            chat.id,
            {
              title: chat.title,
              description: chat.description,
              isPublic: chat.isPublic,
              avatarUrl: compressed.dataUrl,
            },
            currentUser.uid
          );
        } finally {
          setSaving(false);
        }
      }
    } catch (err: unknown) {
      setAvatarError(err instanceof Error ? err.message : t.errImageUpload);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!chat) return;
    setAvatarUrl('');
    setInfoError('');
    if (!editing) {
      setSaving(true);
      try {
        await updateChatInfo(
          chat.id,
          {
            title: chat.title,
            description: chat.description,
            isPublic: chat.isPublic,
            avatarUrl: '',
          },
          currentUser.uid
        );
      } catch (err: unknown) {
        setAvatarError(err instanceof Error ? err.message : t.errUnexpected);
      } finally {
        setSaving(false);
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chat || !title.trim()) return;
    setSaving(true);
    setInfoError('');
    try {
      await updateChatInfo(
        chat.id,
        { title, description, isPublic, avatarUrl },
        currentUser.uid
      );
      setEditing(false);
    } catch (err: unknown) {
      setInfoError(err instanceof Error ? err.message : t.saveChangesErr);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
    <AnimatePresence>
      {open && chat && (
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
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {chat.type === 'channel' ? t.channelInfo : t.groupInfo}
              </h3>
              <div className="flex items-center gap-1">
                {canManage && !editing && (
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-[var(--tg-accent)] cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="flex items-center gap-3.5">
                <div className="relative shrink-0">
                  <Avatar
                    src={editing ? avatarUrl : chat.avatarUrl}
                    name={editing ? title || chat.title : chat.title}
                    seed={chat.id}
                    size="lg"
                    chatType={chat.type}
                  />
                  {canManage && (
                    <label
                      title={t.changeAvatarTitle}
                      className="absolute -bottom-1 -end-1 w-7 h-7 rounded-full bg-[var(--tg-accent)] text-white flex items-center justify-center shadow-md cursor-pointer hover:brightness-110 transition"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarPick}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-lg font-bold text-slate-900 dark:text-white truncate">
                      {chat.title}
                    </span>
                    {chat.isVerified && <VerifiedBadge size={17} />}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-[#7F91A4] flex items-center gap-1.5 mt-0.5">
                    {chat.isPublic ? (
                      <>
                        <Globe className="w-3.5 h-3.5 text-[var(--tg-accent)]" />
                        <span>{chat.type === 'channel' ? t.publicChannel : t.publicGroup}</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5 text-amber-500" />
                        <span>{chat.type === 'channel' ? t.privateChannel : t.privateGroup}</span>
                      </>
                    )}
                    <span>•</span>
                    <span className="font-mono-nums">{members.length} {t.membersCount}</span>
                  </div>
                  {canManage && (editing ? avatarUrl : chat.avatarUrl) && (
                    <button
                      type="button"
                      onClick={handleRemoveAvatar}
                      className="mt-1 inline-flex items-center gap-1 text-[11px] text-rose-500 hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{t.removeProfilePhoto}</span>
                    </button>
                  )}
                </div>
              </div>

              {avatarError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs">
                  {avatarError}
                </div>
              )}

              {infoError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs">
                  {infoError}
                </div>
              )}

              {editing ? (
                <form onSubmit={handleSave} className="space-y-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0E1621]">
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={t.titlePlaceholderShort}
                    className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                  />
                  <textarea
                    rows={2}
                    maxLength={250}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t.descPlaceholder}
                    className="w-full p-3 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white resize-none"
                  />
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300">{t.publicVisibility}</span>
                    <button
                      type="button"
                      onClick={() => setIsPublic((v) => !v)}
                      className="px-3 py-1 rounded-lg bg-[var(--tg-accent-soft)] text-[var(--tg-accent)] font-medium cursor-pointer"
                    >
                      {isPublic ? t.publicLabel : t.privateLabel}
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="flex-1 h-9 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      {t.cancel}
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="flex-1 h-9 rounded-xl bg-[var(--tg-accent)] text-white text-xs font-medium flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{t.save}</span>
                    </button>
                  </div>
                </form>
              ) : (
                chat.description && (
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0E1621] text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                    <div className="text-[11px] text-slate-400 mb-1">{t.descriptionLabel}</div>
                    {chat.description}
                  </div>
                )
              )}

              {isAdmin && (chat.type === 'group' || chat.type === 'channel') && (
                <button
                  type="button"
                  disabled={togglingVerify}
                  onClick={async () => {
                    const next = !chat.isVerified;
                    setTogglingVerify(true);
                    setInfoError('');
                    onChatVerifiedChanged?.(chat.id, next);
                    try {
                      await adminToggleChatBlueTick(chat.id, next);
                    } catch (err: unknown) {
                      onChatVerifiedChanged?.(chat.id, !next);
                      setInfoError(err instanceof Error ? err.message : t.errUnexpected);
                    } finally {
                      setTogglingVerify(false);
                    }
                  }}
                  className={`w-full h-10 rounded-xl text-xs font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                    chat.isVerified
                      ? 'bg-[#3390EC]/15 text-[#3390EC] border border-[#3390EC]/30'
                      : 'bg-[#3390EC] text-white hover:bg-[#2B7CD3]'
                  }`}
                >
                  <VerifiedBadge size={15} />
                  <span>
                    {chat.isVerified ? t.revokeBlueTick : t.grantBlueTick}{' '}
                    ({chat.type === 'channel' ? t.channel : t.group})
                  </span>
                </button>
              )}

              {inboxEntry && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      toggleMuteInboxChat(
                        currentUser.uid,
                        chat.id,
                        !inboxEntry.isMuted
                      ).catch((err: unknown) =>
                        setInfoError(err instanceof Error ? err.message : t.errUnexpected)
                      )
                    }
                    className="h-10 rounded-xl bg-slate-100 dark:bg-[#242F3D] hover:brightness-95 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {inboxEntry.isMuted ? (
                      <>
                        <Bell className="w-4 h-4 text-[var(--tg-accent)]" />
                        <span>{t.unmuteNotifs}</span>
                      </>
                    ) : (
                      <>
                        <BellOff className="w-4 h-4 text-slate-400" />
                        <span>{t.muteNotifs}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      toggleArchiveInboxChat(
                        currentUser.uid,
                        chat.id,
                        !inboxEntry.isArchived
                      ).catch((err: unknown) =>
                        setInfoError(err instanceof Error ? err.message : t.errUnexpected)
                      )
                    }
                    className="h-10 rounded-xl bg-slate-100 dark:bg-[#242F3D] hover:brightness-95 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Archive className="w-4 h-4 text-[var(--tg-accent)]" />
                    <span>{inboxEntry.isArchived ? t.unarchive : t.archiveChat}</span>
                  </button>
                </div>
              )}

              {/* Channel / Group Boost Panel */}
              {(chat.type === 'group' || chat.type === 'channel') && (() => {
                const effStars = localBoostStars ?? chat.boostStarsTotal ?? 0;
                const effCount = localBoostCount ?? chat.boostCount ?? 0;
                const boostInfo = getChannelBoostLevel(effStars);
                const leaderboardMap = new Map<
                  string,
                  { uid: string; name: string; avatar: string; totalStars: number }
                >();
                boosts.forEach((b) => {
                  const prev = leaderboardMap.get(b.uid);
                  if (prev) {
                    prev.totalStars += b.starsSpent;
                  } else {
                    leaderboardMap.set(b.uid, {
                      uid: b.uid,
                      name: b.boosterName,
                      avatar: b.boosterAvatar,
                      totalStars: b.starsSpent,
                    });
                  }
                });
                const topBoosters = Array.from(leaderboardMap.values())
                  .sort((a, b) => b.totalStars - a.totalStars)
                  .slice(0, 5);

                return (
                  <div className="p-3.5 rounded-2xl bg-gradient-to-br from-amber-500/10 via-orange-500/5 to-transparent dark:from-amber-500/12 dark:via-[#17212B] dark:to-[#0E1621] border border-amber-400/30 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-white">
                        <Zap className="w-4 h-4 text-amber-500" />
                        <span>{t.boostSectionTitle}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs font-mono-nums font-bold text-amber-600 dark:text-amber-300">
                        <span>{t.boostLevelLabel} {boostInfo.level}</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-0.5">
                          <StarEmblem size={12} />
                          {effStars}
                        </span>
                        <span className="text-[10px] text-slate-400">({effCount})</span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-300"
                          style={{ width: `${boostInfo.progressPct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono-nums text-slate-500 dark:text-[#7F91A4]">
                        <span>{effStars} / {boostInfo.nextThreshold} ★</span>
                        <span>{boostInfo.progressPct}% {t.boostProgressLabel}</span>
                      </div>
                    </div>

                    {boostError && (
                      <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-[11px] text-rose-600 dark:text-rose-400">
                        {boostError}
                      </div>
                    )}
                    {boostSuccess && (
                      <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5" />
                        <span>{boostSuccess}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-4 gap-1.5">
                      {[10, 25, 50, 100].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          disabled={boostingAmount !== null}
                          onClick={async () => {
                            if (!chat || boostingAmount !== null) return;
                            setBoostError('');
                            setBoostSuccess('');
                            setBoostingAmount(amt);
                            try {
                              const res = await boostChannelWithStars({
                                chat,
                                booster: currentUser,
                                isBoosterAdmin: isAdmin,
                                starsSpent: amt,
                                postCardToFeed: true,
                              });
                              setLocalBoostCount(res.boostCount);
                              setLocalBoostStars(res.boostStarsTotal);
                              setBoostSuccess(t.boostSuccessMsg);
                              const freshBoosts = await loadChannelBoosts(chat.id);
                              setBoosts(freshBoosts);
                            } catch (err) {
                              setBoostError(err instanceof Error ? err.message : t.errUnexpected);
                            } finally {
                              setBoostingAmount(null);
                            }
                          }}
                          className="min-h-[44px] rounded-xl bg-white dark:bg-[#17212B] hover:bg-amber-500 hover:text-white border border-amber-400/35 text-xs font-mono-nums font-bold text-amber-600 dark:text-amber-300 flex items-center justify-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                        >
                          {boostingAmount === amt ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <>
                              <Zap className="w-3 h-3" />
                              <span>{amt}</span>
                            </>
                          )}
                        </button>
                      ))}
                    </div>

                    <div className="pt-2 border-t border-amber-400/20 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        <Trophy className="w-3.5 h-3.5 text-amber-500" />
                        <span>{t.topBoostersTitle}</span>
                      </div>
                      {topBoosters.length === 0 ? (
                        <div className="text-[11px] text-slate-400">{t.noBoostersYet}</div>
                      ) : (
                        <div className="space-y-1">
                          {topBoosters.map((tb, idx) => (
                            <div
                              key={tb.uid}
                              className="flex items-center justify-between gap-2 px-2 py-1 rounded-xl bg-white/80 dark:bg-[#17212B]/80 text-[11px]"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono-nums font-bold text-amber-500 w-4">
                                  #{idx + 1}
                                </span>
                                <Avatar src={tb.avatar} name={tb.name} size="xs" />
                                <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                                  {tb.name}
                                </span>
                              </div>
                              <span className="inline-flex items-center gap-1 font-mono-nums font-bold text-amber-600 dark:text-amber-300 shrink-0">
                                <StarEmblem size={11} />
                                {tb.totalStars}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Invite Link Section */}
              {(chat.type === 'group' || chat.type === 'channel') &&
                (canManage || Boolean(inviteCode)) && (
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0E1621] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <Link2 className="w-4 h-4 text-[var(--tg-accent)]" />
                        <span>{t.inviteLinkTitle}</span>
                      </span>
                      {canManage && inviteCode && (
                        <button
                          type="button"
                          disabled={inviteLoading}
                          onClick={handleResetInvite}
                          className="text-[11px] text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>{t.revokeResetInvite}</span>
                        </button>
                      )}
                    </div>

                    {inviteCode ? (
                      <div className="flex items-center gap-2">
                        <div
                          dir="ltr"
                          className="flex-1 h-9 px-3 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-[11px] font-latin text-slate-600 dark:text-slate-300 flex items-center truncate"
                        >
                          {`${window.location.origin}/?join=${inviteCode}`}
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyInvite}
                          className="px-3 h-9 rounded-xl bg-[var(--tg-accent)] text-white text-xs font-medium flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          {inviteCopied ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{inviteCopied ? t.inviteLinkCopied : t.copyInviteLink}</span>
                        </button>
                      </div>
                    ) : (
                      canManage && (
                        <button
                          type="button"
                          disabled={inviteLoading}
                          onClick={handleCopyInvite}
                          className="w-full h-9 rounded-xl bg-[var(--tg-accent-soft)] text-[var(--tg-accent)] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {inviteLoading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Link2 className="w-3.5 h-3.5" />
                          )}
                          <span>{t.createInviteLink}</span>
                        </button>
                      )
                    )}

                    {/* Custom Invite Links Builder & List */}
                    {canManage && (
                      <div className="pt-2.5 mt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                        <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          {t.customInvitesTitle}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            maxLength={40}
                            value={customInviteLabel}
                            onChange={(e) => setCustomInviteLabel(e.target.value)}
                            placeholder={t.inviteLabelPlaceholder}
                            className="col-span-2 h-8 px-2.5 rounded-lg bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-[11px] text-slate-900 dark:text-white"
                          />
                          <input
                            type="number"
                            min={0}
                            max={10000}
                            dir="ltr"
                            value={customInviteMaxUses || ''}
                            onChange={(e) => setCustomInviteMaxUses(Number(e.target.value))}
                            placeholder={t.inviteMaxUsesPlaceholder}
                            className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-[11px] text-slate-900 dark:text-white"
                          />
                          <select
                            value={customInviteExpiryHours}
                            onChange={(e) => setCustomInviteExpiryHours(Number(e.target.value))}
                            className="h-8 px-2 rounded-lg bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-[11px] text-slate-900 dark:text-white"
                          >
                            <option value={0}>{t.inviteExpiryHoursLabel}: {t.inviteNeverExpire}</option>
                            <option value={24}>24h</option>
                            <option value={168}>7d</option>
                            <option value={720}>30d</option>
                          </select>
                        </div>
                        <button
                          type="button"
                          disabled={creatingCustomInvite}
                          onClick={async () => {
                            if (!chat) return;
                            setCreatingCustomInvite(true);
                            setInfoError('');
                            try {
                              const created = await createCustomInviteLink({
                                chat,
                                creatorUid: currentUser.uid,
                                label: customInviteLabel,
                                maxUses: customInviteMaxUses,
                                expiresInHours: customInviteExpiryHours,
                              });
                              setCustomInvites((prev) => [created, ...prev]);
                              setCustomInviteLabel('');
                              setCustomInviteMaxUses(0);
                              setCustomInviteExpiryHours(0);
                            } catch (err: unknown) {
                              setInfoError(err instanceof Error ? err.message : t.errUnexpected);
                            } finally {
                              setCreatingCustomInvite(false);
                            }
                          }}
                          className="w-full h-8 rounded-lg bg-[var(--tg-accent)] text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          {creatingCustomInvite ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                          <span>{t.inviteCreateBtn}</span>
                        </button>

                        {customInvites.filter((inv) => !inv.isRevoked).length > 0 && (
                          <div className="space-y-1.5 max-h-36 overflow-y-auto pt-1">
                            {customInvites
                              .filter((inv) => !inv.isRevoked)
                              .slice(0, 6)
                              .map((inv) => (
                                <div
                                  key={inv.code}
                                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#17212B] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]"
                                >
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                                      {inv.label || inv.code}
                                    </div>
                                    <div className="text-[10px] text-slate-400">
                                      {inv.usesCount || 0} / {inv.maxUses && inv.maxUses > 0 ? inv.maxUses : t.inviteUnlimitedLabel} {t.inviteUsesLabel}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const url = `${window.location.origin}/?join=${inv.code}`;
                                        navigator.clipboard?.writeText(url).catch(() => {});
                                        setCopiedCustomCode(inv.code);
                                        setTimeout(() => setCopiedCustomCode(''), 1500);
                                      }}
                                      className="p-1.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                                    >
                                      {copiedCustomCode === inv.code ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        setInfoError('');
                                        try {
                                          await revokeInviteLink(inv.code);
                                          setCustomInvites((prev) => prev.filter((i) => i.code !== inv.code));
                                        } catch (err: unknown) {
                                          setInfoError(err instanceof Error ? err.message : t.errUnexpected);
                                        }
                                      }}
                                      className="p-1.5 rounded-md bg-rose-500/10 text-rose-500 cursor-pointer"
                                      title={t.inviteRevokeBtn}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

              {/* Group / Channel Activity & Analytics Dashboard Button */}
              {(chat.type === 'group' || chat.type === 'channel') && (
                <button
                  type="button"
                  onClick={() => setAnalyticsModalOpen(true)}
                  className="w-full p-3.5 rounded-2xl bg-[var(--tg-accent-soft)] hover:brightness-95 dark:hover:brightness-110 transition-all flex items-center justify-between gap-2 text-xs font-bold text-[var(--tg-accent)] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <BarChart3 className="w-4 h-4" />
                    <span>{t.analyticsDashboardBtn}</span>
                  </span>
                  <span className="text-[11px] opacity-80">14d</span>
                </button>
              )}

              {/* Channel Analytics Card */}
              {chat.type === 'channel' && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0E1621] space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                    <BarChart3 className="w-4 h-4 text-[var(--tg-accent)]" />
                    <span>{t.channelAnalyticsTitle}</span>
                  </div>
                  {loadingAnalytics ? (
                    <div className="py-4 flex justify-center">
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--tg-accent)]" />
                    </div>
                  ) : analytics ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="p-2 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200/70 dark:border-slate-800">
                          <div className="text-[10px] text-slate-400">{t.analyticsPostsLabel}</div>
                          <div className="text-sm font-black text-slate-900 dark:text-white">{analytics.postsCount}</div>
                        </div>
                        <div className="p-2 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200/70 dark:border-slate-800">
                          <div className="text-[10px] text-slate-400">{t.analyticsTotalViewsLabel}</div>
                          <div className="text-sm font-black text-[var(--tg-accent)]">{analytics.totalViews.toLocaleString()}</div>
                        </div>
                        <div className="p-2 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200/70 dark:border-slate-800">
                          <div className="text-[10px] text-slate-400">{t.analyticsAvgViewsLabel}</div>
                          <div className="text-sm font-black text-emerald-500">{analytics.avgViewsPerPost}</div>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-center">
                        <div className="p-2 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200/70 dark:border-slate-800 flex items-center justify-center gap-1.5">
                          <StarEmblem size={13} animated />
                          <span className="text-[11px] font-bold text-amber-500">{analytics.totalStarReactions}</span>
                          <span className="text-[10px] text-slate-400">{t.analyticsStarReactionsLabel}</span>
                        </div>
                        <div className="p-2 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200/70 dark:border-slate-800 flex items-center justify-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-violet-500" />
                          <span className="text-[11px] font-bold text-violet-500">{analytics.totalPaidUnlocks}</span>
                          <span className="text-[10px] text-slate-400">{t.analyticsPaidUnlocksLabel}</span>
                        </div>
                      </div>
                      {analytics.topPostText && (
                        <div className="p-2.5 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200/70 dark:border-slate-800 text-[11px]">
                          <div className="flex items-center justify-between text-slate-400 mb-0.5">
                            <span>{t.analyticsTopPostLabel}</span>
                            <span className="inline-flex items-center gap-1 font-bold text-[var(--tg-accent)]">
                              <Eye className="w-3 h-3" /> {analytics.topPostViews}
                            </span>
                          </div>
                          <div className="text-slate-700 dark:text-slate-200 truncate">{analytics.topPostText}</div>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              )}

              {/* Group Topics Editor */}
              {chat.type === 'group' && canManage && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0E1621] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      <Hash className="w-4 h-4 text-[var(--tg-accent)]" />
                      <span>{t.topicsTitle}</span>
                    </span>
                    <button
                      type="button"
                      disabled={savingTopics}
                      onClick={async () => {
                        const prevEnabled = topicsEnabled;
                        const prevList = topicsList;
                        const nextEnabled = !topicsEnabled;
                        setTopicsEnabled(nextEnabled);
                        setSavingTopics(true);
                        setInfoError('');
                        try {
                          const defaultTopics =
                            nextEnabled && topicsList.length === 0
                              ? [
                                  { id: 'general', emoji: '💬', title: 'عمومی' },
                                  { id: 'media', emoji: '🖼️', title: 'رسانه' },
                                ]
                              : topicsList;
                          if (nextEnabled && topicsList.length === 0) {
                            setTopicsList(defaultTopics);
                          }
                          await updateChatTopics(chat.id, nextEnabled, defaultTopics);
                        } catch (err: unknown) {
                          setTopicsEnabled(prevEnabled);
                          setTopicsList(prevList);
                          setInfoError(err instanceof Error ? err.message : t.saveChangesErr);
                        } finally {
                          setSavingTopics(false);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        topicsEnabled
                          ? 'bg-[var(--tg-accent)] text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {topicsEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {topicsEnabled && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        {topicsList.map((topic) => (
                          <span
                            key={topic.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs font-medium"
                          >
                            <span>{topic.emoji}</span>
                            <span>{topic.title}</span>
                            <button
                              type="button"
                              onClick={async () => {
                                const prev = topicsList;
                                const next = topicsList.filter((item) => item.id !== topic.id);
                                setTopicsList(next);
                                setInfoError('');
                                try {
                                  await updateChatTopics(chat.id, true, next);
                                } catch (err: unknown) {
                                  setTopicsList(prev);
                                  setInfoError(err instanceof Error ? err.message : t.saveChangesErr);
                                }
                              }}
                              className="text-rose-500 hover:text-rose-600 ms-1 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>

                      {topicsList.length < 12 && (
                        <div className="flex items-center gap-1.5">
                          <select
                            value={newTopicEmoji}
                            onChange={(e) => setNewTopicEmoji(e.target.value)}
                            className="h-8 px-1.5 rounded-lg bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-sm"
                          >
                            {['💬', '📢', '🔥', '🎮', '💎', '❓', '🖼️', '🎵', '⚡'].map((em) => (
                              <option key={em} value={em}>{em}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            maxLength={32}
                            value={newTopicTitle}
                            onChange={(e) => setNewTopicTitle(e.target.value)}
                            placeholder={t.topicsAddPlaceholder}
                            className="flex-1 h-8 px-2.5 rounded-lg bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={savingTopics || !newTopicTitle.trim()}
                            onClick={async () => {
                              const prev = topicsList;
                              const prevTitle = newTopicTitle;
                              const id = `t_${Date.now().toString(36)}`;
                              const next = [
                                ...topicsList,
                                { id, emoji: newTopicEmoji, title: newTopicTitle.trim() },
                              ];
                              setTopicsList(next);
                              setNewTopicTitle('');
                              setSavingTopics(true);
                              setInfoError('');
                              try {
                                await updateChatTopics(chat.id, true, next);
                              } catch (err: unknown) {
                                setTopicsList(prev);
                                setNewTopicTitle(prevTitle);
                                setInfoError(err instanceof Error ? err.message : t.saveChangesErr);
                              } finally {
                                setSavingTopics(false);
                              }
                            }}
                            className="h-8 px-3 rounded-lg bg-[var(--tg-accent)] text-white text-[11px] font-bold disabled:opacity-50 cursor-pointer"
                          >
                            {t.topicsAddBtn}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Auto-Delete Timer */}
              {canManage && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0E1621] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <Timer className="w-4 h-4 text-[var(--tg-accent)]" />
                    <span>{t.autoDeleteTitle}</span>
                  </div>
                  <select
                    disabled={savingAutoDelete}
                    value={chat.autoDeleteSeconds || 0}
                    onChange={async (e) => {
                      const val = Number(e.target.value) as 0 | 86400 | 604800 | 2592000;
                      setSavingAutoDelete(true);
                      setInfoError('');
                      try {
                        await updateChatAutoDelete(chat.id, val);
                      } catch (err: unknown) {
                        setInfoError(err instanceof Error ? err.message : t.saveChangesErr);
                      } finally {
                        setSavingAutoDelete(false);
                      }
                    }}
                    className="h-9 px-2.5 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                  >
                    <option value={0}>{t.autoDeleteOff}</option>
                    <option value={86400}>{t.autoDelete24h}</option>
                    <option value={604800}>{t.autoDelete7d}</option>
                    <option value={2592000}>{t.autoDelete30d}</option>
                  </select>
                </div>
              )}

              {/* Group Moderation Bot (#4) */}
              {chat.type === 'group' && canManage && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0E1621] space-y-3 border border-slate-200/70 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                      <Bot className="w-4 h-4 text-[var(--tg-accent)]" />
                      <span>{t.botModerationTitle}</span>
                    </div>
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  </div>

                  <label className="flex items-start justify-between gap-3 cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {t.botAntiLinkLabel}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#7F91A4]">
                        {t.botAntiLinkDesc}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={botAntiLink}
                      onChange={(e) => setBotAntiLink(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[var(--tg-accent)] cursor-pointer shrink-0"
                    />
                  </label>

                  <label className="flex items-start justify-between gap-3 cursor-pointer pt-2 border-t border-slate-200/60 dark:border-slate-800">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {t.botWelcomeLabel}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#7F91A4]">
                        {t.botWelcomeDesc}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={botWelcomeEnabled}
                      onChange={(e) => setBotWelcomeEnabled(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[var(--tg-accent)] cursor-pointer shrink-0"
                    />
                  </label>

                  {botWelcomeEnabled && (
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-[#7F91A4]">
                        {t.botWelcomeTextLabel}
                      </label>
                      <input
                        type="text"
                        maxLength={240}
                        value={botWelcomeText}
                        onChange={(e) => setBotWelcomeText(e.target.value)}
                        placeholder={t.botWelcomeTextPlaceholder}
                        className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    {botModerationSaved ? (
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                        {t.botModerationSaved}
                      </span>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      disabled={savingBotModeration}
                      onClick={async () => {
                        setSavingBotModeration(true);
                        setBotModerationSaved(false);
                        setInfoError('');
                        try {
                          await updateChatBotModeration(chat.id, {
                            botAntiLink,
                            botWelcomeEnabled,
                            botWelcomeText,
                          });
                          setBotModerationSaved(true);
                        } catch (err: unknown) {
                          setInfoError(err instanceof Error ? err.message : t.saveChangesErr);
                        } finally {
                          setSavingBotModeration(false);
                        }
                      }}
                      className="h-8 px-3.5 rounded-xl bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {savingBotModeration ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                      <span>{t.saveChanges}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Per-Chat Wallpaper Override (#5) */}
              {onSetChatWallpaper && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0E1621] space-y-2.5 border border-slate-200/70 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                      <Palette className="w-4 h-4 text-[var(--tg-accent)]" />
                      <span>{t.perChatWallpaperLabel}</span>
                    </div>
                    {activeChatWallpaper && (
                      <button
                        type="button"
                        onClick={() => onSetChatWallpaper(null)}
                        className="text-[11px] font-medium text-[var(--tg-accent)] hover:underline cursor-pointer"
                      >
                        {t.useDefaultWallpaper}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {(
                      [
                        { id: 'aurora', label: t.wpAurora, cls: 'tg-wallpaper-aurora' },
                        { id: 'starlight', label: t.wpStarlight, cls: 'tg-wallpaper-starlight' },
                        { id: 'waves', label: t.wpWaves, cls: 'tg-wallpaper-waves' },
                        { id: 'prism', label: t.wpPrism, cls: 'tg-wallpaper-prism' },
                        { id: 'classic', label: t.wpClassic, cls: 'tg-wallpaper' },
                        { id: 'ocean', label: t.wpOcean, cls: 'tg-wallpaper-ocean' },
                        { id: 'violet', label: t.wpViolet, cls: 'tg-wallpaper-violet' },
                        { id: 'forest', label: t.wpForest, cls: 'tg-wallpaper-forest' },
                        { id: 'night', label: t.wpNight, cls: 'tg-wallpaper-night' },
                        { id: 'minimal', label: t.wpMinimal, cls: 'tg-wallpaper-minimal' },
                      ] as { id: WallpaperId; label: string; cls: string }[]
                    ).map((wp) => {
                      const active = activeChatWallpaper === wp.id;
                      return (
                        <button
                          key={wp.id}
                          type="button"
                          title={wp.label}
                          onClick={() => onSetChatWallpaper(active ? null : wp.id)}
                          className={`rounded-lg overflow-hidden border-2 cursor-pointer transition ${
                            active
                              ? 'border-[var(--tg-accent)] ring-2 ring-[var(--tg-accent)]/25'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <div className={`h-8 w-full ${wp.cls} flex items-center justify-center`}>
                            {active && (
                              <span className="w-4 h-4 rounded-full bg-[var(--tg-accent)] text-white flex items-center justify-center">
                                <Check className="w-2.5 h-2.5" />
                              </span>
                            )}
                          </div>
                          <div className="py-0.5 px-1 text-[9px] font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-[#17212B] truncate">
                            {wp.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Shared Media, Files & Links Gallery */}
              <SharedMediaTabs chatId={chat.id} />

              {/* Members List */}
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                  <Users className="w-4 h-4 text-[var(--tg-accent)]" />
                  <span>{t.membersTitle}</span>
                </div>
                {loadingMembers ? (
                  <div className="py-6 flex justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-[var(--tg-accent)]" />
                  </div>
                ) : (
                  <div className="space-y-1 max-h-52 overflow-y-auto">
                    {members.map((m) => (
                      <div
                        key={m.uid}
                        onClick={() => {
                          if (m.profile) {
                            onClose();
                            onInspectProfile(m.profile);
                          }
                        }}
                        className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-[#202B36] cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            src={m.profile?.avatarUrl}
                            name={m.profile?.displayName || m.uid}
                            size="sm"
                            isPremium={m.profile?.isPremiumDemo}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1 text-xs font-semibold text-slate-900 dark:text-white">
                              <span className="truncate">
                                {m.profile?.displayName || t.userFallback}
                              </span>
                              {m.profile?.isVerified && <VerifiedBadge size={13} />}
                            </div>
                            {m.profile && (
                              <div className="text-[11px] text-slate-400 font-latin" dir="ltr">
                                @{m.profile.username}
                              </div>
                            )}
                          </div>
                        </div>
                        {m.role !== 'member' && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--tg-accent-soft)] text-[var(--tg-accent)] font-medium">
                            {m.role === 'owner' ? t.roleOwner : t.roleAdmin}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
    {analyticsModalOpen && chat && (
      <GroupAnalyticsModal
        open={analyticsModalOpen}
        chat={chat}
        members={members}
        onClose={() => setAnalyticsModalOpen(false)}
      />
    )}
    </>
  );
}

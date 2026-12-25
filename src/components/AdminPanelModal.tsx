import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Ban,
  Crown,
  Infinity as InfinityIcon,
  Loader2,
  Megaphone,
  MessageSquare,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { Chat, GlobalAnnouncement, UserProfile } from '../types/messenger';
import {
  adminDeleteAnnouncement,
  adminDeleteChat,
  adminGrantStars,
  adminLoadAdmins,
  adminLoadAllChats,
  adminLoadAllUsers,
  adminPublishAnnouncement,
  adminToggleAdminRole,
  adminToggleBlueTick,
  adminToggleChatBlueTick,
  adminToggleUserBan,
  adminToggleUserPremium,
  loadLatestAnnouncements,
} from '../lib/messengerService';
import { Avatar, PremiumBadge, VerifiedBadge } from './Badges';
import { FeaturedGiftBadge, StarEmblem } from './NftArtwork';
import { useTranslation } from '../lib/i18n';

interface AdminPanelModalProps {
  open: boolean;
  isAdmin: boolean;
  currentUser: UserProfile;
  onClose: () => void;
  onAnnouncementsUpdated: (list: GlobalAnnouncement[]) => void;
  onUserVerifiedChanged?: (uid: string, isVerified: boolean) => void;
  onChatVerifiedChanged?: (chatId: string, isVerified: boolean) => void;
}

type AdminTab = 'users' | 'chats' | 'broadcast';

export function AdminPanelModal({
  open,
  isAdmin,
  currentUser,
  onClose,
  onAnnouncementsUpdated,
  onUserVerifiedChanged,
  onChatVerifiedChanged,
}: AdminPanelModalProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<AdminTab>('users');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [adminUids, setAdminUids] = useState<string[]>([]);
  const [announcements, setAnnouncements] = useState<GlobalAnnouncement[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [publishing, setPublishing] = useState(false);

  const [grantOpenUid, setGrantOpenUid] = useState<string | null>(null);
  const [customGrantInput, setCustomGrantInput] = useState<Record<string, string>>({});
  const [grantingUid, setGrantingUid] = useState<string | null>(null);
  const [grantSuccessUid, setGrantSuccessUid] = useState<string | null>(null);
  const [adminError, setAdminError] = useState('');

  const handleGrantStarsToUser = async (targetUser: UserProfile, amount: number) => {
    const cleanAmt = Math.floor(amount);
    if (!Number.isFinite(cleanAmt) || cleanAmt < 1 || grantingUid) return;
    setGrantingUid(targetUser.uid);
    setAdminError('');
    try {
      const nextBal = await adminGrantStars({
        adminUser: currentUser,
        targetUser,
        amount: cleanAmt,
      });
      setUsers((prev) =>
        prev.map((u) => (u.uid === targetUser.uid ? { ...u, starsBalance: nextBal } : u))
      );
      setGrantSuccessUid(targetUser.uid);
      window.setTimeout(() => {
        setGrantSuccessUid((prev) => (prev === targetUser.uid ? null : prev));
      }, 2000);
    } catch (err: unknown) {
      setAdminError(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setGrantingUid(null);
    }
  };

  const loadAllAdminData = async () => {
    if (!isAdmin) return;
    setLoading(true);
    setAdminError('');
    try {
      const [uList, cList, aList, annList] = await Promise.all([
        adminLoadAllUsers(),
        adminLoadAllChats(),
        adminLoadAdmins(),
        loadLatestAnnouncements(),
      ]);
      setUsers(uList);
      setChats(cList);
      setAdminUids(aList);
      setAnnouncements(annList);
      onAnnouncementsUpdated(annList);
    } catch (err: unknown) {
      setAdminError(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && isAdmin) {
      loadAllAdminData();
    }
  }, [open, isAdmin]);

  const handleToggleBlueTick = async (user: UserProfile) => {
    const next = !user.isVerified;
    setAdminError('');
    setUsers((prev) =>
      prev.map((u) => (u.uid === user.uid ? { ...u, isVerified: next } : u))
    );
    onUserVerifiedChanged?.(user.uid, next);
    try {
      await adminToggleBlueTick(user.uid, next);
    } catch (err: unknown) {
      setUsers((prev) =>
        prev.map((u) => (u.uid === user.uid ? { ...u, isVerified: !next } : u))
      );
      onUserVerifiedChanged?.(user.uid, !next);
      setAdminError(err instanceof Error ? err.message : t.errUnexpected);
    }
  };

  const handleTogglePremium = async (user: UserProfile) => {
    const next = !user.isPremiumDemo;
    setAdminError('');
    setUsers((prev) =>
      prev.map((u) => (u.uid === user.uid ? { ...u, isPremiumDemo: next } : u))
    );
    try {
      await adminToggleUserPremium(user.uid, next);
    } catch (err: unknown) {
      setUsers((prev) =>
        prev.map((u) => (u.uid === user.uid ? { ...u, isPremiumDemo: !next } : u))
      );
      setAdminError(err instanceof Error ? err.message : t.errUnexpected);
    }
  };

  const handleToggleBan = async (user: UserProfile) => {
    if (user.uid === currentUser.uid) return;
    const next = !user.isBanned;
    setAdminError('');
    setUsers((prev) =>
      prev.map((u) => (u.uid === user.uid ? { ...u, isBanned: next } : u))
    );
    try {
      await adminToggleUserBan(user.uid, next);
    } catch (err: unknown) {
      setUsers((prev) =>
        prev.map((u) => (u.uid === user.uid ? { ...u, isBanned: !next } : u))
      );
      setAdminError(err instanceof Error ? err.message : t.errUnexpected);
    }
  };

  const handleToggleAdmin = async (user: UserProfile) => {
    if (user.uid === currentUser.uid) return;
    const isCurrentlyAdmin = adminUids.includes(user.uid);
    setAdminError('');
    try {
      await adminToggleAdminRole(user.uid, !isCurrentlyAdmin, currentUser.uid);
      setAdminUids((prev) =>
        isCurrentlyAdmin
          ? prev.filter((id) => id !== user.uid)
          : [...prev, user.uid]
      );
    } catch (err: unknown) {
      setAdminError(err instanceof Error ? err.message : t.errUnexpected);
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setPublishing(true);
    setAdminError('');
    try {
      await adminPublishAnnouncement(annTitle, annBody, currentUser.uid);
      setAnnTitle('');
      setAnnBody('');
      const fresh = await loadLatestAnnouncements();
      setAnnouncements(fresh);
      onAnnouncementsUpdated(fresh);
    } catch (err: unknown) {
      setAdminError(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    setAdminError('');
    try {
      await adminDeleteAnnouncement(id);
      const fresh = announcements.filter((a) => a.id !== id);
      setAnnouncements(fresh);
      onAnnouncementsUpdated(fresh);
    } catch (err: unknown) {
      setAdminError(err instanceof Error ? err.message : t.errUnexpected);
    }
  };

  const handleDeleteChat = async (chatId: string) => {
    setAdminError('');
    try {
      const result = await adminDeleteChat(chatId);
      setChats((prev) => prev.filter((c) => c.id !== chatId));
      if (result.warnings.length > 0) {
        setAdminError(result.warnings.join(' | '));
      }
    } catch (err: unknown) {
      setAdminError(err instanceof Error ? err.message : t.errUnexpected);
    }
  };

  const handleToggleChatBlueTick = async (ch: Chat) => {
    const next = !ch.isVerified;
    setAdminError('');
    setChats((prev) =>
      prev.map((c) => (c.id === ch.id ? { ...c, isVerified: next } : c))
    );
    onChatVerifiedChanged?.(ch.id, next);
    try {
      await adminToggleChatBlueTick(ch.id, next);
    } catch (err: unknown) {
      setChats((prev) =>
        prev.map((c) => (c.id === ch.id ? { ...c, isVerified: !next } : c))
      );
      onChatVerifiedChanged?.(ch.id, !next);
      setAdminError(err instanceof Error ? err.message : t.errUnexpected);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q)
    );
  });

  const verifiedCount = users.filter((u) => u.isVerified).length;
  const premiumCount = users.filter((u) => u.isPremiumDemo).length;

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="relative w-full max-w-4xl bg-white dark:bg-[#17212B] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden z-10 max-h-[90vh] flex flex-col"
          >
            {/* Header */}
            <div className="px-6 py-4 bg-slate-900 dark:bg-[#0E1621] text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#3390EC]/20 text-[#3390EC] flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold">{t.adminTitle}</h2>
                  <p className="text-[11px] text-slate-400">
                    {t.adminSub}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isAdmin && (
                  <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/35 text-amber-200 text-xs font-bold">
                    <StarEmblem size={14} />
                    <InfinityIcon className="w-3.5 h-3.5" />
                    <span>{t.adminStarsUnlimitedTag}</span>
                  </span>
                )}
                <button
                  onClick={onClose}
                  className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {!isAdmin ? (
              <div className="p-10 text-center space-y-3">
                <div className="w-14 h-14 rounded-full bg-rose-500/12 text-rose-500 flex items-center justify-center mx-auto">
                  <ShieldAlert className="w-7 h-7" />
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {t.unauthorized}
                </h3>
                <p className="text-sm text-slate-500 dark:text-[#7F91A4] max-w-md mx-auto">
                  {t.unauthorizedDesc}
                </p>
                <button
                  onClick={onClose}
                  className="mt-2 px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-medium cursor-pointer"
                >
                  {t.close}
                </button>
              </div>
            ) : (
              <>
                {/* KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-slate-50 dark:bg-[#0E1621] border-b border-slate-200 dark:border-slate-800">
                  <StatCard label={t.totalUsers} value={users.length} />
                  <StatCard label={t.verifiedUsers} value={verifiedCount} accent="text-[#3390EC]" />
                  <StatCard label={t.premiumDemoUsers} value={premiumCount} accent="text-violet-500" />
                  <StatCard label={t.totalChats} value={chats.length} accent="text-emerald-500" />
                </div>

                {/* Admin Tabs */}
                <div className="px-4 pt-3 flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <TabBtn
                    active={tab === 'users'}
                    onClick={() => setTab('users')}
                    icon={<Users className="w-4 h-4" />}
                    label={t.adminTabUsers}
                  />
                  <TabBtn
                    active={tab === 'chats'}
                    onClick={() => setTab('chats')}
                    icon={<MessageSquare className="w-4 h-4" />}
                    label={t.adminTabChats}
                  />
                  <TabBtn
                    active={tab === 'broadcast'}
                    onClick={() => setTab('broadcast')}
                    icon={<Megaphone className="w-4 h-4" />}
                    label={t.adminTabBroadcast}
                  />
                </div>

                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
                  {adminError && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center justify-between gap-2">
                      <span>{adminError}</span>
                      <button
                        type="button"
                        onClick={() => setAdminError('')}
                        className="shrink-0 p-1 hover:opacity-75 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  {loading ? (
                    <div className="py-16 flex justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-[#3390EC]" />
                    </div>
                  ) : tab === 'users' ? (
                    <div className="space-y-4">
                      <div className="relative">
                        <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-3" />
                        <input
                          type="text"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder={t.searchUsersAdmin}
                          className="w-full h-10 ps-10 pe-4 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-sm text-slate-900 dark:text-white focus:outline-none"
                        />
                      </div>

                      <div className="space-y-2">
                        {filteredUsers.map((u) => {
                          const isTargetAdmin = adminUids.includes(u.uid);
                          const isGrantOpen = grantOpenUid === u.uid;
                          const isGranting = grantingUid === u.uid;
                          const customVal = customGrantInput[u.uid] ?? '250';
                          return (
                            <div
                              key={u.uid}
                              className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1F2C3A] space-y-2.5"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <Avatar
                                    src={u.avatarUrl}
                                    name={u.displayName}
                                    size="md"
                                    isPremium={u.isPremiumDemo}
                                  />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="text-sm font-bold text-slate-900 dark:text-white truncate leading-snug">
                                        {u.displayName}
                                      </span>
                                      <span className="inline-flex items-center gap-1 shrink-0">
                                        {u.isVerified && <VerifiedBadge size={16} />}
                                        {u.isPremiumDemo && (
                                          <PremiumBadge emoji={u.premiumEmoji} size={14} />
                                        )}
                                        {u.featuredGiftEmoji && (
                                          <FeaturedGiftBadge
                                            emoji={u.featuredGiftEmoji}
                                            title={u.featuredGiftTitle || t.pinnedOnProfileBadge}
                                            size={14}
                                          />
                                        )}
                                      </span>
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[11px] font-mono-nums font-bold shrink-0">
                                        <StarEmblem size={12} />
                                        <span>{isTargetAdmin ? '∞' : (u.starsBalance ?? 0)}</span>
                                      </span>
                                    </div>
                                    <div className="text-xs text-slate-500 dark:text-[#7F91A4] flex items-center gap-2 flex-wrap">
                                      <span className="font-latin" dir="ltr">
                                        @{u.username}
                                      </span>
                                      {u.birthday && <span>· {t.birthdayShort} {u.birthday}</span>}
                                      {u.isBanned && (
                                        <span className="text-rose-500 font-semibold">
                                          · {t.bannedTag}
                                        </span>
                                      )}
                                      {grantSuccessUid === u.uid && (
                                        <span className="text-emerald-500 font-semibold">
                                          · {t.adminGrantDone}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {/* Admin Action Controls */}
                                <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setGrantOpenUid((prev) => (prev === u.uid ? null : u.uid))
                                    }
                                    className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                                      isGrantOpen
                                        ? 'bg-amber-500 text-white'
                                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25'
                                    }`}
                                  >
                                    <StarEmblem size={13} />
                                    <span>{t.adminGrantStarsLabel}</span>
                                  </button>

                                  <button
                                    onClick={() => handleToggleBlueTick(u)}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                                      u.isVerified
                                        ? 'bg-[#3390EC] text-white'
                                        : 'bg-slate-100 dark:bg-[#242F3D] text-slate-700 dark:text-slate-200 hover:bg-[#3390EC]/15'
                                    }`}
                                  >
                                    <VerifiedBadge size={14} />
                                    <span>{u.isVerified ? t.revokeBlueTick : t.grantBlueTick}</span>
                                  </button>

                                  <button
                                    onClick={() => handleTogglePremium(u)}
                                    title={t.premiumBtn}
                                    className={`px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1 cursor-pointer ${
                                      u.isPremiumDemo
                                        ? 'bg-violet-500 text-white'
                                        : 'bg-slate-100 dark:bg-[#242F3D] text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    <Crown className="w-3.5 h-3.5" />
                                    <span>{t.premiumBtn}</span>
                                  </button>

                                  {u.uid !== currentUser.uid && (
                                    <>
                                      <button
                                        onClick={() => handleToggleAdmin(u)}
                                        title={t.promoteBtn}
                                        className={`px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1 cursor-pointer ${
                                          isTargetAdmin
                                            ? 'bg-emerald-600 text-white'
                                            : 'bg-slate-100 dark:bg-[#242F3D] text-slate-600 dark:text-slate-300'
                                        }`}
                                      >
                                        <Shield className="w-3.5 h-3.5" />
                                        <span>{isTargetAdmin ? t.adminRoleBtn : t.promoteBtn}</span>
                                      </button>

                                      <button
                                        onClick={() => handleToggleBan(u)}
                                        title={t.banBtn}
                                        className={`px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1 cursor-pointer ${
                                          u.isBanned
                                            ? 'bg-rose-600 text-white'
                                            : 'bg-slate-100 dark:bg-[#242F3D] text-rose-600 dark:text-rose-400'
                                        }`}
                                      >
                                        <Ban className="w-3.5 h-3.5" />
                                        <span>{u.isBanned ? t.unblock : t.banBtn}</span>
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>

                              {isGrantOpen && (
                                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                                  {[100, 500, 2000].map((amt) => (
                                    <button
                                      key={amt}
                                      type="button"
                                      disabled={isGranting}
                                      onClick={() => handleGrantStarsToUser(u, amt)}
                                      className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-50 text-amber-700 dark:text-amber-300 text-xs font-mono-nums font-bold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <StarEmblem size={12} />
                                      <span>+{amt}</span>
                                    </button>
                                  ))}
                                  <div className="flex items-center gap-1.5 ms-auto">
                                    <input
                                      type="number"
                                      min={1}
                                      max={10000000}
                                      dir="ltr"
                                      value={customVal}
                                      onChange={(e) =>
                                        setCustomGrantInput((prev) => ({
                                          ...prev,
                                          [u.uid]: e.target.value,
                                        }))
                                      }
                                      placeholder={t.adminGrantCustomPlaceholder}
                                      className="w-24 h-8 px-2.5 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs font-mono-nums text-slate-900 dark:text-white focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      disabled={isGranting || Number(customVal) < 1}
                                      onClick={() => handleGrantStarsToUser(u, Number(customVal))}
                                      className="h-8 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      {isGranting ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <Send className="w-3.5 h-3.5" />
                                      )}
                                      <span>{t.sendBtn}</span>
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : tab === 'chats' ? (
                    <div className="space-y-3">
                      <div className="relative">
                        <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-3" />
                        <input
                          type="text"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder={t.searchChatsAdmin}
                          className="w-full h-10 ps-10 pe-4 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-sm text-slate-900 dark:text-white focus:outline-none"
                        />
                      </div>
                      <div className="space-y-2">
                        {chats
                          .filter((ch) => {
                            const q = search.trim().toLowerCase();
                            if (!q) return true;
                            return (
                              ch.title.toLowerCase().includes(q) ||
                              ch.id.toLowerCase().includes(q)
                            );
                          })
                          .map((ch) => (
                            <div
                              key={ch.id}
                              className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1F2C3A] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <Avatar
                                  src={ch.avatarUrl}
                                  name={ch.title}
                                  seed={ch.id}
                                  size="sm"
                                  chatType={ch.type}
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                      {ch.title}
                                    </span>
                                    {ch.isVerified && <VerifiedBadge size={15} />}
                                  </div>
                                  <div className="text-xs text-slate-500 dark:text-[#7F91A4] truncate">
                                    {t.typeLabel} {ch.type === 'channel' ? t.channel : ch.type === 'group' ? t.group : ch.type} · {ch.lastMessageText}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {(ch.type === 'channel' || ch.type === 'group') && (
                                  <button
                                    onClick={() => handleToggleChatBlueTick(ch)}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                                      ch.isVerified
                                        ? 'bg-[#3390EC] text-white'
                                        : 'bg-slate-100 dark:bg-[#242F3D] text-slate-700 dark:text-slate-200 hover:bg-[#3390EC]/15'
                                    }`}
                                  >
                                    <VerifiedBadge size={14} />
                                    <span>{ch.isVerified ? t.revokeBlueTick : t.grantBlueTick}</span>
                                  </button>
                                )}
                                <button
                                  onClick={() => handleDeleteChat(ch.id)}
                                  className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>{t.deleteBtn}</span>
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      <form
                        onSubmit={handlePublishAnnouncement}
                        className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-slate-800 space-y-3"
                      >
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          {t.sendGlobalAnn}
                        </div>
                        <input
                          type="text"
                          required
                          maxLength={100}
                          value={annTitle}
                          onChange={(e) => setAnnTitle(e.target.value)}
                          placeholder={t.annTitlePlaceholder}
                          className="w-full h-10 px-3.5 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none"
                        />
                        <textarea
                          rows={2}
                          required
                          maxLength={1000}
                          value={annBody}
                          onChange={(e) => setAnnBody(e.target.value)}
                          placeholder={t.annBodyPlaceholder}
                          className="w-full p-3 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none resize-none"
                        />
                        <button
                          type="submit"
                          disabled={publishing}
                          className="px-5 h-10 rounded-xl bg-[#3390EC] hover:bg-[#2B7CD3] text-white text-xs font-medium cursor-pointer"
                        >
                          {publishing ? t.publishingBtn : t.publishBtn}
                        </button>
                      </form>

                      <div className="space-y-2">
                        {announcements.map((a) => (
                          <div
                            key={a.id}
                            className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                                {a.title}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-[#7F91A4] mt-0.5">
                                {a.body}
                              </div>
                            </div>
                            <button
                              onClick={() => handleDeleteAnnouncement(a.id)}
                              className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function StatCard({
  label,
  value,
  accent = 'text-slate-900 dark:text-white',
}: {
  label: string;
  value: number;
  accent?: string;
}) {
  return (
    <div className="p-3 rounded-2xl bg-white dark:bg-[#17212B] border border-slate-200/80 dark:border-slate-800">
      <div className="text-[11px] text-slate-500 dark:text-[#7F91A4]">{label}</div>
      <div className={`text-xl font-bold font-mono-nums mt-0.5 ${accent}`}>
        {value}
      </div>
    </div>
  );
}

function TabBtn({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`px-3.5 py-2 rounded-t-xl text-xs font-medium flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
        active
          ? 'border-[#3390EC] text-[#3390EC]'
          : 'border-transparent text-slate-500 dark:text-[#7F91A4] hover:text-slate-800 dark:hover:text-white'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

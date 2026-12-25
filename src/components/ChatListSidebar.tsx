import React, { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Bell,
  BellOff,
  Bookmark,
  Camera,
  Crown,
  FolderPlus,
  Globe,
  Lock,
  LogOut,
  MailCheck,
  Menu,
  Moon,
  Pin,
  Search,
  Settings,
  Shield,
  Sun,
  User as UserIcon,
  Users,
  X,
  Megaphone,
  SearchCheck,
  Loader2,
  Trash2,
  Link2,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import type { AppSettings, Chat, UserChatInbox, UserProfile } from '../types/messenger';
import {
  createGroupOrChannel,
  deleteConversation,
  findUserByUsername,
  getDirectChatId,
  getInviteByCode,
  joinChatByInviteCode,
  joinPublicChat,
  loadDirectoryUsers,
  loadPublicChats,
  markChatUnread,
  openSavedChat,
  resolveDirectPeerUid,
  secureSignOut,
  startDirectChat,
  toggleArchiveInboxChat,
  toggleMuteInboxChat,
  togglePinInboxChat,
} from '../lib/messengerService';
import { Avatar, PremiumBadge, VerifiedBadge } from './Badges';
import { FeaturedGiftBadge, StarEmblem } from './NftArtwork';
import { compressImageFile } from '../lib/media';
import { DRAFTS_CHANGED_EVENT, loadChatDrafts } from '../lib/drafts';
import { useTranslation } from '../lib/i18n';
import { APP_VERSION } from '../lib/version';
import { StoriesBar } from './StoriesBar';
import { PWAInstallButton } from './PWAInstallButton';
import { NFT_BACKDROPS } from '../lib/starsCatalog';

interface ChatListSidebarProps {
  currentUser: UserProfile;
  isAdmin: boolean;
  inboxChats: UserChatInbox[];
  peerProfiles: Record<string, UserProfile>;
  chatProfiles: Record<string, Chat>;
  activeChatId: string | null;
  isDark: boolean;
  settings: AppSettings;
  onSelectChat: (chatId: string) => void;
  onChatDeleted: (chatId: string) => void;
  onToggleTheme: () => void;
  onOpenProfile: () => void;
  onOpenPremium: () => void;
  onOpenStars: () => void;
  onOpenSettings: (
    section?:
      | 'menu'
      | 'privacy'
      | 'chat'
      | 'folders'
      | 'notifications'
      | 'storage'
      | 'language'
  ) => void;
  onTriggerSecretAdmin: () => void;
}

type FilterTab = string; // 'all' | 'direct' | 'groups' | 'pinned' | folder.id

function formatInboxTime(ts: UserChatInbox['lastMessageAt'], locale: string): string {
  if (!ts) return '';
  const date = ts.toDate();
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  if (isToday) {
    return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
}

export function ChatListSidebar({
  currentUser,
  isAdmin,
  inboxChats,
  peerProfiles,
  chatProfiles,
  activeChatId,
  isDark,
  settings,
  onSelectChat,
  onChatDeleted,
  onToggleTheme,
  onOpenProfile,
  onOpenPremium,
  onOpenStars,
  onOpenSettings,
  onTriggerSecretAdmin,
}: ChatListSidebarProps) {
  const { t, isRtl, locale } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [showArchivedView, setShowArchivedView] = useState(false);
  const [rowMenuChat, setRowMenuChat] = useState<{
    chat: UserChatInbox;
    x: number;
    y: number;
  } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [globalUserMatches, setGlobalUserMatches] = useState<UserProfile[]>([]);
  const [globalSearching, setGlobalSearching] = useState(false);
  const [chatToDelete, setChatToDelete] = useState<UserChatInbox | null>(null);
  const [deleteForEveryone, setDeleteForEveryone] = useState(false);
  const [deletingChat, setDeletingChat] = useState(false);

  // Compose / New Chat Modal
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeMode, setComposeMode] = useState<'dm' | 'create'>('dm');
  const [usernameSearch, setUsernameSearch] = useState('');
  const [searchingUser, setSearchingUser] = useState(false);
  const [searchResultUser, setSearchResultUser] = useState<UserProfile | null>(null);
  const [searchNotFound, setSearchNotFound] = useState(false);
  const [directoryUsers, setDirectoryUsers] = useState<UserProfile[]>([]);
  const [publicChats, setPublicChats] = useState<Chat[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(false);

  // Create Group/Channel fields
  const [newChatType, setNewChatType] = useState<'group' | 'channel'>('group');
  const [newChatTitle, setNewChatTitle] = useState('');
  const [newChatDesc, setNewChatDesc] = useState('');
  const [newChatAvatar, setNewChatAvatar] = useState('');
  const [newChatAvatarErr, setNewChatAvatarErr] = useState('');
  const [newChatPublic, setNewChatPublic] = useState(true);
  const [creatingChat, setCreatingChat] = useState(false);

  // Join via Invite Code
  const [inviteInput, setInviteInput] = useState('');
  const [joiningInvite, setJoiningInvite] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [composeError, setComposeError] = useState('');
  const [deleteError, setDeleteError] = useState('');

  // Per-chat Drafts synced from localStorage
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    loadChatDrafts(currentUser.uid)
  );

  useEffect(() => {
    setDrafts(loadChatDrafts(currentUser.uid));
    const refresh = () => setDrafts(loadChatDrafts(currentUser.uid));
    window.addEventListener(DRAFTS_CHANGED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(DRAFTS_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [currentUser.uid]);

  // Live global @username & directory search directly from the top search bar
  useEffect(() => {
    const raw = searchQuery.trim();
    const q = raw.replace(/^@/, '').toLowerCase();
    if (!q || q === '/admin' || raw.toLowerCase() === '/admin' || q.length < 2) {
      setGlobalUserMatches([]);
      setGlobalSearching(false);
      return;
    }

    let cancelled = false;
    setGlobalSearching(true);

    const timer = window.setTimeout(async () => {
      try {
        const tasks: Promise<unknown>[] = [loadDirectoryUsers()];
        const isExactHandle = /^[a-z0-9_]{3,32}$/.test(q);
        if (isExactHandle) {
          tasks.push(findUserByUsername(q));
        }
        const results = await Promise.all(tasks);
        if (cancelled) return;

        const dir = (results[0] as UserProfile[]) || [];
        const exact = (results[1] as UserProfile | null) || null;

        const map = new Map<string, UserProfile>();
        if (exact && exact.uid !== currentUser.uid) {
          map.set(exact.uid, exact);
        }
        for (const u of dir) {
          if (u.uid === currentUser.uid) continue;
          if (
            u.username.toLowerCase().includes(q) ||
            u.displayName.toLowerCase().includes(raw.toLowerCase())
          ) {
            map.set(u.uid, u);
          }
        }
        setGlobalUserMatches(Array.from(map.values()));
      } catch {
        if (!cancelled) setGlobalUserMatches([]);
      } finally {
        if (!cancelled) setGlobalSearching(false);
      }
    }, 140);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, currentUser.uid]);

  // Secret 5-tap version gesture
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    };
  }, []);

  const handleVersionTap = () => {
    tapCountRef.current += 1;
    if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      setDrawerOpen(false);
      onTriggerSecretAdmin();
      return;
    }
    tapTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0;
    }, 1500);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchQuery.trim().toLowerCase() === '/admin') {
      e.preventDefault();
      setSearchQuery('');
      onTriggerSecretAdmin();
    }
  };

  const openComposeModal = async () => {
    setComposeOpen(true);
    setComposeMode('dm');
    setSearchResultUser(null);
    setSearchNotFound(false);
    setComposeError('');
    setInviteError('');
    setLoadingDirectory(true);
    try {
      const [users, channels] = await Promise.all([
        loadDirectoryUsers(),
        loadPublicChats(),
      ]);
      setDirectoryUsers(users.filter((u) => u.uid !== currentUser.uid));
      setPublicChats(channels);
    } catch (err: unknown) {
      setComposeError(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setLoadingDirectory(false);
    }
  };

  const handleUsernameLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = usernameSearch.trim();
    if (!q) return;
    if (q.toLowerCase() === '/admin') {
      setComposeOpen(false);
      setUsernameSearch('');
      onTriggerSecretAdmin();
      return;
    }
    setSearchingUser(true);
    setSearchNotFound(false);
    setSearchResultUser(null);
    setComposeError('');
    try {
      const found = await findUserByUsername(q);
      if (found) {
        setSearchResultUser(found);
      } else {
        setSearchNotFound(true);
      }
    } catch (err: unknown) {
      setComposeError(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setSearchingUser(false);
    }
  };

  const handleStartDM = async (target: UserProfile) => {
    const directId = getDirectChatId(currentUser.uid, target.uid);
    const alreadyExists = inboxChats.some((c) => c.chatId === directId);
    setComposeError('');
    if (alreadyExists) {
      setComposeOpen(false);
      setSearchQuery('');
      setGlobalUserMatches([]);
      onSelectChat(directId);
      return;
    }
    try {
      const chatId = await startDirectChat(currentUser, target);
      setComposeOpen(false);
      setSearchQuery('');
      setGlobalUserMatches([]);
      onSelectChat(chatId);
    } catch (err: unknown) {
      setComposeError(err instanceof Error ? err.message : t.errUnexpected);
    }
  };

  const handleJoinPublic = async (chat: Chat) => {
    setComposeError('');
    try {
      await joinPublicChat(currentUser.uid, chat);
      setComposeOpen(false);
      onSelectChat(chat.id);
    } catch (err: unknown) {
      setComposeError(err instanceof Error ? err.message : t.errUnexpected);
    }
  };

  const handleJoinByInviteInput = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteInput.trim() || joiningInvite) return;
    setJoiningInvite(true);
    setInviteError('');
    try {
      const invite = await getInviteByCode(inviteInput);
      if (!invite) {
        setInviteError(t.inviteInvalidOrRevoked);
        return;
      }
      const joinedChatId = await joinChatByInviteCode(currentUser.uid, invite);
      setInviteInput('');
      setComposeOpen(false);
      onSelectChat(joinedChatId);
    } catch (err: unknown) {
      setInviteError(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setJoiningInvite(false);
    }
  };

  const handleCreateGroupOrChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChatTitle.trim()) return;
    setCreatingChat(true);
    setComposeError('');
    try {
      const chatId = await createGroupOrChannel({
        owner: currentUser,
        type: newChatType,
        title: newChatTitle,
        description: newChatDesc,
        avatarUrl: newChatAvatar,
        isPublic: newChatPublic,
      });
      setNewChatTitle('');
      setNewChatDesc('');
      setNewChatAvatar('');
      setNewChatAvatarErr('');
      setComposeOpen(false);
      onSelectChat(chatId);
    } catch (err: unknown) {
      setComposeError(err instanceof Error ? err.message : t.saveChangesErr);
    } finally {
      setCreatingChat(false);
    }
  };

  const archivedChats = useMemo(
    () => inboxChats.filter((c) => Boolean(c.isArchived)),
    [inboxChats]
  );

  const archivedUnreadCount = useMemo(
    () => archivedChats.reduce((acc, c) => acc + Math.max(0, c.unreadCount || 0), 0),
    [archivedChats]
  );

  const folderTabs = useMemo(() => {
    const activeChats = inboxChats.filter((c) => !c.isArchived);
    const countUnread = (pred: (c: UserChatInbox) => boolean) =>
      activeChats.reduce((acc, c) => (pred(c) && (c.unreadCount || 0) > 0 ? acc + 1 : acc), 0);

    return [
      { id: 'all', label: t.tabAll, badge: countUnread(() => true) },
      {
        id: 'direct',
        label: t.tabDirect,
        badge: countUnread((c) => c.type === 'direct' || c.type === 'saved'),
      },
      { id: 'groups', label: t.tabGroups, badge: countUnread((c) => c.type === 'group') },
      { id: 'channels', label: t.tabChannels, badge: countUnread((c) => c.type === 'channel') },
      { id: 'unread', label: t.tabUnread, badge: countUnread(() => true) },
      { id: 'pinned', label: t.tabPinned, badge: countUnread((c) => c.isPinned) },
      ...settings.folders.map((f) => ({
        id: f.id,
        label: `${f.emoji} ${f.name}`,
        badge: countUnread((c) => {
          if (f.filter === 'unread') return (c.unreadCount || 0) > 0;
          if (f.filter === 'direct') return c.type === 'direct' || c.type === 'saved';
          if (f.filter === 'groups') return c.type === 'group';
          if (f.filter === 'channels') return c.type === 'channel';
          return true;
        }),
      })),
    ];
  }, [inboxChats, settings.folders, t]);

  const customFolder = useMemo(
    () => settings.folders.find((f) => f.id === filterTab) || null,
    [settings.folders, filterTab]
  );

  const sortedChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...inboxChats]
      .filter((c) => {
        if (!q) {
          if (showArchivedView) {
            if (!c.isArchived) return false;
          } else {
            if (c.isArchived) return false;
          }
        }
        if (customFolder) {
          if (customFolder.filter === 'unread' && c.unreadCount <= 0) return false;
          if (customFolder.filter === 'direct' && c.type !== 'direct' && c.type !== 'saved') return false;
          if (customFolder.filter === 'groups' && c.type !== 'group') return false;
          if (customFolder.filter === 'channels' && c.type !== 'channel') return false;
        } else {
          if (filterTab === 'direct' && c.type !== 'direct' && c.type !== 'saved') return false;
          if (filterTab === 'groups' && c.type !== 'group') return false;
          if (filterTab === 'channels' && c.type !== 'channel') return false;
          if (filterTab === 'unread' && (c.unreadCount || 0) <= 0) return false;
          if (filterTab === 'pinned' && !c.isPinned) return false;
        }
        if (!q) return true;
        const resolvedPeerUid =
          c.type === 'direct'
            ? resolveDirectPeerUid(c.chatId, currentUser.uid, c.peerUid)
            : c.peerUid;
        const peer = resolvedPeerUid ? peerProfiles[resolvedPeerUid] : undefined;
        const groupChat =
          c.type === 'group' || c.type === 'channel'
            ? chatProfiles[c.chatId]
            : undefined;
        const displayTitle = (peer?.displayName || groupChat?.title || c.title).toLowerCase();
        const username = (peer?.username || '').toLowerCase();
        const previewText =
          groupChat && (groupChat.lastMessageAt?.toMillis() || 0) > (c.lastMessageAt?.toMillis() || 0)
            ? groupChat.lastMessageText
            : c.lastMessageText;
        return (
          displayTitle.includes(q) ||
          username.includes(q.replace(/^@/, '')) ||
          previewText.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        const tA = Math.max(
          a.lastMessageAt?.toMillis() || 0,
          a.type === 'group' || a.type === 'channel'
            ? chatProfiles[a.chatId]?.lastMessageAt?.toMillis() || 0
            : 0
        );
        const tB = Math.max(
          b.lastMessageAt?.toMillis() || 0,
          b.type === 'group' || b.type === 'channel'
            ? chatProfiles[b.chatId]?.lastMessageAt?.toMillis() || 0
            : 0
        );
        return tB - tA;
      });
  }, [inboxChats, peerProfiles, chatProfiles, filterTab, customFolder, searchQuery, showArchivedView, currentUser.uid]);

  const maxPins = currentUser.isPremiumDemo ? 10 : 3;
  const pinnedCount = inboxChats.filter((c) => c.isPinned).length;

  return (
    <aside
      onClick={() => setRowMenuChat(null)}
      className="relative h-full min-h-0 overflow-hidden w-full md:w-[340px] lg:w-[370px] shrink-0 flex flex-col bg-white dark:bg-[#17212B] border-e border-slate-200 dark:border-[#101921] select-none"
    >
      {/* Top Telegram Search Header */}
      <div className="px-3 pt-3 pb-2 flex items-center gap-2">
        {showArchivedView ? (
          <button
            onClick={() => setShowArchivedView(false)}
            aria-label={t.back}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--tg-accent)] hover:bg-slate-100 dark:hover:bg-[#202B36] transition-colors cursor-pointer shrink-0"
          >
            {isRtl ? <ArrowRight className="w-5 h-5" /> : <ArrowLeft className="w-5 h-5" />}
          </button>
        ) : (
          <button
            onClick={() => setDrawerOpen(true)}
            aria-label={t.appName}
            className="w-10 h-10 rounded-full flex items-center justify-center text-slate-600 dark:text-[#7F91A4] hover:bg-slate-100 dark:hover:bg-[#202B36] transition-colors cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        <div className="flex-1 relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-[#7F91A4] absolute start-3.5 top-3 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder={showArchivedView ? t.searchArchived : t.searchUsers}
            className="w-full h-10 ps-10 pe-8 rounded-full bg-[#F4F4F5] dark:bg-[#242F3D] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#7F91A4] focus:outline-none focus:ring-2 focus:ring-[var(--tg-accent)]/40 transition-shadow"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute end-2.5 top-2.5 w-5 h-5 rounded-full bg-slate-300 dark:bg-slate-600 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenStars}
          title={t.starsTitle}
          className="h-10 px-2.5 rounded-full bg-amber-500/12 hover:bg-amber-500/22 text-amber-600 dark:text-amber-300 flex items-center gap-1 text-xs font-mono-nums font-bold transition-colors cursor-pointer shrink-0"
        >
          <StarEmblem size={16} />
          <span>{isAdmin ? '∞' : (currentUser.starsBalance ?? 0)}</span>
        </button>

        <button
          onClick={onToggleTheme}
          aria-label={t.toggleTheme}
          className="w-10 h-10 rounded-full flex items-center justify-center text-slate-600 dark:text-[#7F91A4] hover:bg-slate-100 dark:hover:bg-[#202B36] transition-colors cursor-pointer shrink-0"
        >
          {isDark ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5" />}
        </button>
      </div>

      {/* Filter Tabs + Custom Telegram Folders */}
      {!showArchivedView && (
        <div className="px-3 pb-2 flex items-center gap-1 border-b border-slate-100 dark:border-[#101921] overflow-x-auto">
          {folderTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterTab(tab.id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer ${
                filterTab === tab.id
                  ? 'bg-[var(--tg-accent-soft)] text-[var(--tg-accent)] font-semibold'
                  : 'text-slate-500 dark:text-[#7F91A4] hover:bg-slate-100 dark:hover:bg-[#202B36]'
              }`}
            >
              <span>{tab.label}</span>
              {tab.badge > 0 && (
                <span
                  className={`px-1.5 min-w-[18px] h-[17px] rounded-full text-[10px] font-mono-nums font-bold inline-flex items-center justify-center ${
                    filterTab === tab.id
                      ? 'bg-[var(--tg-accent)] text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          ))}
          <button
            type="button"
            title={t.manageFolders}
            onClick={() => onOpenSettings('folders')}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-[var(--tg-accent)] hover:bg-slate-100 dark:hover:bg-[#202B36] shrink-0 cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 24-Hour Stories Bar */}
      {!showArchivedView && !searchQuery && (
        <StoriesBar
          currentUser={currentUser}
          onOpenDirectChat={onSelectChat}
        />
      )}

      {/* Archived Chats Row */}
      {!showArchivedView && !searchQuery && archivedChats.length > 0 && (
        <button
          type="button"
          onClick={() => setShowArchivedView(true)}
          className="mx-1.5 mt-1.5 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#202B36]/80 hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-between gap-3 cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-slate-400/20 dark:bg-slate-600/35 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
              <Archive className="w-5 h-5" />
            </div>
            <div className="text-start min-w-0">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                {t.archivedChats}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] truncate">
                {archivedChats.map((a) => a.title).slice(0, 3).join(', ')}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {archivedUnreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[var(--tg-accent)] text-white text-[11px] font-mono-nums font-bold">
                {archivedUnreadCount} {t.archivedUnreadCount}
              </span>
            )}
            <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-[11px] font-mono-nums font-semibold text-slate-600 dark:text-slate-200">
              {archivedChats.length}
            </span>
          </div>
        </button>
      )}

      {showArchivedView && (
        <div className="px-4 py-2 text-xs font-semibold text-[var(--tg-accent)] border-b border-slate-100 dark:border-[#101921] flex items-center justify-between">
          <span>
            {t.archivedChats} ({archivedChats.length})
          </span>
          <button
            type="button"
            onClick={() => setShowArchivedView(false)}
            className="text-[11px] underline cursor-pointer"
          >
            {t.back}
          </button>
        </div>
      )}

      {/* Chat List & Global User Search Results */}
      <div className="flex-1 overflow-y-auto px-1.5 py-1.5 space-y-0.5">
        {sortedChats.length === 0 && globalUserMatches.length === 0 && !globalSearching ? (
          <div className="py-14 px-6 text-center">
            <p className="text-sm text-slate-500 dark:text-[#7F91A4] mb-4">
              {searchQuery ? t.noSearchResults : t.noChatsYet}
            </p>
            {!searchQuery && !showArchivedView && (
              <button
                onClick={openComposeModal}
                className="px-4 py-2 rounded-xl bg-[var(--tg-accent)] text-white text-xs font-medium hover:bg-[var(--tg-accent-hover)] transition-colors cursor-pointer"
              >
                {t.startNewChat}
              </button>
            )}
          </div>
        ) : (
          <>
            {sortedChats.map((chat) => {
            const resolvedPeerUid =
              chat.type === 'direct'
                ? resolveDirectPeerUid(chat.chatId, currentUser.uid, chat.peerUid)
                : chat.peerUid;
            const peer = resolvedPeerUid ? peerProfiles[resolvedPeerUid] : undefined;
            const groupChat =
              chat.type === 'group' || chat.type === 'channel'
                ? chatProfiles[chat.chatId]
                : undefined;
            const title =
              peer?.displayName ||
              groupChat?.title ||
              (chat.type === 'saved' ? t.drawerSaved : chat.title);
            const avatar =
              peer?.privacyPhoto === 'nobody'
                ? ''
                : peer?.avatarUrl ?? groupChat?.avatarUrl ?? chat.avatarUrl;
            const isVerified = Boolean(peer?.isVerified || groupChat?.isVerified);
            const isActive = activeChatId === chat.chatId;
            const inboxMs = chat.lastMessageAt?.toMillis() || 0;
            const groupMs = groupChat?.lastMessageAt?.toMillis() || 0;
            const hasNewerGroupMsg = Boolean(groupChat && groupMs > inboxMs);
            const effectiveLastMsgAt = hasNewerGroupMsg
              ? groupChat!.lastMessageAt
              : chat.lastMessageAt;
            const effectivePreviewText = hasNewerGroupMsg
              ? groupChat!.lastMessageText
              : chat.lastMessageText;
            const hasGroupActivityDot = Boolean(
              hasNewerGroupMsg &&
                groupChat!.lastMessageSenderId !== currentUser.uid &&
                chat.unreadCount === 0 &&
                !isActive
            );

            return (
              <div
                key={chat.chatId}
                onClick={() => onSelectChat(chat.chatId)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setRowMenuChat({ chat, x: e.clientX, y: e.clientY });
                }}
                className={`group relative flex items-center gap-3 px-2.5 py-2.5 rounded-xl cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-[var(--tg-accent)] text-white'
                    : 'hover:bg-[#F4F4F5] dark:hover:bg-[#202B36] text-slate-900 dark:text-white'
                }`}
              >
                <Avatar
                  src={avatar}
                  name={title}
                  seed={chat.chatId}
                  chatType={chat.type}
                  isPremium={peer?.isPremiumDemo}
                />

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-sm font-semibold truncate leading-snug">{title}</span>
                      {(isVerified ||
                        peer?.isPremiumDemo ||
                        peer?.featuredGiftEmoji ||
                        chat.isMuted) && (
                        <span className="inline-flex items-center gap-1 shrink-0">
                          {isVerified && <VerifiedBadge size={15} />}
                          {peer?.isPremiumDemo && (
                            <PremiumBadge emoji={peer.premiumEmoji} size={14} />
                          )}
                          {peer?.featuredGiftEmoji && (
                            <FeaturedGiftBadge
                              emoji={peer.featuredGiftEmoji}
                              title={peer.featuredGiftTitle || t.pinnedOnProfileBadge}
                              size={14}
                            />
                          )}
                          {chat.isMuted && (
                            <BellOff
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isActive ? 'text-white/75' : 'text-slate-400'
                              }`}
                            />
                          )}
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-[11px] font-mono-nums shrink-0 ${
                        isActive
                          ? 'text-white/85'
                          : 'text-slate-400 dark:text-[#7F91A4]'
                      }`}
                    >
                      {formatInboxTime(effectiveLastMsgAt, locale)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <p
                      className={`text-xs truncate ${
                        isActive
                          ? 'text-white/90'
                          : 'text-slate-500 dark:text-[#7F91A4]'
                      }`}
                    >
                      {drafts[chat.chatId] ? (
                        <>
                          <span
                            className={`font-semibold me-1 ${
                              isActive ? 'text-rose-200' : 'text-rose-500 dark:text-rose-400'
                            }`}
                          >
                            {t.draftPrefix}
                          </span>
                          <span>{drafts[chat.chatId]}</span>
                        </>
                      ) : (
                        effectivePreviewText || t.noMsgsYet
                      )}
                    </p>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title={chat.isArchived ? t.unarchive : t.archive}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleArchiveInboxChat(currentUser.uid, chat.chatId, !chat.isArchived);
                        }}
                        className={`p-1 rounded-md transition-opacity cursor-pointer ${
                          chat.isArchived
                            ? 'opacity-90 text-[var(--tg-accent)]'
                            : 'opacity-0 md:group-hover:opacity-75 hover:!opacity-100'
                        } ${
                          isActive ? 'hover:bg-white/15 text-white' : 'hover:text-[var(--tg-accent)]'
                        }`}
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        title={t.deleteChat}
                        aria-label={t.deleteChat}
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteForEveryone(false);
                          setDeleteError('');
                          setChatToDelete(chat);
                        }}
                        className={`p-1 rounded-md opacity-60 md:opacity-0 md:group-hover:opacity-75 hover:!opacity-100 transition-opacity cursor-pointer ${
                          isActive ? 'hover:bg-white/15 text-white' : 'hover:text-rose-500'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        title={chat.isPinned ? t.unpin : t.pin}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!chat.isPinned && pinnedCount >= maxPins) return;
                          togglePinInboxChat(currentUser.uid, chat.chatId, !chat.isPinned);
                        }}
                        className={`p-1 rounded-md transition-opacity cursor-pointer ${
                          chat.isPinned
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-70'
                        }`}
                      >
                        <Pin
                          className={`w-3.5 h-3.5 ${
                            chat.isPinned ? 'fill-current' : ''
                          }`}
                        />
                      </button>

                      {chat.unreadCount > 0 && !isActive ? (
                        <span
                          className={`min-w-5 h-5 px-1.5 rounded-full text-white text-[11px] font-mono-nums font-semibold flex items-center justify-center ${
                            chat.isMuted
                              ? 'bg-slate-400 dark:bg-slate-600'
                              : 'bg-[var(--tg-accent)]'
                          }`}
                        >
                          {chat.unreadCount}
                        </span>
                      ) : hasGroupActivityDot ? (
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            chat.isMuted
                              ? 'bg-slate-400 dark:bg-slate-600'
                              : 'bg-[var(--tg-accent)]'
                          }`}
                        />
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

            {/* Global Users Search Results directly in Sidebar */}
            {searchQuery.trim().length >= 2 && (globalSearching || globalUserMatches.length > 0) && (
              <div className="pt-2 mt-2 border-t border-slate-100 dark:border-[#101921]">
                <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 dark:text-[#7F91A4] flex items-center justify-between">
                  <span>{t.globalUserSearch}</span>
                  {globalSearching && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--tg-accent)]" />}
                </div>
                {globalUserMatches.map((u) => (
                  <div
                    key={u.uid}
                    onClick={() => handleStartDM(u)}
                    className="flex items-center justify-between gap-3 px-2.5 py-2.5 rounded-xl hover:bg-[#F4F4F5] dark:hover:bg-[#202B36] cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        src={u.avatarUrl}
                        name={u.displayName}
                        size="md"
                        isPremium={u.isPremiumDemo}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-sm font-semibold text-slate-900 dark:text-white truncate leading-snug">
                            {u.displayName}
                          </span>
                          {(u.isVerified || u.isPremiumDemo || u.featuredGiftEmoji) && (
                            <span className="inline-flex items-center gap-1 shrink-0">
                              {u.isVerified && <VerifiedBadge size={15} />}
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
                          )}
                        </div>
                        <div className="text-xs text-[var(--tg-accent)] font-latin" dir="ltr">
                          @{u.username}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs text-[var(--tg-accent)] font-medium shrink-0">
                      {t.startChat}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Auto-updating Build Version Footer */}
      <div
        onClick={handleVersionTap}
        className="shrink-0 px-4 py-1.5 text-[10px] text-slate-400 dark:text-[#7F91A4] border-t border-slate-100 dark:border-[#101921] cursor-default flex items-center justify-between select-none"
      >
        <span className="font-latin">CoolGram Web</span>
        <span className="font-mono-nums" dir="ltr">{APP_VERSION}</span>
      </div>

      {/* Slide-out CoolGram Navigation Drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <div className="fixed inset-0 z-40 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
            />
            <motion.div
              initial={{ x: isRtl ? '100%' : '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: isRtl ? '100%' : '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="relative w-76 max-w-[85vw] h-full bg-white dark:bg-[#17212B] shadow-2xl flex flex-col z-50"
            >
              {/* User Drawer Header */}
              <div
                className={`p-5 text-white bg-gradient-to-br ${
                  currentUser.profileThemeBackdrop &&
                  NFT_BACKDROPS[currentUser.profileThemeBackdrop]
                    ? NFT_BACKDROPS[currentUser.profileThemeBackdrop].gradientClass
                    : 'from-[#2B7CD3] to-[#1D5E9E] dark:from-[#1F2D3D] dark:to-[#17212B]'
                }`}
              >
                <div className="flex items-start justify-between mb-4">
                  <Avatar
                    src={currentUser.avatarUrl}
                    name={currentUser.displayName}
                    size="lg"
                    isPremium={currentUser.isPremiumDemo}
                  />
                  <button
                    onClick={onToggleTheme}
                    className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors cursor-pointer"
                    aria-label={t.toggleTheme}
                  >
                    {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                  </button>
                </div>

                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-bold text-base truncate leading-snug">
                    {currentUser.displayName}
                  </span>
                  {(currentUser.isVerified ||
                    currentUser.isPremiumDemo ||
                    currentUser.featuredGiftEmoji) && (
                    <span className="inline-flex items-center gap-1 shrink-0">
                      {currentUser.isVerified && <VerifiedBadge size={16} />}
                      {currentUser.isPremiumDemo && (
                        <PremiumBadge emoji={currentUser.premiumEmoji} size={15} />
                      )}
                      {currentUser.featuredGiftEmoji && (
                        <FeaturedGiftBadge
                          emoji={currentUser.featuredGiftEmoji}
                          title={currentUser.featuredGiftTitle || t.pinnedOnProfileBadge}
                          size={15}
                        />
                      )}
                    </span>
                  )}
                </div>
                <div className="text-xs text-white/80 font-latin mt-0.5" dir="ltr">
                  @{currentUser.username}
                </div>
              </div>

              {/* Drawer Items */}
              <div className="flex-1 py-2 overflow-y-auto">
                <DrawerItem
                  icon={<UserIcon className="w-5 h-5" />}
                  label={t.drawerProfile}
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenProfile();
                  }}
                />
                <DrawerItem
                  icon={<Bookmark className="w-5 h-5" />}
                  label={t.drawerSaved}
                  onClick={async () => {
                    setDrawerOpen(false);
                    try {
                      const savedId = await openSavedChat(currentUser);
                      onSelectChat(savedId);
                    } catch {
                      // Ignore transient errors opening saved messages
                    }
                  }}
                />
                <DrawerItem
                  icon={<Users className="w-5 h-5" />}
                  label={t.drawerNewGroup}
                  onClick={() => {
                    setDrawerOpen(false);
                    openComposeModal();
                    setComposeMode('create');
                  }}
                />
                {archivedChats.length > 0 && (
                  <DrawerItem
                    icon={<Archive className="w-5 h-5 text-slate-500" />}
                    label={`${t.archivedChats} (${archivedChats.length})`}
                    onClick={() => {
                      setDrawerOpen(false);
                      setShowArchivedView(true);
                    }}
                  />
                )}
                <DrawerItem
                  icon={<Settings className="w-5 h-5 text-[var(--tg-accent)]" />}
                  label={t.drawerSettings}
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenSettings('menu');
                  }}
                />
                <DrawerItem
                  icon={<Shield className="w-5 h-5 text-emerald-500" />}
                  label={t.drawerPrivacy}
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenSettings('privacy');
                  }}
                />
                <DrawerItem
                  icon={<Globe className="w-5 h-5 text-sky-500" />}
                  label={t.secLanguage}
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenSettings('language');
                  }}
                />
                <DrawerItem
                  icon={<StarEmblem size={20} />}
                  label={`${t.starsTitle} (${isAdmin ? '∞' : (currentUser.starsBalance ?? 0)})`}
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenStars();
                  }}
                />
                <DrawerItem
                  icon={<Crown className="w-5 h-5 text-violet-500" />}
                  label={
                    currentUser.isPremiumDemo
                      ? t.drawerPremiumActive
                      : t.drawerPremiumDemo
                  }
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenPremium();
                  }}
                />
                <div className="my-2 border-t border-slate-100 dark:border-slate-800" />
                <PWAInstallButton
                  variant="drawer"
                  onAfterTrigger={() => setDrawerOpen(false)}
                />
                <DrawerItem
                  icon={<LogOut className="w-5 h-5 text-rose-500" />}
                  label={t.signOutAccount}
                  onClick={() => void secureSignOut(auth.currentUser?.uid)}
                />
              </div>

              {/* Hidden Gesture Version Footer */}
              <div
                onClick={handleVersionTap}
                className="px-5 py-3.5 text-[11px] text-slate-400 dark:text-[#7F91A4] border-t border-slate-100 dark:border-[#101921] cursor-default flex items-center justify-between"
              >
                <span className="font-latin">CoolGram Web</span>
                <span className="font-mono-nums" dir="ltr">{APP_VERSION}</span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* New Chat / Group / Channel Modal */}
      <AnimatePresence>
        {composeOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setComposeOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="relative w-full max-w-md bg-white dark:bg-[#17212B] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden z-10"
            >
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {t.newChatTitle}
                </h3>
                <button
                  onClick={() => setComposeOpen(false)}
                  className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 pt-3 flex gap-2">
                <button
                  onClick={() => {
                    setComposeMode('dm');
                    setComposeError('');
                  }}
                  className={`flex-1 py-2 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                    composeMode === 'dm'
                      ? 'bg-[var(--tg-accent)] text-white'
                      : 'bg-slate-100 dark:bg-[#242F3D] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t.findUserOrChannel}
                </button>
                <button
                  onClick={() => {
                    setComposeMode('create');
                    setComposeError('');
                  }}
                  className={`flex-1 py-2 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                    composeMode === 'create'
                      ? 'bg-[var(--tg-accent)] text-white'
                      : 'bg-slate-100 dark:bg-[#242F3D] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t.createGroupOrChannel}
                </button>
              </div>

              {composeError && (
                <div className="mx-5 mt-3 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs">
                  {composeError}
                </div>
              )}

              {composeMode === 'dm' ? (
                <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
                  <form onSubmit={handleUsernameLookup} className="flex gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={usernameSearch}
                      onChange={(e) => setUsernameSearch(e.target.value)}
                      placeholder="@username"
                      className="flex-1 h-10 px-3.5 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-sm font-latin text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--tg-accent)]/40"
                    />
                    <button
                      type="submit"
                      disabled={searchingUser}
                      className="px-4 h-10 rounded-xl bg-[var(--tg-accent)] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      {searchingUser ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <SearchCheck className="w-4 h-4" />
                      )}
                      <span>{t.searchBtn}</span>
                    </button>
                  </form>

                  {searchNotFound && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs">
                      {t.userNotFound}
                    </div>
                  )}

                  {searchResultUser && (
                    <div
                      onClick={() => handleStartDM(searchResultUser)}
                      className="p-3 rounded-xl border border-[var(--tg-accent)]/30 bg-[var(--tg-accent-soft)] flex items-center justify-between cursor-pointer hover:brightness-98 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          src={searchResultUser.avatarUrl}
                          name={searchResultUser.displayName}
                          size="sm"
                          isPremium={searchResultUser.isPremiumDemo}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 text-sm font-semibold text-slate-900 dark:text-white">
                            <span className="truncate">{searchResultUser.displayName}</span>
                            {searchResultUser.isVerified && <VerifiedBadge size={14} />}
                            {searchResultUser.isPremiumDemo && (
                              <PremiumBadge emoji={searchResultUser.premiumEmoji} size={13} />
                            )}
                          </div>
                          <div className="text-xs text-slate-500 font-latin" dir="ltr">
                            @{searchResultUser.username}
                          </div>
                        </div>
                      </div>
                      <span className="px-3 py-1.5 rounded-lg bg-[var(--tg-accent)] text-white text-xs font-medium shrink-0">
                        {t.openChat}
                      </span>
                    </div>
                  )}

                  {/* Join via Invite Link or Code */}
                  <form
                    onSubmit={handleJoinByInviteInput}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-[#202B36] space-y-2"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <Link2 className="w-3.5 h-3.5 text-[var(--tg-accent)]" />
                      <span>{t.joinViaInviteBtn}</span>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        dir="ltr"
                        value={inviteInput}
                        onChange={(e) => {
                          setInviteInput(e.target.value);
                          setInviteError('');
                        }}
                        placeholder={t.inviteCodePlaceholder}
                        className="flex-1 h-9 px-3 rounded-xl bg-white dark:bg-[#17212B] text-xs font-latin text-slate-900 dark:text-white focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={joiningInvite || !inviteInput.trim()}
                        className="px-3.5 h-9 rounded-xl bg-[var(--tg-accent)] disabled:opacity-50 text-white text-xs font-medium cursor-pointer shrink-0"
                      >
                        {joiningInvite ? t.joiningViaInvite : t.joinBtn}
                      </button>
                    </div>
                    {inviteError && (
                      <div className="text-[11px] text-rose-500">{inviteError}</div>
                    )}
                  </form>

                  {loadingDirectory ? (
                    <div className="py-6 flex justify-center">
                      <Loader2 className="w-5 h-5 animate-spin text-[var(--tg-accent)]" />
                    </div>
                  ) : (
                    <>
                      {publicChats.length > 0 && (
                        <div>
                          <div className="text-xs font-semibold text-slate-500 dark:text-[#7F91A4] mb-2">
                            {t.publicGroupsChannels}
                          </div>
                          <div className="space-y-1.5">
                            {publicChats.map((ch) => {
                              const alreadyJoined = inboxChats.some((c) => c.chatId === ch.id);
                              return (
                                <div
                                  key={ch.id}
                                  onClick={() => handleJoinPublic(ch)}
                                  className="flex items-center justify-between p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-[#202B36] cursor-pointer transition-colors"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <Avatar
                                      src={ch.avatarUrl}
                                      name={ch.title}
                                      seed={ch.id}
                                      size="sm"
                                      chatType={ch.type}
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1 text-sm font-medium text-slate-900 dark:text-white">
                                        <span className="truncate">{ch.title}</span>
                                        {ch.isVerified && <VerifiedBadge size={14} />}
                                      </div>
                                      <div className="text-[11px] text-slate-500 truncate">
                                        {ch.description || (ch.type === 'channel' ? t.publicChannel : t.publicGroup)}
                                      </div>
                                    </div>
                                  </div>
                                  <span className="text-xs text-[var(--tg-accent)] font-medium shrink-0">
                                    {alreadyJoined ? t.openBtn : t.joinBtn}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {directoryUsers.length > 0 && (
                        <div>
                          <div className="text-xs font-semibold text-slate-500 dark:text-[#7F91A4] mb-2">
                            {t.activeUsers}
                          </div>
                          <div className="space-y-1">
                            {directoryUsers.map((u) => (
                              <div
                                key={u.uid}
                                onClick={() => handleStartDM(u)}
                                className="flex items-center justify-between p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-[#202B36] cursor-pointer transition-colors"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <Avatar
                                    src={u.avatarUrl}
                                    name={u.displayName}
                                    size="sm"
                                    isPremium={u.isPremiumDemo}
                                  />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1 text-sm font-medium text-slate-900 dark:text-white">
                                      <span className="truncate">{u.displayName}</span>
                                      {u.isVerified && <VerifiedBadge size={14} />}
                                      {u.isPremiumDemo && (
                                        <PremiumBadge emoji={u.premiumEmoji} size={13} />
                                      )}
                                    </div>
                                    <div className="text-[11px] text-slate-500 font-latin" dir="ltr">
                                      @{u.username}
                                    </div>
                                  </div>
                                </div>
                                <span className="text-xs text-[var(--tg-accent)] font-medium shrink-0">
                                  {t.messageAction}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <form onSubmit={handleCreateGroupOrChannel} className="p-5 space-y-4">
                  <div className="flex items-center gap-3.5">
                    <label className="relative cursor-pointer shrink-0">
                      <Avatar
                        src={newChatAvatar}
                        name={newChatTitle || (newChatType === 'channel' ? t.channel : t.group)}
                        seed="new_chat_preview"
                        size="lg"
                        chatType={newChatType}
                      />
                      <span className="absolute -bottom-1 -end-1 w-7 h-7 rounded-full bg-[var(--tg-accent)] text-white flex items-center justify-center shadow-md">
                        <Camera className="w-3.5 h-3.5" />
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (!f) return;
                          try {
                            const comp = await compressImageFile(f, 360, 45000);
                            setNewChatAvatar(comp.dataUrl);
                            setNewChatAvatarErr('');
                          } catch (err: unknown) {
                            setNewChatAvatarErr(
                              err instanceof Error ? err.message : t.errImageUpload
                            );
                          }
                        }}
                        className="hidden"
                      />
                    </label>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold text-slate-800 dark:text-white">
                        {t.chatAvatarTitle} ({newChatType === 'channel' ? t.channel : t.group})
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] mt-0.5">
                        {t.chatAvatarHint}
                      </div>
                      {newChatAvatar && (
                        <button
                          type="button"
                          onClick={() => setNewChatAvatar('')}
                          className="mt-1 text-[11px] text-rose-500 hover:underline cursor-pointer"
                        >
                          {t.removePhoto}
                        </button>
                      )}
                    </div>
                  </div>
                  {newChatAvatarErr && (
                    <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-500 text-xs">
                      {newChatAvatarErr}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setNewChatType('group')}
                      className={`p-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer ${
                        newChatType === 'group'
                          ? 'border-[var(--tg-accent)] bg-[var(--tg-accent-soft)] text-[var(--tg-accent)]'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Users className="w-4 h-4" />
                      <span>{t.group}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewChatType('channel')}
                      className={`p-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer ${
                        newChatType === 'channel'
                          ? 'border-[var(--tg-accent)] bg-[var(--tg-accent-soft)] text-[var(--tg-accent)]'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Megaphone className="w-4 h-4" />
                      <span>{t.channel}</span>
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      {t.titleLabel} ({newChatType === 'channel' ? t.channel : t.group})
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={newChatTitle}
                      onChange={(e) => setNewChatTitle(e.target.value)}
                      placeholder={t.titlePlaceholder}
                      className="w-full h-10 px-3.5 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-sm text-slate-900 dark:text-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      {t.descOpt}
                    </label>
                    <textarea
                      rows={2}
                      maxLength={250}
                      value={newChatDesc}
                      onChange={(e) => setNewChatDesc(e.target.value)}
                      placeholder={t.descPlaceholder}
                      className="w-full p-3 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-sm text-slate-900 dark:text-white focus:outline-none resize-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setNewChatPublic((v) => !v)}
                    className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#202B36] flex items-center justify-between text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Lock className="w-4 h-4 text-[var(--tg-accent)]" />
                      <span>{newChatPublic ? t.publicToggle : t.privateLabel}</span>
                    </span>
                    <span className="text-[var(--tg-accent)] font-semibold">
                      {newChatPublic ? t.publicLabel : t.privateLabel}
                    </span>
                  </button>

                  <button
                    type="submit"
                    disabled={creatingChat}
                    className="w-full h-11 rounded-xl bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] text-white text-sm font-medium cursor-pointer"
                  >
                    {creatingChat ? t.creating : t.createChatBtn}
                  </button>
                </form>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Conversation Modal */}
      <AnimatePresence>
        {chatToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !deletingChat && setChatToDelete(null)}
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-sm bg-white dark:bg-[#17212B] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xl z-10 space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-rose-500/12 text-rose-500 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {chatToDelete.type === 'saved'
                      ? t.deleteSavedTitle
                      : `${t.deleteChat} «${
                          (() => {
                            const rUid =
                              chatToDelete.type === 'direct'
                                ? resolveDirectPeerUid(chatToDelete.chatId, currentUser.uid, chatToDelete.peerUid)
                                : chatToDelete.peerUid;
                            return (rUid && peerProfiles[rUid]?.displayName) || chatToDelete.title;
                          })()
                        }»`}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#7F91A4] mt-0.5">
                    {chatToDelete.type === 'saved'
                      ? t.deleteSavedDesc
                      : t.deleteChatDesc}
                  </p>
                </div>
              </div>

              {(chatToDelete.type === 'direct' ||
                ((chatToDelete.type === 'group' || chatToDelete.type === 'channel') && isAdmin)) && (
                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-[#202B36] text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deleteForEveryone}
                    onChange={(e) => setDeleteForEveryone(e.target.checked)}
                    className="w-4 h-4 accent-rose-500 rounded cursor-pointer"
                  />
                  <span>
                    {chatToDelete.type === 'direct'
                      ? t.deleteForBoth
                      : chatToDelete.type === 'channel'
                      ? t.deleteChannelAll
                      : t.deleteGroupAllMembers}
                  </span>
                </label>
              )}

              {deleteError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs">
                  {deleteError}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={deletingChat}
                  onClick={() => setChatToDelete(null)}
                  className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  disabled={deletingChat}
                  onClick={async () => {
                    setDeletingChat(true);
                    setDeleteError('');
                    try {
                      const targetId = chatToDelete.chatId;
                      const targetType = chatToDelete.type;
                      const targetPeerUid = chatToDelete.peerUid;
                      await deleteConversation({
                        uid: currentUser.uid,
                        chatId: targetId,
                        chatType: targetType,
                        peerUid: targetPeerUid,
                        isOwner: false,
                        isAdmin,
                        deleteForEveryone,
                      });
                      setChatToDelete(null);
                      onChatDeleted(targetId);
                    } catch (err: unknown) {
                      setDeleteError(err instanceof Error ? err.message : t.errUnexpected);
                    } finally {
                      setDeletingChat(false);
                    }
                  }}
                  className="flex-1 h-10 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {deletingChat ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <span>{t.deleteChat}</span>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Right-Click Chat Row Context Menu */}
      {rowMenuChat && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            top: Math.min(rowMenuChat.y, window.innerHeight - 230),
            left: Math.min(rowMenuChat.x, window.innerWidth - 200),
          }}
          className="fixed z-50 w-48 bg-white dark:bg-[#1F2C3A] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 p-1.5 text-xs space-y-0.5"
        >
          <button
            type="button"
            onClick={() => {
              const c = rowMenuChat.chat;
              setRowMenuChat(null);
              if (!c.isPinned && pinnedCount >= maxPins) return;
              togglePinInboxChat(currentUser.uid, c.chatId, !c.isPinned);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <Pin className="w-3.5 h-3.5" />
            <span>{rowMenuChat.chat.isPinned ? t.unpin : t.pin}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const c = rowMenuChat.chat;
              setRowMenuChat(null);
              toggleMuteInboxChat(currentUser.uid, c.chatId, !c.isMuted);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            {rowMenuChat.chat.isMuted ? (
              <>
                <Bell className="w-3.5 h-3.5" />
                <span>{t.unmuteNotifs}</span>
              </>
            ) : (
              <>
                <BellOff className="w-3.5 h-3.5" />
                <span>{t.muteNotifs}</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              const c = rowMenuChat.chat;
              setRowMenuChat(null);
              toggleArchiveInboxChat(currentUser.uid, c.chatId, !c.isArchived);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <Archive className="w-3.5 h-3.5" />
            <span>{rowMenuChat.chat.isArchived ? t.unarchive : t.archive}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const c = rowMenuChat.chat;
              setRowMenuChat(null);
              markChatUnread(currentUser.uid, c.chatId, c.unreadCount > 0 ? 0 : 1);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <MailCheck className="w-3.5 h-3.5" />
            <span>
              {rowMenuChat.chat.unreadCount > 0 ? t.markRead : t.markUnread}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              const c = rowMenuChat.chat;
              setRowMenuChat(null);
              setDeleteForEveryone(false);
              setDeleteError('');
              setChatToDelete(c);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-500/15 flex items-center gap-2 text-rose-600 dark:text-rose-400 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t.deleteChat}</span>
          </button>
        </div>
      )}
    </aside>
  );
}

function DrawerItem({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full px-5 py-3 flex items-center gap-4 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#202B36] transition-colors cursor-pointer text-start"
    >
      <span className="text-slate-500 dark:text-[#7F91A4]">{icon}</span>
      <span>{label}</span>
    </button>
  );
}

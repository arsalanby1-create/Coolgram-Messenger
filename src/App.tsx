import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { Link2, Loader2, X } from 'lucide-react';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, db } from './lib/firebase';
import {
  checkIsAdminUser,
  clearAllClientSessionCaches,
  ensureOfficialChannelJoined,
  getChatProfile,
  getInviteByCode,
  getSavedChatId,
  getUserProfile,
  joinChatByInviteCode,
  loadLatestAnnouncements,
  primeChatProfileCache,
  primeUserProfileCache,
  resolveDirectPeerUid,
  sendChatMessage,
  startDirectChat,
  syncPublicProfile,
  updateLastSeenHeartbeat,
} from './lib/messengerService';
import {
  clearAllInMemoryChatKeys,
  purgeLegacyStoredChatKeys,
} from './lib/crypto';
import {
  applyCustomAccentTheme,
  DEFAULT_APP_SETTINGS,
  isScheduledDarkHour,
  loadAppSettings,
  loadScheduledMessages,
  playTelegramSound,
  saveAppSettings,
  saveScheduledMessages,
  showBrowserNotification,
  writeStoredLanguage,
} from './lib/settings';
import { LanguageProvider, useOptionalInitialLanguage, useTranslation } from './lib/i18n';
import { preloadStickerPacksAndPremium } from './lib/emoji';
import {
  AppLanguage,
  AppSettings,
  Chat,
  ChatType,
  GiftUnboxingPayload,
  GlobalAnnouncement,
  InviteLink,
  ScheduledMessageItem,
  UserChatInbox,
  UserProfile,
  WallpaperId,
} from './types/messenger';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoadingScreen } from './components/LoadingScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AudioPlayerProvider, GlobalAudioPlayerBar } from './lib/audioPlayer';
import type { StarsStoreTab } from './components/StarsStoreModal';

const AuthScreen = lazy(() =>
  import('./components/AuthScreen').then((m) => ({ default: m.AuthScreen }))
);
const LanguageSetupScreen = lazy(() =>
  import('./components/LanguageSetupScreen').then((m) => ({ default: m.LanguageSetupScreen }))
);
const PasscodeLockOverlay = lazy(() =>
  import('./components/PasscodeLockOverlay').then((m) => ({ default: m.PasscodeLockOverlay }))
);
const ChatListSidebar = lazy(() =>
  import('./components/ChatListSidebar').then((m) => ({ default: m.ChatListSidebar }))
);
const ChatWindow = lazy(() =>
  import('./components/ChatWindow').then((m) => ({ default: m.ChatWindow }))
);
const GiftUnboxingOverlay = lazy(() =>
  import('./components/GiftUnboxingOverlay').then((m) => ({ default: m.GiftUnboxingOverlay }))
);
const ProfileModal = lazy(() =>
  import('./components/ProfileModal').then((m) => ({ default: m.ProfileModal }))
);
const PremiumModal = lazy(() =>
  import('./components/PremiumModal').then((m) => ({ default: m.PremiumModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const AdminPanelModal = lazy(() =>
  import('./components/AdminPanelModal').then((m) => ({ default: m.AdminPanelModal }))
);
const StarsStoreModal = lazy(() =>
  import('./components/StarsStoreModal').then((m) => ({ default: m.StarsStoreModal }))
);

function makeCachedTs(ms: number | null | undefined) {
  if (!ms) return null;
  const date = new Date(ms);
  return {
    toDate: () => date,
    toMillis: () => ms,
  } as unknown as UserProfile['lastSeen'];
}

function readBootProfile(uid: string): UserProfile | null {
  try {
    const raw = localStorage.getItem(`cg_boot_profile_${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile & { _lastSeenMs?: number | null };
    return {
      ...parsed,
      lastSeen: makeCachedTs(parsed._lastSeenMs),
      createdAt: null,
      updatedAt: null,
    };
  } catch {
    return null;
  }
}

function writeBootProfile(uid: string, profile: UserProfile): void {
  try {
    const payload = {
      ...profile,
      lastSeen: null,
      createdAt: null,
      updatedAt: null,
      _lastSeenMs: profile.lastSeen?.toMillis() ?? null,
    };
    localStorage.setItem(`cg_boot_profile_${uid}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota
  }
}

function readBootInbox(uid: string): UserChatInbox[] {
  try {
    const raw = localStorage.getItem(`cg_boot_inbox_${uid}`);
    if (!raw) return [];
    const arr = JSON.parse(raw) as Array<
      Omit<UserChatInbox, 'lastMessageAt' | 'updatedAt'> & { _lastMsgMs?: number | null }
    >;
    if (!Array.isArray(arr)) return [];
    return arr.map((item) => ({
      ...item,
      lastMessageAt: makeCachedTs(item._lastMsgMs) as UserChatInbox['lastMessageAt'],
      updatedAt: makeCachedTs(item._lastMsgMs) as UserChatInbox['updatedAt'],
    }));
  } catch {
    return [];
  }
}

function writeBootInbox(uid: string, list: UserChatInbox[]): void {
  try {
    const compact = list.slice(0, 30).map((c) => ({
      ...c,
      lastMessageAt: null,
      updatedAt: null,
      _lastMsgMs: c.lastMessageAt?.toMillis() ?? null,
    }));
    localStorage.setItem(`cg_boot_inbox_${uid}`, JSON.stringify(compact));
  } catch {
    // Ignore storage quota
  }
}

const MAX_BOOT_AVATAR_LEN = 12000;

function readBootPeers(uid: string): Record<string, UserProfile> {
  try {
    const raw = localStorage.getItem(`cg_boot_peers_${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<
      string,
      Partial<UserProfile> & { _lastSeenMs?: number | null }
    >;
    const out: Record<string, UserProfile> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (!v || !v.uid) continue;
      out[k] = {
        uid: v.uid,
        displayName: v.displayName || '',
        username: v.username || '',
        bio: v.bio || '',
        birthday: v.birthday || '',
        avatarUrl: typeof v.avatarUrl === 'string' ? v.avatarUrl : '',
        isVerified: Boolean(v.isVerified),
        isPremiumDemo: Boolean(v.isPremiumDemo),
        premiumEmoji: v.premiumEmoji || '⭐',
        accentColor: v.accentColor || 'blue',
        featuredGiftEmoji: v.featuredGiftEmoji,
        featuredGiftTitle: v.featuredGiftTitle,
        profileThemeBackdrop: v.profileThemeBackdrop,
        isBanned: Boolean(v.isBanned),
        isPublicDirectory: Boolean(v.isPublicDirectory),
        privacyLastSeen: v.privacyLastSeen,
        privacyPhoto: v.privacyPhoto,
        privacyForward: v.privacyForward,
        privacyBirthday: v.privacyBirthday,
        lastSeen: makeCachedTs(v._lastSeenMs),
        createdAt: null,
        updatedAt: null,
      };
    }
    return out;
  } catch {
    return {};
  }
}

function writeBootPeers(uid: string, map: Record<string, UserProfile>): void {
  try {
    const entries = Object.entries(map).slice(0, 60);
    const compact: Record<string, unknown> = {};
    for (const [k, p] of entries) {
      const keepAvatar = p.avatarUrl && p.avatarUrl.length <= MAX_BOOT_AVATAR_LEN;
      compact[k] = {
        uid: p.uid,
        displayName: p.displayName,
        username: p.username,
        avatarUrl: keepAvatar ? p.avatarUrl : undefined,
        isVerified: Boolean(p.isVerified),
        isPremiumDemo: Boolean(p.isPremiumDemo),
        premiumEmoji: p.premiumEmoji,
        accentColor: p.accentColor,
        featuredGiftEmoji: p.featuredGiftEmoji,
        featuredGiftTitle: p.featuredGiftTitle,
        isBanned: Boolean(p.isBanned),
        isPublicDirectory: Boolean(p.isPublicDirectory),
        privacyLastSeen: p.privacyLastSeen,
        privacyPhoto: p.privacyPhoto,
        _lastSeenMs: p.lastSeen?.toMillis() ?? null,
      };
    }
    localStorage.setItem(`cg_boot_peers_${uid}`, JSON.stringify(compact));
  } catch {
    // Ignore storage quota
  }
}

function readBootChats(uid: string): Record<string, Chat> {
  try {
    const raw = localStorage.getItem(`cg_boot_chats_${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<
      string,
      Partial<Chat> & { _lastMsgMs?: number | null }
    >;
    const out: Record<string, Chat> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (!v || !v.id) continue;
      out[k] = {
        id: v.id,
        type: v.type || 'group',
        title: v.title || '',
        description: v.description || '',
        avatarUrl: typeof v.avatarUrl === 'string' ? v.avatarUrl : '',
        ownerId: v.ownerId || '',
        isPublic: Boolean(v.isPublic),
        isEncrypted: Boolean(v.isEncrypted),
        isVerified: Boolean(v.isVerified),
        autoDeleteSeconds: v.autoDeleteSeconds,
        lastMessageText: v.lastMessageText || '',
        lastMessageSenderId: v.lastMessageSenderId || '',
        lastMessageAt: makeCachedTs(v._lastMsgMs) as Chat['lastMessageAt'],
        createdAt: null,
        updatedAt: null,
      };
    }
    return out;
  } catch {
    return {};
  }
}

function writeBootChats(uid: string, map: Record<string, Chat>): void {
  try {
    const entries = Object.entries(map).slice(0, 40);
    const compact: Record<string, unknown> = {};
    for (const [k, c] of entries) {
      const keepAvatar = c.avatarUrl && c.avatarUrl.length <= MAX_BOOT_AVATAR_LEN;
      compact[k] = {
        id: c.id,
        type: c.type,
        title: c.title,
        avatarUrl: keepAvatar ? c.avatarUrl : undefined,
        ownerId: c.ownerId,
        isPublic: Boolean(c.isPublic),
        isEncrypted: Boolean(c.isEncrypted),
        isVerified: Boolean(c.isVerified),
        autoDeleteSeconds: c.autoDeleteSeconds,
        lastMessageText: (c.lastMessageText || '').slice(0, 140),
        lastMessageSenderId: c.lastMessageSenderId || '',
        _lastMsgMs: c.lastMessageAt?.toMillis() ?? null,
      };
    }
    localStorage.setItem(`cg_boot_chats_${uid}`, JSON.stringify(compact));
  } catch {
    // Ignore storage quota
  }
}

function MessengerApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [profileChecked, setProfileChecked] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [inboxChats, setInboxChats] = useState<UserChatInbox[]>([]);
  const [peerProfiles, setPeerProfiles] = useState<Record<string, UserProfile>>({});
  const [chatProfiles, setChatProfiles] = useState<Record<string, Chat>>({});
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeChat, setActiveChat] = useState<Chat | null>(null);
  const [announcements, setAnnouncements] = useState<GlobalAnnouncement[]>([]);
  const hasAutoSelectedRef = useRef(false);
  const prevUnreadMapRef = useRef<Record<string, number>>({});
  const activeChatIdRef = useRef<string | null>(null);
  const appSettingsRef = useRef<AppSettings>(DEFAULT_APP_SETTINGS);
  const attemptedPeerFetchRef = useRef<Set<string>>(new Set());
  const attemptedChatFetchRef = useRef<Set<string>>(new Set());
  const freshPeerUidsRef = useRef<Set<string>>(new Set());
  const freshChatIdsRef = useRef<Set<string>>(new Set());

  // Language & Needs Post-Signup Language Prompt
  const initialLang = useOptionalInitialLanguage();
  const [guestLang, setGuestLang] = useState<AppLanguage>(initialLang);
  const [needsLangSetup, setNeedsLangSetup] = useState(false);

  // App Settings & Scheduled Queue
  const [appSettings, setAppSettings] = useState<AppSettings>(() => ({
    ...DEFAULT_APP_SETTINGS,
    language: initialLang,
  }));
  const [scheduledMessages, setScheduledMessages] = useState<ScheduledMessageItem[]>([]);

  // Theme & Accent
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tg_theme') === 'dark';
    } catch {
      return false;
    }
  });

  // Passcode Lock
  const [passcodeHash, setPasscodeHash] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState(false);

  // Modals
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [inspectedUser, setInspectedUser] = useState<UserProfile | null>(null);
  const [premiumModalOpen, setPremiumModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsInitialSection, setSettingsInitialSection] = useState<
    'menu' | 'privacy' | 'chat' | 'folders' | 'notifications' | 'storage' | 'language'
  >('menu');
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [starsModalState, setStarsModalState] = useState<{
    open: boolean;
    recipient?: UserProfile | null;
    chatId?: string;
    chatType?: ChatType;
    tab?: StarsStoreTab;
  }>({ open: false });
  const [unboxingPayload, setUnboxingPayload] = useState<GiftUnboxingPayload | null>(null);
  const [pendingInvite, setPendingInvite] = useState<InviteLink | null>(null);
  const [pendingInviteError, setPendingInviteError] = useState(false);
  const [joiningPendingInvite, setJoiningPendingInvite] = useState(false);

  const handleProfileUpdated = (partial: Partial<UserProfile>) => {
    setCurrentUser((prev) => (prev ? { ...prev, ...partial } : prev));
  };

  // Apply Dark Mode class & sync Android/iOS status bar theme-color
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      try {
        localStorage.setItem('tg_theme', 'dark');
      } catch {
        // Ignore storage quota/privacy errors
      }
    } else {
      root.classList.remove('dark');
      try {
        localStorage.setItem('tg_theme', 'light');
      } catch {
        // Ignore storage quota/privacy errors
      }
    }
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      const inMainMessenger = Boolean(currentUser && !needsLangSetup && !(isLocked && passcodeHash));
      const color = isDark
        ? inMainMessenger
          ? '#17212B'
          : '#0E1621'
        : inMainMessenger
        ? '#FFFFFF'
        : '#F4F8FD';
      themeMeta.setAttribute('content', color);
    }
  }, [isDark, currentUser, needsLangSetup, isLocked, passcodeHash]);

  // Apply Custom Accent Color (or Premium preset fallback)
  useEffect(() => {
    const fallbackPreset = currentUser?.isPremiumDemo ? currentUser.accentColor : 'blue';
    applyCustomAccentTheme(appSettings.customAccentHex, fallbackPreset);
  }, [appSettings.customAccentHex, currentUser?.isPremiumDemo, currentUser?.accentColor]);

  // Apply Auto Dark/Light Theme Schedule when enabled
  useEffect(() => {
    if (!appSettings.autoThemeEnabled) return;
    const syncSchedule = () => {
      const shouldBeDark = isScheduledDarkHour(
        new Date().getHours(),
        appSettings.autoThemeDarkStart ?? 20,
        appSettings.autoThemeDarkEnd ?? 6
      );
      setIsDark(shouldBeDark);
    };
    syncSchedule();
    const timer = window.setInterval(syncSchedule, 30_000);
    return () => window.clearInterval(timer);
  }, [appSettings.autoThemeEnabled, appSettings.autoThemeDarkStart, appSettings.autoThemeDarkEnd]);

  // Secret Admin Keyboard Shortcut (Ctrl+Shift+A or Cmd+Shift+A)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        if (currentUser) {
          setAdminModalOpen(true);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentUser]);

  // Auth State Subscription
  useEffect(() => {
    let lastActiveUid: string | undefined;
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        clearAllClientSessionCaches(lastActiveUid);
        lastActiveUid = undefined;
        void import('./components/AuthScreen');
        hasAutoSelectedRef.current = false;
        prevUnreadMapRef.current = {};
        attemptedPeerFetchRef.current.clear();
        attemptedChatFetchRef.current.clear();
        freshPeerUidsRef.current.clear();
        freshChatIdsRef.current.clear();
        setCurrentUser(null);
        setProfileChecked(false);
        setIsAdmin(false);
        setInboxChats([]);
        setPeerProfiles({});
        setChatProfiles({});
        setInspectedUser(null);
        setActiveChatId(null);
        setActiveChat(null);
        setIsLocked(false);
        setNeedsLangSetup(false);
        setAppSettings(DEFAULT_APP_SETTINGS);
        setScheduledMessages([]);
      } else {
        lastActiveUid = user.uid;
        purgeLegacyStoredChatKeys();
        void import('./components/ChatListSidebar');
        void import('./components/ChatWindow');
        const savedHash = localStorage.getItem(`tg_passcode_${user.uid}`);
        setPasscodeHash(savedHash);
        setIsLocked(Boolean(savedHash));
        if (savedHash) {
          clearAllInMemoryChatKeys();
        }
        setNeedsLangSetup(localStorage.getItem(`cg_needs_lang_${user.uid}`) === '1');
        const loadedSettings = loadAppSettings(user.uid);
        appSettingsRef.current = loadedSettings;
        setAppSettings(loadedSettings);
        setScheduledMessages(loadScheduledMessages(user.uid));
        const cachedProfile = readBootProfile(user.uid);
        if (cachedProfile) {
          setCurrentUser(cachedProfile);
          setProfileChecked(true);
        }
        const cachedPeers = readBootPeers(user.uid);
        if (Object.keys(cachedPeers).length > 0) {
          setPeerProfiles(cachedPeers);
        }
        const cachedChats = readBootChats(user.uid);
        if (Object.keys(cachedChats).length > 0) {
          setChatProfiles(cachedChats);
        }
        const cachedInbox = readBootInbox(user.uid);
        if (cachedInbox.length > 0) {
          setInboxChats(cachedInbox);
          if (!hasAutoSelectedRef.current && window.innerWidth >= 768) {
            hasAutoSelectedRef.current = true;
            const savedId = getSavedChatId(user.uid);
            const defaultChatId = cachedInbox.some((c) => c.chatId === savedId)
              ? savedId
              : cachedInbox[0].chatId;
            setActiveChatId((prev) => prev ?? defaultChatId);
          }
        }
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  useEffect(() => {
    appSettingsRef.current = appSettings;
  }, [appSettings]);

  // Persist compact boot cache of peer & group/channel profiles (debounced) so blue ticks render instantaneously on reload
  useEffect(() => {
    if (!firebaseUser?.uid) return;
    if (Object.keys(peerProfiles).length === 0) return;
    const uid = firebaseUser.uid;
    const tId = window.setTimeout(() => writeBootPeers(uid, peerProfiles), 350);
    return () => window.clearTimeout(tId);
  }, [firebaseUser?.uid, peerProfiles]);

  useEffect(() => {
    if (!firebaseUser?.uid) return;
    if (Object.keys(chatProfiles).length === 0) return;
    const uid = firebaseUser.uid;
    const tId = window.setTimeout(() => writeBootChats(uid, chatProfiles), 350);
    return () => window.clearTimeout(tId);
  }, [firebaseUser?.uid, chatProfiles]);

  const handlePeersLoaded = React.useCallback((profiles: UserProfile[]) => {
    if (profiles.length === 0) return;
    profiles.forEach((p) => {
      freshPeerUidsRef.current.add(p.uid);
      primeUserProfileCache(p);
    });
    setPeerProfiles((prev) => {
      const next = { ...prev };
      for (const p of profiles) {
        next[p.uid] = p;
      }
      return next;
    });
  }, []);

  const handleUserVerifiedChanged = React.useCallback((uid: string, isVerified: boolean) => {
    freshPeerUidsRef.current.add(uid);
    setPeerProfiles((prev) => {
      const cur = prev[uid];
      if (!cur) return prev;
      const updated = { ...cur, isVerified };
      primeUserProfileCache(updated);
      return { ...prev, [uid]: updated };
    });
    setInspectedUser((prev) => (prev && prev.uid === uid ? { ...prev, isVerified } : prev));
    setCurrentUser((prev) => {
      if (!prev || prev.uid !== uid) return prev;
      const updated = { ...prev, isVerified };
      writeBootProfile(uid, updated);
      primeUserProfileCache(updated);
      return updated;
    });
  }, []);

  const handleChatVerifiedChanged = React.useCallback((chatId: string, isVerified: boolean) => {
    freshChatIdsRef.current.add(chatId);
    setChatProfiles((prev) => {
      const cur = prev[chatId];
      if (!cur) return prev;
      const updated = { ...cur, isVerified };
      primeChatProfileCache(updated);
      return { ...prev, [chatId]: updated };
    });
    setActiveChat((prev) => (prev && prev.id === chatId ? { ...prev, isVerified } : prev));
  }, []);

  const handleUpdateSettings = (next: AppSettings) => {
    setAppSettings(next);
    if (next.language) {
      setGuestLang(next.language);
      writeStoredLanguage(next.language);
    }
    if (firebaseUser) {
      saveAppSettings(firebaseUser.uid, next);
    }
  };

  const handleManualToggleTheme = () => {
    setIsDark((d) => !d);
    if (appSettingsRef.current.autoThemeEnabled) {
      handleUpdateSettings({ ...appSettingsRef.current, autoThemeEnabled: false });
    }
  };

  const handleChangeLanguage = (nextLang: AppLanguage) => {
    setGuestLang(nextLang);
    writeStoredLanguage(nextLang);
    if (firebaseUser) {
      const updated = { ...appSettingsRef.current, language: nextLang };
      appSettingsRef.current = updated;
      setAppSettings(updated);
      saveAppSettings(firebaseUser.uid, updated);
    } else {
      setAppSettings((prev) => ({ ...prev, language: nextLang }));
    }
  };

  const handleToggleBlockUser = (targetUid: string) => {
    const exists = appSettings.blockedUids.includes(targetUid);
    const nextBlocked = exists
      ? appSettings.blockedUids.filter((u) => u !== targetUid)
      : [...appSettings.blockedUids, targetUid];
    handleUpdateSettings({ ...appSettings, blockedUids: nextBlocked });
  };

  // Prewarm animated emoji player & stickers right after initial shell renders
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const tId = window.setTimeout(() => {
      preloadStickerPacksAndPremium();
    }, 150);
    return () => window.clearTimeout(tId);
  }, [authReady, firebaseUser?.uid]);

  // Auto-Lock Timer on Inactivity
  useEffect(() => {
    if (!passcodeHash || isLocked || appSettings.autoLockMinutes <= 0) return;
    let timerId: number;
    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        clearAllInMemoryChatKeys();
        setIsLocked(true);
      }, appSettings.autoLockMinutes * 60_000);
    };
    const events = ['mousemove', 'keydown', 'touchstart', 'click'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();
    return () => {
      window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [passcodeHash, isLocked, appSettings.autoLockMinutes]);

  // Last Seen Heartbeat (every 60s when visible)
  useEffect(() => {
    if (!currentUser) return;
    const initialBeat = window.setTimeout(() => {
      updateLastSeenHeartbeat(currentUser.uid);
    }, 1200);
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        updateLastSeenHeartbeat(currentUser.uid);
      }
    }, 60_000);
    return () => {
      window.clearTimeout(initialBeat);
      window.clearInterval(id);
    };
  }, [currentUser?.uid]);

  // Scheduled Messages Background Dispatcher
  const dispatchingScheduledIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!currentUser || scheduledMessages.length === 0) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      const due = scheduledMessages.filter(
        (s) => s.sendAt <= now && !dispatchingScheduledIdsRef.current.has(s.id)
      );
      if (due.length === 0) return;
      due.forEach((item) => {
        dispatchingScheduledIdsRef.current.add(item.id);
        sendChatMessage({
          chatId: item.chatId,
          chatType: item.chatType,
          sender: currentUser,
          peerUid:
            item.chatType === 'direct'
              ? resolveDirectPeerUid(item.chatId, currentUser.uid, item.peerUid)
              : item.peerUid,
          text: item.text,
          attachmentType: 'none',
          attachmentName: '',
          attachmentMime: '',
          attachmentSize: 0,
          attachmentData: '',
          isSilent: item.isSilent,
          isEncryptedPayload: false,
          autoDeleteSeconds: chatProfiles[item.chatId]?.autoDeleteSeconds,
        })
          .then(() => {
            setScheduledMessages((prev) => {
              const next = prev.filter((s) => s.id !== item.id);
              saveScheduledMessages(currentUser.uid, next);
              return next;
            });
          })
          .catch(() => {
            // Keep failed scheduled message queued for retry on next tick
          })
          .finally(() => {
            dispatchingScheduledIdsRef.current.delete(item.id);
          });
      });
    }, 3000);
    return () => window.clearInterval(id);
  }, [currentUser, scheduledMessages, chatProfiles]);

  // Handle ?join=<code> Invite Link Deep-Link
  useEffect(() => {
    if (!currentUser || needsLangSetup || (isLocked && passcodeHash)) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('join');
    if (!code) return;

    window.history.replaceState({}, '', window.location.pathname + window.location.hash);
    getInviteByCode(code)
      .then((invite) => {
        if (invite) {
          setPendingInvite(invite);
          setPendingInviteError(false);
        } else {
          setPendingInvite(null);
          setPendingInviteError(true);
        }
      })
      .catch(() => {
        setPendingInvite(null);
        setPendingInviteError(true);
      });
  }, [currentUser?.uid, needsLangSetup, isLocked, passcodeHash]);

  // User Profile Subscription
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const path = `users/${uid}`;

    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const prof = snap.data() as UserProfile;
          setCurrentUser(prof);
          writeBootProfile(uid, prof);
        } else {
          setCurrentUser(null);
        }
        setProfileChecked(true);
      },
      (err) => {
        console.error('User profile listener error:', path, err);
        setProfileChecked(true);
      }
    );

    checkIsAdminUser(uid, firebaseUser.email)
      .then(setIsAdmin)
      .catch(() => setIsAdmin(false));
    // Ensure legacy users have a privacy-enforced publicProfiles projection
    void syncPublicProfile(uid);
    return unsub;
  }, [authReady, firebaseUser?.uid, firebaseUser?.email]);

  // Inbox Chats Subscription + Background Official Channel & Announcements (runs in parallel with profile fetch)
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const isBootstrappedAdmin = firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL;

    const bgTimer = window.setTimeout(() => {
      void ensureOfficialChannelJoined(uid, isBootstrappedAdmin);
      void loadLatestAnnouncements().then(setAnnouncements).catch(() => {});
    }, 350);

    const path = `users/${uid}/chats`;
    const q = query(
      collection(db, 'users', uid, 'chats'),
      orderBy('lastMessageAt', 'desc'),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as UserChatInbox);
        writeBootInbox(uid, list);

        // Play notification chime / browser alert if a non-muted chat receives a new unread message
        const prevMap = prevUnreadMapRef.current;
        const hadPrev = Object.keys(prevMap).length > 0;
        const curSettings = appSettingsRef.current;
        const curActiveId = activeChatIdRef.current;
        if (hadPrev) {
          for (const chat of list) {
            const prevCount = prevMap[chat.chatId] || 0;
            if (
              chat.unreadCount > prevCount &&
              !chat.isMuted &&
              !chat.isArchived &&
              chat.chatId !== curActiveId
            ) {
              if (curSettings.inAppSounds) {
                playTelegramSound('receive');
              }
              if (curSettings.browserNotifications) {
                showBrowserNotification(
                  chat.title,
                  chat.lastMessageText,
                  curSettings.showNotificationPreview,
                  curSettings.language || 'fa'
                );
              }
              break;
            }
          }
        }
        const nextMap: Record<string, number> = {};
        list.forEach((c) => {
          nextMap[c.chatId] = c.unreadCount;
        });
        prevUnreadMapRef.current = nextMap;

        setInboxChats(list);
        if (!hasAutoSelectedRef.current && window.innerWidth >= 768 && list.length > 0) {
          hasAutoSelectedRef.current = true;
          const savedId = getSavedChatId(uid);
          const defaultChatId = list.some((c) => c.chatId === savedId)
            ? savedId
            : list[0].chatId;
          setActiveChatId((prev) => prev ?? defaultChatId);
        }
      },
      (err) => {
        console.error('Inbox listener error:', path, err);
      }
    );
    return () => {
      window.clearTimeout(bgTimer);
      unsub();
    };
  }, [authReady, firebaseUser?.uid, firebaseUser?.email]);

  // Live Real-time Subscriptions for Active Peer, Inspected User & Top Recent Group/Channel Chats
  const activeInboxForSync = inboxChats.find((c) => c.chatId === activeChatId) || null;
  const activeDirectPeerUid = resolveDirectPeerUid(
    activeChatId,
    currentUser?.uid || firebaseUser?.uid || '',
    activeInboxForSync?.peerUid
  );
  const livePeerUidList = React.useMemo(() => {
    const ordered: string[] = [];
    const myUid = currentUser?.uid || firebaseUser?.uid || '';
    const pushUnique = (u?: string | null) => {
      if (u && u !== myUid && !ordered.includes(u)) {
        ordered.push(u);
      }
    };
    pushUnique(activeDirectPeerUid);
    pushUnique(inspectedUser?.uid);
    return ordered.sort();
  }, [activeDirectPeerUid, inspectedUser?.uid, currentUser?.uid, firebaseUser?.uid]);
  const livePeerKey = livePeerUidList.join('|');

  const liveGroupChatIds = React.useMemo(() => {
    const ids: string[] = [];
    for (const c of inboxChats) {
      if ((c.type === 'group' || c.type === 'channel') && !ids.includes(c.chatId)) {
        ids.push(c.chatId);
        if (ids.length >= 8) break;
      }
    }
    if (
      activeChatId &&
      activeInboxForSync &&
      (activeInboxForSync.type === 'group' || activeInboxForSync.type === 'channel') &&
      !ids.includes(activeChatId)
    ) {
      ids.push(activeChatId);
    }
    return ids.sort();
  }, [inboxChats, activeChatId, activeInboxForSync]);
  const liveGroupKey = liveGroupChatIds.join('|');

  useEffect(() => {
    if (!authReady || !firebaseUser || !livePeerKey) return;
    const uids = livePeerKey.split('|').filter(Boolean);
    const unsubs = uids.map((pUid) =>
      onSnapshot(
        doc(db, 'users', pUid),
        (snap) => {
          if (!snap.exists()) return;
          const prof = snap.data() as UserProfile;
          freshPeerUidsRef.current.add(pUid);
          primeUserProfileCache(prof);
          setPeerProfiles((prev) => ({ ...prev, [pUid]: prof }));
          setInspectedUser((prev) => (prev && prev.uid === pUid ? prof : prev));
        },
        () => {
          // Ignore transient single-peer listener error
        }
      )
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser?.uid, livePeerKey]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !liveGroupKey) return;
    const cids = liveGroupKey.split('|').filter(Boolean);
    const unsubs = cids.map((cid) =>
      onSnapshot(
        doc(db, 'chats', cid),
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data() as Chat;
          freshChatIdsRef.current.add(cid);
          primeChatProfileCache(data);
          setChatProfiles((prev) => ({ ...prev, [cid]: data }));
        },
        () => {
          // Ignore transient chat metadata listener error
        }
      )
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser?.uid, liveGroupKey]);

  // One-shot batched fetch to populate/refresh sidebar peers & groups (including boot-cached entries)
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const myUid = currentUser?.uid || firebaseUser.uid;
    const missingPeerUids = inboxChats
      .map((c) =>
        c.type === 'direct' ? resolveDirectPeerUid(c.chatId, myUid, c.peerUid) : c.peerUid
      )
      .filter(
        (pUid): pUid is string =>
          Boolean(pUid) &&
          !freshPeerUidsRef.current.has(pUid!) &&
          !livePeerUidList.includes(pUid!) &&
          !attemptedPeerFetchRef.current.has(pUid!)
      );

    const missingChatIds = inboxChats
      .filter(
        (c) =>
          (c.type === 'group' || c.type === 'channel') &&
          !freshChatIdsRef.current.has(c.chatId) &&
          !liveGroupChatIds.includes(c.chatId) &&
          !attemptedChatFetchRef.current.has(c.chatId)
      )
      .map((c) => c.chatId);

    if (missingPeerUids.length === 0 && missingChatIds.length === 0) return;

    const uniqueMissingPeers = Array.from(new Set(missingPeerUids)).slice(0, 30);
    const uniqueMissingChats = Array.from(new Set(missingChatIds)).slice(0, 25);
    const uncachedPeers = uniqueMissingPeers.filter((u) => !peerProfiles[u]);
    const staleCachedPeers = uniqueMissingPeers.filter((u) => Boolean(peerProfiles[u]));
    const uncachedChats = uniqueMissingChats.filter((cid) => !chatProfiles[cid]);
    const staleCachedChats = uniqueMissingChats.filter((cid) => Boolean(chatProfiles[cid]));

    const batchOwnerUid = myUid;
    const runPeerBatch = (ids: string[]) => {
      if (ids.length === 0) return;
      ids.forEach((u) => attemptedPeerFetchRef.current.add(u));
      void Promise.all(ids.map((pUid) => getUserProfile(pUid).catch(() => null))).then(
        (results) => {
          if (auth.currentUser?.uid !== batchOwnerUid) return;
          const fetched: Record<string, UserProfile> = {};
          ids.forEach((pUid, idx) => {
            const prof = results[idx];
            if (prof) {
              freshPeerUidsRef.current.add(pUid);
              fetched[prof.uid] = prof;
            } else {
              attemptedPeerFetchRef.current.delete(pUid);
            }
          });
          if (Object.keys(fetched).length > 0) {
            setPeerProfiles((prev) => ({ ...prev, ...fetched }));
          }
        }
      );
    };
    const runChatBatch = (ids: string[]) => {
      if (ids.length === 0) return;
      ids.forEach((cid) => attemptedChatFetchRef.current.add(cid));
      void Promise.all(ids.map((cid) => getChatProfile(cid).catch(() => null))).then(
        (results) => {
          if (auth.currentUser?.uid !== batchOwnerUid) return;
          const fetchedChats: Record<string, Chat> = {};
          ids.forEach((cid, idx) => {
            const ch = results[idx];
            if (ch) {
              freshChatIdsRef.current.add(cid);
              fetchedChats[ch.id] = ch;
            } else {
              attemptedChatFetchRef.current.delete(cid);
            }
          });
          if (Object.keys(fetchedChats).length > 0) {
            setChatProfiles((prev) => ({ ...prev, ...fetchedChats }));
          }
        }
      );
    };

    // Fetch truly uncached profiles immediately; defer background refresh of boot-cached ones so emojis & UI load first
    runPeerBatch(uncachedPeers);
    runChatBatch(uncachedChats);

    if (staleCachedPeers.length > 0 || staleCachedChats.length > 0) {
      const refreshTimer = window.setTimeout(() => {
        if (auth.currentUser?.uid !== batchOwnerUid) return;
        runPeerBatch(staleCachedPeers);
        runChatBatch(staleCachedChats);
      }, 1200);
      return () => window.clearTimeout(refreshTimer);
    }
  }, [authReady, inboxChats, livePeerUidList, liveGroupChatIds, currentUser?.uid, firebaseUser?.uid]);

  // Active Chat Document Subscription (clear stale chat immediately on switch)
  useEffect(() => {
    if (!activeChatId || !firebaseUser) {
      setActiveChat(null);
      return;
    }
    setActiveChat((prev) => (prev && prev.id === activeChatId ? prev : null));
    const path = `chats/${activeChatId}`;
    const unsub = onSnapshot(
      doc(db, 'chats', activeChatId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Chat;
          setActiveChat(data);
          if (data.type === 'group' || data.type === 'channel') {
            freshChatIdsRef.current.add(data.id);
            primeChatProfileCache(data);
            setChatProfiles((prev) => ({ ...prev, [data.id]: data }));
          }
        } else {
          setActiveChat(null);
        }
      },
      (err) => {
        console.error('Active chat listener error:', path, err);
        setActiveChat(null);
      }
    );
    return unsub;
  }, [activeChatId, firebaseUser?.uid]);

  const effectiveLanguage: AppLanguage = firebaseUser
    ? appSettings.language || guestLang
    : guestLang;

  let content: React.ReactNode;

  if (!authReady || (firebaseUser && !profileChecked)) {
    content = <LoadingScreen />;
  } else if (!firebaseUser || !currentUser) {
    content = (
      <AuthScreen
        firebaseUser={firebaseUser}
        needsOnboarding={Boolean(firebaseUser && !currentUser)}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        onProfileCreated={() => {
          if (firebaseUser) {
            setNeedsLangSetup(true);
            setActiveChatId(getSavedChatId(firebaseUser.uid));
          }
        }}
      />
    );
  } else if (isLocked && passcodeHash) {
    content = (
      <PasscodeLockOverlay
        uid={currentUser.uid}
        storedHash={passcodeHash}
        onUnlock={() => setIsLocked(false)}
      />
    );
  } else if (needsLangSetup) {
    content = (
      <LanguageSetupScreen
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        onConfirm={(selectedLang) => {
          try {
            localStorage.removeItem(`cg_needs_lang_${currentUser.uid}`);
          } catch {
            // Ignore
          }
          handleChangeLanguage(selectedLang);
          setNeedsLangSetup(false);
        }}
      />
    );
  } else {
    const activeInbox = inboxChats.find((c) => c.chatId === activeChatId) || null;
    const resolvedActivePeerUid = resolveDirectPeerUid(
      activeChatId,
      currentUser.uid,
      activeInbox?.peerUid
    );
    const activePeer =
      resolvedActivePeerUid ? peerProfiles[resolvedActivePeerUid] || null : null;

    content = (
      <div className="fixed inset-0 h-full w-full overflow-hidden flex flex-col bg-white dark:bg-[#17212B]">
      <GlobalAudioPlayerBar onJumpToChat={(cid) => setActiveChatId(cid)} />
      <div className="flex-1 min-h-0 w-full flex overflow-hidden">
      {/* Sidebar: Visible on desktop always, or on mobile when no chat is open */}
      <div
        className={`${
          activeChatId ? 'hidden md:flex' : 'flex'
        } w-full md:w-auto h-full min-h-0 overflow-hidden`}
      >
        <ChatListSidebar
          currentUser={currentUser}
          isAdmin={isAdmin}
          inboxChats={inboxChats}
          peerProfiles={peerProfiles}
          chatProfiles={chatProfiles}
          activeChatId={activeChatId}
          isDark={isDark}
          settings={appSettings}
          onSelectChat={(id) => setActiveChatId(id)}
          onChatDeleted={(deletedId) => {
            if (activeChatId === deletedId) setActiveChatId(null);
          }}
          onToggleTheme={handleManualToggleTheme}
          onOpenProfile={() => {
            setInspectedUser(null);
            setProfileModalOpen(true);
          }}
          onOpenPremium={() => setPremiumModalOpen(true)}
          onOpenStars={() =>
            setStarsModalState({ open: true, tab: 'market', recipient: null })
          }
          onOpenSettings={(sec = 'menu') => {
            setSettingsInitialSection(sec);
            setSettingsModalOpen(true);
          }}
          onTriggerSecretAdmin={() => setAdminModalOpen(true)}
        />
      </div>

      {/* Chat Viewport: Visible on desktop always, or on mobile when a chat is active */}
      <div
        className={`${
          activeChatId ? 'flex' : 'hidden md:flex'
        } flex-1 h-full min-h-0 min-w-0 overflow-hidden`}
      >
        <ChatWindow
          currentUser={currentUser}
          isAdmin={isAdmin}
          chat={
            activeChat && activeChat.id === activeChatId
              ? activeChat
              : activeChatId
              ? chatProfiles[activeChatId] || null
              : null
          }
          inboxEntry={activeInbox}
          inboxChats={inboxChats}
          peerProfiles={peerProfiles}
          peerProfile={activePeer}
          onPeersLoaded={handlePeersLoaded}
          onChatVerifiedChanged={handleChatVerifiedChanged}
          announcements={announcements}
          settings={appSettings}
          scheduledMessages={scheduledMessages}
          onScheduleMessage={(item) => {
            const next = [...scheduledMessages, item];
            setScheduledMessages(next);
            saveScheduledMessages(currentUser.uid, next);
          }}
          onCancelScheduledMessage={(id) => {
            const next = scheduledMessages.filter((s) => s.id !== id);
            setScheduledMessages(next);
            saveScheduledMessages(currentUser.uid, next);
          }}
          onToggleBlockUser={handleToggleBlockUser}
          onSetChatWallpaper={(targetChatId, wp) => {
            const nextMap: Record<string, WallpaperId> = {
              ...(appSettings.chatWallpapers || {}),
            };
            if (wp) {
              nextMap[targetChatId] = wp;
            } else {
              delete nextMap[targetChatId];
            }
            handleUpdateSettings({ ...appSettings, chatWallpapers: nextMap });
          }}
          onBackMobile={() => setActiveChatId(null)}
          onSelectChat={(cid) => setActiveChatId(cid)}
          onChatDeleted={(deletedId) => {
            if (activeChatId === deletedId) setActiveChatId(null);
          }}
          onInspectProfile={(user) => {
            setInspectedUser(user);
            setProfileModalOpen(true);
          }}
          onProfileUpdated={handleProfileUpdated}
          onOpenStarsStore={(opts) =>
            setStarsModalState({
              open: true,
              recipient: opts?.recipient ?? null,
              chatId: opts?.chatId,
              chatType: opts?.chatType,
              tab: opts?.tab ?? 'market',
            })
          }
          onUnboxGift={setUnboxingPayload}
        />
      </div>

      {/* Modals */}
      <Suspense fallback={null}>
        {profileModalOpen && (
          <ProfileModal
            open={profileModalOpen}
            currentUser={currentUser}
            targetUser={inspectedUser}
            isBlocked={Boolean(
              inspectedUser && appSettings.blockedUids.includes(inspectedUser.uid)
            )}
            onToggleBlock={handleToggleBlockUser}
            onProfileUpdated={handleProfileUpdated}
            onClose={() => {
              setProfileModalOpen(false);
              setInspectedUser(null);
            }}
            onStartChatWithUser={async (user) => {
              const cid = await startDirectChat(currentUser, user);
              setActiveChatId(cid);
            }}
            onOpenStarsStore={(opts) =>
              setStarsModalState({
                open: true,
                recipient: opts?.recipient ?? null,
                tab: opts?.tab ?? 'market',
              })
            }
            onUnboxGift={setUnboxingPayload}
          />
        )}

        {premiumModalOpen && (
          <PremiumModal
            open={premiumModalOpen}
            currentUser={currentUser}
            isAdmin={isAdmin}
            onClose={() => setPremiumModalOpen(false)}
          />
        )}

        {settingsModalOpen && (
          <SettingsModal
            open={settingsModalOpen}
            initialSection={settingsInitialSection}
            currentUser={currentUser}
            settings={appSettings}
            isDark={isDark}
            hasPasscode={Boolean(passcodeHash)}
            inboxChats={inboxChats}
            peerProfiles={peerProfiles}
            onUpdateSettings={handleUpdateSettings}
            onToggleTheme={handleManualToggleTheme}
            onPasscodeChanged={(h) => setPasscodeHash(h)}
            onLockNow={() => {
              clearAllInMemoryChatKeys();
              setIsLocked(true);
            }}
            onOpenProfile={() => {
              setInspectedUser(null);
              setProfileModalOpen(true);
            }}
            onOpenPremium={() => setPremiumModalOpen(true)}
            onClose={() => setSettingsModalOpen(false)}
          />
        )}

        {adminModalOpen && (
          <AdminPanelModal
            open={adminModalOpen}
            isAdmin={isAdmin}
            currentUser={currentUser}
            onClose={() => setAdminModalOpen(false)}
            onAnnouncementsUpdated={setAnnouncements}
            onUserVerifiedChanged={handleUserVerifiedChanged}
            onChatVerifiedChanged={handleChatVerifiedChanged}
          />
        )}

        {starsModalState.open && (
          <StarsStoreModal
            open={starsModalState.open}
            currentUser={currentUser}
            isAdmin={isAdmin}
            initialRecipient={starsModalState.recipient ?? null}
            initialChatContext={
              starsModalState.chatId && starsModalState.chatType
                ? { chatId: starsModalState.chatId, chatType: starsModalState.chatType }
                : null
            }
            initialTab={starsModalState.tab ?? 'market'}
            knownPeers={Object.values(peerProfiles)}
            onUnboxGift={setUnboxingPayload}
            onProfileUpdated={handleProfileUpdated}
            onClose={() => setStarsModalState({ open: false })}
          />
        )}
        {unboxingPayload && (
          <GiftUnboxingOverlay
            payload={unboxingPayload}
            currentUser={currentUser}
            onClose={() => setUnboxingPayload(null)}
            onProfileUpdated={handleProfileUpdated}
          />
        )}
      </Suspense>

      {(pendingInvite || pendingInviteError) && (
        <InviteDeepLinkModal
          invite={pendingInvite}
          isInvalid={pendingInviteError}
          joining={joiningPendingInvite}
          onClose={() => {
            setPendingInvite(null);
            setPendingInviteError(false);
          }}
          onJoin={async () => {
            if (!pendingInvite || joiningPendingInvite) return;
            setJoiningPendingInvite(true);
            try {
              const joinedId = await joinChatByInviteCode(currentUser.uid, pendingInvite);
              setActiveChatId(joinedId);
              setPendingInvite(null);
            } finally {
              setJoiningPendingInvite(false);
            }
          }}
        />
      )}
      </div>
      </div>
    );
  }

  return (
    <LanguageProvider lang={effectiveLanguage} onChangeLanguage={handleChangeLanguage}>
      <AudioPlayerProvider>
        <OfflineIndicator />
        <Suspense fallback={<LoadingScreen />}>{content}</Suspense>
      </AudioPlayerProvider>
    </LanguageProvider>
  );
}

function InviteDeepLinkModal({
  invite,
  isInvalid,
  joining,
  onClose,
  onJoin,
}: {
  invite: InviteLink | null;
  isInvalid: boolean;
  joining: boolean;
  onClose: () => void;
  onJoin: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div onClick={onClose} className="fixed inset-0 bg-black/50 backdrop-blur-xs" />
      <div className="relative w-full max-w-sm bg-white dark:bg-[#17212B] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xl z-10 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-[var(--tg-accent-soft)] text-[var(--tg-accent)] flex items-center justify-center">
              <Link2 className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {t.invitePreviewTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isInvalid || !invite ? (
          <>
            <p className="text-xs text-rose-500">{t.inviteInvalidOrRevoked}</p>
            <button
              type="button"
              onClick={onClose}
              className="w-full h-10 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {t.close}
            </button>
          </>
        ) : (
          <>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#202B36] border border-slate-200 dark:border-slate-800">
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                {invite.title}
              </div>
              <div className="text-xs text-slate-500 dark:text-[#7F91A4] mt-0.5">
                {invite.chatType === 'channel' ? t.channel : t.group}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={joining}
                onClick={onClose}
                className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={joining}
                onClick={onJoin}
                className="flex-1 h-10 rounded-xl bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {joining ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                <span>{joining ? t.joiningViaInvite : t.joinBtn}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MessengerApp />
    </ErrorBoundary>
  );
}

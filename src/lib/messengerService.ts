import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { signOut } from 'firebase/auth';
import { clearAllInMemoryChatKeys, purgeLegacyStoredChatKeys } from './crypto';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  commitBatchWithRetry,
  db,
  execWithServerAck,
  handleFirestoreError,
  isTransientFirestoreError,
  readDocServerFirst,
  writeWithOfflineAck,
} from './firebase';
import {
  AccentColor,
  AttachmentType,
  ChannelAnalyticsSummary,
  ChannelBoost,
  ChannelComment,
  Chat,
  ChatMember,
  ChatMessage,
  ChatTopic,
  ChatType,
  DiceDuel,
  DiceEmoji,
  GiveawayItem,
  GlobalAnnouncement,
  InviteLink,
  MessageEffectId,
  NftAuction,
  NftGiftCatalogItem,
  OperationType,
  OwnedNftGift,
  PrivacyOption,
  ProfileMusicTrack,
  PublicProfile,
  StarTransaction,
  Story,
  StoryView,
  TypingMode,
  UserProfile,
} from '../types/messenger';
import { splitDataIntoChunks } from './media';
import { formatWelcomeBotText } from './bots';
import { readStoredLanguage } from './settings';
import {
  encodeGiftAttachmentMeta,
  getNextUpgradeRarity,
  getUpgradeCostStars,
  getUpgradedBackdrop,
} from './starsCatalog';

function svcText(fa: string, en: string, ar: string): string {
  const lang = readStoredLanguage();
  return lang === 'en' ? en : lang === 'ar' ? ar : fa;
}

export function getDirectChatId(uidA: string, uidB: string): string {
  return uidA < uidB ? `dm_${uidA}_${uidB}` : `dm_${uidB}_${uidA}`;
}

export function resolveDirectPeerUid(
  chatId: string | null | undefined,
  myUid: string,
  fallbackPeerUid?: string
): string | undefined {
  if (fallbackPeerUid && fallbackPeerUid !== myUid) {
    return fallbackPeerUid;
  }
  if (!chatId || !chatId.startsWith('dm_') || !myUid) {
    return undefined;
  }
  const prefix = `dm_${myUid}_`;
  if (chatId.startsWith(prefix)) {
    const candidate = chatId.slice(prefix.length);
    return candidate && candidate !== myUid ? candidate : undefined;
  }
  const suffix = `_${myUid}`;
  if (chatId.endsWith(suffix)) {
    const candidate = chatId.slice(3, chatId.length - suffix.length);
    return candidate && candidate !== myUid ? candidate : undefined;
  }
  return undefined;
}

export function getSavedChatId(uid: string): string {
  return `saved_${uid}`;
}

export const OFFICIAL_CHANNEL_ID = 'official_telegram_news';

export async function checkIsAdminUser(uid: string, email?: string | null): Promise<boolean> {
  if (email === BOOTSTRAPPED_ADMIN_EMAIL && auth.currentUser?.emailVerified) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export function clearAllClientSessionCaches(uid?: string): void {
  clearAllInMemoryChatKeys();
  purgeLegacyStoredChatKeys();
  userProfileCache.clear();
  recentAttachmentCache.clear();
  chatProfileCache.clear();
  storyVideoCache.clear();
  profileMusicCache.clear();

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('coolgram:signout'));
    try {
      const targetUid = uid || auth.currentUser?.uid;
      if (targetUid) {
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (
            k &&
            (k === `cg_boot_profile_${targetUid}` ||
              k === `cg_boot_inbox_${targetUid}` ||
              k === `cg_boot_peers_${targetUid}` ||
              k === `cg_boot_chats_${targetUid}` ||
              k.startsWith(`cg_viewonce_${targetUid}_`) ||
              k.startsWith(`cg_unlocked_${targetUid}_`))
          ) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach((k) => window.localStorage.removeItem(k));
      }
    } catch {
      // Ignore storage access errors
    }
  }
}

export async function secureSignOut(uid?: string): Promise<void> {
  const effectiveUid = uid || auth.currentUser?.uid;
  clearAllClientSessionCaches(effectiveUid);
  await signOut(auth);
}

export async function isUsernameAvailable(username: string, currentUid?: string): Promise<boolean> {
  const clean = username.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,32}$/.test(clean)) return false;
  try {
    const snap = await getDoc(doc(db, 'usernames', clean));
    if (!snap.exists()) return true;
    return currentUid ? snap.data().uid === currentUid : false;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `usernames/${clean}`);
  }
}

export function buildPublicProfileDoc(
  profile: Omit<Partial<UserProfile>, 'lastSeen' | 'createdAt' | 'updatedAt'> & {
    uid: string;
    displayName: string;
    username: string;
    lastSeen?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
  },
  now: unknown
): Record<string, unknown> {
  const hidePhoto = profile.privacyPhoto === 'nobody';
  const hideBirthday = profile.privacyBirthday === 'nobody';
  const hideLastSeen = profile.privacyLastSeen === 'nobody';
  const docData: Record<string, unknown> = {
    uid: profile.uid,
    displayName: (profile.displayName || 'User').trim().slice(0, 64) || 'User',
    username: (profile.username || '').trim().toLowerCase(),
    bio: (profile.bio || '').trim().slice(0, 200),
    birthday: hideBirthday ? '' : (profile.birthday || '').trim().slice(0, 20),
    avatarUrl: hidePhoto ? '' : (profile.avatarUrl || '').slice(0, 200000),
    isVerified: Boolean(profile.isVerified),
    isPremiumDemo: Boolean(profile.isPremiumDemo),
    premiumEmoji: (profile.premiumEmoji || '⭐').slice(0, 16),
    accentColor: profile.accentColor || 'blue',
    starsBalance:
      typeof profile.starsBalance === 'number' && Number.isFinite(profile.starsBalance)
        ? Math.min(100000000, Math.max(0, Math.floor(profile.starsBalance)))
        : 0,
    isBanned: Boolean(profile.isBanned),
    isPublicDirectory: Boolean(profile.isPublicDirectory),
    lastSeenHidden: hideLastSeen,
    lastSeen: hideLastSeen ? Timestamp.fromMillis(0) : now,
    updatedAt: now,
  };
  if (typeof profile.featuredGiftEmoji === 'string') {
    docData.featuredGiftEmoji = profile.featuredGiftEmoji.slice(0, 16);
  }
  if (typeof profile.featuredGiftTitle === 'string') {
    docData.featuredGiftTitle = profile.featuredGiftTitle.slice(0, 40);
  }
  if (typeof profile.profileThemeBackdrop === 'string') {
    docData.profileThemeBackdrop = profile.profileThemeBackdrop.slice(0, 40);
  }
  if (typeof profile.profileMusicTrackId === 'string') {
    docData.profileMusicTrackId = profile.profileMusicTrackId.slice(0, 128);
  }
  if (typeof profile.profileMusicTitle === 'string') {
    docData.profileMusicTitle = profile.profileMusicTitle.slice(0, 120);
  }
  if (typeof profile.profileMusicArtist === 'string') {
    docData.profileMusicArtist = profile.profileMusicArtist.slice(0, 80);
  }
  if (typeof profile.profileMusicDuration === 'number') {
    docData.profileMusicDuration = Math.min(7200, Math.max(0, Math.round(profile.profileMusicDuration)));
  }
  if (typeof profile.profileMusicCover === 'string') {
    docData.profileMusicCover = profile.profileMusicCover.slice(0, 48000);
  }
  return docData;
}

export async function syncPublicProfile(
  uid: string,
  override?: Partial<UserProfile>
): Promise<void> {
  try {
    const snap = await readDocServerFirst(doc(db, 'users', uid));
    if (!snap.exists()) return;
    const merged = { ...(snap.data() as UserProfile), ...(override || {}) };
    const now = serverTimestamp();
    await execWithServerAck(
      () => setDoc(doc(db, 'publicProfiles', uid), buildPublicProfileDoc(merged, now)),
      { timeoutMs: 15000, maxAttempts: 2 }
    );
    userProfileCache.delete(uid);
  } catch {
    // Best-effort sync on boot / non-fatal fallback
  }
}

export async function findUserByUsername(username: string): Promise<UserProfile | null> {
  const clean = username.replace(/^@/, '').trim().toLowerCase();
  if (!/^[a-z0-9_]{3,32}$/.test(clean)) return null;
  try {
    const mapping = await getDoc(doc(db, 'usernames', clean));
    if (!mapping.exists()) return null;
    const uid = mapping.data().uid as string;
    const userSnap = await getDoc(doc(db, 'users', uid));
    return userSnap.exists() ? (userSnap.data() as UserProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `usernames/${clean}`);
  }
}

const userProfileCache = new Map<string, { data: UserProfile; ts: number }>();
const userProfileInFlight = new Map<string, Promise<UserProfile | null>>();
const USER_CACHE_TTL_MS = 60_000;

export function primeUserProfileCache(profile: UserProfile | PublicProfile): void {
  userProfileCache.set(profile.uid, { data: profile as UserProfile, ts: Date.now() });
}

export async function getUserProfile(
  uid: string,
  options?: { forceServer?: boolean }
): Promise<UserProfile | null> {
  if (!options?.forceServer) {
    const cached = userProfileCache.get(uid);
    if (cached && Date.now() - cached.ts < USER_CACHE_TTL_MS) {
      return cached.data;
    }
    const existing = userProfileInFlight.get(uid);
    if (existing) return existing;
  }
  const req = (async () => {
    try {
      const ref = doc(db, 'users', uid);
      const snap = options?.forceServer
        ? await readDocServerFirst(ref)
        : await getDoc(ref);
      if (!snap.exists()) return null;
      const data = snap.data() as UserProfile;
      userProfileCache.set(uid, { data, ts: Date.now() });
      return data;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    } finally {
      if (!options?.forceServer) {
        userProfileInFlight.delete(uid);
      }
    }
  })();
  if (!options?.forceServer) {
    userProfileInFlight.set(uid, req);
  }
  return req;
}

export async function createInitialUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  username: string;
  bio: string;
  birthday: string;
  avatarUrl: string;
  isPublicDirectory: boolean;
}): Promise<void> {
  const cleanUsername = params.username.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,32}$/.test(cleanUsername)) {
    throw new Error(svcText('نام کاربری نامعتبر است.', 'Invalid username format.', 'اسم المستخدم غير صالح.'));
  }
  const cleanDisplayName = params.displayName.trim().slice(0, 64);
  const cleanBio = params.bio.trim().slice(0, 200);
  const cleanBirthday = params.birthday.trim().slice(0, 20);
  const cleanAvatar = (params.avatarUrl || '').slice(0, 200000);
  const savedId = getSavedChatId(params.uid);

  const userRef = doc(db, 'users', params.uid);
  const publicRef = doc(db, 'publicProfiles', params.uid);
  const privateRef = doc(db, 'users', params.uid, 'private', 'info');
  const usernameRef = doc(db, 'usernames', cleanUsername);
  const savedChatRef = doc(db, 'chats', savedId);
  const savedMemberRef = doc(db, 'chats', savedId, 'members', params.uid);
  const savedInboxRef = doc(db, 'users', params.uid, 'chats', savedId);

  await runTransaction(db, async (tx) => {
    const [existingUsername, existingUser] = await Promise.all([
      tx.get(usernameRef),
      tx.get(userRef),
    ]);
    if (existingUsername.exists() && existingUsername.data()?.uid !== params.uid) {
      throw new Error(
        svcText(
          'این نام کاربری هم‌اکنون توسط شخص دیگری ثبت شده است.',
          'This username is already taken.',
          'اسم المستخدم محجوز بالفعل.'
        )
      );
    }
    if (existingUser.exists()) {
      return;
    }

    const now = serverTimestamp();
    const userPayload = {
      uid: params.uid,
      displayName: cleanDisplayName,
      username: cleanUsername,
      bio: cleanBio,
      birthday: cleanBirthday,
      avatarUrl: cleanAvatar,
      isVerified: false,
      isPremiumDemo: false,
      premiumEmoji: '⭐',
      accentColor: 'blue' as AccentColor,
      starsBalance: 0,
      featuredGiftEmoji: '',
      featuredGiftTitle: '',
      isBanned: false,
      isPublicDirectory: params.isPublicDirectory,
      lastSeen: now,
      createdAt: now,
      updatedAt: now,
    };

    tx.set(userRef, userPayload);
    tx.set(
      publicRef,
      buildPublicProfileDoc(
        {
          ...userPayload,
          lastSeen: null,
          createdAt: null,
          updatedAt: null,
        },
        now
      )
    );
    tx.set(privateRef, {
      uid: params.uid,
      email: params.email,
      passcodeEnabled: false,
      updatedAt: now,
    });
    tx.set(usernameRef, {
      uid: params.uid,
      displayName: cleanDisplayName,
      createdAt: now,
    });

    // Create personal Saved Messages chat atomically
    tx.set(savedChatRef, {
      id: savedId,
      type: 'saved',
      title: svcText('پیام‌های ذخیره شده', 'Saved Messages', 'الرسائل المحفوظة'),
      description: svcText(
        'فضای ابری شخصی شما برای ذخیره یادداشت‌ها، عکس‌ها و فایل‌ها',
        'Your personal cloud space for saving notes, photos, and files',
        'مساحتك السحابية الشخصية لحفظ الملاحظات والصور والملفات'
      ),
      avatarUrl: '',
      ownerId: params.uid,
      isPublic: false,
      isEncrypted: false,
      lastMessageText: svcText(
        'به پیام‌های ذخیره شده خوش آمدید',
        'Welcome to Saved Messages',
        'مرحبًا بك في الرسائل المحفوظة'
      ),
      lastMessageSenderId: params.uid,
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
    });
    tx.set(savedMemberRef, {
      uid: params.uid,
      role: 'owner',
      canPost: true,
      joinedAt: now,
    });
    tx.set(savedInboxRef, {
      chatId: savedId,
      type: 'saved',
      peerUid: '',
      title: svcText('پیام‌های ذخیره شده', 'Saved Messages', 'الرسائل المحفوظة'),
      avatarUrl: '',
      isPinned: true,
      isMuted: false,
      unreadCount: 0,
      lastMessageText: svcText(
        'به پیام‌های ذخیره شده خوش آمدید',
        'Welcome to Saved Messages',
        'مرحبًا بك في الرسائل المحفوظة'
      ),
      lastMessageAt: now,
      updatedAt: now,
    });
  });
  userProfileCache.delete(params.uid);
  directoryUsersCache = null;

  // Ensure Official Telegram Announcements Channel exists & user is subscribed in background
  void ensureOfficialChannelJoined(params.uid, params.email === BOOTSTRAPPED_ADMIN_EMAIL);
}

export const OFFICIAL_CHANNEL_TITLE = 'کانال رسمی کولگرام';

export async function ensureOfficialChannelJoined(uid: string, canCreateAsAdmin = false): Promise<void> {
  const sessionKey = `cg_official_ok_${uid}`;
  if (typeof window !== 'undefined' && sessionStorage.getItem(sessionKey) === '1' && !canCreateAsAdmin) {
    return;
  }
  try {
    const channelRef = doc(db, 'chats', OFFICIAL_CHANNEL_ID);
    let channelSnap = await getDoc(channelRef);
    const now = serverTimestamp();

    if (!channelSnap.exists() && canCreateAsAdmin) {
      const batch = writeBatch(db);
      batch.set(channelRef, {
        id: OFFICIAL_CHANNEL_ID,
        type: 'channel',
        title: OFFICIAL_CHANNEL_TITLE,
        description: 'اطلاعیه‌ها، قابلیت‌های جدید و به‌روزرسانی‌های امنیتی پیام‌رسان کولگرام',
        avatarUrl: '',
        ownerId: uid,
        isPublic: true,
        isEncrypted: false,
        lastMessageText: 'خوش آمدید به پیام‌رسان کولگرام!',
        lastMessageSenderId: uid,
        lastMessageAt: now,
        createdAt: now,
        updatedAt: now,
      });
      batch.set(doc(db, 'chats', OFFICIAL_CHANNEL_ID, 'members', uid), {
        uid,
        role: 'owner',
        canPost: true,
        joinedAt: now,
      });
      await batch.commit();
      channelSnap = await getDoc(channelRef);
    }

    if (channelSnap.exists()) {
      const channelData = channelSnap.data() as Chat;
      const needsChannelRename =
        channelData.title !== OFFICIAL_CHANNEL_TITLE ||
        channelData.description.includes('تلگرام') ||
        channelData.lastMessageText.includes('تلگرام');

      if (needsChannelRename && (canCreateAsAdmin || channelData.ownerId === uid)) {
        await updateDoc(channelRef, {
          title: OFFICIAL_CHANNEL_TITLE,
          description: 'اطلاعیه‌ها، قابلیت‌های جدید و به‌روزرسانی‌های امنیتی پیام‌رسان کولگرام',
          ...(canCreateAsAdmin && channelData.lastMessageText.includes('تلگرام')
            ? { lastMessageText: 'خوش آمدید به پیام‌رسان کولگرام!' }
            : {}),
          updatedAt: now,
        });
      }

      const memberRef = doc(db, 'chats', OFFICIAL_CHANNEL_ID, 'members', uid);
      const inboxRef = doc(db, 'users', uid, 'chats', OFFICIAL_CHANNEL_ID);
      const [memberSnap, inboxSnap] = await Promise.all([
        getDoc(memberRef),
        getDoc(inboxRef),
      ]);

      if (inboxSnap.exists()) {
        const inboxData = inboxSnap.data() as { title?: string; lastMessageText?: string };
        if (
          inboxData.title !== OFFICIAL_CHANNEL_TITLE ||
          (inboxData.lastMessageText || '').includes('تلگرام')
        ) {
          await updateDoc(inboxRef, {
            title: OFFICIAL_CHANNEL_TITLE,
            lastMessageText: (inboxData.lastMessageText || '').includes('تلگرام')
              ? 'خوش آمدید به پیام‌رسان کولگرام!'
              : inboxData.lastMessageText || 'خوش آمدید به پیام‌رسان کولگرام!',
            updatedAt: now,
          });
        }
      }

      const userLeftOfficial =
        typeof window !== 'undefined' &&
        window.localStorage.getItem(`cg_left_${uid}_${OFFICIAL_CHANNEL_ID}`) === '1';

      if (!userLeftOfficial && (!memberSnap.exists() || !inboxSnap.exists())) {
        const joinBatch = writeBatch(db);
        if (!memberSnap.exists()) {
          joinBatch.set(memberRef, {
            uid,
            role: 'member',
            canPost: false,
            joinedAt: now,
          });
        }
        if (!inboxSnap.exists()) {
          joinBatch.set(inboxRef, {
            chatId: OFFICIAL_CHANNEL_ID,
            type: 'channel',
            peerUid: '',
            title: OFFICIAL_CHANNEL_TITLE,
            avatarUrl: channelData.avatarUrl,
            isPinned: false,
            isMuted: false,
            unreadCount: 1,
            lastMessageText: channelData.lastMessageText.includes('تلگرام')
              ? 'خوش آمدید به پیام‌رسان کولگرام!'
              : channelData.lastMessageText,
            lastMessageAt: now,
            updatedAt: now,
          });
        }
        await joinBatch.commit();
      }

      if (typeof window !== 'undefined') {
        sessionStorage.setItem(sessionKey, '1');
      }
    }
  } catch {
    // Non-fatal if official channel not yet initialized by an admin
  }
}

export async function openSavedChat(user: UserProfile): Promise<string> {
  const savedId = getSavedChatId(user.uid);
  try {
    const now = serverTimestamp();
    const [chatSnap, memberSnap, inboxSnap] = await Promise.all([
      getDoc(doc(db, 'chats', savedId)),
      getDoc(doc(db, 'chats', savedId, 'members', user.uid)),
      getDoc(doc(db, 'users', user.uid, 'chats', savedId)),
    ]);
    const batch = writeBatch(db);
    let needsCommit = false;

    if (!chatSnap.exists()) {
      needsCommit = true;
      batch.set(doc(db, 'chats', savedId), {
        id: savedId,
        type: 'saved',
        title: svcText('پیام‌های ذخیره شده', 'Saved Messages', 'الرسائل المحفوظة'),
        description: svcText(
          'فضای ابری شخصی شما برای ذخیره یادداشت‌ها، عکس‌ها و فایل‌ها',
          'Your personal cloud space for saving notes, photos, and files',
          'مساحتك السحابية الشخصية لحفظ الملاحظات والصور والملفات'
        ),
        avatarUrl: '',
        ownerId: user.uid,
        isPublic: false,
        isEncrypted: false,
        lastMessageText: svcText(
          'به پیام‌های ذخیره شده خوش آمدید',
          'Welcome to Saved Messages',
          'مرحبًا بك في الرسائل المحفوظة'
        ),
        lastMessageSenderId: user.uid,
        lastMessageAt: now,
        createdAt: now,
        updatedAt: now,
      });
    }
    if (!memberSnap.exists()) {
      needsCommit = true;
      batch.set(doc(db, 'chats', savedId, 'members', user.uid), {
        uid: user.uid,
        role: 'owner',
        canPost: true,
        joinedAt: now,
      });
    }
    if (!inboxSnap.exists()) {
      needsCommit = true;
      batch.set(doc(db, 'users', user.uid, 'chats', savedId), {
        chatId: savedId,
        type: 'saved',
        peerUid: '',
        title: svcText('پیام‌های ذخیره شده', 'Saved Messages', 'الرسائل المحفوظة'),
        avatarUrl: '',
        isPinned: true,
        isMuted: false,
        unreadCount: 0,
        lastMessageText: chatSnap.exists()
          ? (chatSnap.data() as Chat).lastMessageText
          : svcText(
              'فضای ابری شخصی شما آماده است',
              'Your personal cloud space is ready',
              'مساحتك السحابية الشخصية جاهزة'
            ),
        lastMessageAt: now,
        updatedAt: now,
      });
    }
    if (needsCommit) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chats/${savedId}`);
  }
  return savedId;
}

export async function updateOwnProfile(
  uid: string,
  oldUsername: string,
  updates: {
    displayName: string;
    username: string;
    bio: string;
    birthday: string;
    avatarUrl?: string;
    isPublicDirectory: boolean;
    accentColor: AccentColor;
  }
): Promise<void> {
  const cleanOld = oldUsername.trim().toLowerCase();
  const newUsername = updates.username.trim().toLowerCase();
  const cleanDisplayName = updates.displayName.trim().slice(0, 64);

  const buildPatch = () => {
    const now = serverTimestamp();
    const userPatch: Record<string, unknown> = {
      displayName: cleanDisplayName,
      username: newUsername,
      bio: updates.bio.trim().slice(0, 200),
      birthday: updates.birthday.trim().slice(0, 20),
      isPublicDirectory: updates.isPublicDirectory,
      accentColor: updates.accentColor,
      updatedAt: now,
    };
    if (typeof updates.avatarUrl === 'string') {
      userPatch.avatarUrl = updates.avatarUrl.slice(0, 200000);
    }
    return { now, userPatch };
  };

  try {
    const existingSnap = await readDocServerFirst(doc(db, 'users', uid));
    const existingData = existingSnap.exists() ? (existingSnap.data() as UserProfile) : null;

    if (newUsername === cleanOld) {
      await commitBatchWithRetry(
        (batch) => {
          const { now, userPatch } = buildPatch();
          batch.update(doc(db, 'users', uid), userPatch);
          if (existingData) {
            batch.set(
              doc(db, 'publicProfiles', uid),
              buildPublicProfileDoc({ ...existingData, ...(userPatch as Partial<UserProfile>) }, now)
            );
          }
        },
        { timeoutMs: 20000, maxAttempts: 3 }
      );
      userProfileCache.delete(uid);
      directoryUsersCache = null;
      return;
    }

    const oldSnap = cleanOld
      ? await readDocServerFirst(doc(db, 'usernames', cleanOld)).catch(() => null)
      : null;

    await commitBatchWithRetry(
      (batch) => {
        const { now, userPatch } = buildPatch();
        batch.update(doc(db, 'users', uid), userPatch);
        if (existingData) {
          batch.set(
            doc(db, 'publicProfiles', uid),
            buildPublicProfileDoc({ ...existingData, ...(userPatch as Partial<UserProfile>) }, now)
          );
        }
        if (oldSnap?.exists() && oldSnap.data()?.uid === uid) {
          batch.delete(doc(db, 'usernames', cleanOld));
        }
        batch.set(doc(db, 'usernames', newUsername), {
          uid,
          displayName: cleanDisplayName,
          createdAt: now,
        });
      },
      { timeoutMs: 20000, maxAttempts: 3 }
    );
    userProfileCache.delete(uid);
    directoryUsersCache = null;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function togglePremiumDemo(
  uid: string,
  enabled: boolean,
  premiumEmoji: string,
  accentColor: AccentColor
): Promise<void> {
  try {
    const existingSnap = await readDocServerFirst(doc(db, 'users', uid));
    const existingData = existingSnap.exists() ? (existingSnap.data() as UserProfile) : null;
    await commitBatchWithRetry(
      (batch) => {
        const now = serverTimestamp();
        const patch = {
          isPremiumDemo: enabled,
          premiumEmoji,
          accentColor,
          updatedAt: now,
        };
        batch.update(doc(db, 'users', uid), patch);
        if (existingData) {
          batch.set(
            doc(db, 'publicProfiles', uid),
            buildPublicProfileDoc({ ...existingData, ...patch }, now)
          );
        }
      },
      { timeoutMs: 15000, maxAttempts: 3 }
    );
    userProfileCache.delete(uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updatePremiumPreferences(
  uid: string,
  premiumEmoji: string,
  accentColor: AccentColor
): Promise<void> {
  try {
    const existingSnap = await readDocServerFirst(doc(db, 'users', uid));
    const existingData = existingSnap.exists() ? (existingSnap.data() as UserProfile) : null;
    await commitBatchWithRetry(
      (batch) => {
        const now = serverTimestamp();
        const patch = {
          premiumEmoji,
          accentColor,
          updatedAt: now,
        };
        batch.update(doc(db, 'users', uid), patch);
        if (existingData) {
          batch.set(
            doc(db, 'publicProfiles', uid),
            buildPublicProfileDoc({ ...existingData, ...patch }, now)
          );
        }
      },
      { timeoutMs: 15000, maxAttempts: 3 }
    );
    userProfileCache.delete(uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updatePrivacySettings(
  uid: string,
  updates: {
    privacyLastSeen?: PrivacyOption;
    privacyPhoto?: PrivacyOption;
    privacyForward?: PrivacyOption;
    privacyBirthday?: PrivacyOption;
  }
): Promise<void> {
  try {
    const existingSnap = await readDocServerFirst(doc(db, 'users', uid));
    const existingData = existingSnap.exists() ? (existingSnap.data() as UserProfile) : null;
    await commitBatchWithRetry(
      (batch) => {
        const now = serverTimestamp();
        batch.update(doc(db, 'users', uid), {
          ...updates,
          updatedAt: now,
        });
        if (existingData) {
          batch.set(
            doc(db, 'publicProfiles', uid),
            buildPublicProfileDoc({ ...existingData, ...updates }, now)
          );
        }
      },
      { timeoutMs: 15000, maxAttempts: 3 }
    );
    userProfileCache.delete(uid);
    directoryUsersCache = null;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateLastSeenHeartbeat(uid: string): Promise<void> {
  try {
    const now = serverTimestamp();
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    const data = snap.exists() ? (snap.data() as UserProfile) : null;
    const batch = writeBatch(db);
    batch.update(userRef, {
      lastSeen: now,
      updatedAt: now,
    });
    if (data) {
      batch.set(doc(db, 'publicProfiles', uid), buildPublicProfileDoc(data, now));
    }
    await batch.commit();
  } catch {
    // Silent background heartbeat
  }
}

export async function startDirectChat(currentUser: UserProfile, peerUser: UserProfile): Promise<string> {
  if (currentUser.uid === peerUser.uid) {
    return getSavedChatId(currentUser.uid);
  }
  const chatId = getDirectChatId(currentUser.uid, peerUser.uid);
  const myTitle = (peerUser.displayName || 'User').trim().slice(0, 80) || 'User';
  const myAvatar = (peerUser.avatarUrl || '').slice(0, 200000);
  const peerTitle = (currentUser.displayName || 'User').trim().slice(0, 80) || 'User';
  const peerAvatar = (currentUser.avatarUrl || '').slice(0, 200000);

  try {
    const existingChat = await readDocServerFirst(doc(db, 'chats', chatId));

    if (!existingChat.exists()) {
      await commitBatchWithRetry(
        (batch) => {
          const now = serverTimestamp();
          batch.set(doc(db, 'chats', chatId), {
            id: chatId,
            type: 'direct',
            title: `${currentUser.displayName} & ${peerUser.displayName}`.slice(0, 80),
            description: '',
            avatarUrl: '',
            ownerId: currentUser.uid,
            isPublic: false,
            isEncrypted: false,
            lastMessageText: svcText('گفتگوی جدید آغاز شد', 'New chat started', 'بدأت محادثة جديدة'),
            lastMessageSenderId: currentUser.uid,
            lastMessageAt: now,
            createdAt: now,
            updatedAt: now,
          });
          batch.set(doc(db, 'chats', chatId, 'members', currentUser.uid), {
            uid: currentUser.uid,
            role: 'owner',
            canPost: true,
            joinedAt: now,
          });
          batch.set(doc(db, 'chats', chatId, 'members', peerUser.uid), {
            uid: peerUser.uid,
            role: 'member',
            canPost: true,
            joinedAt: now,
          });
          batch.set(doc(db, 'users', currentUser.uid, 'chats', chatId), {
            chatId,
            type: 'direct',
            peerUid: peerUser.uid,
            title: myTitle,
            avatarUrl: myAvatar,
            isPinned: false,
            isMuted: false,
            unreadCount: 0,
            lastMessageText: svcText('گفتگو آماده ارسال پیام است', 'Chat is ready for messages', 'المحادثة جاهزة لإرسال الرسائل'),
            lastMessageAt: now,
            updatedAt: now,
          });
          batch.set(doc(db, 'users', peerUser.uid, 'chats', chatId), {
            chatId,
            type: 'direct',
            peerUid: currentUser.uid,
            title: peerTitle,
            avatarUrl: peerAvatar,
            isPinned: false,
            isMuted: false,
            unreadCount: 0,
            lastMessageText: svcText('گفتگو آماده ارسال پیام است', 'Chat is ready for messages', 'المحادثة جاهزة لإرسال الرسائل'),
            lastMessageAt: now,
            updatedAt: now,
          });
        },
        { timeoutMs: 20000, maxAttempts: 3 }
      );
    } else {
      const myInbox = await readDocServerFirst(doc(db, 'users', currentUser.uid, 'chats', chatId));
      if (!myInbox.exists()) {
        const chatData = existingChat.data() as Chat;
        await execWithServerAck(
          () => {
            const now = serverTimestamp();
            return setDoc(doc(db, 'users', currentUser.uid, 'chats', chatId), {
              chatId,
              type: 'direct',
              peerUid: peerUser.uid,
              title: myTitle,
              avatarUrl: myAvatar,
              isPinned: false,
              isMuted: false,
              unreadCount: 0,
              lastMessageText: (chatData.lastMessageText || '').slice(0, 300),
              lastMessageAt: now,
              updatedAt: now,
            });
          },
          { timeoutMs: 20000, maxAttempts: 3 }
        );
      }
    }
    return chatId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chats/${chatId}`);
  }
}

export async function createGroupOrChannel(params: {
  owner: UserProfile;
  type: 'group' | 'channel';
  title: string;
  description: string;
  avatarUrl?: string;
  isPublic: boolean;
}): Promise<string> {
  const chatId = `${params.type}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = serverTimestamp();
  const batch = writeBatch(db);
  const avatar = (params.avatarUrl || '').slice(0, 200000);

  batch.set(doc(db, 'chats', chatId), {
    id: chatId,
    type: params.type,
    title: params.title.trim(),
    description: params.description.trim(),
    avatarUrl: avatar,
    ownerId: params.owner.uid,
    isPublic: params.isPublic,
    isEncrypted: false,
    isVerified: false,
    lastMessageText:
      params.type === 'channel'
        ? svcText('کانال ایجاد شد', 'Channel created', 'تم إنشاء القناة')
        : svcText('گروه ایجاد شد', 'Group created', 'تم إنشاء المجموعة'),
    lastMessageSenderId: params.owner.uid,
    lastMessageAt: now,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'chats', chatId, 'members', params.owner.uid), {
    uid: params.owner.uid,
    role: 'owner',
    canPost: true,
    joinedAt: now,
  });

  batch.set(doc(db, 'users', params.owner.uid, 'chats', chatId), {
    chatId,
    type: params.type,
    peerUid: '',
    title: params.title.trim(),
    avatarUrl: avatar,
    isPinned: false,
    isMuted: false,
    unreadCount: 0,
    lastMessageText:
      params.type === 'channel'
        ? svcText('کانال ایجاد شد', 'Channel created', 'تم إنشاء القناة')
        : svcText('گروه ایجاد شد', 'Group created', 'تم إنشاء المجموعة'),
    lastMessageAt: now,
    updatedAt: now,
  });

  try {
    await execWithServerAck(() => batch.commit(), { timeoutMs: 20000, maxAttempts: 3 });
    return chatId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `chats/${chatId}`);
  }
}

export async function joinPublicChat(uid: string, chat: Chat): Promise<void> {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(`cg_left_${uid}_${chat.id}`);
  }
  const memberRef = doc(db, 'chats', chat.id, 'members', uid);
  const inboxRef = doc(db, 'users', uid, 'chats', chat.id);

  try {
    const [memberSnap, inboxSnap] = await Promise.all([
      getDoc(memberRef),
      getDoc(inboxRef),
    ]);

    if (memberSnap.exists() && inboxSnap.exists()) {
      return;
    }

    const now = serverTimestamp();
    const batch = writeBatch(db);

    if (!memberSnap.exists()) {
      batch.set(memberRef, {
        uid,
        role: 'member',
        canPost: chat.type === 'group',
        joinedAt: now,
      });
    }

    if (!inboxSnap.exists()) {
      batch.set(inboxRef, {
        chatId: chat.id,
        type: chat.type,
        peerUid: '',
        title: chat.title,
        avatarUrl: chat.avatarUrl,
        isPinned: false,
        isMuted: false,
        unreadCount: 0,
        lastMessageText: chat.lastMessageText,
        lastMessageAt: now,
        updatedAt: now,
      });
    }

    await batch.commit();

    if (!memberSnap.exists() && chat.type === 'group' && chat.botWelcomeEnabled) {
      void getUserProfile(uid)
        .then((profile) => {
          if (!profile) return;
          return sendBotCardMessage({
            chatId: chat.id,
            chatType: chat.type,
            sender: profile,
            botKind: 'welcome',
            title: svcText('🤖 ربات خوش‌آمدگویی', '🤖 Welcome Bot', '🤖 بوت الترحيب'),
            subtitle: chat.title,
            bodyText: formatWelcomeBotText({
              displayName: profile.displayName || 'دوست عزیز',
              chatTitle: chat.title,
              customTemplate: chat.botWelcomeText,
              lang: readStoredLanguage(),
            }),
          });
        })
        .catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chats/${chat.id}/members/${uid}`);
  }
}

const recentAttachmentCache = new Map<string, string>();

async function commitChunksInParallel(params: {
  items: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }>;
  batchSize?: number;
  concurrency?: number;
  onProgress?: (completedCount: number, totalCount: number) => void;
}): Promise<void> {
  const { items, batchSize = 2, concurrency = 2, onProgress } = params;
  if (items.length === 0) return;

  const groups: Array<typeof items> = [];
  for (let i = 0; i < items.length; i += batchSize) {
    groups.push(items.slice(i, i + batchSize));
  }

  let nextGroupIndex = 0;
  let completedChunks = 0;

  const commitGroupWithRetry = async (group: typeof items) => {
    await commitBatchWithRetry(
      (batch) => {
        for (const item of group) {
          batch.set(item.ref, item.data);
        }
      },
      { timeoutMs: 45000, maxAttempts: 2 }
    );
  };

  const worker = async () => {
    while (true) {
      const groupIdx = nextGroupIndex++;
      if (groupIdx >= groups.length) return;
      const group = groups[groupIdx];
      await commitGroupWithRetry(group);
      completedChunks += group.length;
      onProgress?.(completedChunks, items.length);
    }
  };

  const workerCount = Math.min(concurrency, groups.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
}

export async function sendChatMessage(params: {
  chatId: string;
  chatType: ChatType;
  sender: UserProfile;
  peerUid?: string;
  text: string;
  attachmentType: AttachmentType;
  attachmentName: string;
  attachmentMime: string;
  attachmentSize: number;
  attachmentData: string;
  attachmentCover?: string;
  replyTo?: ChatMessage | null;
  forwardedFrom?: string;
  isSilent?: boolean;
  pollOptions?: string[];
  pollAnonymous?: boolean;
  pollMultiple?: boolean;
  pollCorrectIndex?: number;
  pollExplanation?: string;
  isEncryptedPayload: boolean;
  autoDeleteSeconds?: number;
  isViewOnce?: boolean;
  topicId?: string;
  unlockPriceStars?: number;
  lockedPreviewText?: string;
  messageEffect?: MessageEffectId;
  onUploadProgress?: (pct: number) => void;
}): Promise<void> {
  if (params.text.length > 4200) {
    throw new Error(
      svcText(
        'متن پیام (یا نسخه رمزگذاری‌شده آن) بیش از حد طولانی است. لطفاً پیام کوتاه‌تری بفرستید.',
        'Message text (or its encrypted payload) exceeds the maximum allowed length.',
        'نص الرسالة (أو نسختها المشفرة) يتجاوز الحد الأقصى المسموح به.'
      )
    );
  }

  const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const unlockPrice = Math.max(0, Math.min(100000, Math.floor(params.unlockPriceStars || 0)));
  const cleanCover = (params.attachmentCover || '').trim().slice(0, 48000);
  const cleanSenderName = (params.sender.displayName || '').trim().slice(0, 64) || 'User';
  const cleanSenderTitle = (params.sender.displayName || '').trim().slice(0, 80) || 'User';
  const cleanSenderAvatar = (params.sender.avatarUrl || '').slice(0, 200000);
  const cleanAttachmentName = (params.attachmentName || '').slice(0, 160);
  const cleanAttachmentMime = (params.attachmentMime || '').slice(0, 120);
  const effectivePeerUid =
    params.chatType === 'direct'
      ? resolveDirectPeerUid(params.chatId, params.sender.uid, params.peerUid)
      : params.peerUid;

  const previewText = params.isEncryptedPayload
    ? svcText('🔒 پیام رمزگذاری‌شده', '🔒 Encrypted message', '🔒 رسالة مشفرة')
    : unlockPrice > 0
    ? svcText(`🔒 پست پولی (${unlockPrice} ⭐)`, `🔒 Paid post (${unlockPrice} ⭐)`, `🔒 منشور مدفوع (${unlockPrice} ⭐)`)
    : params.attachmentType === 'poll'
    ? svcText(`📊 نظرسنجی: ${params.text}`, `📊 Poll: ${params.text}`, `📊 استطلاع: ${params.text}`)
    : params.isViewOnce && params.attachmentType === 'image'
    ? svcText('🔥 عکس یک‌بارمصرف', '🔥 View-once photo', '🔥 صورة لمرة واحدة')
    : params.attachmentType === 'video_note'
    ? svcText('🎥 پیام ویدیویی', '🎥 Video message', '🎥 رسالة فيديو')
    : params.attachmentType === 'gift'
    ? svcText('🎁 کادوی کلکسیونی و استارز', '🎁 Collectible Gift & Stars', '🎁 هدية ونجوم')
    : params.attachmentType === 'dice'
    ? `${cleanAttachmentName || '🎲'} ${params.text || svcText('تاس و شانس', 'Chance Roll', 'رمية حظ')}`
    : params.attachmentType === 'dice_duel'
    ? svcText(`⚔️ دوئل ${cleanAttachmentName || '🎲'}`, `⚔️ ${cleanAttachmentName || '🎲'} Duel`, `⚔️ مبارزة ${cleanAttachmentName || '🎲'}`)
    : params.attachmentType === 'giveaway'
    ? svcText('🎉 قرعه‌کشی استارز', '🎉 Stars Giveaway', '🎉 سحب النجوم')
    : params.attachmentType === 'boost'
    ? svcText(`⚡ حمایت از کانال (${params.attachmentSize} ⭐)`, `⚡ Channel Boost (${params.attachmentSize} ⭐)`, `⚡ دعم القناة (${params.attachmentSize} ⭐)`)
    : params.attachmentType === 'contact'
    ? svcText(`👤 مخاطب: ${params.text}`, `👤 Contact: ${params.text}`, `👤 جهة اتصال: ${params.text}`)
    : params.attachmentType === 'bot'
    ? `🤖 ${cleanAttachmentMime || cleanAttachmentName || svcText('ربات تعاملی', 'Interactive Bot', 'بوت تفاعلي')}`
    : params.attachmentType === 'image'
    ? params.text
      ? `📷 ${params.text}`
      : svcText('📷 تصویر', '📷 Photo', '📷 صورة')
    : params.attachmentType === 'voice'
    ? svcText('🎤 پیام صوتی', '🎤 Voice message', '🎤 رسالة صوتية')
    : params.attachmentType === 'audio'
    ? `🎵 ${cleanAttachmentName || svcText('آهنگ', 'Music', 'موسيقى')}`
    : params.attachmentType === 'file'
    ? `📎 ${cleanAttachmentName}`
    : params.text;
  const trimmedPreview = previewText.slice(0, 280);

  const msgRef = doc(db, 'chats', params.chatId, 'messages', messageId);
  const needsChunking = params.attachmentData.length > 850000;
  const chunks = needsChunking ? splitDataIntoChunks(params.attachmentData, 780000) : [];

  if (chunks.length > 70) {
    throw new Error(
      svcText(
        'حجم این فایل بیش از حد مجاز است.',
        'This file exceeds the maximum allowed upload size.',
        'حجم هذا الملف يتجاوز الحد الأقصى المسموح به.'
      )
    );
  }

  const buildMsgPayload = (now: ReturnType<typeof serverTimestamp>) => {
    const msgPayload: Record<string, unknown> = {
      id: messageId,
      chatId: params.chatId,
      senderId: params.sender.uid,
      senderName: cleanSenderName,
      text: params.text,
      attachmentType: params.attachmentType,
      attachmentName: cleanAttachmentName,
      attachmentMime: cleanAttachmentMime,
      attachmentSize: Math.min(35000000, Math.max(0, Math.round(params.attachmentSize))),
      attachmentData: needsChunking ? '' : params.attachmentData,
      attachmentChunks: chunks.length,
      replyToId: (params.replyTo?.id || '').slice(0, 128),
      replyToText: params.replyTo
        ? (params.replyTo.isEncryptedPayload
            ? svcText('🔒 پیام رمزگذاری‌شده', '🔒 Encrypted message', '🔒 رسالة مشفرة')
            : params.replyTo.isViewOnce
            ? svcText('🔥 عکس یک‌بارمصرف', '🔥 View-once photo', '🔥 صورة لمرة واحدة')
            : params.replyTo.attachmentType === 'video_note'
            ? svcText('🎥 پیام ویدیویی', '🎥 Video message', '🎥 رسالة فيديو')
            : params.replyTo.attachmentType === 'voice'
            ? svcText('🎤 پیام صوتی', '🎤 Voice message', '🎤 رسالة صوتية')
            : params.replyTo.attachmentType === 'audio'
            ? `🎵 ${params.replyTo.attachmentName || svcText('آهنگ', 'Music', 'موسيقى')}`
            : params.replyTo.attachmentType === 'poll'
            ? `📊 ${params.replyTo.text}`
            : params.replyTo.text || params.replyTo.attachmentName || svcText('رسانه', 'Media', 'وسائط')
          ).slice(0, 150)
        : '',
      replyToSender: (params.replyTo?.senderName || '').slice(0, 64),
      isEncryptedPayload: params.isEncryptedPayload,
      isEdited: false,
      reactions: [],
      createdAt: now,
      updatedAt: now,
    };

    if (cleanCover) {
      msgPayload.attachmentCover = cleanCover;
    }
    if (params.isViewOnce && params.attachmentType === 'image') {
      msgPayload.isViewOnce = true;
    }
    if (params.chatType === 'channel') {
      msgPayload.viewsCount = 1;
      msgPayload.commentsCount = 0;
    }
    if (params.topicId && params.topicId !== 'all') {
      msgPayload.topicId = params.topicId.slice(0, 40);
    }
    if (unlockPrice > 0) {
      msgPayload.unlockPriceStars = unlockPrice;
      msgPayload.unlocksCount = 0;
      if (params.lockedPreviewText?.trim()) {
        msgPayload.lockedPreviewText = params.lockedPreviewText.trim().slice(0, 160);
      }
    }
    if (params.forwardedFrom) {
      msgPayload.forwardedFrom = params.forwardedFrom.slice(0, 80);
    }
    if (params.isSilent) {
      msgPayload.isSilent = true;
    }
    if (params.attachmentType === 'poll' && params.pollOptions) {
      msgPayload.pollOptions = params.pollOptions.slice(0, 8);
      msgPayload.pollAnonymous = Boolean(params.pollAnonymous);
      msgPayload.pollMultiple = Boolean(params.pollMultiple);
      msgPayload.pollCorrectIndex =
        typeof params.pollCorrectIndex === 'number' ? params.pollCorrectIndex : -1;
      msgPayload.pollExplanation = (params.pollExplanation || '').slice(0, 300);
    }
    if (params.autoDeleteSeconds && params.autoDeleteSeconds > 0) {
      msgPayload.expiresAt = Timestamp.fromMillis(Date.now() + params.autoDeleteSeconds * 1000);
    }
    if (params.messageEffect) {
      msgPayload.messageEffect = params.messageEffect;
    }
    return msgPayload;
  };

  try {
    if (params.attachmentData && needsChunking) {
      recentAttachmentCache.set(messageId, params.attachmentData);
      if (recentAttachmentCache.size > 30) {
        const oldest = recentAttachmentCache.keys().next().value;
        if (oldest) recentAttachmentCache.delete(oldest);
      }
    }

    params.onUploadProgress?.(needsChunking ? 8 : 30);

    const chatRef = doc(db, 'chats', params.chatId);
    const senderInboxRef = doc(db, 'users', params.sender.uid, 'chats', params.chatId);
    const peerInboxRef =
      params.chatType === 'direct' && effectivePeerUid
        ? doc(db, 'users', effectivePeerUid, 'chats', params.chatId)
        : null;

    const uploadedChunkRefs: DocumentReference[] = [];
    let msgCreated = false;

    const cleanupPartialUpload = async () => {
      const withGuard = <T,>(p: Promise<T>) =>
        Promise.race([p, new Promise<void>((r) => setTimeout(r, 4000))]).catch(() => {});
      if (uploadedChunkRefs.length > 0) {
        for (let i = 0; i < uploadedChunkRefs.length; i += 20) {
          const b = writeBatch(db);
          uploadedChunkRefs.slice(i, i + 20).forEach((r) => b.delete(r));
          await withGuard(b.commit());
        }
      }
      if (msgCreated) {
        await withGuard(deleteDoc(msgRef));
      }
    };

    try {
      if (needsChunking) {
        // Create parent message doc FIRST so Firestore chunk rules can verify existence/ownership/index
        await execWithServerAck(
          () => setDoc(msgRef, buildMsgPayload(serverTimestamp())),
          { timeoutMs: 30000, maxAttempts: 2 }
        );
        msgCreated = true;

        const chunkItems = chunks.map((chunkData, idx) => {
          const ref = doc(db, 'chats', params.chatId, 'messages', messageId, 'chunks', `chunk_${idx}`);
          return {
            ref,
            data: {
              index: idx,
              data: chunkData,
              senderId: params.sender.uid,
            },
          };
        });
        await commitChunksInParallel({
          items: chunkItems,
          batchSize: 2,
          concurrency: 2,
          onProgress: (done, total) => {
            params.onUploadProgress?.(Math.min(88, Math.round(12 + (done / total) * 76)));
          },
        });
        chunkItems.forEach((item) => uploadedChunkRefs.push(item.ref));
      }

      params.onUploadProgress?.(94);

      let sentViaFastPath = false;
      try {
        await commitBatchWithRetry(
          (batch) => {
            const now = serverTimestamp();
            if (!needsChunking) {
              batch.set(msgRef, buildMsgPayload(now));
            }
            batch.update(chatRef, {
              lastMessageText: trimmedPreview,
              lastMessageSenderId: params.sender.uid,
              lastMessageAt: now,
              updatedAt: now,
            });
            batch.update(senderInboxRef, {
              lastMessageText: trimmedPreview,
              lastMessageAt: now,
              updatedAt: now,
              unreadCount: 0,
            });
            if (peerInboxRef) {
              batch.update(peerInboxRef, {
                lastMessageText: trimmedPreview,
                lastMessageAt: now,
                updatedAt: now,
                unreadCount: increment(1),
              });
            }
          },
          { timeoutMs: 30000, maxAttempts: 1 }
        );
        sentViaFastPath = true;
      } catch (fastErr) {
        const code = (fastErr as { code?: string })?.code || '';
        const msg = (fastErr instanceof Error ? fastErr.message : String(fastErr)).toLowerCase();
        const needsHeal =
          code === 'not-found' ||
          code === 'permission-denied' ||
          code === 'failed-precondition' ||
          msg.includes('not-found') ||
          msg.includes('no document to update') ||
          msg.includes('permission-denied') ||
          msg.includes('missing or insufficient permissions');
        if (!needsHeal) {
          throw fastErr;
        }
      }

      if (!sentViaFastPath) {
        const [chatSnap, senderInboxSnap, peerInboxSnap, peerProfileForInbox] = await Promise.all([
          readDocServerFirst(chatRef).catch(() => null),
          readDocServerFirst(senderInboxRef).catch(() => null),
          peerInboxRef ? readDocServerFirst(peerInboxRef).catch(() => null) : Promise.resolve(null),
          params.chatType === 'direct' && effectivePeerUid
            ? getUserProfile(effectivePeerUid).catch(() => null)
            : Promise.resolve(null),
        ]);

        const chatExists = Boolean(chatSnap?.exists());

        await commitBatchWithRetry(
          (batch) => {
            const now = serverTimestamp();
            if (!needsChunking || !msgCreated) {
              batch.set(msgRef, buildMsgPayload(now));
            }

            if (!chatExists && params.chatType === 'direct' && effectivePeerUid) {
              const peerTitle = (peerProfileForInbox?.displayName || 'User').trim().slice(0, 80) || 'User';
              batch.set(chatRef, {
                id: params.chatId,
                type: 'direct',
                title: `${cleanSenderTitle} & ${peerTitle}`.slice(0, 80),
                description: '',
                avatarUrl: '',
                ownerId: params.sender.uid,
                isPublic: false,
                isEncrypted: false,
                lastMessageText: trimmedPreview,
                lastMessageSenderId: params.sender.uid,
                lastMessageAt: now,
                createdAt: now,
                updatedAt: now,
              });
              batch.set(doc(db, 'chats', params.chatId, 'members', params.sender.uid), {
                uid: params.sender.uid,
                role: 'owner',
                canPost: true,
                joinedAt: now,
              });
              batch.set(doc(db, 'chats', params.chatId, 'members', effectivePeerUid), {
                uid: effectivePeerUid,
                role: 'member',
                canPost: true,
                joinedAt: now,
              });
            } else {
              batch.update(chatRef, {
                lastMessageText: trimmedPreview,
                lastMessageSenderId: params.sender.uid,
                lastMessageAt: now,
                updatedAt: now,
              });
            }

            if (senderInboxSnap?.exists()) {
              batch.update(senderInboxRef, {
                lastMessageText: trimmedPreview,
                lastMessageAt: now,
                updatedAt: now,
                unreadCount: 0,
              });
            } else {
              const existingChatData = chatExists ? (chatSnap?.data() as Chat | undefined) : undefined;
              const fallbackTitle =
                params.chatType === 'direct'
                  ? (peerProfileForInbox?.displayName || existingChatData?.title || 'Chat').trim().slice(0, 80)
                  : (existingChatData?.title || 'Chat').slice(0, 80);
              const fallbackAvatar =
                params.chatType === 'direct'
                  ? (peerProfileForInbox?.avatarUrl || '').slice(0, 200000)
                  : (existingChatData?.avatarUrl || '').slice(0, 200000);
              batch.set(senderInboxRef, {
                chatId: params.chatId,
                type: params.chatType,
                peerUid: params.chatType === 'direct' ? effectivePeerUid || '' : '',
                title: fallbackTitle || 'Chat',
                avatarUrl: fallbackAvatar,
                isPinned: params.chatType === 'saved',
                isMuted: false,
                unreadCount: 0,
                lastMessageText: trimmedPreview,
                lastMessageAt: now,
                updatedAt: now,
              });
            }

            if (peerInboxRef) {
              if (peerInboxSnap?.exists()) {
                const prevUnread = Number(
                  (peerInboxSnap.data() as { unreadCount?: number } | undefined)?.unreadCount || 0
                );
                batch.update(peerInboxRef, {
                  lastMessageText: trimmedPreview,
                  lastMessageAt: now,
                  updatedAt: now,
                  unreadCount: Math.min(9999, Math.max(1, prevUnread + 1)),
                });
              } else {
                batch.set(peerInboxRef, {
                  chatId: params.chatId,
                  type: 'direct',
                  peerUid: params.sender.uid,
                  title: cleanSenderTitle,
                  avatarUrl: cleanSenderAvatar,
                  isPinned: false,
                  isMuted: false,
                  unreadCount: 1,
                  lastMessageText: trimmedPreview,
                  lastMessageAt: now,
                  updatedAt: now,
                });
              }
            }
          },
          { timeoutMs: 30000, maxAttempts: 2 }
        );
      }
    } catch (uploadErr) {
      if (needsChunking) {
        await cleanupPartialUpload();
      }
      throw uploadErr;
    }

    params.onUploadProgress?.(100);
  } catch (err) {
    recentAttachmentCache.delete(messageId);
    handleFirestoreError(err, OperationType.CREATE, `chats/${params.chatId}/messages/${messageId}`);
  }
}

export async function editChatMessage(
  chatId: string,
  messageId: string,
  newText: string
): Promise<void> {
  try {
    await execWithServerAck(
      () =>
        updateDoc(doc(db, 'chats', chatId, 'messages', messageId), {
          text: newText,
          isEdited: true,
          updatedAt: serverTimestamp(),
        }),
      { timeoutMs: 15000, maxAttempts: 3 }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}/messages/${messageId}`);
  }
}

export async function transcribeVoiceAudio(
  audioDataUrl: string,
  mimeType?: string
): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error(
      svcText(
        'برای تبدیل ویس به متن ابتدا وارد حساب خود شوید.',
        'Please sign in to transcribe voice messages.',
        'يرجى تسجيل الدخول لتحويل الرسائل الصوتية إلى نص.'
      )
    );
  }

  const performRequest = async (forceRefresh: boolean): Promise<Response> => {
    const idToken = await user.getIdToken(forceRefresh);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 45_000);
    try {
      return await fetch('/api/transcribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ audioDataUrl, mimeType }),
        signal: controller.signal,
      });
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        throw new Error(
          svcText(
            'زمان تبدیل ویس به متن به پایان رسید. لطفاً دوباره تلاش کنید.',
            'Voice transcription timed out. Please try again.',
            'انتهت مهلة تحويل الصوت إلى نص. يرجى المحاولة مرة أخرى.'
          )
        );
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
    }
  };

  let response = await performRequest(false);
  if (response.status === 401) {
    // Retry once with a freshly issued Firebase ID token in case the cached token expired.
    response = await performRequest(true);
  }

  let payload: { transcript?: string; error?: string; code?: string } | null = null;
  try {
    payload = (await response.json()) as { transcript?: string; error?: string; code?: string };
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errMsg = payload?.error || `HTTP ${response.status}`;
    const err = new Error(errMsg) as Error & { code?: string; status?: number };
    err.code = payload?.code;
    err.status = response.status;
    throw err;
  }

  return typeof payload?.transcript === 'string' ? payload.transcript.trim() : '';
}

export async function saveMessageTranscript(
  chatId: string,
  messageId: string,
  transcript: string
): Promise<void> {
  const cleaned = transcript.trim().slice(0, 4000);
  if (!cleaned) return;
  try {
    await updateDoc(doc(db, 'chats', chatId, 'messages', messageId), {
      transcript: cleaned,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-fatal: UI still shows local transcript even if caching is rejected (e.g. race with peer).
    console.warn('Could not cache voice transcript:', err);
  }
}

export async function deleteChatMessage(
  chatId: string,
  messageId: string,
  uid?: string,
  attachmentChunks = 0
): Promise<void> {
  try {
    const batch = writeBatch(db);
    if (attachmentChunks > 0) {
      const chunkSnap = await getDocs(
        query(collection(db, 'chats', chatId, 'messages', messageId, 'chunks'), limit(80))
      );
      chunkSnap.docs.forEach((d) => batch.delete(d.ref));
    }
    batch.delete(doc(db, 'chats', chatId, 'messages', messageId));
    await batch.commit();

    // Update chat & user inbox preview if possible
    const latestSnap = await getDocs(
      query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'desc'), limit(1))
    );
    const prevMsg = latestSnap.docs[0]?.data() as ChatMessage | undefined;
    const nextPreview = prevMsg
      ? prevMsg.isEncryptedPayload
        ? svcText('🔒 پیام رمزگذاری‌شده', '🔒 Encrypted message', '🔒 رسالة مشفرة')
        : prevMsg.attachmentType === 'poll'
        ? svcText(`📊 نظرسنجی: ${prevMsg.text}`, `📊 Poll: ${prevMsg.text}`, `📊 استطلاع: ${prevMsg.text}`)
        : prevMsg.isViewOnce && prevMsg.attachmentType === 'image'
        ? svcText('🔥 عکس یک‌بارمصرف', '🔥 View-once photo', '🔥 صورة لمرة واحدة')
        : prevMsg.attachmentType === 'video_note'
        ? svcText('🎥 پیام ویدیویی', '🎥 Video message', '🎥 رسالة فيديو')
        : prevMsg.attachmentType === 'gift'
        ? svcText('🎁 کادوی کلکسیونی و استارز', '🎁 Collectible Gift & Stars', '🎁 هدية ونجوم')
        : prevMsg.attachmentType === 'boost'
        ? svcText(`⚡ حمایت از کانال (${prevMsg.attachmentSize} ⭐)`, `⚡ Channel Boost (${prevMsg.attachmentSize} ⭐)`, `⚡ دعم القناة (${prevMsg.attachmentSize} ⭐)`)
        : prevMsg.attachmentType === 'contact'
        ? svcText(`👤 مخاطب: ${prevMsg.text}`, `👤 Contact: ${prevMsg.text}`, `👤 جهة اتصال: ${prevMsg.text}`)
        : prevMsg.attachmentType === 'image'
        ? prevMsg.text
          ? `📷 ${prevMsg.text}`
          : svcText('📷 تصویر', '📷 Photo', '📷 صورة')
        : prevMsg.attachmentType === 'voice'
        ? svcText('🎤 پیام صوتی', '🎤 Voice message', '🎤 رسالة صوتية')
        : prevMsg.attachmentType === 'audio'
        ? `🎵 ${prevMsg.attachmentName || svcText('آهنگ', 'Music', 'موسيقى')}`
        : prevMsg.attachmentType === 'file'
        ? `📎 ${prevMsg.attachmentName}`
        : prevMsg.text.slice(0, 280)
      : svcText('پیامی وجود ندارد', 'No messages', 'لا توجد رسائل');

    const now = serverTimestamp();
    await updateDoc(doc(db, 'chats', chatId), {
      lastMessageText: nextPreview,
      lastMessageSenderId: prevMsg?.senderId || '',
      lastMessageAt: now,
      updatedAt: now,
    });
    if (uid) {
      const myInboxRef = doc(db, 'users', uid, 'chats', chatId);
      const myInboxSnap = await getDoc(myInboxRef);
      if (myInboxSnap.exists()) {
        await updateDoc(myInboxRef, {
          lastMessageText: nextPreview,
          lastMessageAt: now,
          updatedAt: now,
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `chats/${chatId}/messages/${messageId}`);
  }
}

export async function deleteConversation(params: {
  uid: string;
  chatId: string;
  chatType: ChatType;
  peerUid?: string;
  isOwner: boolean;
  isAdmin: boolean;
  deleteForEveryone?: boolean;
}): Promise<void> {
  const { uid, chatId, chatType, peerUid, isOwner, isAdmin, deleteForEveryone = false } = params;
  try {
    if (chatId === OFFICIAL_CHANNEL_ID && typeof window !== 'undefined') {
      window.localStorage.setItem(`cg_left_${uid}_${OFFICIAL_CHANNEL_ID}`, '1');
    }

    const chatRef = doc(db, 'chats', chatId);
    const chatSnap = await getDoc(chatRef);
    const chatExists = chatSnap.exists();
    const actualIsOwner = isOwner || (chatExists && (chatSnap.data() as Chat).ownerId === uid);

    if (chatType === 'saved') {
      const msgsSnap = await getDocs(
        query(collection(db, 'chats', chatId, 'messages'), limit(150))
      );
      const batch = writeBatch(db);
      msgsSnap.docs.forEach((d) => batch.delete(d.ref));
      if (chatExists) {
        const now = serverTimestamp();
        batch.update(chatRef, {
          lastMessageText: svcText('پیامی وجود ندارد', 'No messages', 'لا توجد رسائل'),
          lastMessageSenderId: uid,
          lastMessageAt: now,
          updatedAt: now,
        });
      }
      batch.delete(doc(db, 'users', uid, 'chats', chatId));
      await batch.commit();
      return;
    }

    if (deleteForEveryone) {
      if (chatType === 'direct') {
        const msgsSnap = await getDocs(
          query(collection(db, 'chats', chatId, 'messages'), limit(150))
        );
        const batch = writeBatch(db);
        msgsSnap.docs.forEach((d) => batch.delete(d.ref));
        if (chatExists) {
          const now = serverTimestamp();
          batch.update(chatRef, {
            lastMessageText: svcText('مکالمه پاک شد', 'Chat cleared', 'تم مسح المحادثة'),
            lastMessageSenderId: uid,
            lastMessageAt: now,
            updatedAt: now,
          });
        }
        batch.delete(doc(db, 'users', uid, 'chats', chatId));
        if (peerUid && peerUid !== uid) {
          batch.delete(doc(db, 'users', peerUid, 'chats', chatId));
        }
        await batch.commit();
        return;
      }

      if ((chatType === 'group' || chatType === 'channel') && (actualIsOwner || isAdmin)) {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'users', uid, 'chats', chatId));
        if (chatExists) {
          batch.delete(chatRef);
        }
        await batch.commit();
        return;
      }
    }

    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'chats', chatId));
    if ((chatType === 'group' || chatType === 'channel') && !actualIsOwner) {
      batch.delete(doc(db, 'chats', chatId, 'members', uid));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/chats/${chatId}`);
  }
}

export async function toggleMessageReaction(
  chatId: string,
  message: ChatMessage,
  emoji: string,
  uid: string
): Promise<void> {
  const cleanEmoji = emoji.trim().slice(0, 16);
  const currentMap = message.reactionMap || {};
  const existingFromMap = currentMap[uid];
  const existingFromLegacy = (message.reactions || []).find((r) => r.endsWith(`:${uid}`))?.split(':')[0];
  const currentUserEmoji = existingFromMap ?? existingFromLegacy ?? '';
  const removing = currentUserEmoji === cleanEmoji;

  try {
    await execWithServerAck(
      () =>
        updateDoc(doc(db, 'chats', chatId, 'messages', message.id), {
          [`reactionMap.${uid}`]: removing ? deleteField() : cleanEmoji,
          updatedAt: serverTimestamp(),
        }),
      { timeoutMs: 12000, maxAttempts: 2 }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}/messages/${message.id}`);
  }
}

export async function togglePinInboxChat(
  uid: string,
  chatId: string,
  isPinned: boolean
): Promise<void> {
  try {
    await writeWithOfflineAck(
      updateDoc(doc(db, 'users', uid, 'chats', chatId), {
        isPinned,
        updatedAt: serverTimestamp(),
      }),
      4000
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/chats/${chatId}`);
  }
}

export async function toggleMuteInboxChat(
  uid: string,
  chatId: string,
  isMuted: boolean
): Promise<void> {
  try {
    await writeWithOfflineAck(
      updateDoc(doc(db, 'users', uid, 'chats', chatId), {
        isMuted,
        updatedAt: serverTimestamp(),
      }),
      4000
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/chats/${chatId}`);
  }
}

export async function toggleArchiveInboxChat(
  uid: string,
  chatId: string,
  isArchived: boolean
): Promise<void> {
  try {
    await writeWithOfflineAck(
      updateDoc(doc(db, 'users', uid, 'chats', chatId), {
        isArchived,
        updatedAt: serverTimestamp(),
      }),
      4000
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/chats/${chatId}`);
  }
}

export async function markChatUnread(
  uid: string,
  chatId: string,
  unreadCount: number
): Promise<void> {
  try {
    await writeWithOfflineAck(
      updateDoc(doc(db, 'users', uid, 'chats', chatId), {
        unreadCount,
        updatedAt: serverTimestamp(),
      }),
      4000
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/chats/${chatId}`);
  }
}

export async function resetAllMuteNotifications(
  uid: string,
  chatIds: string[]
): Promise<void> {
  if (chatIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();
    chatIds.forEach((cid) => {
      batch.update(doc(db, 'users', uid, 'chats', cid), {
        isMuted: false,
        updatedAt: now,
      });
    });
    await writeWithOfflineAck(batch.commit(), 4500);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/chats`);
  }
}

export async function pinChatMessage(
  chatId: string,
  messageId: string,
  previewText: string
): Promise<void> {
  try {
    await execWithServerAck(
      () =>
        updateDoc(doc(db, 'chats', chatId), {
          pinnedMessageId: messageId,
          pinnedMessageText: previewText.slice(0, 150),
          updatedAt: serverTimestamp(),
        }),
      { timeoutMs: 12000, maxAttempts: 2 }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
  }
}

export async function unpinChatMessage(chatId: string): Promise<void> {
  try {
    await execWithServerAck(
      () =>
        updateDoc(doc(db, 'chats', chatId), {
          pinnedMessageId: '',
          pinnedMessageText: '',
          updatedAt: serverTimestamp(),
        }),
      { timeoutMs: 12000, maxAttempts: 2 }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
  }
}

export async function castPollVote(params: {
  chatId: string;
  messageId: string;
  uid: string;
  voterName: string;
  options: number[];
}): Promise<void> {
  try {
    await setDoc(
      doc(db, 'chats', params.chatId, 'messages', params.messageId, 'votes', params.uid),
      {
        uid: params.uid,
        voterName: params.voterName.slice(0, 64),
        options: params.options.slice(0, 8),
        updatedAt: serverTimestamp(),
      }
    );
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `chats/${params.chatId}/messages/${params.messageId}/votes/${params.uid}`
    );
  }
}

export async function forwardChatMessage(params: {
  sourceChatId: string;
  msg: ChatMessage;
  targetChatId: string;
  targetChatType: ChatType;
  targetPeerUid?: string;
  sender: UserProfile;
  hideSenderName: boolean;
  decryptedText?: string;
}): Promise<void> {
  let attachmentData = params.msg.attachmentData;
  if (!attachmentData && (params.msg.attachmentChunks || 0) > 0) {
    attachmentData = await downloadMessageAttachment(params.sourceChatId, params.msg);
  }
  const body = params.msg.isEncryptedPayload
    ? params.decryptedText || ''
    : params.msg.text;

  const hideForwardByPrivacy = params.sender.privacyForward === 'nobody';
  const forwardLabel =
    params.hideSenderName || hideForwardByPrivacy
      ? svcText('پیام هدایت‌شده', 'Forwarded message', 'رسالة مُعاد توجيهها')
      : params.msg.forwardedFrom || params.msg.senderName;

  await sendChatMessage({
    chatId: params.targetChatId,
    chatType: params.targetChatType,
    sender: params.sender,
    peerUid: params.targetPeerUid,
    text: body,
    attachmentType: params.msg.attachmentType,
    attachmentName: params.msg.attachmentName,
    attachmentMime: params.msg.attachmentMime,
    attachmentSize: params.msg.attachmentSize,
    attachmentData,
    attachmentCover: params.msg.attachmentCover,
    forwardedFrom: forwardLabel,
    pollOptions: params.msg.pollOptions,
    pollAnonymous: params.msg.pollAnonymous,
    pollMultiple: params.msg.pollMultiple,
    pollCorrectIndex: params.msg.pollCorrectIndex,
    pollExplanation: params.msg.pollExplanation,
    isEncryptedPayload: false,
  });
}

export async function updateChatInfo(
  chatId: string,
  updates: {
    title: string;
    description: string;
    isPublic: boolean;
    avatarUrl?: string;
  },
  updaterUid?: string
): Promise<void> {
  try {
    const cleanTitle = updates.title.trim().slice(0, 80);
    const payload: Record<string, unknown> = {
      title: cleanTitle,
      description: updates.description.trim().slice(0, 250),
      isPublic: updates.isPublic,
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.avatarUrl === 'string') {
      payload.avatarUrl = updates.avatarUrl.slice(0, 200000);
    }
    await execWithServerAck(
      () => updateDoc(doc(db, 'chats', chatId), payload),
      { timeoutMs: 15000, maxAttempts: 3 }
    );
    chatProfileCache.delete(chatId);
    if (updaterUid) {
      const inboxRef = doc(db, 'users', updaterUid, 'chats', chatId);
      const inboxSnap = await getDoc(inboxRef).catch(() => null);
      if (inboxSnap?.exists()) {
        const inboxUpdates: Record<string, unknown> = {
          title: cleanTitle,
          updatedAt: serverTimestamp(),
        };
        if (typeof updates.avatarUrl === 'string') {
          inboxUpdates.avatarUrl = updates.avatarUrl.slice(0, 200000);
        }
        await execWithServerAck(
          () => updateDoc(inboxRef, inboxUpdates),
          { timeoutMs: 12000, maxAttempts: 2 }
        );
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
  }
}

const chatProfileCache = new Map<string, { data: Chat; ts: number }>();
const chatProfileInFlight = new Map<string, Promise<Chat | null>>();

export function primeChatProfileCache(chat: Chat): void {
  chatProfileCache.set(chat.id, { data: chat, ts: Date.now() });
}

export async function getChatProfile(chatId: string): Promise<Chat | null> {
  const cached = chatProfileCache.get(chatId);
  if (cached && Date.now() - cached.ts < USER_CACHE_TTL_MS) {
    return cached.data;
  }
  const existing = chatProfileInFlight.get(chatId);
  if (existing) return existing;
  const req = (async () => {
    try {
      const snap = await getDoc(doc(db, 'chats', chatId));
      if (!snap.exists()) return null;
      const data = snap.data() as Chat;
      chatProfileCache.set(chatId, { data, ts: Date.now() });
      return data;
    } catch {
      return null;
    } finally {
      chatProfileInFlight.delete(chatId);
    }
  })();
  chatProfileInFlight.set(chatId, req);
  return req;
}

export async function loadChatMembers(chatId: string): Promise<ChatMember[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'chats', chatId, 'members'), limit(50))
    );
    return snap.docs.map((d) => d.data() as ChatMember);
  } catch {
    return [];
  }
}

export async function clearUnreadCount(uid: string, chatId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'chats', chatId), {
      unreadCount: 0,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Silent if entry already synced
  }
}

export async function toggleChatEncryptionFlag(
  chatId: string,
  isEncrypted: boolean
): Promise<void> {
  try {
    await execWithServerAck(
      () =>
        updateDoc(doc(db, 'chats', chatId), {
          isEncrypted,
          updatedAt: serverTimestamp(),
        }),
      { timeoutMs: 15000, maxAttempts: 3 }
    );
    chatProfileCache.delete(chatId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
  }
}

let directoryUsersCache: { data: UserProfile[]; ts: number } | null = null;
let directoryUsersInFlight: Promise<UserProfile[]> | null = null;

export async function loadDirectoryUsers(): Promise<UserProfile[]> {
  if (directoryUsersCache && Date.now() - directoryUsersCache.ts < 60_000) {
    return directoryUsersCache.data;
  }
  if (directoryUsersInFlight) {
    return directoryUsersInFlight;
  }
  directoryUsersInFlight = (async () => {
    try {
      const q = query(
        collection(db, 'users'),
        where('isPublicDirectory', '==', true),
        limit(40)
      );
      const snap = await getDocs(q);
      const list = snap.docs.map((d) => d.data() as UserProfile);
      directoryUsersCache = { data: list, ts: Date.now() };
      list.forEach((u) => userProfileCache.set(u.uid, { data: u, ts: Date.now() }));
      return list;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    } finally {
      directoryUsersInFlight = null;
    }
  })();
  return directoryUsersInFlight;
}

export async function loadPublicChats(): Promise<Chat[]> {
  try {
    const q = query(
      collection(db, 'chats'),
      where('isPublic', '==', true),
      limit(30)
    );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as Chat);
    const now = Date.now();
    list.forEach((c) => chatProfileCache.set(c.id, { data: c, ts: now }));
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'chats');
  }
}

// --- Secret Admin Panel Operations (Enforced by Firestore Rules) ---

export async function adminLoadAllUsers(): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), limit(100));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as UserProfile);
    const now = Date.now();
    list.forEach((u) => userProfileCache.set(u.uid, { data: u, ts: now }));
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function adminLoadAllChats(): Promise<Chat[]> {
  try {
    const q = query(collection(db, 'chats'), orderBy('lastMessageAt', 'desc'), limit(80));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as Chat);
    const now = Date.now();
    list.forEach((c) => chatProfileCache.set(c.id, { data: c, ts: now }));
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'chats');
  }
}

export async function adminLoadAdmins(): Promise<string[]> {
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(50)));
    return snap.docs.map((d) => d.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admins');
  }
}

export async function adminToggleBlueTick(targetUid: string, isVerified: boolean): Promise<void> {
  try {
    const snap = await readDocServerFirst(doc(db, 'users', targetUid));
    const existing = snap.exists() ? (snap.data() as UserProfile) : null;
    await commitBatchWithRetry(
      (batch) => {
        const now = serverTimestamp();
        batch.update(doc(db, 'users', targetUid), {
          isVerified,
          updatedAt: now,
        });
        if (existing) {
          batch.set(
            doc(db, 'publicProfiles', targetUid),
            buildPublicProfileDoc({ ...existing, isVerified }, now)
          );
        }
      },
      { timeoutMs: 15000, maxAttempts: 3 }
    );
    userProfileCache.delete(targetUid);
    directoryUsersCache = null;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminToggleChatBlueTick(chatId: string, isVerified: boolean): Promise<void> {
  try {
    await execWithServerAck(
      () =>
        updateDoc(doc(db, 'chats', chatId), {
          isVerified,
          updatedAt: serverTimestamp(),
        }),
      { timeoutMs: 15000, maxAttempts: 3 }
    );
    chatProfileCache.delete(chatId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
  }
}

export async function adminToggleUserPremium(targetUid: string, isPremiumDemo: boolean): Promise<void> {
  try {
    const snap = await readDocServerFirst(doc(db, 'users', targetUid));
    const existing = snap.exists() ? (snap.data() as UserProfile) : null;
    await commitBatchWithRetry(
      (batch) => {
        const now = serverTimestamp();
        batch.update(doc(db, 'users', targetUid), {
          isPremiumDemo,
          updatedAt: now,
        });
        if (existing) {
          batch.set(
            doc(db, 'publicProfiles', targetUid),
            buildPublicProfileDoc({ ...existing, isPremiumDemo }, now)
          );
        }
      },
      { timeoutMs: 15000, maxAttempts: 3 }
    );
    userProfileCache.delete(targetUid);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminToggleUserBan(targetUid: string, isBanned: boolean): Promise<void> {
  try {
    const snap = await readDocServerFirst(doc(db, 'users', targetUid));
    const existing = snap.exists() ? (snap.data() as UserProfile) : null;
    await commitBatchWithRetry(
      (batch) => {
        const now = serverTimestamp();
        batch.update(doc(db, 'users', targetUid), {
          isBanned,
          updatedAt: now,
        });
        if (existing) {
          batch.set(
            doc(db, 'publicProfiles', targetUid),
            buildPublicProfileDoc({ ...existing, isBanned }, now)
          );
        }
      },
      { timeoutMs: 15000, maxAttempts: 3 }
    );
    userProfileCache.delete(targetUid);
    directoryUsersCache = null;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminToggleAdminRole(
  targetUid: string,
  grant: boolean,
  grantedByUid: string
): Promise<void> {
  try {
    if (grant) {
      await execWithServerAck(
        () =>
          setDoc(doc(db, 'admins', targetUid), {
            uid: targetUid,
            grantedBy: grantedByUid,
            createdAt: serverTimestamp(),
          }),
        { timeoutMs: 15000, maxAttempts: 3 }
      );
    } else {
      await execWithServerAck(
        () => deleteDoc(doc(db, 'admins', targetUid)),
        { timeoutMs: 15000, maxAttempts: 3 }
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${targetUid}`);
  }
}

export async function adminPublishAnnouncement(
  title: string,
  body: string,
  authorId: string
): Promise<void> {
  const id = `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    await execWithServerAck(
      () =>
        setDoc(doc(db, 'announcements', id), {
          id,
          title: title.trim(),
          body: body.trim(),
          authorId,
          createdAt: serverTimestamp(),
        }),
      { timeoutMs: 15000, maxAttempts: 3 }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `announcements/${id}`);
  }
}

export async function adminDeleteAnnouncement(id: string): Promise<void> {
  try {
    await execWithServerAck(
      () => deleteDoc(doc(db, 'announcements', id)),
      { timeoutMs: 15000, maxAttempts: 3 }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `announcements/${id}`);
  }
}

export async function adminDeleteChat(
  chatId: string
): Promise<{ deletedDocs: number; warnings: string[] }> {
  const warnings: string[] = [];
  let deletedDocs = 0;

  const deleteRefsInBatches = async (refs: DocumentReference[]) => {
    for (let i = 0; i < refs.length; i += 350) {
      const slice = refs.slice(i, i + 350);
      await commitBatchWithRetry(
        (batch) => {
          slice.forEach((r) => batch.delete(r));
        },
        { timeoutMs: 25000, maxAttempts: 3 }
      );
      deletedDocs += slice.length;
    }
  };

  try {
    // 1. Cascade delete all messages and their subcollections in chunks
    const msgSubcollections = ['chunks', 'comments', 'views', 'votes', 'unlocks'] as const;
    while (true) {
      const msgSnap = await getDocs(query(collection(db, 'chats', chatId, 'messages'), limit(80)));
      if (msgSnap.empty) break;

      const refsToDelete: DocumentReference[] = [];
      for (const msgDoc of msgSnap.docs) {
        for (const sub of msgSubcollections) {
          try {
            while (true) {
              const subSnap = await getDocs(
                query(collection(db, 'chats', chatId, 'messages', msgDoc.id, sub), limit(150))
              );
              if (subSnap.empty) break;
              await deleteRefsInBatches(subSnap.docs.map((d) => d.ref));
              if (subSnap.size < 150) break;
            }
          } catch (subErr) {
            warnings.push(`messages/${msgDoc.id}/${sub}: ${subErr instanceof Error ? subErr.message : String(subErr)}`);
          }
        }
        refsToDelete.push(msgDoc.ref);
      }

      await deleteRefsInBatches(refsToDelete);
      if (msgSnap.size < 80) break;
    }

    // 2. Delete channel boosts
    try {
      while (true) {
        const boostSnap = await getDocs(query(collection(db, 'chats', chatId, 'boosts'), limit(200)));
        if (boostSnap.empty) break;
        await deleteRefsInBatches(boostSnap.docs.map((d) => d.ref));
        if (boostSnap.size < 200) break;
      }
    } catch (boostErr) {
      warnings.push(`boosts: ${boostErr instanceof Error ? boostErr.message : String(boostErr)}`);
    }

    // 3. Delete invite links referencing this chat
    try {
      while (true) {
        const invSnap = await getDocs(
          query(collection(db, 'invites'), where('chatId', '==', chatId), limit(200))
        );
        if (invSnap.empty) break;
        await deleteRefsInBatches(invSnap.docs.map((d) => d.ref));
        if (invSnap.size < 200) break;
      }
    } catch (invErr) {
      warnings.push(`invites: ${invErr instanceof Error ? invErr.message : String(invErr)}`);
    }

    // 4. Delete members and their inbox entry for this chat (never touching other chats or starTransactions)
    try {
      while (true) {
        const memSnap = await getDocs(query(collection(db, 'chats', chatId, 'members'), limit(150)));
        if (memSnap.empty) break;
        const inboxRefs = memSnap.docs.map((d) => doc(db, 'users', d.id, 'chats', chatId));
        await deleteRefsInBatches(inboxRefs);
        await deleteRefsInBatches(memSnap.docs.map((d) => d.ref));
        if (memSnap.size < 150) break;
      }
    } catch (memErr) {
      warnings.push(`members/inbox: ${memErr instanceof Error ? memErr.message : String(memErr)}`);
    }

    // 5. Finally delete the parent chat document
    await execWithServerAck(
      () => deleteDoc(doc(db, 'chats', chatId)),
      { timeoutMs: 15000, maxAttempts: 3 }
    );
    deletedDocs += 1;
    chatProfileCache.delete(chatId);
    return { deletedDocs, warnings };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `chats/${chatId}`);
  }
}

export async function loadLatestAnnouncements(): Promise<GlobalAnnouncement[]> {
  try {
    const q = query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(10));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as GlobalAnnouncement);
  } catch {
    return [];
  }
}

export async function downloadMessageAttachment(
  chatId: string,
  msg: ChatMessage
): Promise<string> {
  if (msg.attachmentData) {
    return msg.attachmentData;
  }
  const memCached = recentAttachmentCache.get(msg.id);
  if (memCached) {
    return memCached;
  }
  if (!msg.attachmentChunks || msg.attachmentChunks <= 0) {
    return '';
  }
  const path = `chats/${chatId}/messages/${msg.id}/chunks`;
  try {
    const q = query(
      collection(db, 'chats', chatId, 'messages', msg.id, 'chunks'),
      limit(80)
    );
    const snap = await getDocs(q);
    const sortedDocs = [...snap.docs].sort(
      (a, b) => Number(a.data().index ?? 0) - Number(b.data().index ?? 0)
    );
    const joined = sortedDocs.map((d) => String(d.data().data || '')).join('');
    if (joined) recentAttachmentCache.set(msg.id, joined);
    return joined;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// --- Live Typing, Read Receipts, Auto-Delete & Shared Media ---

export async function setMemberTypingStatus(
  chatId: string,
  uid: string,
  mode: TypingMode
): Promise<void> {
  try {
    await updateDoc(doc(db, 'chats', chatId, 'members', uid), {
      typingMode: mode,
      typingAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal if user is viewing a public channel without membership
  }
}

export async function markChatRead(chatId: string, uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'chats', chatId, 'members', uid), {
      lastReadAt: serverTimestamp(),
    });
  } catch {
    // Silent if not a member
  }
}

export async function updateChatAutoDelete(
  chatId: string,
  autoDeleteSeconds: 0 | 86400 | 604800 | 2592000
): Promise<void> {
  try {
    await execWithServerAck(
      () =>
        updateDoc(doc(db, 'chats', chatId), {
          autoDeleteSeconds,
          updatedAt: serverTimestamp(),
        }),
      { timeoutMs: 15000, maxAttempts: 3 }
    );
    chatProfileCache.delete(chatId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
  }
}

export async function updateChatBotModeration(
  chatId: string,
  settings: {
    botAntiLink: boolean;
    botWelcomeEnabled: boolean;
    botWelcomeText: string;
  }
): Promise<void> {
  try {
    await execWithServerAck(
      () =>
        updateDoc(doc(db, 'chats', chatId), {
          botAntiLink: Boolean(settings.botAntiLink),
          botWelcomeEnabled: Boolean(settings.botWelcomeEnabled),
          botWelcomeText: settings.botWelcomeText.trim().slice(0, 240),
          updatedAt: serverTimestamp(),
        }),
      { timeoutMs: 15000, maxAttempts: 3 }
    );
    chatProfileCache.delete(chatId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
  }
}

export async function sendBotCardMessage(params: {
  chatId: string;
  chatType: ChatType;
  sender: UserProfile;
  peerUid?: string;
  botKind: string;
  title: string;
  subtitle: string;
  bodyText: string;
  topicId?: string;
  messageEffect?: MessageEffectId;
}): Promise<void> {
  const formattedText = `${params.title}\n${params.bodyText}`.slice(0, 4200);
  await sendChatMessage({
    chatId: params.chatId,
    chatType: params.chatType,
    sender: params.sender,
    peerUid: params.peerUid,
    text: formattedText,
    attachmentType: 'bot',
    attachmentName: `bot:${params.botKind}`.slice(0, 160),
    attachmentMime: params.subtitle.slice(0, 120),
    attachmentSize: 0,
    attachmentData: '',
    isEncryptedPayload: false,
    topicId: params.topicId,
    messageEffect: params.messageEffect,
  });
}

export async function loadChatSharedMessages(chatId: string): Promise<ChatMessage[]> {
  try {
    const q = query(
      collection(db, 'chats', chatId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(80)
    );
    const snap = await getDocs(q);
    const now = Date.now();
    return snap.docs
      .map((d) => d.data() as ChatMessage)
      .filter((m) => !m.expiresAt || m.expiresAt.toMillis() > now);
  } catch {
    return [];
  }
}

// --- Invite Links ---

function generateInviteToken(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 12; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function extractInviteCode(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.includes('http://') || trimmed.includes('https://') || trimmed.includes('?join=')) {
      const url = new URL(trimmed.startsWith('http') ? trimmed : `https://coolgram.app/${trimmed.replace(/^\//, '')}`);
      const param = url.searchParams.get('join');
      if (param) return param.trim();
    }
  } catch {
    // Fall through to plain token parse
  }
  return trimmed.replace(/^.*join=/i, '').replace(/[^a-zA-Z0-9_-]/g, '');
}

export async function ensureChatInviteCode(chat: Chat, creatorUid: string): Promise<string> {
  if (chat.inviteCode) {
    try {
      const existingSnap = await getDoc(doc(db, 'invites', chat.inviteCode));
      if (existingSnap.exists() && !(existingSnap.data() as InviteLink).isRevoked) {
        return chat.inviteCode;
      }
    } catch {
      // Create a fresh invite code below
    }
  }
  return resetChatInviteCode(chat, creatorUid);
}

export async function resetChatInviteCode(chat: Chat, creatorUid: string): Promise<string> {
  if (chat.type !== 'group' && chat.type !== 'channel') {
    throw new Error('Invite links are only supported for groups and channels.');
  }
  const newCode = generateInviteToken();
  const now = serverTimestamp();
  const batch = writeBatch(db);

  if (chat.inviteCode) {
    try {
      const oldSnap = await getDoc(doc(db, 'invites', chat.inviteCode));
      if (oldSnap.exists()) {
        batch.update(doc(db, 'invites', chat.inviteCode), { isRevoked: true });
      }
    } catch {
      // Ignore if missing
    }
  }

  batch.set(doc(db, 'invites', newCode), {
    code: newCode,
    chatId: chat.id,
    chatType: chat.type,
    title: chat.title.slice(0, 80) || 'Chat',
    createdBy: creatorUid,
    isRevoked: false,
    createdAt: now,
  });

  batch.update(doc(db, 'chats', chat.id), {
    inviteCode: newCode,
    updatedAt: now,
  });

  try {
    await batch.commit();
    chatProfileCache.delete(chat.id);
    return newCode;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `invites/${newCode}`);
  }
}

export async function getInviteByCode(rawInput: string): Promise<InviteLink | null> {
  const code = extractInviteCode(rawInput);
  if (!/^[a-zA-Z0-9_-]{6,32}$/.test(code)) return null;
  try {
    const snap = await getDoc(doc(db, 'invites', code));
    if (!snap.exists()) return null;
    const data = snap.data() as InviteLink;
    if (data.isRevoked) return null;
    if (data.expiresAt && data.expiresAt.toMillis() <= Date.now()) return null;
    if (typeof data.maxUses === 'number' && data.maxUses > 0 && (data.usesCount || 0) >= data.maxUses) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export async function joinChatByInviteCode(uid: string, invite: InviteLink): Promise<string> {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(`cg_left_${uid}_${invite.chatId}`);
  }
  const inviteRef = doc(db, 'invites', invite.code);
  const chatRef = doc(db, 'chats', invite.chatId);
  const memberRef = doc(db, 'chats', invite.chatId, 'members', uid);
  const inboxRef = doc(db, 'users', uid, 'chats', invite.chatId);

  try {
    let joinedNewMember = false;
    let resolvedChatType: 'group' | 'channel' = invite.chatType;

    await runTransaction(db, async (tx) => {
      const [freshInvSnap, chatSnap, memberSnap, inboxSnap] = await Promise.all([
        tx.get(inviteRef),
        tx.get(chatRef),
        tx.get(memberRef),
        tx.get(inboxRef),
      ]);

      if (!freshInvSnap.exists()) {
        throw new Error(svcText('لینک دعوت یافت نشد.', 'Invite link not found.', 'رابط الدعوة غير موجود.'));
      }
      const freshInv = freshInvSnap.data() as InviteLink;
      if (freshInv.isRevoked) {
        throw new Error(svcText('این لینک دعوت باطل شده است.', 'Invite link is revoked.', 'تم إلغاء رابط الدعوة.'));
      }
      if (freshInv.expiresAt && freshInv.expiresAt.toMillis() <= Date.now()) {
        throw new Error(svcText('این لینک دعوت منقضی شده است.', 'Invite link has expired.', 'انتهت صلاحية رابط الدعوة.'));
      }
      const currentUses = freshInv.usesCount || 0;
      if (typeof freshInv.maxUses === 'number' && freshInv.maxUses > 0 && currentUses >= freshInv.maxUses) {
        throw new Error(svcText('سقف استفاده از این لینک دعوت پر شده است.', 'Invite link reached max uses.', 'وصل رابط الدعوة للحد الأقصى.'));
      }
      if (!chatSnap.exists()) {
        throw new Error(svcText('گفت‌وگو یافت نشد.', 'Chat not found.', 'المحادثة غير موجودة.'));
      }
      const chatData = chatSnap.data() as Chat;
      resolvedChatType = chatData.type === 'channel' ? 'channel' : 'group';

      if (memberSnap.exists() && inboxSnap.exists()) {
        return;
      }

      const now = serverTimestamp();

      if (!memberSnap.exists()) {
        joinedNewMember = true;
        tx.set(memberRef, {
          uid,
          role: 'member',
          canPost: resolvedChatType === 'group',
          inviteCode: freshInv.code,
          joinedAt: now,
        });
        tx.update(inviteRef, {
          usesCount: currentUses + 1,
        });
      }

      if (!inboxSnap.exists()) {
        tx.set(inboxRef, {
          chatId: freshInv.chatId,
          type: resolvedChatType,
          peerUid: '',
          title: (chatData.title || freshInv.title || 'Chat').slice(0, 80),
          avatarUrl: (chatData.avatarUrl || '').slice(0, 200000),
          isPinned: false,
          isMuted: false,
          unreadCount: 0,
          lastMessageText:
            resolvedChatType === 'channel'
              ? svcText('به کانال پیوستید', 'Joined channel', 'انضممت إلى القناة')
              : svcText('به گروه پیوستید', 'Joined group', 'انضممت إلى المجموعة'),
          lastMessageAt: now,
          updatedAt: now,
        });
      }
    });

    if (joinedNewMember && resolvedChatType === 'group') {
      void Promise.all([
        getDoc(doc(db, 'chats', invite.chatId)),
        getUserProfile(uid),
      ])
        .then(([chatSnap, profile]) => {
          if (!chatSnap.exists() || !profile) return;
          const chatDoc = chatSnap.data() as Chat;
          if (!chatDoc.botWelcomeEnabled) return;
          return sendBotCardMessage({
            chatId: invite.chatId,
            chatType: 'group',
            sender: profile,
            botKind: 'welcome',
            title: svcText('🤖 ربات خوش‌آمدگویی', '🤖 Welcome Bot', '🤖 بوت الترحيب'),
            subtitle: chatDoc.title || invite.title,
            bodyText: formatWelcomeBotText({
              displayName: profile.displayName || 'دوست عزیز',
              chatTitle: chatDoc.title || invite.title,
              customTemplate: chatDoc.botWelcomeText,
              lang: readStoredLanguage(),
            }),
          });
        })
        .catch(() => {});
    }
    return invite.chatId;
  } catch (err) {
    if (err instanceof Error && !('code' in err)) throw err;
    handleFirestoreError(err, OperationType.WRITE, `chats/${invite.chatId}/members/${uid}`);
  }
}

// --- Channel Views, Comments & View-Once Photos ---

const viewOnceCacheKey = (uid: string) => `cg_vo_${uid}`;

function readLocalConsumedViewOnce(uid: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(viewOnceCacheKey(uid));
    const arr = raw ? (JSON.parse(raw) as string[]) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function writeLocalConsumedViewOnce(uid: string, msgId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const set = readLocalConsumedViewOnce(uid);
    set.add(msgId);
    window.localStorage.setItem(
      viewOnceCacheKey(uid),
      JSON.stringify(Array.from(set).slice(-300))
    );
  } catch {
    // Ignore storage quota
  }
}

export function getCachedConsumedViewOnceIds(uid: string): Set<string> {
  return readLocalConsumedViewOnce(uid);
}

export async function hasConsumedViewOncePhoto(
  chatId: string,
  messageId: string,
  uid: string
): Promise<boolean> {
  if (readLocalConsumedViewOnce(uid).has(messageId)) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'chats', chatId, 'messages', messageId, 'views', uid));
    if (snap.exists()) {
      writeLocalConsumedViewOnce(uid, messageId);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function consumeViewOncePhoto(
  chatId: string,
  messageId: string,
  uid: string
): Promise<void> {
  writeLocalConsumedViewOnce(uid, messageId);
  try {
    const viewRef = doc(db, 'chats', chatId, 'messages', messageId, 'views', uid);
    const existing = await getDoc(viewRef);
    if (!existing.exists()) {
      await setDoc(viewRef, {
        uid,
        viewedAt: serverTimestamp(),
      });
    }
  } catch {
    // Local lock already written; ignore if receipt already exists
  }
}

export async function recordChannelMessageView(
  chatId: string,
  messageId: string,
  uid: string
): Promise<void> {
  const viewRef = doc(db, 'chats', chatId, 'messages', messageId, 'views', uid);
  try {
    const existing = await getDoc(viewRef);
    if (existing.exists()) return;
    const now = serverTimestamp();
    const batch = writeBatch(db);
    batch.set(viewRef, {
      uid,
      viewedAt: now,
    });
    batch.update(doc(db, 'chats', chatId, 'messages', messageId), {
      viewsCount: increment(1),
      updatedAt: now,
    });
    await batch.commit();
  } catch {
    // Non-fatal silent view tracking
  }
}

export async function sendChannelComment(params: {
  chatId: string;
  messageId: string;
  author: UserProfile;
  text: string;
}): Promise<void> {
  const cleanText = params.text.trim().slice(0, 1000);
  if (!cleanText) return;
  const commentId = `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = serverTimestamp();
  const batch = writeBatch(db);

  const commentPayload: Record<string, unknown> = {
    id: commentId,
    messageId: params.messageId,
    chatId: params.chatId,
    authorId: params.author.uid,
    authorName: params.author.displayName.slice(0, 64),
    authorAvatar: (params.author.avatarUrl || '').slice(0, 200000),
    authorVerified: Boolean(params.author.isVerified),
    text: cleanText,
    createdAt: now,
  };

  batch.set(
    doc(db, 'chats', params.chatId, 'messages', params.messageId, 'comments', commentId),
    commentPayload satisfies Partial<Record<keyof ChannelComment, unknown>>
  );
  batch.update(doc(db, 'chats', params.chatId, 'messages', params.messageId), {
    commentsCount: increment(1),
    lastCommentActionId: commentId,
    lastCommentActionType: 'add',
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `chats/${params.chatId}/messages/${params.messageId}/comments/${commentId}`
    );
  }
}

export async function deleteChannelComment(params: {
  chatId: string;
  messageId: string;
  commentId: string;
  currentCount: number;
}): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(
    doc(db, 'chats', params.chatId, 'messages', params.messageId, 'comments', params.commentId)
  );
  batch.update(doc(db, 'chats', params.chatId, 'messages', params.messageId), {
    commentsCount: params.currentCount > 0 ? increment(-1) : 0,
    lastCommentActionId: params.commentId,
    lastCommentActionType: 'remove',
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `chats/${params.chatId}/messages/${params.messageId}/comments/${params.commentId}`
    );
  }
}

// --- 24-Hour Stories (Text, Image & Video) ---

const storyVideoCache = new Map<string, string>();

export async function createStory(params: {
  author: UserProfile;
  mediaType: 'text' | 'image' | 'video';
  text: string;
  bgGradient: string;
  imageData?: string;
  videoData?: string;
}): Promise<string> {
  const storyId = `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = serverTimestamp();
  const expiresAt = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);
  const rawVideo = params.videoData || '';
  const needsChunking = params.mediaType === 'video' && rawVideo.length > 850000;
  const chunks = needsChunking ? splitDataIntoChunks(rawVideo, 520000) : [];

  const storyRef = doc(db, 'stories', storyId);
  try {
    // Create parent story document FIRST so Firestore chunk rules can verify existence
    await execWithServerAck(
      () =>
        setDoc(storyRef, {
          id: storyId,
          authorId: params.author.uid,
          authorName: params.author.displayName.slice(0, 64),
          authorAvatar: (params.author.avatarUrl || '').slice(0, 200000),
          authorVerified: Boolean(params.author.isVerified),
          authorPremiumEmoji: (params.author.isPremiumDemo ? params.author.premiumEmoji : '').slice(0, 16),
          mediaType: params.mediaType,
          text: params.text.trim().slice(0, 300),
          bgGradient: params.bgGradient.slice(0, 100),
          imageData: (params.imageData || '').slice(0, 480000),
          videoData: params.mediaType === 'video' && !needsChunking ? rawVideo.slice(0, 880000) : '',
          videoChunks: chunks.length,
          isPublic: true,
          viewsCount: 0,
          createdAt: now,
          expiresAt,
        }),
      { timeoutMs: 20000, maxAttempts: 3 }
    );

    if (needsChunking) {
      const chunkRefs: DocumentReference[] = [];
      try {
        const chunkBatch = writeBatch(db);
        chunks.forEach((chunkData, idx) => {
          const ref = doc(db, 'stories', storyId, 'chunks', `chunk_${idx}`);
          chunkRefs.push(ref);
          chunkBatch.set(ref, {
            index: idx,
            data: chunkData,
            senderId: params.author.uid,
          });
        });
        await chunkBatch.commit();
      } catch (chunkErr) {
        const cleanup = writeBatch(db);
        chunkRefs.forEach((r) => cleanup.delete(r));
        cleanup.delete(storyRef);
        await cleanup.commit().catch(() => {});
        throw chunkErr;
      }
    }

    if (params.mediaType === 'video' && rawVideo) {
      storyVideoCache.set(storyId, rawVideo);
    }
    return storyId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `stories/${storyId}`);
  }
}

export async function loadStoryVideoData(story: Story): Promise<string> {
  if (story.videoData) {
    return story.videoData;
  }
  const cached = storyVideoCache.get(story.id);
  if (cached) return cached;
  if (!story.videoChunks || story.videoChunks <= 0) {
    return '';
  }
  try {
    const q = query(
      collection(db, 'stories', story.id, 'chunks'),
      limit(35)
    );
    const snap = await getDocs(q);
    const sortedDocs = [...snap.docs].sort(
      (a, b) => Number(a.data().index ?? 0) - Number(b.data().index ?? 0)
    );
    const assembled = sortedDocs.map((d) => String(d.data().data || '')).join('');
    if (assembled) {
      storyVideoCache.set(story.id, assembled);
    }
    return assembled;
  } catch {
    return '';
  }
}

export async function loadActiveStories(currentUid: string): Promise<Story[]> {
  try {
    const [publicSnap, ownSnap] = await Promise.all([
      getDocs(query(collection(db, 'stories'), where('isPublic', '==', true), limit(60))),
      getDocs(query(collection(db, 'stories'), where('authorId', '==', currentUid), limit(20))),
    ]);
    const now = Date.now();
    const map = new Map<string, Story>();
    [...publicSnap.docs, ...ownSnap.docs].forEach((d) => {
      const s = d.data() as Story;
      if (!s.expiresAt || s.expiresAt.toMillis() > now) {
        map.set(s.id, s);
      }
    });
    return Array.from(map.values()).sort(
      (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
    );
  } catch {
    return [];
  }
}

export async function markStoryViewed(story: Story, viewer: UserProfile): Promise<void> {
  if (story.authorId === viewer.uid) return;
  const viewRef = doc(db, 'stories', story.id, 'views', viewer.uid);
  try {
    const existingView = await getDoc(viewRef);
    if (existingView.exists()) return;
    const batch = writeBatch(db);
    batch.set(viewRef, {
      uid: viewer.uid,
      viewerName: viewer.displayName.slice(0, 64),
      viewerAvatar: (viewer.avatarUrl || '').slice(0, 200000),
      viewedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'stories', story.id), {
      viewsCount: increment(1),
    });
    await batch.commit();
  } catch {
    // Silent if story expired or deleted
  }
}

export async function loadStoryViews(storyId: string): Promise<StoryView[]> {
  try {
    const q = query(
      collection(db, 'stories', storyId, 'views'),
      orderBy('viewedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StoryView);
  } catch {
    return [];
  }
}

export async function deleteStory(storyId: string, videoChunks = 0): Promise<void> {
  try {
    const batch = writeBatch(db);
    if (videoChunks > 0) {
      const chunkSnap = await getDocs(
        query(collection(db, 'stories', storyId, 'chunks'), limit(35))
      );
      chunkSnap.docs.forEach((d) => batch.delete(d.ref));
    }
    batch.delete(doc(db, 'stories', storyId));
    await batch.commit();
    storyVideoCache.delete(storyId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `stories/${storyId}`);
  }
}

// --- CoolGram Stars Economy & Collectible NFT Gifts ---

export async function adminGrantStars(params: {
  adminUser: UserProfile;
  targetUser: UserProfile;
  amount: number;
  note?: string;
}): Promise<number> {
  const cleanAmount = Math.floor(params.amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount < 1 || cleanAmount > 10000000) {
    throw new Error(svcText('مقدار استارز نامعتبر است.', 'Invalid Stars amount.', 'كمية النجوم غير صالحة.'));
  }

  try {
    const targetRef = doc(db, 'users', params.targetUser.uid);
    const targetSnap = await getDoc(targetRef);
    const currentBal =
      targetSnap.exists() && typeof targetSnap.data().starsBalance === 'number'
        ? (targetSnap.data().starsBalance as number)
        : 0;
    const nextBalance = Math.min(100000000, currentBal + cleanAmount);

    const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = serverTimestamp();
    const batch = writeBatch(db);

    batch.update(targetRef, {
      starsBalance: nextBalance,
      updatedAt: now,
    });

    batch.set(doc(db, 'starTransactions', txId), {
      id: txId,
      fromUid: params.adminUser.uid,
      fromName: params.adminUser.displayName.slice(0, 64),
      toUid: params.targetUser.uid,
      toName: params.targetUser.displayName.slice(0, 64),
      amount: cleanAmount,
      kind: 'admin_grant',
      catalogId: 'stars',
      note: (params.note || '').trim().slice(0, 160),
      createdAt: now,
    });

    await batch.commit();
    userProfileCache.delete(params.targetUser.uid);
    return nextBalance;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.targetUser.uid}`);
  }
}

export async function sendStarsToUser(params: {
  sender: UserProfile;
  isSenderAdmin: boolean;
  recipient: UserProfile;
  amount: number;
  note?: string;
  postToChat?: boolean;
}): Promise<void> {
  const cleanAmount = Math.floor(params.amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount < 1 || cleanAmount > 10000000) {
    throw new Error(svcText('مقدار استارز نامعتبر است.', 'Invalid Stars amount.', 'كمية النجوم غير صالحة.'));
  }
  if (params.sender.uid === params.recipient.uid && !params.isSenderAdmin) {
    throw new Error(
      svcText(
        'نمی‌توانید به حساب خودتان استارز انتقال دهید.',
        'Cannot transfer Stars to your own account.',
        'لا يمكنك تحويل النجوم إلى حسابك.'
      )
    );
  }

  const cleanNote = (params.note || '').trim().slice(0, 160);

  if (params.isSenderAdmin) {
    await adminGrantStars({
      adminUser: params.sender,
      targetUser: params.recipient,
      amount: cleanAmount,
      note: cleanNote,
    });
  } else {
    try {
      const senderRef = doc(db, 'users', params.sender.uid);
      const targetRef = doc(db, 'users', params.recipient.uid);
      const txId = `tx_tip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      await runTransaction(db, async (tx) => {
        const senderSnap = await tx.get(senderRef);
        const senderBal =
          senderSnap.exists() && typeof senderSnap.data().starsBalance === 'number'
            ? (senderSnap.data().starsBalance as number)
            : 0;

        if (senderBal < cleanAmount) {
          throw new Error(
            svcText(
              'موجودی استارز شما کافی نیست.',
              'Insufficient Stars balance.',
              'رصيد النجوم غير كافٍ.'
            )
          );
        }

        const now = serverTimestamp();
        tx.update(senderRef, {
          starsBalance: senderBal - cleanAmount,
          updatedAt: now,
        });
        tx.update(targetRef, {
          starsBalance: increment(cleanAmount),
          updatedAt: now,
        });
        tx.set(doc(db, 'starTransactions', txId), {
          id: txId,
          fromUid: params.sender.uid,
          fromName: params.sender.displayName.slice(0, 64),
          toUid: params.recipient.uid,
          toName: params.recipient.displayName.slice(0, 64),
          amount: cleanAmount,
          kind: 'p2p_tip',
          catalogId: 'stars',
          note: cleanNote,
          createdAt: now,
        });
      });

      userProfileCache.delete(params.sender.uid);
      userProfileCache.delete(params.recipient.uid);
    } catch (err) {
      if (err instanceof Error && !('code' in err)) throw err;
      handleFirestoreError(err, OperationType.WRITE, `users/${params.recipient.uid}`);
    }
  }

  if (params.postToChat && params.sender.uid !== params.recipient.uid) {
    try {
      const directChatId = await startDirectChat(params.sender, params.recipient);
      await sendChatMessage({
        chatId: directChatId,
        chatType: 'direct',
        sender: params.sender,
        peerUid: params.recipient.uid,
        text: cleanNote,
        attachmentType: 'gift',
        attachmentName: encodeGiftAttachmentMeta({
          kind: params.isSenderAdmin ? 'admin_grant' : 'p2p_tip',
          catalogId: 'stars',
          serialNumber: 0,
          priceStars: cleanAmount,
          rarity: 'legendary',
          emoji: '⭐',
        }),
        attachmentMime: 'stars|amber_sun',
        attachmentSize: cleanAmount,
        attachmentData: '',
        isEncryptedPayload: false,
      });
    } catch {
      // Balance transfer already committed cleanly
    }
  }
}

export async function buyOrGiftNft(params: {
  sender: UserProfile;
  isSenderAdmin: boolean;
  recipient: UserProfile;
  item: NftGiftCatalogItem;
  message?: string;
  isAnonymous?: boolean;
  chatId?: string;
  chatType?: ChatType;
}): Promise<OwnedNftGift> {
  const isSelfBuy = params.recipient.uid === params.sender.uid;
  const cleanMsg = (params.message || '').trim().slice(0, 200);
  const giftId = `nft_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const serialNumber = Math.floor(
    1 + Math.random() * Math.min(params.item.editionSupply, 99999)
  );
  const now = serverTimestamp();

  try {
    const batch = writeBatch(db);

    if (!params.isSenderAdmin) {
      const senderRef = doc(db, 'users', params.sender.uid);
      const senderSnap = await getDoc(senderRef);
      const senderBal =
        senderSnap.exists() && typeof senderSnap.data().starsBalance === 'number'
          ? (senderSnap.data().starsBalance as number)
          : 0;
      if (senderBal < params.item.priceStars) {
        throw new Error(
          svcText(
            'موجودی استارز شما برای خرید این NFT کافی نیست.',
            'Not enough Stars to purchase this NFT.',
            'رصيد النجوم غير كافٍ لشراء هذه القطعة.'
          )
        );
      }
      batch.update(senderRef, {
        starsBalance: senderBal - params.item.priceStars,
        updatedAt: now,
      });
    }

    const nftPayload = {
      id: giftId,
      catalogId: params.item.id,
      title: params.item.titleEn.slice(0, 60),
      emoji: params.item.emoji,
      rarity: params.item.rarity,
      backdrop: params.item.backdrop,
      serialNumber,
      priceStars: params.item.priceStars,
      ownerId: params.recipient.uid,
      senderId: params.sender.uid,
      senderName: params.sender.displayName.slice(0, 64),
      isAnonymous: Boolean(params.isAnonymous),
      message: cleanMsg,
      isPinnedOnProfile: false,
      createdAt: now,
      updatedAt: now,
    };

    batch.set(doc(db, 'nftGifts', giftId), nftPayload);

    batch.set(doc(db, 'starTransactions', txId), {
      id: txId,
      fromUid: params.sender.uid,
      fromName: params.sender.displayName.slice(0, 64),
      toUid: params.recipient.uid,
      toName: params.recipient.displayName.slice(0, 64),
      amount: params.item.priceStars,
      kind: isSelfBuy ? 'nft_buy' : 'nft_gift',
      catalogId: params.item.id,
      note: cleanMsg.slice(0, 160),
      createdAt: now,
    });

    await batch.commit();
    userProfileCache.delete(params.sender.uid);

    // Post gift bubble into chat when gifting a friend or sending in a chat
    if (!isSelfBuy || params.chatId) {
      try {
        const targetChatId =
          params.chatId || (await startDirectChat(params.sender, params.recipient));
        const targetChatType: ChatType = params.chatType || 'direct';
        await sendChatMessage({
          chatId: targetChatId,
          chatType: targetChatType,
          sender: params.sender,
          peerUid: targetChatType === 'direct' ? params.recipient.uid : undefined,
          text: cleanMsg,
          attachmentType: 'gift',
          attachmentName: encodeGiftAttachmentMeta({
            kind: isSelfBuy ? 'nft_buy' : 'nft_gift',
            catalogId: params.item.id,
            serialNumber,
            priceStars: params.item.priceStars,
            rarity: params.item.rarity,
            emoji: params.item.emoji,
          }),
          attachmentMime: `${giftId}|${params.item.backdrop}`.slice(0, 120),
          attachmentSize: params.item.priceStars,
          attachmentData: '',
          isEncryptedPayload: false,
        });
      } catch {
        // NFT purchase succeeded even if chat notification failed
      }
    }

    return {
      ...nftPayload,
      createdAt: null,
      updatedAt: null,
    };
  } catch (err) {
    if (err instanceof Error && !('code' in err)) throw err;
    handleFirestoreError(err, OperationType.CREATE, `nftGifts/${giftId}`);
  }
}

export async function transferNftGift(params: {
  owner: UserProfile;
  recipient: UserProfile;
  gift: OwnedNftGift;
  message?: string;
}): Promise<void> {
  if (params.owner.uid === params.recipient.uid) return;
  const cleanMsg = (params.message || '').trim().slice(0, 200);
  const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = serverTimestamp();

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'nftGifts', params.gift.id), {
      ownerId: params.recipient.uid,
      senderId: params.owner.uid,
      senderName: params.owner.displayName.slice(0, 64),
      isAnonymous: false,
      message: cleanMsg,
      isPinnedOnProfile: false,
      updatedAt: now,
    });

    if (
      params.owner.featuredGiftEmoji === params.gift.emoji &&
      params.owner.featuredGiftTitle === params.gift.title
    ) {
      batch.update(doc(db, 'users', params.owner.uid), {
        featuredGiftEmoji: '',
        featuredGiftTitle: '',
        updatedAt: now,
      });
      batch.set(
        doc(db, 'publicProfiles', params.owner.uid),
        buildPublicProfileDoc(
          {
            ...params.owner,
            featuredGiftEmoji: '',
            featuredGiftTitle: '',
          },
          now
        )
      );
    }

    batch.set(doc(db, 'starTransactions', txId), {
      id: txId,
      fromUid: params.owner.uid,
      fromName: params.owner.displayName.slice(0, 64),
      toUid: params.recipient.uid,
      toName: params.recipient.displayName.slice(0, 64),
      amount: params.gift.priceStars,
      kind: 'nft_transfer',
      catalogId: params.gift.catalogId,
      note: cleanMsg.slice(0, 160),
      createdAt: now,
    });

    await batch.commit();

    try {
      const directChatId = await startDirectChat(params.owner, params.recipient);
      await sendChatMessage({
        chatId: directChatId,
        chatType: 'direct',
        sender: params.owner,
        peerUid: params.recipient.uid,
        text: cleanMsg,
        attachmentType: 'gift',
        attachmentName: encodeGiftAttachmentMeta({
          kind: 'nft_transfer',
          catalogId: params.gift.catalogId,
          serialNumber: params.gift.serialNumber,
          priceStars: params.gift.priceStars,
          rarity: params.gift.rarity,
          emoji: params.gift.emoji,
        }),
        attachmentMime: `${params.gift.id}|${params.gift.backdrop}`.slice(0, 120),
        attachmentSize: params.gift.priceStars,
        attachmentData: '',
        isEncryptedPayload: false,
      });
    } catch {
      // Transfer succeeded cleanly
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `nftGifts/${params.gift.id}`);
  }
}

export async function togglePinNftGift(
  owner: UserProfile,
  gift: OwnedNftGift
): Promise<boolean> {
  const nextPinned = !gift.isPinnedOnProfile;
  const now = serverTimestamp();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'nftGifts', gift.id), {
      isPinnedOnProfile: nextPinned,
      updatedAt: now,
    });
    batch.update(doc(db, 'users', owner.uid), {
      featuredGiftEmoji: nextPinned ? gift.emoji.slice(0, 16) : '',
      featuredGiftTitle: nextPinned ? gift.title.slice(0, 40) : '',
      updatedAt: now,
    });
    batch.set(
      doc(db, 'publicProfiles', owner.uid),
      buildPublicProfileDoc(
        {
          ...owner,
          featuredGiftEmoji: nextPinned ? gift.emoji.slice(0, 16) : '',
          featuredGiftTitle: nextPinned ? gift.title.slice(0, 40) : '',
        },
        now
      )
    );
    await batch.commit();
    userProfileCache.delete(owner.uid);
    return nextPinned;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `nftGifts/${gift.id}`);
  }
}

export async function loadUserNftGifts(ownerUid: string): Promise<OwnedNftGift[]> {
  try {
    const q = query(
      collection(db, 'nftGifts'),
      where('ownerId', '==', ownerUid),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as OwnedNftGift)
      .sort((a, b) => {
        if (a.isPinnedOnProfile !== b.isPinnedOnProfile) {
          return a.isPinnedOnProfile ? -1 : 1;
        }
        return (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0);
      });
  } catch {
    return [];
  }
}

export async function loadMyStarTransactions(uid: string): Promise<StarTransaction[]> {
  try {
    const [sentSnap, recvSnap] = await Promise.all([
      getDocs(query(collection(db, 'starTransactions'), where('fromUid', '==', uid), limit(30))),
      getDocs(query(collection(db, 'starTransactions'), where('toUid', '==', uid), limit(30))),
    ]);
    const map = new Map<string, StarTransaction>();
    [...sentSnap.docs, ...recvSnap.docs].forEach((d) => {
      const tx = d.data() as StarTransaction;
      map.set(tx.id, tx);
    });
    return Array.from(map.values()).sort(
      (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
    );
  } catch {
    return [];
  }
}

// --- 1. NFT-Synced Profile Theme ---

export async function setProfileThemeBackdrop(uid: string, backdropId: string): Promise<void> {
  try {
    const existingSnap = await readDocServerFirst(doc(db, 'users', uid));
    const existingData = existingSnap.exists() ? (existingSnap.data() as UserProfile) : null;
    const cleanBackdrop = backdropId.slice(0, 40);
    await commitBatchWithRetry(
      (batch) => {
        const now = serverTimestamp();
        batch.update(doc(db, 'users', uid), {
          profileThemeBackdrop: cleanBackdrop,
          updatedAt: now,
        });
        if (existingData) {
          batch.set(
            doc(db, 'publicProfiles', uid),
            buildPublicProfileDoc({ ...existingData, profileThemeBackdrop: cleanBackdrop }, now)
          );
        }
      },
      { timeoutMs: 15000, maxAttempts: 3 }
    );
    userProfileCache.delete(uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

// --- 2. Star Reactions & Paid/Locked Channel Posts ---

export async function sendStarReactionToMessage(params: {
  chatId: string;
  message: ChatMessage;
  sender: UserProfile;
  isSenderAdmin: boolean;
  starsCount: number;
}): Promise<void> {
  const amount = Math.max(1, Math.min(1000, Math.floor(params.starsCount)));
  if (!params.isSenderAdmin && params.message.senderId === params.sender.uid) {
    throw new Error(
      svcText(
        'نمی‌توانید به پیام خودتان ری‌اکشن استارز بدهید.',
        'You cannot send Star reactions to your own message.',
        'لا يمكنك إرسال تفاعل نجوم إلى رسالتك.'
      )
    );
  }

  try {
    const msgRef = doc(db, 'chats', params.chatId, 'messages', params.message.id);
    const authorRef = doc(db, 'users', params.message.senderId);
    const authorPubRef = doc(db, 'publicProfiles', params.message.senderId);
    const senderRef = doc(db, 'users', params.sender.uid);
    const txId = `tx_rx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    await runTransaction(db, async (tx) => {
      const authorExists =
        params.message.senderId !== params.sender.uid
          ? (await tx.get(authorPubRef)).exists()
          : false;

      if (!params.isSenderAdmin) {
        const senderSnap = await tx.get(senderRef);
        const senderBal =
          senderSnap.exists() && typeof senderSnap.data().starsBalance === 'number'
            ? (senderSnap.data().starsBalance as number)
            : 0;
        if (senderBal < amount) {
          throw new Error(
            svcText('موجودی استارز شما کافی نیست.', 'Insufficient Stars balance.', 'رصيد النجوم غير كافٍ.')
          );
        }
        const now = serverTimestamp();
        tx.update(senderRef, {
          starsBalance: senderBal - amount,
          updatedAt: now,
        });
        if (authorExists) {
          tx.update(authorRef, {
            starsBalance: increment(amount),
            updatedAt: now,
          });
        }
        tx.update(msgRef, {
          starReactionsTotal: increment(amount),
          updatedAt: now,
        });
        tx.set(doc(db, 'starTransactions', txId), {
          id: txId,
          fromUid: params.sender.uid,
          fromName: params.sender.displayName.slice(0, 64),
          toUid: params.message.senderId,
          toName: params.message.senderName.slice(0, 64),
          amount,
          kind: 'star_reaction',
          catalogId: 'stars',
          note: (params.message.text || '⭐').slice(0, 120),
          createdAt: now,
        });
      } else {
        const now = serverTimestamp();
        if (params.message.senderId !== params.sender.uid && authorExists) {
          tx.update(authorRef, {
            starsBalance: increment(amount),
            updatedAt: now,
          });
        }
        tx.update(msgRef, {
          starReactionsTotal: increment(amount),
          updatedAt: now,
        });
        tx.set(doc(db, 'starTransactions', txId), {
          id: txId,
          fromUid: params.sender.uid,
          fromName: params.sender.displayName.slice(0, 64),
          toUid: params.message.senderId,
          toName: params.message.senderName.slice(0, 64),
          amount,
          kind: 'star_reaction',
          catalogId: 'stars',
          note: (params.message.text || '⭐').slice(0, 120),
          createdAt: now,
        });
      }
    });

    userProfileCache.delete(params.sender.uid);
    userProfileCache.delete(params.message.senderId);
  } catch (err) {
    if (err instanceof Error && !('code' in err)) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `chats/${params.chatId}/messages/${params.message.id}`);
  }
}

const unlockedCacheKey = (uid: string, chatId: string) => `cg_unlock_${uid}_${chatId}`;

export function readLocalUnlockedIds(uid: string, chatId: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(unlockedCacheKey(uid, chatId));
    const arr = raw ? (JSON.parse(raw) as string[]) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function writeLocalUnlockedId(uid: string, chatId: string, messageId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const set = readLocalUnlockedIds(uid, chatId);
    set.add(messageId);
    window.localStorage.setItem(unlockedCacheKey(uid, chatId), JSON.stringify(Array.from(set).slice(-300)));
  } catch {
    // Ignore storage quota
  }
}

export async function syncUnlockedMessagesForChat(
  chatId: string,
  lockedMessageIds: string[],
  uid: string
): Promise<Set<string>> {
  const local = readLocalUnlockedIds(uid, chatId);
  const toCheck = lockedMessageIds.filter((id) => !local.has(id)).slice(0, 20);
  if (toCheck.length === 0) return local;
  try {
    const results = await Promise.all(
      toCheck.map((msgId) =>
        getDoc(doc(db, 'chats', chatId, 'messages', msgId, 'unlocks', uid))
      )
    );
    results.forEach((snap, idx) => {
      if (snap.exists()) {
        const id = toCheck[idx];
        local.add(id);
        writeLocalUnlockedId(uid, chatId, id);
      }
    });
  } catch {
    // Non-fatal
  }
  return local;
}

export async function unlockPaidMessage(params: {
  chatId: string;
  message: ChatMessage;
  buyer: UserProfile;
  isBuyerAdmin: boolean;
}): Promise<void> {
  const price = Math.max(0, Math.floor(params.message.unlockPriceStars || 0));
  if (price <= 0) return;

  const unlockRef = doc(
    db,
    'chats',
    params.chatId,
    'messages',
    params.message.id,
    'unlocks',
    params.buyer.uid
  );

  try {
    const existingUnlock = await getDoc(unlockRef);
    if (existingUnlock.exists()) {
      writeLocalUnlockedId(params.buyer.uid, params.chatId, params.message.id);
      return;
    }

    const now = serverTimestamp();
    const batch = writeBatch(db);
    const isSelf = params.message.senderId === params.buyer.uid;
    const effectivePrice = params.isBuyerAdmin || isSelf ? 0 : price;

    if (!params.isBuyerAdmin && !isSelf) {
      const buyerRef = doc(db, 'users', params.buyer.uid);
      const authorRef = doc(db, 'users', params.message.senderId);
      const authorPubRef = doc(db, 'publicProfiles', params.message.senderId);
      const [buyerSnap, authorPubSnap] = await Promise.all([
        getDoc(buyerRef),
        getDoc(authorPubRef),
      ]);
      const buyerBal =
        buyerSnap.exists() && typeof buyerSnap.data().starsBalance === 'number'
          ? (buyerSnap.data().starsBalance as number)
          : 0;

      if (buyerBal < price) {
        throw new Error(
          svcText('موجودی استارز شما برای بازگشایی کافی نیست.', 'Not enough Stars to unlock this post.', 'رصيد النجوم غير كافٍ لفتح المنشور.')
        );
      }

      batch.update(buyerRef, {
        starsBalance: buyerBal - price,
        updatedAt: now,
      });
      if (authorPubSnap.exists()) {
        batch.update(authorRef, {
          starsBalance: increment(price),
          updatedAt: now,
        });
      }
    }

    batch.set(unlockRef, {
      uid: params.buyer.uid,
      paidStars: effectivePrice,
      unlockedAt: now,
    });

    batch.update(doc(db, 'chats', params.chatId, 'messages', params.message.id), {
      unlocksCount: increment(1),
      updatedAt: now,
    });

    if (effectivePrice > 0) {
      const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      batch.set(doc(db, 'starTransactions', txId), {
        id: txId,
        fromUid: params.buyer.uid,
        fromName: params.buyer.displayName.slice(0, 64),
        toUid: params.message.senderId,
        toName: params.message.senderName.slice(0, 64),
        amount: effectivePrice,
        kind: 'paid_post_unlock',
        catalogId: 'stars',
        note: (params.message.lockedPreviewText || params.message.text || 'Paid post').slice(0, 120),
        createdAt: now,
      });
    }

    await batch.commit();
    writeLocalUnlockedId(params.buyer.uid, params.chatId, params.message.id);
    userProfileCache.delete(params.buyer.uid);
    userProfileCache.delete(params.message.senderId);
  } catch (err) {
    if (err instanceof Error && !('code' in err)) throw err;
    handleFirestoreError(err, OperationType.WRITE, `chats/${params.chatId}/messages/${params.message.id}/unlocks/${params.buyer.uid}`);
  }
}

// --- 3. P2P NFT Marketplace ---

export async function listNftForSale(giftId: string, priceStars: number): Promise<void> {
  const cleanPrice = Math.max(1, Math.min(1000000, Math.floor(priceStars)));
  try {
    await updateDoc(doc(db, 'nftGifts', giftId), {
      isListedForSale: true,
      listingPriceStars: cleanPrice,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `nftGifts/${giftId}`);
  }
}

export async function delistNftFromSale(giftId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'nftGifts', giftId), {
      isListedForSale: false,
      listingPriceStars: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `nftGifts/${giftId}`);
  }
}

export async function loadP2PNftListings(): Promise<OwnedNftGift[]> {
  try {
    const q = query(
      collection(db, 'nftGifts'),
      where('isListedForSale', '==', true),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as OwnedNftGift)
      .filter((g) => (g.listingPriceStars || 0) > 0)
      .sort((a, b) => (b.updatedAt?.toMillis() || 0) - (a.updatedAt?.toMillis() || 0));
  } catch {
    return [];
  }
}

export async function buyListedNft(params: {
  buyer: UserProfile;
  isBuyerAdmin: boolean;
  gift: OwnedNftGift;
}): Promise<OwnedNftGift> {
  const price = Math.max(1, Math.floor(params.gift.listingPriceStars || 0));
  if (params.gift.ownerId === params.buyer.uid) {
    throw new Error(svcText('شما مالک فعلی این NFT هستید.', 'You already own this NFT.', 'أنت المالك الحالي لهذا NFT.'));
  }

  try {
    const now = serverTimestamp();
    const batch = writeBatch(db);
    const sellerRef = doc(db, 'users', params.gift.ownerId);
    const sellerPubRef = doc(db, 'publicProfiles', params.gift.ownerId);
    const buyerRef = doc(db, 'users', params.buyer.uid);
    const [buyerSnap, sellerPubSnap] = await Promise.all([
      getDoc(buyerRef),
      getDoc(sellerPubRef),
    ]);

    const sellerName = sellerPubSnap.exists()
      ? ((sellerPubSnap.data().displayName as string) || 'CoolGram User')
      : 'CoolGram User';

    if (!params.isBuyerAdmin) {
      const buyerBal =
        buyerSnap.exists() && typeof buyerSnap.data().starsBalance === 'number'
          ? (buyerSnap.data().starsBalance as number)
          : 0;
      if (buyerBal < price) {
        throw new Error(
          svcText('موجودی استارز شما کافی نیست.', 'Insufficient Stars balance.', 'رصيد النجوم غير كافٍ.')
        );
      }
      batch.update(buyerRef, {
        starsBalance: buyerBal - price,
        updatedAt: now,
      });
    }

    if (sellerPubSnap.exists()) {
      batch.update(sellerRef, {
        starsBalance: increment(price),
        updatedAt: now,
      });
    }

    batch.update(doc(db, 'nftGifts', params.gift.id), {
      ownerId: params.buyer.uid,
      senderId: params.gift.ownerId,
      senderName: sellerName.slice(0, 64),
      isAnonymous: false,
      message: '',
      isPinnedOnProfile: false,
      isListedForSale: false,
      listingPriceStars: 0,
      updatedAt: now,
    });

    const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    batch.set(doc(db, 'starTransactions', txId), {
      id: txId,
      fromUid: params.buyer.uid,
      fromName: params.buyer.displayName.slice(0, 64),
      toUid: params.gift.ownerId,
      toName: sellerName.slice(0, 64),
      amount: price,
      kind: 'nft_market_buy',
      catalogId: params.gift.catalogId,
      note: `P2P #${params.gift.serialNumber}`,
      createdAt: now,
    });

    await batch.commit();
    userProfileCache.delete(params.buyer.uid);
    userProfileCache.delete(params.gift.ownerId);

    return {
      ...params.gift,
      ownerId: params.buyer.uid,
      senderId: params.gift.ownerId,
      senderName: sellerName,
      isListedForSale: false,
      listingPriceStars: 0,
      isPinnedOnProfile: false,
    };
  } catch (err) {
    if (err instanceof Error && !('code' in err)) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `nftGifts/${params.gift.id}`);
  }
}

// --- 4. Channel & Group Stars Giveaways ---

export async function createChannelGiveaway(params: {
  chat: Chat;
  creator: UserProfile;
  isCreatorAdmin: boolean;
  title: string;
  prizeStars: number;
  winnersCount: number;
  durationMinutes: number;
  topicId?: string;
}): Promise<GiveawayItem> {
  if (params.chat.type !== 'group' && params.chat.type !== 'channel') {
    throw new Error(svcText('قرعه‌کشی فقط در گروه و کانال قابل ایجاد است.', 'Giveaways are only available in groups and channels.', 'السحب متاح فقط في المجموعات والقنوات.'));
  }
  const prizeStars = Math.max(1, Math.min(100000, Math.floor(params.prizeStars)));
  const winnersCount = Math.max(1, Math.min(10, Math.floor(params.winnersCount)));
  const totalEscrowStars = prizeStars * winnersCount;
  const durationMinutes = Math.max(1, Math.min(43200, Math.floor(params.durationMinutes)));
  const cleanTitle =
    params.title.trim().slice(0, 120) ||
    svcText(`قرعه‌کشی ${totalEscrowStars} استارز`, `${totalEscrowStars} Stars Giveaway`, `سحب ${totalEscrowStars} نجمة`);

  const giveawayId = `gw_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = serverTimestamp();
  const endsAt = Timestamp.fromMillis(Date.now() + durationMinutes * 60 * 1000);

  try {
    const batch = writeBatch(db);
    if (!params.isCreatorAdmin) {
      const creatorRef = doc(db, 'users', params.creator.uid);
      const creatorSnap = await getDoc(creatorRef);
      const bal =
        creatorSnap.exists() && typeof creatorSnap.data().starsBalance === 'number'
          ? (creatorSnap.data().starsBalance as number)
          : 0;
      if (bal < totalEscrowStars) {
        throw new Error(
          svcText('موجودی استارز برای تأمین جایزه قرعه‌کشی کافی نیست.', 'Insufficient Stars to fund this giveaway.', 'رصيد النجوم غير كافٍ لتمويل السحب.')
        );
      }
      batch.update(creatorRef, {
        starsBalance: bal - totalEscrowStars,
        updatedAt: now,
      });
    }

    const payload = {
      id: giveawayId,
      chatId: params.chat.id,
      chatTitle: params.chat.title.slice(0, 80) || 'CoolGram',
      chatType: params.chat.type,
      creatorId: params.creator.uid,
      creatorName: params.creator.displayName.slice(0, 64),
      title: cleanTitle,
      prizeStars,
      winnersCount,
      totalEscrowStars,
      status: 'active' as const,
      participantUids: [] as string[],
      participantsCount: 0,
      winnerUids: [] as string[],
      claimedUids: [] as string[],
      endsAt,
      createdAt: now,
      updatedAt: now,
    };

    batch.set(doc(db, 'giveaways', giveawayId), payload);

    const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    batch.set(doc(db, 'starTransactions', txId), {
      id: txId,
      fromUid: params.creator.uid,
      fromName: params.creator.displayName.slice(0, 64),
      toUid: params.creator.uid,
      toName: params.chat.title.slice(0, 64) || 'Giveaway',
      amount: totalEscrowStars,
      kind: 'giveaway_create',
      catalogId: 'stars',
      note: cleanTitle.slice(0, 120),
      createdAt: now,
    });

    await batch.commit();
    userProfileCache.delete(params.creator.uid);

    await sendChatMessage({
      chatId: params.chat.id,
      chatType: params.chat.type,
      sender: params.creator,
      text: cleanTitle,
      attachmentType: 'giveaway',
      attachmentName: giveawayId,
      attachmentMime: `${prizeStars}|${winnersCount}`,
      attachmentSize: totalEscrowStars,
      attachmentData: '',
      isEncryptedPayload: false,
      topicId: params.topicId,
    });

    return {
      ...payload,
      createdAt: null,
      updatedAt: null,
    };
  } catch (err) {
    if (err instanceof Error && !('code' in err)) throw err;
    handleFirestoreError(err, OperationType.CREATE, `giveaways/${giveawayId}`);
  }
}

export function subscribeGiveaway(
  giveawayId: string,
  cb: (giveaway: GiveawayItem | null) => void
): () => void {
  if (!giveawayId) {
    cb(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'giveaways', giveawayId),
    (snap) => {
      cb(snap.exists() ? (snap.data() as GiveawayItem) : null);
    },
    () => cb(null)
  );
}

export async function joinGiveaway(giveaway: GiveawayItem, uid: string): Promise<void> {
  if (giveaway.status !== 'active') return;
  if (giveaway.participantUids.includes(uid)) return;
  if (giveaway.participantUids.length >= 200) {
    throw new Error(svcText('ظرفیت قرعه‌کشی تکمیل شده است.', 'Giveaway reached participant limit.', 'اكتمل عدد المشاركين في السحب.'));
  }
  try {
    await updateDoc(doc(db, 'giveaways', giveaway.id), {
      participantUids: [...giveaway.participantUids, uid],
      participantsCount: giveaway.participantsCount + 1,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `giveaways/${giveaway.id}`);
  }
}

export async function drawGiveawayWinners(giveaway: GiveawayItem): Promise<string[]> {
  if (giveaway.status !== 'active') return giveaway.winnerUids;
  const pool = [...giveaway.participantUids];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const winners = pool.slice(0, Math.min(giveaway.winnersCount, pool.length));
  try {
    await updateDoc(doc(db, 'giveaways', giveaway.id), {
      status: 'ended',
      winnerUids: winners,
      updatedAt: serverTimestamp(),
    });
    return winners;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `giveaways/${giveaway.id}`);
  }
}

export async function claimGiveawayPrize(params: {
  giveaway: GiveawayItem;
  winner: UserProfile;
  isWinnerAdmin: boolean;
}): Promise<number> {
  if (params.giveaway.status !== 'ended') return 0;
  if (!params.giveaway.winnerUids.includes(params.winner.uid)) return 0;
  if (params.giveaway.claimedUids.includes(params.winner.uid)) return 0;

  try {
    const now = serverTimestamp();
    const batch = writeBatch(db);
    const gwRef = doc(db, 'giveaways', params.giveaway.id);
    const userRef = doc(db, 'users', params.winner.uid);

    batch.update(gwRef, {
      claimedUids: [...params.giveaway.claimedUids, params.winner.uid],
      updatedAt: now,
    });

    if (!params.isWinnerAdmin) {
      const userSnap = await getDoc(userRef);
      const currentBal =
        userSnap.exists() && typeof userSnap.data().starsBalance === 'number'
          ? (userSnap.data().starsBalance as number)
          : 0;
      batch.update(userRef, {
        starsBalance: Math.min(100000000, currentBal + params.giveaway.prizeStars),
        lastClaimRef: `giveaway_${params.giveaway.id}`,
        updatedAt: now,
      });
    }

    const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    batch.set(doc(db, 'starTransactions', txId), {
      id: txId,
      fromUid: params.giveaway.creatorId,
      fromName: params.giveaway.creatorName.slice(0, 64),
      toUid: params.winner.uid,
      toName: params.winner.displayName.slice(0, 64),
      amount: params.giveaway.prizeStars,
      kind: 'giveaway_win',
      catalogId: 'stars',
      note: params.giveaway.title.slice(0, 120),
      createdAt: now,
    });

    await batch.commit();
    userProfileCache.delete(params.winner.uid);
    return params.giveaway.prizeStars;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `giveaways/${params.giveaway.id}`);
  }
}

// --- 5. Animated Chance Dice & 2-Player Duels ---

function secureRandomInt(maxInclusive: number): number {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / maxInclusive) * maxInclusive;
    let rand = 0;
    do {
      globalThis.crypto.getRandomValues(buf);
      rand = buf[0];
    } while (rand >= limit);
    return (rand % maxInclusive) + 1;
  }
  return Math.floor(1 + Math.random() * maxInclusive);
}

export function rollDiceValue(emoji: DiceEmoji): number {
  if (emoji === '🎰') return secureRandomInt(64);
  if (emoji === '⚽') return secureRandomInt(5);
  return secureRandomInt(6);
}

export function isDiceJackpot(emoji: DiceEmoji, value: number): boolean {
  if (emoji === '🎰') return value === 64 || value === 1 || value === 22 || value === 43;
  if (emoji === '⚽') return value >= 4;
  return value === 6;
}

export async function sendChanceDiceMessage(params: {
  chatId: string;
  chatType: ChatType;
  sender: UserProfile;
  peerUid?: string;
  emoji: DiceEmoji;
  topicId?: string;
}): Promise<{ value: number; isJackpot: boolean }> {
  const value = rollDiceValue(params.emoji);
  const jackpot = isDiceJackpot(params.emoji, value);
  await sendChatMessage({
    chatId: params.chatId,
    chatType: params.chatType,
    sender: params.sender,
    peerUid: params.peerUid,
    text: `${params.emoji} ${value}`,
    attachmentType: 'dice',
    attachmentName: params.emoji,
    attachmentMime: jackpot ? 'jackpot' : 'normal',
    attachmentSize: value,
    attachmentData: '',
    isEncryptedPayload: false,
    topicId: params.topicId,
  });
  return { value, isJackpot: jackpot };
}

export async function createDiceDuel(params: {
  chatId: string;
  chatType: ChatType;
  creator: UserProfile;
  isCreatorAdmin: boolean;
  peerUid?: string;
  emoji: DiceEmoji;
  stakeStars: number;
  topicId?: string;
}): Promise<DiceDuel> {
  const stakeStars = Math.max(0, Math.min(50000, Math.floor(params.stakeStars)));
  const duelId = `duel_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const creatorRoll = rollDiceValue(params.emoji);

  const duelPayload = {
    id: duelId,
    chatId: params.chatId,
    creatorId: params.creator.uid,
    creatorName: params.creator.displayName.slice(0, 64),
    emoji: params.emoji,
    stakeStars,
    creatorRoll,
    challengerId: '',
    challengerName: '',
    challengerRoll: 0,
    winnerId: '',
    status: 'open' as const,
    claimedByCreator: false,
    claimedByChallenger: false,
  };

  try {
    const creatorRef = doc(db, 'users', params.creator.uid);
    const duelRef = doc(db, 'diceDuels', duelId);
    const stakeTxId = `tx_duel_stake_${duelId}_${params.creator.uid}`;

    await runTransaction(db, async (tx) => {
      if (!params.isCreatorAdmin && stakeStars > 0) {
        const snap = await tx.get(creatorRef);
        const bal =
          snap.exists() && typeof snap.data().starsBalance === 'number'
            ? (snap.data().starsBalance as number)
            : 0;
        if (bal < stakeStars) {
          throw new Error(
            svcText('موجودی استارز برای شرکت در دوئل کافی نیست.', 'Not enough Stars for this duel stake.', 'رصيد النجوم غير كافٍ لهذه المبارزة.')
          );
        }
        tx.update(creatorRef, {
          starsBalance: bal - stakeStars,
          updatedAt: serverTimestamp(),
        });
      }

      const now = serverTimestamp();
      tx.set(duelRef, {
        ...duelPayload,
        createdAt: now,
        updatedAt: now,
      });

      if (stakeStars > 0) {
        tx.set(doc(db, 'starTransactions', stakeTxId), {
          id: stakeTxId,
          fromUid: params.creator.uid,
          fromName: params.creator.displayName.slice(0, 64),
          toUid: params.creator.uid,
          toName: `Duel ${params.emoji}`,
          amount: stakeStars,
          kind: 'duel_stake',
          catalogId: 'stars',
          note: `${params.emoji} ${stakeStars} ⭐`,
          createdAt: now,
        });
      }
    });

    userProfileCache.delete(params.creator.uid);

    await sendChatMessage({
      chatId: params.chatId,
      chatType: params.chatType,
      sender: params.creator,
      peerUid: params.peerUid,
      text: `${params.emoji} ${stakeStars > 0 ? `${stakeStars} ⭐` : ''}`.trim(),
      attachmentType: 'dice_duel',
      attachmentName: duelId,
      attachmentMime: params.emoji,
      attachmentSize: stakeStars,
      attachmentData: '',
      isEncryptedPayload: false,
      topicId: params.topicId,
    });

    return {
      ...duelPayload,
      createdAt: null,
      updatedAt: null,
    };
  } catch (err) {
    if (err instanceof Error && !('code' in err)) throw err;
    handleFirestoreError(err, OperationType.CREATE, `diceDuels/${duelId}`);
  }
}

export function subscribeDiceDuel(
  duelId: string,
  cb: (duel: DiceDuel | null) => void
): () => void {
  if (!duelId) {
    cb(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'diceDuels', duelId),
    (snap) => {
      cb(snap.exists() ? (snap.data() as DiceDuel) : null);
    },
    () => cb(null)
  );
}

export async function acceptAndRollDiceDuel(params: {
  duel: DiceDuel;
  challenger: UserProfile;
  isChallengerAdmin: boolean;
}): Promise<DiceDuel> {
  if (params.duel.creatorId === params.challenger.uid) {
    throw new Error(svcText('حریف باید کاربر دیگری باشد.', 'Wait for another player to accept.', 'يجب أن يقبل لاعب آخر.'));
  }

  try {
    const duelRef = doc(db, 'diceDuels', params.duel.id);
    const challengerRef = doc(db, 'users', params.challenger.uid);
    const stakeTxId = `tx_duel_stake_${params.duel.id}_${params.challenger.uid}`;
    let settledDuel: DiceDuel = params.duel;

    await runTransaction(db, async (tx) => {
      const freshSnap = await tx.get(duelRef);
      if (!freshSnap.exists()) {
        throw new Error(svcText('دوئل یافت نشد.', 'Duel not found.', 'المبارزة غير موجودة.'));
      }
      const fresh = freshSnap.data() as DiceDuel;
      if (fresh.status !== 'open') {
        settledDuel = fresh;
        return;
      }
      if (fresh.creatorId === params.challenger.uid) {
        throw new Error(svcText('حریف باید کاربر دیگری باشد.', 'Wait for another player to accept.', 'يجب أن يقبل لاعب آخر.'));
      }

      if (!params.isChallengerAdmin && fresh.stakeStars > 0) {
        const snap = await tx.get(challengerRef);
        const bal =
          snap.exists() && typeof snap.data().starsBalance === 'number'
            ? (snap.data().starsBalance as number)
            : 0;
        if (bal < fresh.stakeStars) {
          throw new Error(
            svcText('موجودی استارز شما برای پذیرش دوئل کافی نیست.', 'Insufficient Stars to accept this duel.', 'رصيد النجوم غير كافٍ لقبول المبارزة.')
          );
        }
        tx.update(challengerRef, {
          starsBalance: bal - fresh.stakeStars,
          updatedAt: serverTimestamp(),
        });
      }

      const challengerRoll = rollDiceValue(fresh.emoji);
      const winnerId =
        challengerRoll > fresh.creatorRoll
          ? params.challenger.uid
          : challengerRoll < fresh.creatorRoll
          ? fresh.creatorId
          : 'draw';

      const now = serverTimestamp();
      tx.update(duelRef, {
        challengerId: params.challenger.uid,
        challengerName: params.challenger.displayName.slice(0, 64),
        challengerRoll,
        winnerId,
        status: 'settled',
        updatedAt: now,
      });

      if (fresh.stakeStars > 0) {
        tx.set(doc(db, 'starTransactions', stakeTxId), {
          id: stakeTxId,
          fromUid: params.challenger.uid,
          fromName: params.challenger.displayName.slice(0, 64),
          toUid: fresh.creatorId,
          toName: fresh.creatorName.slice(0, 64),
          amount: fresh.stakeStars,
          kind: 'duel_stake',
          catalogId: 'stars',
          note: `${fresh.emoji} ${fresh.stakeStars} ⭐`,
          createdAt: now,
        });
      }

      settledDuel = {
        ...fresh,
        challengerId: params.challenger.uid,
        challengerName: params.challenger.displayName,
        challengerRoll,
        winnerId,
        status: 'settled',
      };
    });

    userProfileCache.delete(params.challenger.uid);
    return settledDuel;
  } catch (err) {
    if (err instanceof Error && !('code' in err)) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `diceDuels/${params.duel.id}`);
  }
}

export async function claimDiceDuelPrize(params: {
  duel: DiceDuel;
  player: UserProfile;
  isPlayerAdmin: boolean;
}): Promise<number> {
  const claimId = `duel_${params.duel.id}`;
  const txId = `tx_duel_win_${params.duel.id}_${params.player.uid}`;

  try {
    const duelRef = doc(db, 'diceDuels', params.duel.id);
    const userRef = doc(db, 'users', params.player.uid);
    const claimRef = doc(db, 'users', params.player.uid, 'claims', claimId);
    let payoutAmount = 0;

    await runTransaction(db, async (tx) => {
      const [duelSnap, claimSnap] = await Promise.all([
        tx.get(duelRef),
        tx.get(claimRef),
      ]);
      if (!duelSnap.exists() || claimSnap.exists()) return;

      const fresh = duelSnap.data() as DiceDuel;
      if (fresh.status !== 'settled' || fresh.stakeStars <= 0) return;

      const isCreator = fresh.creatorId === params.player.uid;
      const isChallenger = fresh.challengerId === params.player.uid;
      if (!isCreator && !isChallenger) return;
      if (fresh.winnerId !== params.player.uid && fresh.winnerId !== 'draw') return;
      if (isCreator && fresh.claimedByCreator) return;
      if (isChallenger && fresh.claimedByChallenger) return;

      const payout = fresh.winnerId === 'draw' ? fresh.stakeStars : fresh.stakeStars * 2;
      const now = serverTimestamp();

      if (!params.isPlayerAdmin) {
        const snap = await tx.get(userRef);
        const bal =
          snap.exists() && typeof snap.data().starsBalance === 'number'
            ? (snap.data().starsBalance as number)
            : 0;
        tx.update(userRef, {
          starsBalance: Math.min(100000000, bal + payout),
          lastClaimRef: claimId,
          updatedAt: now,
        });
      }

      tx.update(duelRef, {
        ...(isCreator ? { claimedByCreator: true } : { claimedByChallenger: true }),
        updatedAt: now,
      });

      tx.set(claimRef, {
        uid: params.player.uid,
        kind: 'duel',
        refId: fresh.id,
        amount: payout,
        createdAt: now,
      });

      tx.set(doc(db, 'starTransactions', txId), {
        id: txId,
        fromUid: isCreator ? fresh.challengerId : fresh.creatorId,
        fromName: isCreator ? fresh.challengerName.slice(0, 64) : fresh.creatorName.slice(0, 64),
        toUid: params.player.uid,
        toName: params.player.displayName.slice(0, 64),
        amount: payout,
        kind: 'duel_win',
        catalogId: 'stars',
        note: `${fresh.emoji} +${payout} ⭐`,
        createdAt: now,
      });

      payoutAmount = payout;
    });

    if (payoutAmount > 0) {
      userProfileCache.delete(params.player.uid);
    }
    return payoutAmount;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `diceDuels/${params.duel.id}`);
  }
}

// --- 6. Group Topics ---

export function parseChatTopics(raw?: string[]): ChatTopic[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      const parts = String(entry || '').split('|');
      const id = (parts[0] || '').trim().slice(0, 40);
      const emoji = (parts[1] || '💬').trim().slice(0, 8);
      const title = parts.slice(2).join('|').trim().slice(0, 40);
      if (!id || !title) return null;
      return { id, emoji, title };
    })
    .filter((t): t is ChatTopic => Boolean(t));
}

export function encodeChatTopics(topics: ChatTopic[]): string[] {
  return topics
    .slice(0, 12)
    .map((t) => `${t.id.slice(0, 30)}|${(t.emoji || '💬').slice(0, 8)}|${t.title.trim().slice(0, 36)}`.slice(0, 80));
}

export async function updateChatTopics(
  chatId: string,
  topicsEnabled: boolean,
  topics: ChatTopic[]
): Promise<void> {
  try {
    await execWithServerAck(
      () =>
        updateDoc(doc(db, 'chats', chatId), {
          topicsEnabled,
          topics: encodeChatTopics(topics),
          updatedAt: serverTimestamp(),
        }),
      { timeoutMs: 15000, maxAttempts: 3 }
    );
    chatProfileCache.delete(chatId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
  }
}

// --- 7. Custom Invite Links ---

export async function createCustomInviteLink(params: {
  chat: Chat;
  creatorUid: string;
  label?: string;
  maxUses?: number;
  expiresInHours?: number;
}): Promise<InviteLink> {
  if (params.chat.type !== 'group' && params.chat.type !== 'channel') {
    throw new Error('Invite links are only supported for groups and channels.');
  }
  const code = generateInviteToken();
  const now = serverTimestamp();
  const cleanLabel = (params.label || '').trim().slice(0, 40);
  const maxUses = Math.max(0, Math.min(10000, Math.floor(params.maxUses || 0)));
  const expiresAt =
    params.expiresInHours && params.expiresInHours > 0
      ? Timestamp.fromMillis(Date.now() + params.expiresInHours * 3600 * 1000)
      : null;

  const payload: Record<string, unknown> = {
    code,
    chatId: params.chat.id,
    chatType: params.chat.type,
    title: params.chat.title.slice(0, 80) || 'Chat',
    createdBy: params.creatorUid,
    label: cleanLabel,
    maxUses,
    usesCount: 0,
    isRevoked: false,
    createdAt: now,
  };
  if (expiresAt) {
    payload.expiresAt = expiresAt;
  }

  try {
    await setDoc(doc(db, 'invites', code), payload);
    return {
      code,
      chatId: params.chat.id,
      chatType: params.chat.type,
      title: params.chat.title,
      createdBy: params.creatorUid,
      label: cleanLabel,
      maxUses,
      usesCount: 0,
      expiresAt,
      isRevoked: false,
      createdAt: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `invites/${code}`);
  }
}

export async function loadChatInviteLinks(chatId: string): Promise<InviteLink[]> {
  try {
    const q = query(
      collection(db, 'invites'),
      where('chatId', '==', chatId),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as InviteLink)
      .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
  } catch {
    return [];
  }
}

export async function revokeInviteLink(code: string): Promise<void> {
  try {
    await execWithServerAck(
      () =>
        updateDoc(doc(db, 'invites', code), {
          isRevoked: true,
        }),
      { timeoutMs: 15000, maxAttempts: 3 }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `invites/${code}`);
  }
}

// --- 8. Channel Analytics ---

export async function loadChannelAnalytics(chatId: string): Promise<ChannelAnalyticsSummary> {
  try {
    const [msgsSnap, membersSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'chats', chatId, 'messages'),
          orderBy('createdAt', 'desc'),
          limit(60)
        )
      ),
      getDocs(query(collection(db, 'chats', chatId, 'members'), limit(200))),
    ]);

    let totalViews = 0;
    let totalStarReactions = 0;
    let totalPaidUnlocks = 0;
    let topPostText = '';
    let topPostViews = 0;

    msgsSnap.docs.forEach((d) => {
      const m = d.data() as ChatMessage;
      const v = m.viewsCount || 0;
      totalViews += v;
      totalStarReactions += m.starReactionsTotal || 0;
      totalPaidUnlocks += m.unlocksCount || 0;
      if (v >= topPostViews) {
        topPostViews = v;
        topPostText = (m.text || m.attachmentName || '📷').slice(0, 90);
      }
    });

    const postsCount = msgsSnap.size;
    return {
      subscribersCount: membersSnap.size,
      postsCount,
      totalViews,
      avgViewsPerPost: postsCount > 0 ? Math.round(totalViews / postsCount) : 0,
      totalStarReactions,
      totalPaidUnlocks,
      topPostText,
      topPostViews,
    };
  } catch {
    return {
      subscribersCount: 0,
      postsCount: 0,
      totalViews: 0,
      avgViewsPerPost: 0,
      totalStarReactions: 0,
      totalPaidUnlocks: 0,
      topPostText: '',
      topPostViews: 0,
    };
  }
}

// --- 9. Channel & Group Boosts with Stars ---

export async function boostChannelWithStars(params: {
  chat: Chat;
  booster: UserProfile;
  isBoosterAdmin: boolean;
  starsSpent: number;
  postCardToFeed?: boolean;
}): Promise<{ boostCount: number; boostStarsTotal: number }> {
  if (params.chat.type !== 'group' && params.chat.type !== 'channel') {
    throw new Error('Boosts are only available for groups and channels.');
  }
  const starsSpent = Math.max(1, Math.min(10000, Math.floor(params.starsSpent)));
  const boostId = `boost_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = serverTimestamp();

  try {
    const chatRef = doc(db, 'chats', params.chat.id);
    const chatSnap = await getDoc(chatRef);
    const freshChat = chatSnap.exists() ? (chatSnap.data() as Chat) : params.chat;
    const prevCount = typeof freshChat.boostCount === 'number' ? freshChat.boostCount : 0;
    const prevStars = typeof freshChat.boostStarsTotal === 'number' ? freshChat.boostStarsTotal : 0;

    const batch = writeBatch(db);
    if (!params.isBoosterAdmin) {
      const userRef = doc(db, 'users', params.booster.uid);
      const userSnap = await getDoc(userRef);
      const bal =
        userSnap.exists() && typeof userSnap.data().starsBalance === 'number'
          ? (userSnap.data().starsBalance as number)
          : 0;
      if (bal < starsSpent) {
        throw new Error(
          svcText('موجودی استارز برای بوست کافی نیست.', 'Insufficient Stars balance for this boost.', 'رصيد النجوم غير كافٍ للدعم.')
        );
      }
      batch.update(userRef, {
        starsBalance: bal - starsSpent,
        updatedAt: now,
      });
    }

    batch.set(doc(db, 'chats', params.chat.id, 'boosts', boostId), {
      id: boostId,
      chatId: params.chat.id,
      uid: params.booster.uid,
      boosterName: params.booster.displayName.slice(0, 64),
      boosterAvatar: params.booster.avatarUrl.slice(0, 200000),
      starsSpent,
      createdAt: now,
    });

    batch.update(chatRef, {
      boostCount: prevCount + 1,
      boostStarsTotal: prevStars + starsSpent,
      lastBoostId: boostId,
      updatedAt: now,
    });

    const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    batch.set(doc(db, 'starTransactions', txId), {
      id: txId,
      fromUid: params.booster.uid,
      fromName: params.booster.displayName.slice(0, 64),
      toUid: freshChat.ownerId,
      toName: (freshChat.title || 'Channel').slice(0, 64),
      amount: starsSpent,
      kind: 'channel_boost',
      catalogId: 'stars',
      note: (freshChat.title || 'Boost').slice(0, 120),
      createdAt: now,
    });

    await batch.commit();
    chatProfileCache.delete(params.chat.id);
    userProfileCache.delete(params.booster.uid);

    if (params.postCardToFeed) {
      try {
        await sendChatMessage({
          chatId: params.chat.id,
          chatType: params.chat.type,
          sender: params.booster,
          text: String(starsSpent),
          attachmentType: 'boost',
          attachmentName: boostId,
          attachmentMime: String(prevStars + starsSpent),
          attachmentSize: starsSpent,
          attachmentData: '',
          isEncryptedPayload: false,
        });
      } catch {
        // Channel subscriber without canPost still completes boost successfully
      }
    }

    return {
      boostCount: prevCount + 1,
      boostStarsTotal: prevStars + starsSpent,
    };
  } catch (err) {
    if (err instanceof Error && !('code' in err)) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `chats/${params.chat.id}/boosts/${boostId}`);
  }
}

export async function loadChannelBoosts(chatId: string): Promise<ChannelBoost[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'chats', chatId, 'boosts'), orderBy('createdAt', 'desc'), limit(40))
    );
    return snap.docs.map((d) => d.data() as ChannelBoost);
  } catch {
    return [];
  }
}

// --- 10. NFT Upgrades & Timed Auctions ---

export async function upgradeOwnedNft(params: {
  owner: UserProfile;
  isOwnerAdmin: boolean;
  gift: OwnedNftGift;
}): Promise<OwnedNftGift> {
  if (params.gift.inAuctionId) {
    throw new Error(
      svcText('این NFT در حال حراج است و قابل ارتقا نیست.', 'NFT in active auction cannot be upgraded.', 'هذا العنصر في مزاد حاليًا ولا يمكن ترقيته.')
    );
  }
  if (params.gift.isListedForSale) {
    throw new Error(
      svcText('ابتدا NFT را از لیست فروش P2P خارج کنید.', 'Delist this NFT from P2P market before upgrading.', 'أزل العنصر من سوق P2P قبل الترقية.')
    );
  }

  const currentLevel = params.gift.upgradeLevel || 0;
  const cost = getUpgradeCostStars(params.gift.rarity, currentLevel);
  if (cost === null) {
    throw new Error(
      svcText('این NFT به حداکثر سطح اسطوره‌ای رسیده است.', 'This NFT is already at max Mythic level.', 'وصل هذا العنصر للحد الأقصى الأسطوري.')
    );
  }

  const nextRarity = getNextUpgradeRarity(params.gift.rarity);
  const nextLevel = currentLevel + 1;
  const nextBackdrop = getUpgradedBackdrop(params.gift.backdrop, nextRarity);
  const now = serverTimestamp();

  try {
    const batch = writeBatch(db);
    if (!params.isOwnerAdmin) {
      const userRef = doc(db, 'users', params.owner.uid);
      const userSnap = await getDoc(userRef);
      const bal =
        userSnap.exists() && typeof userSnap.data().starsBalance === 'number'
          ? (userSnap.data().starsBalance as number)
          : 0;
      if (bal < cost) {
        throw new Error(
          svcText('موجودی استارز برای ارتقای NFT کافی نیست.', 'Insufficient Stars to upgrade this NFT.', 'رصيد النجوم غير كافٍ لترقية NFT.')
        );
      }
      batch.update(userRef, {
        starsBalance: bal - cost,
        updatedAt: now,
      });
    }

    batch.update(doc(db, 'nftGifts', params.gift.id), {
      rarity: nextRarity,
      backdrop: nextBackdrop,
      upgradeLevel: nextLevel,
      updatedAt: now,
    });

    const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    batch.set(doc(db, 'starTransactions', txId), {
      id: txId,
      fromUid: params.owner.uid,
      fromName: params.owner.displayName.slice(0, 64),
      toUid: params.owner.uid,
      toName: 'NFT Forge',
      amount: params.isOwnerAdmin ? 0 : cost,
      kind: 'nft_upgrade',
      catalogId: params.gift.catalogId,
      note: `${params.gift.title} -> ${nextRarity} +${nextLevel}`.slice(0, 120),
      createdAt: now,
    });

    await batch.commit();
    userProfileCache.delete(params.owner.uid);

    return {
      ...params.gift,
      rarity: nextRarity,
      backdrop: nextBackdrop,
      upgradeLevel: nextLevel,
    };
  } catch (err) {
    if (err instanceof Error && !('code' in err)) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `nftGifts/${params.gift.id}`);
  }
}

export async function createNftAuction(params: {
  owner: UserProfile;
  gift: OwnedNftGift;
  startPriceStars: number;
  durationMinutes: number;
}): Promise<NftAuction> {
  if (params.gift.isPinnedOnProfile) {
    throw new Error(
      svcText('ابتدا پین NFT روی پروفایل را بردارید.', 'Unpin NFT from your profile before auctioning.', 'قم بإلغاء تثبيت NFT من ملفك قبل المزاد.')
    );
  }
  if (params.gift.isListedForSale) {
    throw new Error(
      svcText('ابتدا فروش P2P این NFT را متوقف کنید.', 'Delist NFT from P2P market before auctioning.', 'أزل NFT من سوق P2P قبل بدء المزاد.')
    );
  }
  if (params.gift.inAuctionId) {
    throw new Error(
      svcText('این NFT هم‌اکنون در حراج است.', 'This NFT is already in an auction.', 'هذا العنصر في مزاد حاليًا.')
    );
  }

  const startPriceStars = Math.max(5, Math.min(1000000, Math.floor(params.startPriceStars)));
  const durationMinutes = Math.max(5, Math.min(1440, Math.floor(params.durationMinutes)));
  const auctionId = `auc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const endsAt = Timestamp.fromMillis(Date.now() + durationMinutes * 60_000);
  const now = serverTimestamp();

  const payload = {
    id: auctionId,
    giftId: params.gift.id,
    sellerId: params.owner.uid,
    sellerName: params.owner.displayName.slice(0, 64),
    catalogId: params.gift.catalogId,
    title: params.gift.title.slice(0, 60),
    emoji: params.gift.emoji.slice(0, 16),
    rarity: params.gift.rarity,
    backdrop: params.gift.backdrop,
    serialNumber: params.gift.serialNumber,
    upgradeLevel: params.gift.upgradeLevel || 0,
    startPriceStars,
    highestBidStars: 0,
    highestBidderId: '',
    highestBidderName: '',
    bidCount: 0,
    escrowFunded: false,
    status: 'active' as const,
    endsAt,
    createdAt: now,
    updatedAt: now,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'nftAuctions', auctionId), payload);
    batch.update(doc(db, 'nftGifts', params.gift.id), {
      inAuctionId: auctionId,
      updatedAt: now,
    });
    await batch.commit();

    return {
      ...payload,
      createdAt: null,
      updatedAt: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `nftAuctions/${auctionId}`);
  }
}

export async function loadNftAuctions(): Promise<NftAuction[]> {
  try {
    const snap = await getDocs(query(collection(db, 'nftAuctions'), limit(50)));
    return snap.docs
      .map((d) => d.data() as NftAuction)
      .sort((a, b) => {
        if (a.status === 'active' && b.status !== 'active') return -1;
        if (a.status !== 'active' && b.status === 'active') return 1;
        return (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0);
      });
  } catch {
    return [];
  }
}

export async function placeNftAuctionBid(params: {
  auction: NftAuction;
  bidder: UserProfile;
  isBidderAdmin: boolean;
  bidAmount: number;
}): Promise<NftAuction> {
  const cleanBid = Math.floor(params.bidAmount);
  try {
    const aucRef = doc(db, 'nftAuctions', params.auction.id);
    const aucSnap = await getDoc(aucRef);
    if (!aucSnap.exists()) {
      throw new Error(svcText('حراج پیدا نشد.', 'Auction not found.', 'المزاد غير موجود.'));
    }
    const fresh = aucSnap.data() as NftAuction;

    if (fresh.status !== 'active') {
      throw new Error(svcText('این حراج به پایان رسیده است.', 'This auction has ended.', 'انتهى هذا المزاد.'));
    }
    if ((fresh.endsAt?.toMillis() || 0) <= Date.now()) {
      throw new Error(svcText('مهلت حراج تمام شده است.', 'Auction timer has expired.', 'انتهى وقت المزاد.'));
    }
    if (fresh.sellerId === params.bidder.uid) {
      throw new Error(svcText('فروشنده نمی‌تواند در حراج خود پیشنهاد ثبت کند.', 'Seller cannot bid on their own auction.', 'لا يمكن للبائع المزايدة على مزاده.'));
    }
    const minRequired = fresh.bidCount === 0 ? fresh.startPriceStars : fresh.highestBidStars + 1;
    if (cleanBid < minRequired) {
      throw new Error(
        svcText(`حداقل پیشنهاد مجاز ${minRequired} استارز است.`, `Minimum bid is ${minRequired} Stars.`, `الحد الأدنى للمزايدة هو ${minRequired} نجمة.`)
      );
    }

    const now = serverTimestamp();
    const batch = writeBatch(db);
    const isSelfOutbid = fresh.highestBidderId === params.bidder.uid && fresh.escrowFunded;
    const amountToDeduct = params.isBidderAdmin
      ? 0
      : isSelfOutbid
      ? cleanBid - fresh.highestBidStars
      : cleanBid;

    if (!params.isBidderAdmin) {
      const bidderRef = doc(db, 'users', params.bidder.uid);
      const bidderSnap = await getDoc(bidderRef);
      const bal =
        bidderSnap.exists() && typeof bidderSnap.data().starsBalance === 'number'
          ? (bidderSnap.data().starsBalance as number)
          : 0;
      if (bal < amountToDeduct) {
        throw new Error(
          svcText('موجودی استارز برای ثبت این پیشنهاد کافی نیست.', 'Insufficient Stars for this bid.', 'رصيد النجوم غير كافٍ لهذه المزايدة.')
        );
      }
      batch.update(bidderRef, {
        starsBalance: bal - amountToDeduct,
        updatedAt: now,
      });
    }

    if (
      fresh.bidCount > 0 &&
      fresh.escrowFunded &&
      fresh.highestBidderId &&
      fresh.highestBidderId !== params.bidder.uid
    ) {
      const prevBidderRef = doc(db, 'users', fresh.highestBidderId);
      const prevPubSnap = await getDoc(doc(db, 'publicProfiles', fresh.highestBidderId));
      if (prevPubSnap.exists()) {
        batch.update(prevBidderRef, {
          starsBalance: increment(fresh.highestBidStars),
          lastClaimRef: `auction_refund_${fresh.id}_${fresh.bidCount}`,
          updatedAt: now,
        });
        const refundTxId = `tx_ref_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        batch.set(doc(db, 'starTransactions', refundTxId), {
          id: refundTxId,
          fromUid: params.bidder.uid,
          fromName: params.bidder.displayName.slice(0, 64),
          toUid: fresh.highestBidderId,
          toName: (fresh.highestBidderName || 'Bidder').slice(0, 64),
          amount: fresh.highestBidStars,
          kind: 'auction_refund',
          catalogId: fresh.catalogId,
          note: `Refund #${fresh.serialNumber} ${fresh.title}`.slice(0, 120),
          createdAt: now,
        });
      }
    }

    batch.update(aucRef, {
      highestBidStars: cleanBid,
      highestBidderId: params.bidder.uid,
      highestBidderName: params.bidder.displayName.slice(0, 64),
      bidCount: fresh.bidCount + 1,
      escrowFunded: !params.isBidderAdmin,
      updatedAt: now,
    });

    const bidTxId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    batch.set(doc(db, 'starTransactions', bidTxId), {
      id: bidTxId,
      fromUid: params.bidder.uid,
      fromName: params.bidder.displayName.slice(0, 64),
      toUid: fresh.sellerId,
      toName: fresh.sellerName.slice(0, 64),
      amount: cleanBid,
      kind: 'auction_bid',
      catalogId: fresh.catalogId,
      note: `Bid #${fresh.serialNumber} ${fresh.title}`.slice(0, 120),
      createdAt: now,
    });

    await batch.commit();
    userProfileCache.delete(params.bidder.uid);
    if (fresh.highestBidderId) userProfileCache.delete(fresh.highestBidderId);

    return {
      ...fresh,
      highestBidStars: cleanBid,
      highestBidderId: params.bidder.uid,
      highestBidderName: params.bidder.displayName,
      bidCount: fresh.bidCount + 1,
      escrowFunded: !params.isBidderAdmin,
    };
  } catch (err) {
    if (err instanceof Error && !('code' in err)) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `nftAuctions/${params.auction.id}`);
  }
}

export async function settleNftAuction(params: {
  auction: NftAuction;
}): Promise<NftAuction> {
  try {
    const aucRef = doc(db, 'nftAuctions', params.auction.id);
    const aucSnap = await getDoc(aucRef);
    if (!aucSnap.exists()) {
      throw new Error(svcText('حراج پیدا نشد.', 'Auction not found.', 'المزاد غير موجود.'));
    }
    const fresh = aucSnap.data() as NftAuction;
    if (fresh.status !== 'active' || fresh.bidCount <= 0 || !fresh.highestBidderId) {
      throw new Error(svcText('این حراج قابل تسویه نیست.', 'Auction cannot be settled yet.', 'لا يمكن تسوية هذا المزاد.'));
    }

    const sellerRef = doc(db, 'users', fresh.sellerId);
    const sellerPubSnap = await getDoc(doc(db, 'publicProfiles', fresh.sellerId));

    const now = serverTimestamp();
    const batch = writeBatch(db);

    batch.update(aucRef, {
      status: 'settled',
      updatedAt: now,
    });

    batch.update(doc(db, 'nftGifts', fresh.giftId), {
      ownerId: fresh.highestBidderId,
      senderId: fresh.sellerId,
      senderName: fresh.sellerName.slice(0, 64),
      isAnonymous: false,
      message: svcText('برنده حراج NFT', 'NFT Auction Winner', 'الفائز بمزاد NFT'),
      isPinnedOnProfile: false,
      isListedForSale: false,
      listingPriceStars: 0,
      inAuctionId: '',
      updatedAt: now,
    });

    if (sellerPubSnap.exists()) {
      batch.update(sellerRef, {
        starsBalance: increment(fresh.highestBidStars),
        lastClaimRef: `auction_sell_${fresh.id}`,
        updatedAt: now,
      });
    }

    const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    batch.set(doc(db, 'starTransactions', txId), {
      id: txId,
      fromUid: fresh.highestBidderId,
      fromName: (fresh.highestBidderName || 'Winner').slice(0, 64),
      toUid: fresh.sellerId,
      toName: fresh.sellerName.slice(0, 64),
      amount: fresh.highestBidStars,
      kind: 'auction_sell',
      catalogId: fresh.catalogId,
      note: `Auction #${fresh.serialNumber} ${fresh.title}`.slice(0, 120),
      createdAt: now,
    });

    await batch.commit();
    userProfileCache.delete(fresh.sellerId);
    userProfileCache.delete(fresh.highestBidderId);

    return {
      ...fresh,
      status: 'settled',
    };
  } catch (err) {
    if (err instanceof Error && !('code' in err)) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `nftAuctions/${params.auction.id}`);
  }
}

export async function cancelNftAuction(params: {
  auction: NftAuction;
}): Promise<NftAuction> {
  try {
    const aucRef = doc(db, 'nftAuctions', params.auction.id);
    const aucSnap = await getDoc(aucRef);
    if (!aucSnap.exists()) {
      throw new Error(svcText('حراج پیدا نشد.', 'Auction not found.', 'المزاد غير موجود.'));
    }
    const fresh = aucSnap.data() as NftAuction;
    if (fresh.status !== 'active' || fresh.bidCount > 0) {
      throw new Error(
        svcText('حراجی که پیشنهاد دارد قابل لغو نیست.', 'Cannot cancel an auction that already has bids.', 'لا يمكن إلغاء مزاد يحتوي على عروض.')
      );
    }

    const now = serverTimestamp();
    const batch = writeBatch(db);
    batch.update(aucRef, {
      status: 'cancelled',
      updatedAt: now,
    });
    batch.update(doc(db, 'nftGifts', fresh.giftId), {
      inAuctionId: '',
      updatedAt: now,
    });
    await batch.commit();

    return {
      ...fresh,
      status: 'cancelled',
    };
  } catch (err) {
    if (err instanceof Error && !('code' in err)) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `nftAuctions/${params.auction.id}`);
  }
}

// --- Telegram-Style Profile Music ---

const profileMusicCache = new Map<string, string>();

export async function addProfileMusicTrack(params: {
  uid: string;
  title: string;
  artist: string;
  duration: number;
  mime: string;
  size: number;
  audioData: string;
  coverData?: string;
  pinToProfile?: boolean;
  onUploadProgress?: (pct: number) => void;
}): Promise<ProfileMusicTrack> {
  const trackId = `pm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const cleanTitle = (params.title || '').trim().slice(0, 120) || svcText('آهنگ بدون نام', 'Untitled Track', 'مقطع بدون عنوان');
  const cleanArtist = (params.artist || '').trim().slice(0, 80);
  const cleanDuration = Math.min(7200, Math.max(0, Math.round(params.duration || 0)));
  const cleanMime = (params.mime || 'audio/mpeg').split('|')[0].trim().slice(0, 120) || 'audio/mpeg';
  const cleanSize = Math.min(35000000, Math.max(0, Math.round(params.size || 0)));
  const cleanCover = (params.coverData || '').trim().slice(0, 48000);
  const needsChunking = params.audioData.length > 850000;
  const chunks = needsChunking ? splitDataIntoChunks(params.audioData, 780000) : [];

  if (chunks.length > 70) {
    throw new Error(
      svcText(
        'حجم این فایل صوتی برای ذخیره در پروفایل بیش از حد مجاز است.',
        'This audio file exceeds the maximum allowed size.',
        'حجم هذا الملف الصوتي يتجاوز الحد الأقصى المسموح به.'
      )
    );
  }

  const trackRef = doc(db, 'users', params.uid, 'profileMusic', trackId);
  const shouldPin = params.pinToProfile !== false;

  try {
    profileMusicCache.set(trackId, params.audioData);
    params.onUploadProgress?.(needsChunking ? 8 : 35);

    const existingUserSnap = shouldPin ? await readDocServerFirst(doc(db, 'users', params.uid)) : null;
    const existingUserData = existingUserSnap?.exists() ? (existingUserSnap.data() as UserProfile) : null;

    // Create parent track doc FIRST so Firestore chunk rules can verify existence
    const uploadedChunkRefs: DocumentReference[] = [];
    await commitBatchWithRetry(
      (batch) => {
        const now = serverTimestamp();
        const trackPayload: Record<string, unknown> = {
          id: trackId,
          uid: params.uid,
          title: cleanTitle,
          artist: cleanArtist,
          duration: cleanDuration,
          mime: cleanMime,
          size: cleanSize,
          audioData: needsChunking ? '' : params.audioData,
          audioChunks: chunks.length,
          createdAt: now,
        };
        if (cleanCover) {
          trackPayload.coverData = cleanCover;
        }
        batch.set(trackRef, trackPayload);

        if (shouldPin && !needsChunking) {
          const musicPatch = {
            profileMusicTrackId: trackId,
            profileMusicTitle: cleanTitle,
            profileMusicArtist: cleanArtist,
            profileMusicDuration: cleanDuration,
            profileMusicCover: cleanCover,
          };
          batch.update(doc(db, 'users', params.uid), {
            ...musicPatch,
            updatedAt: now,
          });
          if (existingUserData) {
            batch.set(
              doc(db, 'publicProfiles', params.uid),
              buildPublicProfileDoc({ ...existingUserData, ...musicPatch }, now)
            );
          }
        }
      },
      { timeoutMs: 25000, maxAttempts: 3 }
    );

    if (needsChunking) {
      try {
        const chunkItems = chunks.map((chunkData, idx) => ({
          ref: doc(db, 'users', params.uid, 'profileMusic', trackId, 'chunks', `chunk_${idx}`),
          data: {
            index: idx,
            data: chunkData,
            senderId: params.uid,
          },
        }));
        await commitChunksInParallel({
          items: chunkItems,
          batchSize: 2,
          concurrency: 2,
          onProgress: (done, total) => {
            params.onUploadProgress?.(Math.min(90, Math.round(12 + (done / total) * 78)));
          },
        });
        chunkItems.forEach((item) => uploadedChunkRefs.push(item.ref));
      } catch (chunkErr) {
        for (let i = 0; i < uploadedChunkRefs.length; i += 20) {
          const b = writeBatch(db);
          uploadedChunkRefs.slice(i, i + 20).forEach((r) => b.delete(r));
          await b.commit().catch(() => {});
        }
        await deleteDoc(trackRef).catch(() => {});
        throw chunkErr;
      }

      if (shouldPin) {
        await commitBatchWithRetry(
          (batch) => {
            const now = serverTimestamp();
            const musicPatch = {
              profileMusicTrackId: trackId,
              profileMusicTitle: cleanTitle,
              profileMusicArtist: cleanArtist,
              profileMusicDuration: cleanDuration,
              profileMusicCover: cleanCover,
            };
            batch.update(doc(db, 'users', params.uid), {
              ...musicPatch,
              updatedAt: now,
            });
            if (existingUserData) {
              batch.set(
                doc(db, 'publicProfiles', params.uid),
                buildPublicProfileDoc({ ...existingUserData, ...musicPatch }, now)
              );
            }
          },
          { timeoutMs: 15000, maxAttempts: 3 }
        );
      }
    }

    params.onUploadProgress?.(100);

    if (shouldPin) {
      userProfileCache.delete(params.uid);
    }
    return {
      id: trackId,
      uid: params.uid,
      title: cleanTitle,
      artist: cleanArtist,
      duration: cleanDuration,
      mime: cleanMime,
      size: cleanSize,
      audioData: needsChunking ? '' : params.audioData,
      audioChunks: chunks.length,
      coverData: cleanCover,
      createdAt: null,
    };
  } catch (err) {
    profileMusicCache.delete(trackId);
    handleFirestoreError(err, OperationType.CREATE, `users/${params.uid}/profileMusic/${trackId}`);
  }
}

export async function loadUserProfileMusic(uid: string): Promise<ProfileMusicTrack[]> {
  const q = query(
    collection(db, 'users', uid, 'profileMusic'),
    orderBy('createdAt', 'desc'),
    limit(30)
  );
  try {
    let snap;
    try {
      snap = await getDocsFromServer(q);
    } catch (err) {
      if (isTransientFirestoreError(err)) {
        snap = await getDocs(q);
      } else {
        throw err;
      }
    }
    return snap.docs.map((d) => d.data() as ProfileMusicTrack);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/profileMusic`);
  }
}

export async function downloadProfileMusicData(
  uid: string,
  track: ProfileMusicTrack
): Promise<string> {
  if (track.audioData) {
    return track.audioData;
  }
  const cached = profileMusicCache.get(track.id);
  if (cached) {
    return cached;
  }
  let resolvedTrack = track;
  if (!resolvedTrack.audioChunks || resolvedTrack.audioChunks <= 0) {
    try {
      const trackSnap = await readDocServerFirst(doc(db, 'users', uid, 'profileMusic', track.id));
      if (trackSnap.exists()) {
        resolvedTrack = trackSnap.data() as ProfileMusicTrack;
        if (resolvedTrack.audioData) {
          profileMusicCache.set(track.id, resolvedTrack.audioData);
          return resolvedTrack.audioData;
        }
      }
    } catch {
      // Continue to chunk fallback check
    }
  }
  if (!resolvedTrack.audioChunks || resolvedTrack.audioChunks <= 0) {
    return '';
  }
  const path = `users/${uid}/profileMusic/${track.id}/chunks`;
  const chunkQuery = query(collection(db, 'users', uid, 'profileMusic', track.id, 'chunks'), limit(80));
  try {
    let snap;
    try {
      snap = await getDocsFromServer(chunkQuery);
    } catch (err) {
      if (isTransientFirestoreError(err)) {
        snap = await getDocs(chunkQuery);
      } else {
        throw err;
      }
    }
    const sorted = [...snap.docs].sort(
      (a, b) => Number(a.data().index ?? 0) - Number(b.data().index ?? 0)
    );
    const joined = sorted.map((d) => String(d.data().data || '')).join('');
    if (joined) {
      profileMusicCache.set(track.id, joined);
    }
    return joined;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function pinProfileMusicTrack(
  uid: string,
  track: ProfileMusicTrack | null
): Promise<void> {
  try {
    const existingSnap = await readDocServerFirst(doc(db, 'users', uid));
    const existingData = existingSnap.exists() ? (existingSnap.data() as UserProfile) : null;
    const musicPatch = {
      profileMusicTrackId: track ? track.id : '',
      profileMusicTitle: track ? track.title.slice(0, 120) : '',
      profileMusicArtist: track ? track.artist.slice(0, 80) : '',
      profileMusicDuration: track ? Math.min(7200, Math.max(0, Math.round(track.duration || 0))) : 0,
      profileMusicCover: track ? (track.coverData || '').slice(0, 48000) : '',
    };
    await commitBatchWithRetry(
      (batch) => {
        const now = serverTimestamp();
        batch.update(doc(db, 'users', uid), {
          ...musicPatch,
          updatedAt: now,
        });
        if (existingData) {
          batch.set(
            doc(db, 'publicProfiles', uid),
            buildPublicProfileDoc({ ...existingData, ...musicPatch }, now)
          );
        }
      },
      { timeoutMs: 20000, maxAttempts: 3 }
    );
    userProfileCache.delete(uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function deleteProfileMusicTrack(
  uid: string,
  track: ProfileMusicTrack,
  isPinned: boolean
): Promise<void> {
  try {
    const existingUserSnap = isPinned ? await readDocServerFirst(doc(db, 'users', uid)) : null;
    const existingUserData = existingUserSnap?.exists() ? (existingUserSnap.data() as UserProfile) : null;
    const chunkDocs =
      (track.audioChunks || 0) > 0
        ? (await getDocs(query(collection(db, 'users', uid, 'profileMusic', track.id, 'chunks'), limit(80)))).docs
        : [];
    await commitBatchWithRetry(
      (batch) => {
        const now = serverTimestamp();
        chunkDocs.forEach((d) => batch.delete(d.ref));
        batch.delete(doc(db, 'users', uid, 'profileMusic', track.id));
        if (isPinned) {
          const emptyPatch = {
            profileMusicTrackId: '',
            profileMusicTitle: '',
            profileMusicArtist: '',
            profileMusicDuration: 0,
            profileMusicCover: '',
          };
          batch.update(doc(db, 'users', uid), {
            ...emptyPatch,
            updatedAt: now,
          });
          if (existingUserData) {
            batch.set(
              doc(db, 'publicProfiles', uid),
              buildPublicProfileDoc({ ...existingUserData, ...emptyPatch }, now)
            );
          }
        }
      },
      { timeoutMs: 20000, maxAttempts: 3 }
    );
    profileMusicCache.delete(track.id);
    if (isPinned) {
      userProfileCache.delete(uid);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/profileMusic/${track.id}`);
  }
}



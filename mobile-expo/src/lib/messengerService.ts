import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, db, handleFirestoreError } from './firebase';
import {
  AccentColor,
  AttachmentType,
  Chat,
  ChatMessage,
  ChatType,
  OperationType,
  TypingMode,
  UserProfile,
} from '../types/messenger';

export const OFFICIAL_CHANNEL_ID = 'official_telegram_news';
export const OFFICIAL_CHANNEL_TITLE = 'کانال رسمی کولگرام';

export function getDirectChatId(uidA: string, uidB: string): string {
  return uidA < uidB ? `dm_${uidA}_${uidB}` : `dm_${uidB}_${uidA}`;
}

export function getSavedChatId(uid: string): string {
  return `saved_${uid}`;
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

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }
}

export async function getChatProfile(chatId: string): Promise<Chat | null> {
  try {
    const snap = await getDoc(doc(db, 'chats', chatId));
    return snap.exists() ? (snap.data() as Chat) : null;
  } catch {
    return null;
  }
}

export async function createInitialUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  username: string;
  bio: string;
  avatarUrl: string;
}): Promise<void> {
  const cleanUsername = params.username.trim().toLowerCase();
  const cleanDisplayName = params.displayName.trim().slice(0, 64) || 'User';
  const cleanBio = params.bio.trim().slice(0, 200);
  const cleanAvatar = params.avatarUrl.slice(0, 200000);
  const savedId = getSavedChatId(params.uid);

  try {
    await runTransaction(db, async (tx) => {
      const usernameRef = doc(db, 'usernames', cleanUsername);
      const existingUsername = await tx.get(usernameRef);
      if (existingUsername.exists() && existingUsername.data().uid !== params.uid) {
        throw new Error('USERNAME_TAKEN');
      }
      const now = serverTimestamp();

      tx.set(doc(db, 'users', params.uid), {
        uid: params.uid,
        displayName: cleanDisplayName,
        username: cleanUsername,
        bio: cleanBio,
        birthday: '',
        avatarUrl: cleanAvatar,
        isVerified: false,
        isPremiumDemo: false,
        premiumEmoji: '⭐',
        accentColor: 'blue',
        isBanned: false,
        isPublicDirectory: true,
        lastSeen: now,
        createdAt: now,
        updatedAt: now,
      });

      tx.set(doc(db, 'publicProfiles', params.uid), {
        uid: params.uid,
        displayName: cleanDisplayName,
        username: cleanUsername,
        bio: cleanBio,
        birthday: '',
        avatarUrl: cleanAvatar,
        isVerified: false,
        isPremiumDemo: false,
        premiumEmoji: '⭐',
        accentColor: 'blue',
        isBanned: false,
        isPublicDirectory: true,
        lastSeenHidden: false,
        lastSeen: now,
        updatedAt: now,
      });

      tx.set(doc(db, 'users', params.uid, 'private', 'info'), {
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

      tx.set(doc(db, 'chats', savedId), {
        id: savedId,
        type: 'saved',
        title: 'پیام‌های ذخیره شده',
        description: 'فضای ابری شخصی شما',
        avatarUrl: '',
        ownerId: params.uid,
        isPublic: false,
        isEncrypted: false,
        lastMessageText: 'به پیام‌های ذخیره شده خوش آمدید',
        lastMessageSenderId: params.uid,
        lastMessageAt: now,
        createdAt: now,
        updatedAt: now,
      });

      tx.set(doc(db, 'chats', savedId, 'members', params.uid), {
        uid: params.uid,
        role: 'owner',
        canPost: true,
        joinedAt: now,
      });

      tx.set(doc(db, 'users', params.uid, 'chats', savedId), {
        chatId: savedId,
        type: 'saved',
        peerUid: '',
        title: 'پیام‌های ذخیره شده',
        avatarUrl: '',
        isPinned: true,
        isMuted: false,
        unreadCount: 0,
        lastMessageText: 'فضای ابری شخصی شما آماده است',
        lastMessageAt: now,
        updatedAt: now,
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
  }

  await ensureOfficialChannelJoined(params.uid, params.email === BOOTSTRAPPED_ADMIN_EMAIL);
}

export async function ensureOfficialChannelJoined(uid: string, canCreateAsAdmin = false): Promise<void> {
  try {
    const channelRef = doc(db, 'chats', OFFICIAL_CHANNEL_ID);
    const channelSnap = await getDoc(channelRef);
    const now = serverTimestamp();

    if (!channelSnap.exists() && canCreateAsAdmin) {
      const batch = writeBatch(db);
      batch.set(channelRef, {
        id: OFFICIAL_CHANNEL_ID,
        type: 'channel',
        title: OFFICIAL_CHANNEL_TITLE,
        description: 'اطلاعیه‌ها و به‌روزرسانی‌های پیام‌رسان کولگرام',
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
    }

    const latestChannel = await getDoc(channelRef);
    if (!latestChannel.exists()) return;
    const channelData = latestChannel.data() as Chat;

    const memberRef = doc(db, 'chats', OFFICIAL_CHANNEL_ID, 'members', uid);
    const inboxRef = doc(db, 'users', uid, 'chats', OFFICIAL_CHANNEL_ID);
    const [memberSnap, inboxSnap] = await Promise.all([getDoc(memberRef), getDoc(inboxRef)]);

    if (!memberSnap.exists() || !inboxSnap.exists()) {
      const batch = writeBatch(db);
      if (!memberSnap.exists()) {
        batch.set(memberRef, {
          uid,
          role: 'member',
          canPost: false,
          joinedAt: now,
        });
      }
      if (!inboxSnap.exists()) {
        batch.set(inboxRef, {
          chatId: OFFICIAL_CHANNEL_ID,
          type: 'channel',
          peerUid: '',
          title: OFFICIAL_CHANNEL_TITLE,
          avatarUrl: channelData.avatarUrl || '',
          isPinned: false,
          isMuted: false,
          unreadCount: 1,
          lastMessageText: channelData.lastMessageText || 'خوش آمدید به پیام‌رسان کولگرام!',
          lastMessageAt: now,
          updatedAt: now,
        });
      }
      await batch.commit();
    }
  } catch {
    // Non-fatal
  }
}

export async function startDirectChat(currentUser: UserProfile, peerUser: UserProfile): Promise<string> {
  if (currentUser.uid === peerUser.uid) {
    return getSavedChatId(currentUser.uid);
  }
  const chatId = getDirectChatId(currentUser.uid, peerUser.uid);
  try {
    const existingChat = await getDoc(doc(db, 'chats', chatId));
    const now = serverTimestamp();

    if (!existingChat.exists()) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'chats', chatId), {
        id: chatId,
        type: 'direct',
        title: `${currentUser.displayName} & ${peerUser.displayName}`.slice(0, 80),
        description: '',
        avatarUrl: '',
        ownerId: currentUser.uid,
        isPublic: false,
        isEncrypted: false,
        lastMessageText: 'گفتگوی جدید آغاز شد',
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
        title: peerUser.displayName.slice(0, 80),
        avatarUrl: peerUser.avatarUrl,
        isPinned: false,
        isMuted: false,
        unreadCount: 0,
        lastMessageText: 'گفتگو آماده ارسال پیام است',
        lastMessageAt: now,
        updatedAt: now,
      });
      batch.set(doc(db, 'users', peerUser.uid, 'chats', chatId), {
        chatId,
        type: 'direct',
        peerUid: currentUser.uid,
        title: currentUser.displayName.slice(0, 80),
        avatarUrl: currentUser.avatarUrl,
        isPinned: false,
        isMuted: false,
        unreadCount: 0,
        lastMessageText: 'گفتگو آماده ارسال پیام است',
        lastMessageAt: now,
        updatedAt: now,
      });
      await batch.commit();
    } else {
      const myInbox = await getDoc(doc(db, 'users', currentUser.uid, 'chats', chatId));
      if (!myInbox.exists()) {
        const chatData = existingChat.data() as Chat;
        await setDoc(doc(db, 'users', currentUser.uid, 'chats', chatId), {
          chatId,
          type: 'direct',
          peerUid: peerUser.uid,
          title: peerUser.displayName.slice(0, 80),
          avatarUrl: peerUser.avatarUrl,
          isPinned: false,
          isMuted: false,
          unreadCount: 0,
          lastMessageText: chatData.lastMessageText,
          lastMessageAt: now,
          updatedAt: now,
        });
      }
    }
    return chatId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chats/${chatId}`);
  }
}

export async function joinPublicChat(uid: string, chat: Chat): Promise<void> {
  const memberRef = doc(db, 'chats', chat.id, 'members', uid);
  const inboxRef = doc(db, 'users', uid, 'chats', chat.id);
  try {
    const [memberSnap, inboxSnap] = await Promise.all([getDoc(memberRef), getDoc(inboxRef)]);
    if (memberSnap.exists() && inboxSnap.exists()) return;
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
        title: chat.title.slice(0, 80),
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
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chats/${chat.id}/members/${uid}`);
  }
}

export async function sendChatMessage(params: {
  chatId: string;
  chatType: ChatType;
  sender: UserProfile;
  peerUid?: string;
  text: string;
  attachmentType: AttachmentType;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentSize?: number;
  attachmentData?: string;
  replyTo?: ChatMessage | null;
}): Promise<void> {
  const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = serverTimestamp();
  const batch = writeBatch(db);

  const attData = (params.attachmentData || '').slice(0, 940000);
  const previewText =
    params.attachmentType === 'image'
      ? params.text
        ? `📷 ${params.text}`
        : '📷 تصویر'
      : params.text;
  const trimmedPreview = previewText.slice(0, 280);

  batch.set(doc(db, 'chats', params.chatId, 'messages', messageId), {
    id: messageId,
    chatId: params.chatId,
    senderId: params.sender.uid,
    senderName: params.sender.displayName,
    text: params.text,
    attachmentType: params.attachmentType,
    attachmentName: params.attachmentName || '',
    attachmentMime: params.attachmentMime || '',
    attachmentSize: Math.round(params.attachmentSize || 0),
    attachmentData: attData,
    attachmentChunks: 0,
    replyToId: params.replyTo?.id || '',
    replyToText: params.replyTo
      ? (params.replyTo.text || params.replyTo.attachmentName || 'رسانه').slice(0, 150)
      : '',
    replyToSender: params.replyTo?.senderName || '',
    isEncryptedPayload: false,
    isEdited: false,
    reactions: [],
    createdAt: now,
    updatedAt: now,
  });

  batch.update(doc(db, 'chats', params.chatId), {
    lastMessageText: trimmedPreview,
    lastMessageSenderId: params.sender.uid,
    lastMessageAt: now,
    updatedAt: now,
  });

  try {
    const senderInboxRef = doc(db, 'users', params.sender.uid, 'chats', params.chatId);
    const peerInboxRef =
      params.chatType === 'direct' && params.peerUid
        ? doc(db, 'users', params.peerUid, 'chats', params.chatId)
        : null;

    const [senderInboxSnap, peerInboxSnap] = await Promise.all([
      getDoc(senderInboxRef),
      peerInboxRef ? getDoc(peerInboxRef) : Promise.resolve(null),
    ]);

    if (senderInboxSnap.exists()) {
      batch.update(senderInboxRef, {
        lastMessageText: trimmedPreview,
        lastMessageAt: now,
        updatedAt: now,
        unreadCount: 0,
      });
    }

    if (peerInboxRef) {
      if (peerInboxSnap?.exists()) {
        batch.update(peerInboxRef, {
          lastMessageText: trimmedPreview,
          lastMessageAt: now,
          updatedAt: now,
          unreadCount: 1,
        });
      } else {
        batch.set(peerInboxRef, {
          chatId: params.chatId,
          type: 'direct',
          peerUid: params.sender.uid,
          title: params.sender.displayName.slice(0, 80),
          avatarUrl: params.sender.avatarUrl,
          isPinned: false,
          isMuted: false,
          unreadCount: 1,
          lastMessageText: trimmedPreview,
          lastMessageAt: now,
          updatedAt: now,
        });
      }
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `chats/${params.chatId}/messages/${messageId}`);
  }
}

export async function markChatAsRead(uid: string, chatId: string): Promise<void> {
  const now = serverTimestamp();
  try {
    await updateDoc(doc(db, 'users', uid, 'chats', chatId), {
      unreadCount: 0,
      updatedAt: now,
    });
  } catch {
    // Non-fatal
  }
  try {
    await updateDoc(doc(db, 'chats', chatId, 'members', uid), {
      lastReadAt: now,
    });
  } catch {
    // Non-fatal
  }
}

export async function setTypingStatus(
  uid: string,
  chatId: string,
  mode: TypingMode
): Promise<void> {
  try {
    await updateDoc(doc(db, 'chats', chatId, 'members', uid), {
      typingMode: mode,
      typingAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal
  }
}

export async function updateLastSeenHeartbeat(uid: string): Promise<void> {
  try {
    const now = serverTimestamp();
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    const batch = writeBatch(db);
    batch.update(userRef, {
      lastSeen: now,
      updatedAt: now,
    });
    if (snap.exists()) {
      const data = snap.data() as UserProfile & {
        privacyPhoto?: string;
        privacyBirthday?: string;
        privacyLastSeen?: string;
      };
      const hideLastSeen = data.privacyLastSeen === 'nobody';
      batch.set(doc(db, 'publicProfiles', uid), {
        uid,
        displayName: (data.displayName || 'User').trim().slice(0, 64) || 'User',
        username: (data.username || '').trim().toLowerCase(),
        bio: (data.bio || '').trim().slice(0, 200),
        birthday: data.privacyBirthday === 'nobody' ? '' : (data.birthday || '').slice(0, 20),
        avatarUrl: data.privacyPhoto === 'nobody' ? '' : (data.avatarUrl || '').slice(0, 200000),
        isVerified: Boolean(data.isVerified),
        isPremiumDemo: Boolean(data.isPremiumDemo),
        premiumEmoji: (data.premiumEmoji || '⭐').slice(0, 16),
        accentColor: data.accentColor || 'blue',
        isBanned: Boolean(data.isBanned),
        isPublicDirectory: Boolean(data.isPublicDirectory),
        lastSeenHidden: hideLastSeen,
        lastSeen: hideLastSeen ? Timestamp.fromMillis(0) : now,
        updatedAt: now,
      });
    }
    await batch.commit();
  } catch {
    // Non-fatal
  }
}

export async function updateOwnProfile(
  uid: string,
  oldUsername: string,
  updates: {
    displayName: string;
    username: string;
    bio: string;
    avatarUrl: string;
    accentColor: AccentColor;
  }
): Promise<void> {
  const newUsername = updates.username.trim().toLowerCase();
  const cleanName = updates.displayName.trim().slice(0, 64) || 'User';
  const cleanBio = updates.bio.trim().slice(0, 200);
  const cleanAvatar = updates.avatarUrl.slice(0, 200000);
  const batch = writeBatch(db);
  const now = serverTimestamp();
  const userRef = doc(db, 'users', uid);
  const currentSnap = await getDoc(userRef);
  const current = currentSnap.exists()
    ? (currentSnap.data() as UserProfile & {
        privacyPhoto?: string;
        privacyBirthday?: string;
        privacyLastSeen?: string;
      })
    : null;

  batch.update(userRef, {
    displayName: cleanName,
    username: newUsername,
    bio: cleanBio,
    avatarUrl: cleanAvatar,
    accentColor: updates.accentColor,
    updatedAt: now,
  });

  if (current) {
    const hideLastSeen = current.privacyLastSeen === 'nobody';
    batch.set(doc(db, 'publicProfiles', uid), {
      uid,
      displayName: cleanName,
      username: newUsername,
      bio: cleanBio,
      birthday: current.privacyBirthday === 'nobody' ? '' : (current.birthday || '').slice(0, 20),
      avatarUrl: current.privacyPhoto === 'nobody' ? '' : cleanAvatar,
      isVerified: Boolean(current.isVerified),
      isPremiumDemo: Boolean(current.isPremiumDemo),
      premiumEmoji: (current.premiumEmoji || '⭐').slice(0, 16),
      accentColor: updates.accentColor,
      isBanned: Boolean(current.isBanned),
      isPublicDirectory: Boolean(current.isPublicDirectory),
      lastSeenHidden: hideLastSeen,
      lastSeen: hideLastSeen ? Timestamp.fromMillis(0) : now,
      updatedAt: now,
    });
  }

  if (newUsername !== oldUsername) {
    batch.delete(doc(db, 'usernames', oldUsername));
    batch.set(doc(db, 'usernames', newUsername), {
      uid,
      displayName: cleanName,
      createdAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function loadDirectoryAndPublicChats(): Promise<{
  users: UserProfile[];
  chats: Chat[];
}> {
  if (!auth.currentUser) return { users: [], chats: [] };
  try {
    const [usersSnap, chatsSnap] = await Promise.all([
      getDocs(
        query(collection(db, 'users'), where('isPublicDirectory', '==', true), limit(25))
      ),
      getDocs(query(collection(db, 'chats'), where('isPublic', '==', true), limit(20))),
    ]);
    return {
      users: usersSnap.docs.map((d) => d.data() as UserProfile),
      chats: chatsSnap.docs.map((d) => d.data() as Chat),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users|chats');
  }
}

export async function deleteChatMessage(chatId: string, messageId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'chats', chatId, 'messages', messageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `chats/${chatId}/messages/${messageId}`);
  }
}

export async function loadOlderMessagesQuery(chatId: string, maxCount = 60) {
  return query(
    collection(db, 'chats', chatId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(maxCount)
  );
}

import type { Timestamp } from 'firebase/firestore';

export type AccentColor = 'blue' | 'violet' | 'emerald' | 'amber' | 'rose';
export type ChatType = 'saved' | 'direct' | 'group' | 'channel';
export type AttachmentType = 'none' | 'image' | 'file' | 'voice' | 'poll';
export type AppLanguage = 'fa' | 'en' | 'ar';
export type TypingMode = 'none' | 'typing' | 'recording';

export interface UserProfile {
  uid: string;
  displayName: string;
  username: string;
  bio: string;
  birthday: string;
  avatarUrl: string;
  isVerified: boolean;
  isPremiumDemo: boolean;
  premiumEmoji: string;
  accentColor: AccentColor;
  isBanned: boolean;
  isPublicDirectory: boolean;
  lastSeen: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Chat {
  id: string;
  type: ChatType;
  title: string;
  description: string;
  avatarUrl: string;
  ownerId: string;
  isPublic: boolean;
  isEncrypted: boolean;
  isVerified?: boolean;
  pinnedMessageId?: string;
  pinnedMessageText?: string;
  autoDeleteSeconds?: number;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ChatMember {
  uid: string;
  role: 'owner' | 'admin' | 'member';
  canPost: boolean;
  joinedAt: Timestamp | null;
  lastReadAt?: Timestamp | null;
  typingMode?: TypingMode;
  typingAt?: Timestamp | null;
}

export interface UserChatInbox {
  chatId: string;
  type: ChatType;
  peerUid: string;
  title: string;
  avatarUrl: string;
  isPinned: boolean;
  isMuted: boolean;
  isArchived?: boolean;
  unreadCount: number;
  lastMessageText: string;
  lastMessageAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  text: string;
  attachmentType: AttachmentType;
  attachmentName: string;
  attachmentMime: string;
  attachmentSize: number;
  attachmentData: string;
  attachmentChunks?: number;
  replyToId: string;
  replyToText: string;
  replyToSender: string;
  forwardedFrom?: string;
  isSilent?: boolean;
  isEncryptedPayload: boolean;
  isEdited: boolean;
  reactions: string[];
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

import type { Timestamp } from 'firebase/firestore';

export type AccentColor = 'blue' | 'violet' | 'emerald' | 'amber' | 'rose';
export type ChatType = 'saved' | 'direct' | 'group' | 'channel';
export type AttachmentType =
  | 'none'
  | 'image'
  | 'file'
  | 'voice'
  | 'audio'
  | 'poll'
  | 'video_note'
  | 'gift'
  | 'dice'
  | 'dice_duel'
  | 'giveaway'
  | 'boost'
  | 'contact'
  | 'bot';
export type BotCardKind = 'fal' | 'fact' | 'quote' | 'choice' | 'help';
export type MessageEffectId = 'hearts' | 'snow' | 'fireworks' | 'confetti' | 'sparkles';
export type PrivacyOption = 'everybody' | 'nobody';
export type WallpaperId =
  | 'classic'
  | 'ocean'
  | 'violet'
  | 'forest'
  | 'night'
  | 'minimal'
  | 'aurora'
  | 'starlight'
  | 'waves'
  | 'prism';
export type AppLanguage = 'fa' | 'en' | 'ar';
export type TypingMode = 'none' | 'typing' | 'recording';
export type NftRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
export type DiceEmoji = '🎲' | '🎯' | '🎳' | '🎰' | '⚽';
export type StarTxKind =
  | 'admin_grant'
  | 'p2p_tip'
  | 'nft_buy'
  | 'nft_gift'
  | 'nft_transfer'
  | 'nft_market_buy'
  | 'star_reaction'
  | 'paid_post_unlock'
  | 'giveaway_create'
  | 'giveaway_win'
  | 'duel_stake'
  | 'duel_win'
  | 'channel_boost'
  | 'nft_upgrade'
  | 'auction_bid'
  | 'auction_refund'
  | 'auction_sell'
  | 'auction_win';

export interface ChatTopic {
  id: string;
  emoji: string;
  title: string;
}

export interface ChannelAnalyticsSummary {
  subscribersCount: number;
  postsCount: number;
  totalViews: number;
  avgViewsPerPost: number;
  totalStarReactions: number;
  totalPaidUnlocks: number;
  topPostText: string;
  topPostViews: number;
}

export interface ChatFolder {
  id: string;
  name: string;
  emoji: string;
  filter: 'all' | 'unread' | 'direct' | 'groups' | 'channels';
  chatIds: string[];
}

export interface AppSettings {
  language?: AppLanguage;
  textSize: number; // 13..18
  bubbleRadius: number; // 10..22
  wallpaper: WallpaperId;
  chatWallpapers?: Record<string, WallpaperId>;
  sendWithEnter: boolean;
  largeEmojis: boolean;
  inAppSounds: boolean;
  browserNotifications: boolean;
  showNotificationPreview: boolean;
  autoDownloadImages: boolean;
  autoDownloadVoice: boolean;
  autoDownloadFiles: boolean;
  autoLockMinutes: number; // 0 = off, 1, 5, 15
  inactivityDeleteMonths: number; // 1, 3, 6, 12
  blockedUids: string[];
  folders: ChatFolder[];
  autoThemeEnabled?: boolean;
  autoThemeDarkStart?: number; // 0..23
  autoThemeDarkEnd?: number; // 0..23
  customAccentHex?: string; // e.g. '#8b5cf6'
  hiddenChatIds?: string[];
}

export interface ScheduledMessageItem {
  id: string;
  chatId: string;
  chatType: ChatType;
  peerUid?: string;
  text: string;
  sendAt: number;
  isSilent: boolean;
}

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
  starsBalance?: number;
  featuredGiftEmoji?: string;
  featuredGiftTitle?: string;
  profileThemeBackdrop?: string;
  profileMusicTrackId?: string;
  profileMusicTitle?: string;
  profileMusicArtist?: string;
  profileMusicDuration?: number;
  profileMusicCover?: string;
  lastClaimRef?: string;
  isBanned: boolean;
  isPublicDirectory: boolean;
  privacyLastSeen?: PrivacyOption;
  privacyPhoto?: PrivacyOption;
  privacyForward?: PrivacyOption;
  privacyBirthday?: PrivacyOption;
  lastSeenHidden?: boolean;
  lastSeen: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PublicProfile {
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
  featuredGiftEmoji?: string;
  featuredGiftTitle?: string;
  profileThemeBackdrop?: string;
  profileMusicTrackId?: string;
  profileMusicTitle?: string;
  profileMusicArtist?: string;
  profileMusicDuration?: number;
  profileMusicCover?: string;
  isBanned: boolean;
  isPublicDirectory: boolean;
  lastSeenHidden: boolean;
  lastSeen: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  passcodeEnabled: boolean;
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
  inviteCode?: string;
  topicsEnabled?: boolean;
  topics?: string[]; // encoded as "id|emoji|title"
  botAntiLink?: boolean;
  botWelcomeEnabled?: boolean;
  botWelcomeText?: string;
  boostCount?: number;
  boostStarsTotal?: number;
  lastBoostId?: string;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ChannelBoost {
  id: string;
  chatId: string;
  uid: string;
  boosterName: string;
  boosterAvatar: string;
  starsSpent: number;
  createdAt: Timestamp | null;
}

export interface ChatMember {
  uid: string;
  role: 'owner' | 'admin' | 'member';
  canPost: boolean;
  joinedAt: Timestamp | null;
  lastReadAt?: Timestamp | null;
  typingMode?: TypingMode;
  typingAt?: Timestamp | null;
  inviteCode?: string;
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
  attachmentCover?: string;
  isViewOnce?: boolean;
  viewsCount?: number;
  commentsCount?: number;
  topicId?: string;
  starReactionsTotal?: number;
  unlockPriceStars?: number;
  lockedPreviewText?: string;
  unlocksCount?: number;
  messageEffect?: MessageEffectId;
  replyToId: string;
  replyToText: string;
  replyToSender: string;
  forwardedFrom?: string;
  isSilent?: boolean;
  pollOptions?: string[];
  pollAnonymous?: boolean;
  pollMultiple?: boolean;
  pollCorrectIndex?: number;
  pollExplanation?: string;
  isEncryptedPayload: boolean;
  isEdited: boolean;
  reactions: string[]; // legacy format: "emoji:uid"
  reactionMap?: Record<string, string>; // per-user map: { [uid]: emoji }
  lastCommentActionId?: string;
  lastCommentActionType?: 'add' | 'remove';
  transcript?: string;
  expiresAt?: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ChannelComment {
  id: string;
  messageId: string;
  chatId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorVerified: boolean;
  text: string;
  createdAt: Timestamp | null;
}

export interface MessageViewReceipt {
  uid: string;
  viewedAt: Timestamp | null;
}

export interface PollVote {
  uid: string;
  voterName: string;
  options: number[];
  updatedAt: Timestamp | null;
}

export interface InviteLink {
  code: string;
  chatId: string;
  chatType: 'group' | 'channel';
  title: string;
  createdBy: string;
  label?: string;
  maxUses?: number;
  usesCount?: number;
  expiresAt?: Timestamp | null;
  isRevoked: boolean;
  createdAt: Timestamp | null;
}

export interface Story {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorVerified: boolean;
  authorPremiumEmoji: string;
  mediaType: 'text' | 'image' | 'video';
  text: string;
  bgGradient: string;
  imageData: string;
  videoData?: string;
  videoChunks?: number;
  isPublic: boolean;
  viewsCount: number;
  createdAt: Timestamp | null;
  expiresAt: Timestamp | null;
}

export interface StoryView {
  uid: string;
  viewerName: string;
  viewerAvatar: string;
  viewedAt: Timestamp | null;
}

export interface GlobalAnnouncement {
  id: string;
  title: string;
  body: string;
  authorId: string;
  createdAt: Timestamp | null;
}

export interface NftGiftCatalogItem {
  id: string;
  titleFa: string;
  titleEn: string;
  titleAr: string;
  emoji: string;
  rarity: NftRarity;
  backdrop: string;
  priceStars: number;
  editionSupply: number;
  taglineFa: string;
  taglineEn: string;
  taglineAr: string;
}

export interface OwnedNftGift {
  id: string;
  catalogId: string;
  title: string;
  emoji: string;
  rarity: NftRarity;
  backdrop: string;
  serialNumber: number;
  priceStars: number;
  ownerId: string;
  senderId: string;
  senderName: string;
  isAnonymous: boolean;
  message: string;
  isPinnedOnProfile: boolean;
  isListedForSale?: boolean;
  listingPriceStars?: number;
  upgradeLevel?: number;
  inAuctionId?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface NftAuction {
  id: string;
  giftId: string;
  sellerId: string;
  sellerName: string;
  catalogId: string;
  title: string;
  emoji: string;
  rarity: NftRarity;
  backdrop: string;
  serialNumber: number;
  upgradeLevel: number;
  startPriceStars: number;
  highestBidStars: number;
  highestBidderId: string;
  highestBidderName: string;
  bidCount: number;
  escrowFunded: boolean;
  status: 'active' | 'settled' | 'cancelled';
  endsAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface GiveawayItem {
  id: string;
  chatId: string;
  chatTitle: string;
  chatType: 'group' | 'channel';
  creatorId: string;
  creatorName: string;
  title: string;
  prizeStars: number;
  winnersCount: number;
  totalEscrowStars: number;
  status: 'active' | 'ended';
  participantUids: string[];
  participantsCount: number;
  winnerUids: string[];
  claimedUids: string[];
  endsAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DiceDuel {
  id: string;
  chatId: string;
  creatorId: string;
  creatorName: string;
  emoji: DiceEmoji;
  stakeStars: number;
  creatorRoll: number;
  challengerId: string;
  challengerName: string;
  challengerRoll: number;
  winnerId: string;
  status: 'open' | 'settled';
  claimedByCreator: boolean;
  claimedByChallenger: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface GiftUnboxingPayload {
  title: string;
  emoji: string;
  rarity: NftRarity;
  backdrop: string;
  priceStars?: number;
  serialNumber?: number;
  senderName?: string;
  note?: string;
  gift?: OwnedNftGift | null;
  subtitle?: string;
}

export interface StarTransaction {
  id: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  toName: string;
  amount: number;
  kind: StarTxKind;
  catalogId: string;
  note: string;
  createdAt: Timestamp | null;
}

export interface ProfileMusicTrack {
  id: string;
  uid: string;
  title: string;
  artist: string;
  duration: number;
  mime: string;
  size: number;
  audioData: string;
  audioChunks?: number;
  coverData?: string;
  createdAt: Timestamp | null;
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

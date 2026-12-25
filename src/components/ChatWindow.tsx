import React, { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  AtSign,
  BarChart3,
  Bell,
  BellOff,
  Bot,
  Calendar,
  Captions,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Disc3,
  Download,
  Edit2,
  Eye,
  File as FileIcon,
  Flame,
  Forward,
  Gift,
  Image as ImageIcon,
  KeyRound,
  Lock,
  LockOpen,
  MessageSquare,
  Mic,
  Music,
  Paperclip,
  Pause,
  Pin,
  PinOff,
  Play,
  Plus,
  Reply,
  Search,
  Send,
  ShieldAlert,
  Smile,
  Timer,
  Trash2,
  Video,
  VolumeX,
  Wand2,
  X,
  Megaphone,
  Loader2,
  Gamepad2,
  Hash,
  Languages,
  MessageCircle,
  Sparkles,
  Swords,
  UserPlus,
  Zap,
} from 'lucide-react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { db, extractReadableError } from '../lib/firebase';
import {
  AppLanguage,
  AppSettings,
  AttachmentType,
  BotCardKind,
  Chat,
  ChatMember,
  ChatMessage,
  ChatType,
  DiceEmoji,
  GiftUnboxingPayload,
  GlobalAnnouncement,
  MessageEffectId,
  ScheduledMessageItem,
  TypingMode,
  UserChatInbox,
  UserProfile,
  WallpaperId,
} from '../types/messenger';
import {
  addProfileMusicTrack,
  clearUnreadCount,
  consumeViewOncePhoto,
  createChannelGiveaway,
  createDiceDuel,
  deleteChatMessage,
  deleteConversation,
  downloadMessageAttachment,
  editChatMessage,
  findUserByUsername,
  forwardChatMessage,
  getCachedConsumedViewOnceIds,
  getUserProfile,
  hasConsumedViewOncePhoto,
  loadDirectoryUsers,
  markChatRead,
  parseChatTopics,
  pinChatMessage,
  readLocalUnlockedIds,
  recordChannelMessageView,
  resolveDirectPeerUid,
  saveMessageTranscript,
  sendBotCardMessage,
  sendChanceDiceMessage,
  sendChatMessage,
  sendStarReactionToMessage,
  setMemberTypingStatus,
  startDirectChat,
  syncUnlockedMessagesForChat,
  toggleChatEncryptionFlag,
  toggleMessageReaction,
  toggleMuteInboxChat,
  transcribeVoiceAudio,
  unlockPaidMessage,
  unpinChatMessage,
  updateChatAutoDelete,
} from '../lib/messengerService';
import {
  containsExternalLink,
  parseSlashBotCommand,
  runBotAction,
} from '../lib/bots';
import {
  getEffectEmoji,
  MESSAGE_EFFECTS,
  MessageEffectsOverlay,
} from './MessageEffectsOverlay';
import {
  clearInMemoryChatKey,
  decryptAttachmentData,
  decryptMessageText,
  encryptAttachmentData,
  encryptMessageText,
  getInMemoryChatKey,
  getKeyFingerprint,
  isEncryptedMediaPayload,
  setInMemoryChatKey,
} from '../lib/crypto';
import {
  blobToDataUrl,
  compressImageFile,
  formatAudioDuration,
  formatBytes,
  getAudioDurationFromFileOrUrl,
  isAudioFile,
  parseAudioFileTitleArtist,
  pickSupportedAudioMime,
  readBinaryFileAsDataUrl,
} from '../lib/media';
import { extractAudioMetadata } from '../lib/audioMetadata';
import {
  EMOJI_CATEGORIES,
  TELEGRAM_STICKER_PACKS,
  isEmojiOnlyMessage,
  preloadStickerPacksAndPremium,
  QUICK_REACTIONS,
  splitGraphemes,
} from '../lib/emoji';
import { formatLastSeenText, playTelegramSound } from '../lib/settings';
import { getChatDraft, saveChatDraft } from '../lib/drafts';
import { extractAudioMessageMeta, useAudioPlayer } from '../lib/audioPlayer';
import { useTranslation } from '../lib/i18n';
import { Avatar, PremiumBadge, VerifiedBadge } from './Badges';
import { TelegramRichText } from './TelegramRichText';
import { TelegramAnimatedEmoji } from './TelegramAnimatedEmoji';
import { LinkPreviewCard } from './LinkPreviewCard';
import { FeaturedGiftBadge, NftArtwork, StarEmblem } from './NftArtwork';
import {
  decodeGiftAttachmentMeta,
  getCatalogItemById,
  getChannelBoostLevel,
  getLocalizedCatalogTitle,
  getRarityBadgeStyle,
} from '../lib/starsCatalog';
import { translateMessageText } from '../lib/translate';
import type { NewPollPayload } from './PollCreateModal';

const PollCard = lazy(() =>
  import('./PollCard').then((m) => ({ default: m.PollCard }))
);
const DiceGameCard = lazy(() =>
  import('./DiceGameCard').then((m) => ({ default: m.DiceGameCard }))
);
const GameStageVisual = lazy(() =>
  import('./GameStageVisual').then((m) => ({ default: m.GameStageVisual }))
);
const GiveawayCard = lazy(() =>
  import('./GiveawayCard').then((m) => ({ default: m.GiveawayCard }))
);
const PollCreateModal = lazy(() =>
  import('./PollCreateModal').then((m) => ({ default: m.PollCreateModal }))
);
const ForwardModal = lazy(() =>
  import('./ForwardModal').then((m) => ({ default: m.ForwardModal }))
);
const ChatInfoModal = lazy(() =>
  import('./ChatInfoModal').then((m) => ({ default: m.ChatInfoModal }))
);
const ChannelCommentsModal = lazy(() =>
  import('./ChannelCommentsModal').then((m) => ({ default: m.ChannelCommentsModal }))
);
const ImageEditorModal = lazy(() =>
  import('./ImageEditorModal').then((m) => ({ default: m.ImageEditorModal }))
);

const recentMessagesCache = new Map<string, ChatMessage[]>();

interface ChatWindowProps {
  currentUser: UserProfile;
  isAdmin: boolean;
  chat: Chat | null;
  inboxEntry: UserChatInbox | null;
  inboxChats: UserChatInbox[];
  peerProfiles: Record<string, UserProfile>;
  peerProfile: UserProfile | null;
  announcements: GlobalAnnouncement[];
  settings: AppSettings;
  scheduledMessages: ScheduledMessageItem[];
  onScheduleMessage: (item: ScheduledMessageItem) => void;
  onCancelScheduledMessage: (id: string) => void;
  onToggleBlockUser: (uid: string) => void;
  onSetChatWallpaper?: (chatId: string, wp: WallpaperId | null) => void;
  onBackMobile: () => void;
  onSelectChat?: (chatId: string) => void;
  onInspectProfile: (user: UserProfile) => void;
  onChatDeleted: (chatId: string) => void;
  onOpenStarsStore: (opts?: {
    recipient?: UserProfile | null;
    chatId?: string;
    chatType?: ChatType;
    tab?: 'market' | 'p2p' | 'collection' | 'sendStars' | 'history';
  }) => void;
  onUnboxGift?: (payload: GiftUnboxingPayload) => void;
  onProfileUpdated?: (partial: Partial<UserProfile>) => void;
  onPeersLoaded?: (profiles: UserProfile[]) => void;
  onChatVerifiedChanged?: (chatId: string, isVerified: boolean) => void;
  pendingJumpMsgId?: string | null;
  onJumpHandled?: () => void;
}

export function ChatWindow({
  currentUser,
  isAdmin,
  chat,
  inboxEntry,
  inboxChats,
  peerProfiles,
  peerProfile,
  announcements,
  settings,
  scheduledMessages,
  onScheduleMessage,
  onCancelScheduledMessage,
  onToggleBlockUser,
  onSetChatWallpaper,
  onBackMobile,
  onSelectChat,
  onInspectProfile,
  onChatDeleted,
  onOpenStarsStore,
  onUnboxGift,
  onProfileUpdated,
  onPeersLoaded,
  onChatVerifiedChanged,
  pendingJumpMsgId,
  onJumpHandled,
}: ChatWindowProps) {
  const { lang, isRtl, locale, t } = useTranslation();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageLimit, setMessageLimit] = useState(45);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [feedError, setFeedError] = useState('');
  const [feedRetryNonce, setFeedRetryNonce] = useState(0);
  const [pendingMsgIds, setPendingMsgIds] = useState<Set<string>>(new Set());
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendProgressPct, setSendProgressPct] = useState<number | null>(null);
  const [preparingMedia, setPreparingMedia] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    msgId: string;
    left: number;
    anchorY: number;
    openBelow: boolean;
    maxHeight: number;
  } | null>(null);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<'stickers' | 'emojis' | 'games' | 'bots'>('stickers');
  const [selectedEffect, setSelectedEffect] = useState<MessageEffectId | null>(null);
  const [activeEffectOverlay, setActiveEffectOverlay] = useState<{
    id: string;
    effect: MessageEffectId;
  } | null>(null);
  const seenEffectMsgIdsRef = useRef<Set<string>>(new Set());
  const [stickerPackIdx, setStickerPackIdx] = useState(0);
  const [emojiCategoryIdx, setEmojiCategoryIdx] = useState(0);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<{
    type: AttachmentType;
    name: string;
    mime: string;
    size: number;
    dataUrl: string;
    coverData?: string;
  } | null>(null);
  const [attachError, setAttachError] = useState('');
  const [isViewOnce, setIsViewOnce] = useState(false);
  const [imageEditorOpen, setImageEditorOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStartIdx, setMentionStartIdx] = useState<number>(-1);
  const [mentionActiveIdx, setMentionActiveIdx] = useState<number>(0);
  const [consumedViewOnceIds, setConsumedViewOnceIds] = useState<Set<string>>(() =>
    getCachedConsumedViewOnceIds(currentUser.uid)
  );
  const [viewOnceModal, setViewOnceModal] = useState<{
    msg: ChatMessage;
    dataUrl: string;
  } | null>(null);
  const [downloadingMsgId, setDownloadingMsgId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [msgSearch, setMsgSearch] = useState('');
  const [searchDate, setSearchDate] = useState('');
  const [dateJumpHint, setDateJumpHint] = useState('');
  const [burstParticle, setBurstParticle] = useState<{
    id: string;
    emoji: string;
  } | null>(null);
  const [dismissedAnnouncementId, setDismissedAnnouncementId] = useState<string | null>(null);

  // Telegram Advanced Features State
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [commentsTargetMsg, setCommentsTargetMsg] = useState<ChatMessage | null>(null);
  const [forwardMsg, setForwardMsg] = useState<ChatMessage | null>(null);
  const [chatInfoOpen, setChatInfoOpen] = useState(false);
  const [sendOptionsOpen, setSendOptionsOpen] = useState(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleDatetime, setScheduleDatetime] = useState('');
  const [showScheduledTray, setShowScheduledTray] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [composerMultiLine, setComposerMultiLine] = useState(false);

  // Secret Chat E2EE state
  const [e2eeModalOpen, setE2eeModalOpen] = useState(false);
  const [passphraseInput, setPassphraseInput] = useState('');
  const [activePassphrase, setActivePassphrase] = useState('');
  const [fingerprint, setFingerprint] = useState('');

  // Delete Conversation state
  const [deleteChatConfirmOpen, setDeleteChatConfirmOpen] = useState(false);
  const [deleteForAll, setDeleteForAll] = useState(false);
  const [deletingChat, setDeletingChat] = useState(false);

  // Voice Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceLevels, setVoiceLevels] = useState<number[]>(() => Array(14).fill(0.18));

  // Live Members, Typing, Read Receipts, Auto-Delete & Swipe-to-Reply state
  const [chatMembers, setChatMembers] = useState<ChatMember[]>([]);
  const [typingNowMs, setTypingNowMs] = useState<number>(() => Date.now());
  const [expiryNowMs, setExpiryNowMs] = useState<number>(() => Date.now());
  const [autoDeleteModalOpen, setAutoDeleteModalOpen] = useState(false);
  const [savingAutoDelete, setSavingAutoDelete] = useState(false);
  const [swipeState, setSwipeState] = useState<{ msgId: string; dx: number }>({
    msgId: '',
    dx: 0,
  });

  // Group Topics, Paid Posts, Star Reactions, Giveaways, Chance Duels
  const [selectedTopicId, setSelectedTopicId] = useState<string>('all');
  const [paidPostOpen, setPaidPostOpen] = useState(false);
  const [paidPriceStars, setPaidPriceStars] = useState<number>(25);
  const [paidPreviewText, setPaidPreviewText] = useState('');
  const [unlockedMsgIds, setUnlockedMsgIds] = useState<Set<string>>(() => new Set());
  const [unlockingMsgId, setUnlockingMsgId] = useState<string | null>(null);
  const [starReactTargetMsg, setStarReactTargetMsg] = useState<ChatMessage | null>(null);
  const [customStarReactAmount, setCustomStarReactAmount] = useState<number>(10);
  const [sendingStarReact, setSendingStarReact] = useState(false);
  const [duelEmoji, setDuelEmoji] = useState<DiceEmoji>('🎲');
  const [duelStake, setDuelStake] = useState<number>(10);
  const [launchingDuel, setLaunchingDuel] = useState(false);
  const [giveawayModalOpen, setGiveawayModalOpen] = useState(false);
  const [gwTitle, setGwTitle] = useState('');
  const [gwPrizeStars, setGwPrizeStars] = useState<number>(50);
  const [gwWinnersCount, setGwWinnersCount] = useState<number>(1);
  const [gwDurationMin, setGwDurationMin] = useState<number>(60);
  const [gwCreating, setGwCreating] = useState(false);
  const [gwError, setGwError] = useState('');
  const [translationsMap, setTranslationsMap] = useState<
    Record<
      string,
      {
        text: string;
        targetLang: AppLanguage;
        detectedSourceLang?: string;
        loading: boolean;
        error?: string;
      }
    >
  >({});
  const [shareContactOpen, setShareContactOpen] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const [directoryContacts, setDirectoryContacts] = useState<UserProfile[]>([]);
  const [searchedContact, setSearchedContact] = useState<UserProfile | null>(null);
  const [searchingContact, setSearchingContact] = useState(false);
  const [sendingContact, setSendingContact] = useState(false);
  const [openingContactMsgId, setOpeningContactMsgId] = useState<string | null>(null);
  const [isDictating, setIsDictating] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const [featureToast, setFeatureToast] = useState('');
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setFeatureToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setFeatureToast(''), 3200);
  }, []);

  const stopDictation = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    setIsDictating(false);
  }, []);

  const toggleDictation = useCallback(() => {
    if (isDictating) {
      stopDictation();
      return;
    }
    type SpeechRecEvent = {
      resultIndex: number;
      results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
    };
    type SpeechRecLike = {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      onresult: ((ev: SpeechRecEvent) => void) | null;
      onerror: ((ev: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast(t.dictateUnsupportedErr);
      return;
    }
    const activeCid = chat?.id || inboxEntry?.chatId || null;
    try {
      const rec = new SpeechRec();
      rec.lang = lang === 'fa' ? 'fa-IR' : lang === 'ar' ? 'ar-SA' : 'en-US';
      rec.continuous = true;
      rec.interimResults = false;
      rec.onresult = (ev) => {
        let finalChunk = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          if (res?.isFinal && res[0]?.transcript) {
            finalChunk += `${res[0].transcript} `;
          }
        }
        const cleaned = finalChunk.trim();
        if (!cleaned) return;
        setText((prev) => {
          const next = prev ? `${prev.trimEnd()} ${cleaned}` : cleaned;
          if (!editingMsg && activeCid) {
            saveChatDraft(currentUser.uid, activeCid, next);
          }
          if (next.includes('\n') || next.length > 26) {
            setComposerMultiLine(true);
          }
          return next;
        });
      };
      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          showToast(t.dictateMicErr);
        }
        recognitionRef.current = null;
        setIsDictating(false);
      };
      rec.onend = () => {
        recognitionRef.current = null;
        setIsDictating(false);
      };
      recognitionRef.current = rec;
      rec.start();
      setIsDictating(true);
    } catch {
      recognitionRef.current = null;
      setIsDictating(false);
      showToast(t.dictateUnsupportedErr);
    }
  }, [isDictating, stopDictation, showToast, t.dictateUnsupportedErr, t.dictateMicErr, lang, editingMsg, chat?.id, inboxEntry?.chatId, currentUser.uid]);

  const triggerMessageTranslation = useCallback(async (
    msgId: string,
    sourceText: string,
    targetLang: AppLanguage
  ) => {
    const clean = sourceText.trim();
    if (!clean || clean === '...') return;
    setTranslationsMap((prev) => ({
      ...prev,
      [msgId]: {
        text: prev[msgId]?.text || '',
        targetLang,
        detectedSourceLang: prev[msgId]?.detectedSourceLang,
        loading: true,
        error: undefined,
      },
    }));
    try {
      const res = await translateMessageText(clean, targetLang);
      setTranslationsMap((prev) => ({
        ...prev,
        [msgId]: {
          text: res.translatedText,
          targetLang,
          detectedSourceLang: res.detectedSourceLang,
          loading: false,
        },
      }));
    } catch {
      setTranslationsMap((prev) => ({
        ...prev,
        [msgId]: {
          text: '',
          targetLang,
          loading: false,
          error: t.translateFailedMsg,
        },
      }));
    }
  }, [t.translateFailedMsg]);

  useEffect(() => {
    if (!shareContactOpen) return;
    let cancelled = false;
    loadDirectoryUsers()
      .then((users) => {
        if (!cancelled) setDirectoryContacts(users);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [shareContactOpen]);

  useEffect(() => {
    setShareContactOpen(false);
    setContactSearch('');
    setSearchedContact(null);
  }, [chat?.id]);

  const feedRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const prevChatIdRef = useRef<string | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const levelTimerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const recordStartMsRef = useRef<number>(0);
  const shouldSendRecordingRef = useRef<boolean>(false);
  const recordedViewsRef = useRef<Set<string>>(new Set());
  const checkedViewOnceRef = useRef<Set<string>>(new Set());
  const lastTypingSentRef = useRef<{ chatId: string; mode: TypingMode; ts: number }>({
    chatId: '',
    mode: 'none',
    ts: 0,
  });
  const typingClearTimerRef = useRef<number | null>(null);
  const lastMarkedReadRef = useRef<{ chatId: string; ts: number }>({
    chatId: '',
    ts: 0,
  });
  const swipeTouchRef = useRef<{
    msg: ChatMessage;
    startX: number;
    startY: number;
    lastDx: number;
    lock: 'none' | 'h' | 'v';
    hapticFired: boolean;
  } | null>(null);

  const chatId = chat?.id || inboxEntry?.chatId || null;
  const activeChatType = chat?.type || inboxEntry?.type || 'direct';
  const resolvedDirectPeerUid =
    chatId && activeChatType === 'direct'
      ? resolveDirectPeerUid(chatId, currentUser.uid, inboxEntry?.peerUid || peerProfile?.uid)
      : undefined;
  const maxMessageLen = currentUser.isPremiumDemo ? 4000 : 1000;
  const maxFileBytes = currentUser.isPremiumDemo ? 30 * 1024 * 1024 : 25 * 1024 * 1024;
  const effectiveWallpaper =
    (chatId && settings.chatWallpapers?.[chatId]) || settings.wallpaper;
  const wallpaperClass =
    effectiveWallpaper === 'classic'
      ? 'tg-wallpaper'
      : `tg-wallpaper-${effectiveWallpaper}`;
  const isPeerBlocked = Boolean(
    peerProfile && settings.blockedUids.includes(peerProfile.uid)
  );
  const chatScheduled = scheduledMessages.filter((s) => s.chatId === chatId);

  const cleanupRecordingResources = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (levelTimerRef.current) {
      window.clearInterval(levelTimerRef.current);
      levelTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      shouldSendRecordingRef.current = false;
      if (typingClearTimerRef.current) {
        window.clearTimeout(typingClearTimerRef.current);
      }
      if (lastTypingSentRef.current.chatId && lastTypingSentRef.current.mode !== 'none') {
        setMemberTypingStatus(lastTypingSentRef.current.chatId, currentUser.uid, 'none');
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore on unmount
        }
      }
      cleanupRecordingResources();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore on unmount
        }
        recognitionRef.current = null;
      }
    };
  }, [currentUser.uid]);

  // Reset transient composer/UI state when switching active chat (E2EE keys remain strictly in memory)
  useEffect(() => {
    shouldSendRecordingRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore on chat switch
      }
    }
    cleanupRecordingResources();
    setIsRecording(false);
    stopDictation();
    setRecordingSeconds(0);
    setDeleteChatConfirmOpen(false);
    setDeleteForAll(false);
    setContextMenu(null);
    setEditingMsg(null);
    setReplyTo(null);
    setPendingAttachment(null);
    setSendProgressPct(null);
    setIsViewOnce(false);
    setCommentsTargetMsg(null);
    setSearchDate('');
    setDateJumpHint('');
    setSelectedTopicId('all');
    setPaidPostOpen(false);
    setPaidPreviewText('');
    setStarReactTargetMsg(null);
    setGiveawayModalOpen(false);
    setUnlockedMsgIds(chatId ? readLocalUnlockedIds(currentUser.uid, chatId) : new Set());
    setMessageLimit(45);
    const cachedMsgs = chatId ? recentMessagesCache.get(chatId) : undefined;
    if (cachedMsgs && cachedMsgs.length > 0) {
      setMessages(cachedMsgs);
      setLoadingMessages(false);
    } else {
      setMessages([]);
      setLoadingMessages(Boolean(chatId));
    }
    if (!chatId) {
      setText('');
      return;
    }
    setText(getChatDraft(currentUser.uid, chatId));
    const saved = getInMemoryChatKey(chatId);
    setActivePassphrase(saved);
    setPassphraseInput(saved);
    let cancelled = false;
    if (saved) {
      getKeyFingerprint(saved, chatId)
        .then((fp) => {
          if (!cancelled) setFingerprint(fp);
        })
        .catch(() => {
          if (!cancelled) setFingerprint('');
        });
    } else {
      setFingerprint('');
    }
    return () => {
      cancelled = true;
    };
  }, [chatId, currentUser.uid]);

  // Clear unread counter on focus
  useEffect(() => {
    if (chatId && inboxEntry && inboxEntry.unreadCount > 0) {
      clearUnreadCount(currentUser.uid, chatId);
    }
  }, [chatId, inboxEntry?.unreadCount, currentUser.uid]);

  // Live Chat Members Listener (for Typing / Recording Indicator & Read Receipts)
  useEffect(() => {
    if (!chatId) {
      setChatMembers([]);
      return;
    }
    const q = query(collection(db, 'chats', chatId, 'members'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setChatMembers(
          snap.docs.map((d) => d.data({ serverTimestamps: 'estimate' }) as ChatMember)
        );
      },
      () => {
        setChatMembers([]);
      }
    );
    return unsub;
  }, [chatId]);

  // Periodic clock tick for auto-delete expiry and stale typing timeout
  const hasAnyExpiring = messages.some((m) => Boolean(m.expiresAt));
  const hasRemoteTyping = chatMembers.some(
    (m) => m.uid !== currentUser.uid && m.typingMode && m.typingMode !== 'none'
  );
  useEffect(() => {
    if (!hasRemoteTyping) return;
    setTypingNowMs(Date.now());
    const id = window.setInterval(() => setTypingNowMs(Date.now()), 2000);
    return () => window.clearInterval(id);
  }, [hasRemoteTyping]);
  useEffect(() => {
    if (!hasAnyExpiring) return;
    setExpiryNowMs(Date.now());
    const id = window.setInterval(() => setExpiryNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, [hasAnyExpiring]);

  // Clear typing status when switching chats
  useEffect(() => {
    if (
      lastTypingSentRef.current.chatId &&
      lastTypingSentRef.current.chatId !== chatId &&
      lastTypingSentRef.current.mode !== 'none'
    ) {
      setMemberTypingStatus(lastTypingSentRef.current.chatId, currentUser.uid, 'none');
      lastTypingSentRef.current = { chatId: chatId || '', mode: 'none', ts: 0 };
    }
    if (typingClearTimerRef.current) {
      window.clearTimeout(typingClearTimerRef.current);
      typingClearTimerRef.current = null;
    }
  }, [chatId, currentUser.uid]);

  // Real-time Messages Listener (latest N messages desc, reversed for feed)
  useEffect(() => {
    if (!chatId) {
      setMessages([]);
      setFeedError('');
      setLoadingMessages(false);
      return;
    }
    setFeedError('');
    const q = query(
      collection(db, 'chats', chatId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(messageLimit)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setFeedError('');
        const pending = new Set<string>();
        const list = snap.docs
          .map((d) => {
            if (d.metadata.hasPendingWrites) pending.add(d.id);
            return d.data({ serverTimestamps: 'estimate' }) as ChatMessage;
          })
          .reverse();
        recentMessagesCache.set(chatId, list);
        if (recentMessagesCache.size > 25) {
          const oldestKey = recentMessagesCache.keys().next().value;
          if (oldestKey) recentMessagesCache.delete(oldestKey);
        }
        setPendingMsgIds(pending);
        setMessages(list);
        setLoadingMessages(false);

        const nowTs = Date.now();
        for (const m of list.slice(-5)) {
          if (
            m.messageEffect &&
            m.senderId !== currentUser.uid &&
            !seenEffectMsgIdsRef.current.has(m.id)
          ) {
            seenEffectMsgIdsRef.current.add(m.id);
            const createdMs = m.createdAt?.toMillis?.() || 0;
            if (nowTs - createdMs < 20_000) {
              setActiveEffectOverlay({ id: `${m.id}_${nowTs}`, effect: m.messageEffect });
              break;
            }
          }
        }
      },
      (err) => {
        setLoadingMessages(false);
        setFeedError(extractReadableError(err, t.msgSendFailed));
      }
    );
    return unsub;
  }, [chatId, messageLimit, feedRetryNonce, currentUser.uid, t.msgSendFailed]);

  // Decrypt E2EE messages in parallel whenever messages or passphrase change
  useEffect(() => {
    if (!chatId) return;
    const encryptedMsgs = messages.filter((m) => m.isEncryptedPayload);
    if (encryptedMsgs.length === 0) {
      setDecryptedMap({});
      return;
    }
    let cancelled = false;
    (async () => {
      const updates: Record<string, string> = {};
      if (!activePassphrase) {
        for (const m of encryptedMsgs) {
          updates[m.id] = t.encryptedNeedKey;
        }
      } else {
        const results = await Promise.all(
          encryptedMsgs.map(async (m) => {
            const res = await decryptMessageText(m.text, activePassphrase, chatId);
            return [m.id, res.text] as const;
          })
        );
        for (const [id, plain] of results) {
          updates[id] = plain;
        }
      }
      if (!cancelled) setDecryptedMap(updates);
    })();
    return () => {
      cancelled = true;
    };
  }, [messages, activePassphrase, chatId, t.encryptedNeedKey]);

  const visibleMessages = React.useMemo(
    () => messages.filter((m) => !m.expiresAt || m.expiresAt.toMillis() > expiryNowMs),
    [messages, expiryNowMs]
  );

  // Batch-fetch missing message sender profiles in groups/channels so verified badges appear next to senders
  const attemptedSenderFetchRef = useRef<Set<string>>(new Set());
  const isMountedForSendersRef = useRef(true);
  useEffect(() => {
    isMountedForSendersRef.current = true;
    return () => {
      isMountedForSendersRef.current = false;
    };
  }, []);
  useEffect(() => {
    if (!onPeersLoaded || !chatId || visibleMessages.length === 0) return;
    const tType = chat?.type || inboxEntry?.type;
    if (tType !== 'group' && tType !== 'channel') return;
    const missing = new Set<string>();
    for (const m of visibleMessages) {
      const sid = m.senderId;
      if (
        sid &&
        sid !== currentUser.uid &&
        !peerProfiles[sid] &&
        !attemptedSenderFetchRef.current.has(sid)
      ) {
        missing.add(sid);
        if (missing.size >= 20) break;
      }
    }
    if (missing.size === 0) return;
    const ids = Array.from(missing);
    const timer = window.setTimeout(() => {
      if (!isMountedForSendersRef.current) return;
      ids.forEach((id) => attemptedSenderFetchRef.current.add(id));
      Promise.all(ids.map((id) => getUserProfile(id).catch(() => null))).then((results) => {
        if (!isMountedForSendersRef.current) return;
        const loaded: UserProfile[] = [];
        ids.forEach((id, idx) => {
          const prof = results[idx];
          if (prof) {
            loaded.push(prof);
          } else {
            attemptedSenderFetchRef.current.delete(id);
          }
        });
        if (loaded.length > 0) {
          onPeersLoaded(loaded);
        }
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [chatId, chat?.type, inboxEntry?.type, visibleMessages, currentUser.uid, peerProfiles, onPeersLoaded]);

  const chatTopics = React.useMemo(
    () => (chat?.topicsEnabled ? parseChatTopics(chat.topics) : []),
    [chat?.topicsEnabled, chat?.topics]
  );

  useEffect(() => {
    if (!contextMenu) return;
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [contextMenu]);

  // Sync paid-post unlocks for locked posts in the current feed
  useEffect(() => {
    if (!chatId || visibleMessages.length === 0) return;
    const lockedIds = visibleMessages
      .filter((m) => (m.unlockPriceStars || 0) > 0 && m.senderId !== currentUser.uid)
      .map((m) => m.id);
    if (lockedIds.length === 0) return;
    let cancelled = false;
    syncUnlockedMessagesForChat(chatId, lockedIds, currentUser.uid)
      .then((nextSet) => {
        if (!cancelled) setUnlockedMsgIds(new Set(nextSet));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [chatId, visibleMessages, currentUser.uid]);

  useEffect(() => {
    const isChatSwitch = prevChatIdRef.current !== chatId;
    prevChatIdRef.current = chatId;
    messagesEndRef.current?.scrollIntoView({
      behavior: isChatSwitch ? 'auto' : 'smooth',
    });
  }, [visibleMessages.length, chatId]);

  // Mark chat messages read when active and visible
  useEffect(() => {
    if (!chatId || visibleMessages.length === 0) return;
    if (document.visibilityState === 'hidden') return;
    const latestTs = visibleMessages[visibleMessages.length - 1]?.createdAt?.toMillis() || Date.now();
    if (
      lastMarkedReadRef.current.chatId === chatId &&
      latestTs <= lastMarkedReadRef.current.ts
    ) {
      return;
    }
    lastMarkedReadRef.current = { chatId, ts: latestTs };
    markChatRead(chatId, currentUser.uid);
  }, [chatId, visibleMessages, currentUser.uid]);

  // Track channel post views & verify view-once photo receipts
  useEffect(() => {
    if (!chatId || visibleMessages.length === 0) return;
    const currentType = chat?.type || inboxEntry?.type;

    if (currentType === 'channel') {
      visibleMessages.slice(-25).forEach((m) => {
        if (m.senderId !== currentUser.uid && !recordedViewsRef.current.has(m.id)) {
          recordedViewsRef.current.add(m.id);
          void recordChannelMessageView(chatId, m.id, currentUser.uid);
        }
      });
    }

    visibleMessages.forEach((m) => {
      if (
        m.senderId !== currentUser.uid &&
        m.attachmentType === 'image' &&
        m.isViewOnce &&
        !consumedViewOnceIds.has(m.id) &&
        !checkedViewOnceRef.current.has(m.id)
      ) {
        checkedViewOnceRef.current.add(m.id);
        void hasConsumedViewOncePhoto(chatId, m.id, currentUser.uid)
          .then((consumed) => {
            if (consumed && isMountedForSendersRef.current) {
              setConsumedViewOnceIds((prev) => {
                const next = new Set(prev);
                next.add(m.id);
                return next;
              });
            }
          })
          .catch(() => {});
      }
    });
  }, [chatId, chat?.type, inboxEntry?.type, visibleMessages, currentUser.uid, consumedViewOnceIds]);

  const canPost =
    !currentUser.isBanned &&
    (chat?.type !== 'channel' || chat?.ownerId === currentUser.uid || isAdmin);

  const sendTypingSignal = (mode: TypingMode) => {
    if (!chatId || !canPost || (chat?.type || inboxEntry?.type) === 'saved') return;
    const now = Date.now();
    const prev = lastTypingSentRef.current;

    if (typingClearTimerRef.current) {
      window.clearTimeout(typingClearTimerRef.current);
      typingClearTimerRef.current = null;
    }

    if (mode === 'none') {
      if (prev.chatId === chatId && prev.mode !== 'none') {
        lastTypingSentRef.current = { chatId, mode: 'none', ts: now };
        setMemberTypingStatus(chatId, currentUser.uid, 'none');
      }
      return;
    }

    if (prev.chatId === chatId && prev.mode === mode && now - prev.ts < 2500) {
      if (mode === 'typing') {
        typingClearTimerRef.current = window.setTimeout(() => {
          sendTypingSignal('none');
        }, 4000);
      }
      return;
    }

    lastTypingSentRef.current = { chatId, mode, ts: now };
    setMemberTypingStatus(chatId, currentUser.uid, mode);
    if (mode === 'typing') {
      typingClearTimerRef.current = window.setTimeout(() => {
        sendTypingSignal('none');
      }, 4000);
    }
  };

  const handleSavePassphrase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatId) return;
    const clean = passphraseInput.trim();
    if (!clean) {
      clearInMemoryChatKey(chatId);
      setActivePassphrase('');
      setFingerprint('');
      if (chat?.isEncrypted && (chat.ownerId === currentUser.uid || isAdmin)) {
        await toggleChatEncryptionFlag(chatId, false);
      }
      setE2eeModalOpen(false);
      return;
    }
    setInMemoryChatKey(chatId, clean);
    setActivePassphrase(clean);
    const fp = await getKeyFingerprint(clean, chatId);
    setFingerprint(fp);
    if (!chat?.isEncrypted && (chat?.ownerId === currentUser.uid || isAdmin || chat?.type === 'direct' || chat?.type === 'saved')) {
      await toggleChatEncryptionFlag(chatId, true);
    }
    setE2eeModalOpen(false);
  };

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setAttachMenuOpen(false);
    if (!file) return;
    setAttachError('');
    setPreparingMedia(true);
    try {
      const compressed = await compressImageFile(
        file,
        1280,
        currentUser.isPremiumDemo ? 550000 : 380000
      );
      setPendingAttachment({
        type: 'image',
        name: file.name.slice(0, 120),
        mime: compressed.mime,
        size: compressed.size,
        dataUrl: compressed.dataUrl,
      });
    } catch (err: unknown) {
      setAttachError(extractReadableError(err, t.imagePrepErr));
    } finally {
      setPreparingMedia(false);
    }
  };

  const prepareSelectedAudio = async (file: File) => {
    const [loaded, dur, meta] = await Promise.all([
      readBinaryFileAsDataUrl(file, maxFileBytes),
      getAudioDurationFromFileOrUrl(file),
      extractAudioMetadata(file),
    ]);
    const parsed = parseAudioFileTitleArtist(file.name);
    const cleanTitle = (meta.title || parsed.title).trim();
    const cleanArtist = (meta.artist || parsed.artist).trim();
    const displayName = cleanArtist
      ? `${cleanTitle} — ${cleanArtist}`.slice(0, 140)
      : cleanTitle.slice(0, 140);
    const cleanMime = (loaded.mime || file.type || 'audio/mpeg').split(';')[0].trim().slice(0, 60);
    setPendingAttachment({
      type: 'audio',
      name: displayName,
      mime: `${cleanMime || 'audio/mpeg'}|${Math.max(0, Math.round(dur))}`,
      size: loaded.size,
      dataUrl: loaded.dataUrl,
      coverData: meta.coverData || '',
    });
  };

  const handlePickAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setAttachMenuOpen(false);
    if (!file) return;
    setAttachError('');
    setPreparingMedia(true);
    try {
      await prepareSelectedAudio(file);
    } catch (err: unknown) {
      setAttachError(extractReadableError(err, t.fileTooLargeErr));
    } finally {
      setPreparingMedia(false);
    }
  };

  const handlePickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setAttachMenuOpen(false);
    if (!file) return;
    setAttachError('');
    setPreparingMedia(true);
    try {
      if (isAudioFile(file)) {
        await prepareSelectedAudio(file);
      } else {
        const loaded = await readBinaryFileAsDataUrl(file, maxFileBytes);
        setPendingAttachment({
          type: 'file',
          name: file.name.slice(0, 140),
          mime: loaded.mime,
          size: loaded.size,
          dataUrl: loaded.dataUrl,
        });
      }
    } catch (err: unknown) {
      setAttachError(extractReadableError(err, t.fileTooLargeErr));
    } finally {
      setPreparingMedia(false);
    }
  };

  const activeTopicId = chat?.topicsEnabled && selectedTopicId !== 'all' ? selectedTopicId : undefined;

  const handleSend = async (e?: React.FormEvent, isSilent = false) => {
    if (e) e.preventDefault();
    if (!chatId || !canPost) return;

    const cleanText = text.trim();
    if (!cleanText && !pendingAttachment) return;
    if (cleanText.length > maxMessageLen) {
      setAttachError(`${t.maxLenErrPrefix} ${maxMessageLen} ${t.charsUnit}`);
      return;
    }

    const isHeavyOrEdit = Boolean(editingMsg || pendingAttachment);
    if (isHeavyOrEdit && sending) return;

    setSendOptionsOpen(false);
    setAttachError('');
    setMentionQuery(null);
    setMentionStartIdx(-1);

    const isGroupManager =
      chat?.ownerId === currentUser.uid ||
      isAdmin ||
      chatMembers.some(
        (m) => m.uid === currentUser.uid && (m.role === 'owner' || m.role === 'admin')
      );
    if (
      activeChatType === 'group' &&
      chat?.botAntiLink &&
      !isGroupManager &&
      containsExternalLink(cleanText)
    ) {
      setAttachError(t.botAntiLinkBlockedErr);
      return;
    }

    if (editingMsg) {
      const targetEdit = editingMsg;
      setSending(true);
      try {
        await editChatMessage(chatId, targetEdit.id, cleanText);
        setEditingMsg(null);
        setText('');
      } catch (err: unknown) {
        setAttachError(extractReadableError(err, t.msgSendFailed));
      } finally {
        setSending(false);
      }
      return;
    }

    const botResult =
      !pendingAttachment && !paidPostOpen && !chat?.isEncrypted
        ? parseSlashBotCommand(cleanText, lang)
        : null;
    if (botResult) {
      const targetChatId = chatId;
      const targetChatType = activeChatType;
      const targetPeerUid = resolvedDirectPeerUid;
      const targetTopicId = activeTopicId;
      const targetEffect = selectedEffect || undefined;

      setText('');
      setComposerMultiLine(false);
      setReplyTo(null);
      setEmojiPickerOpen(false);
      setSelectedEffect(null);
      saveChatDraft(currentUser.uid, targetChatId, '');
      sendTypingSignal('none');
      if (targetEffect) {
        setActiveEffectOverlay({ id: `send_${Date.now()}`, effect: targetEffect });
      }
      if (settings.inAppSounds && !isSilent) {
        playTelegramSound('send');
      }

      try {
        await sendBotCardMessage({
          chatId: targetChatId,
          chatType: targetChatType,
          sender: currentUser,
          peerUid: targetPeerUid,
          botKind: botResult.kind,
          title: botResult.title,
          subtitle: botResult.subtitle,
          bodyText: botResult.bodyText,
          topicId: targetTopicId,
          messageEffect: targetEffect,
        });
      } catch (err: unknown) {
        setAttachError(extractReadableError(err, t.msgSendFailed));
        setText((cur) => cur || cleanText);
      }
      return;
    }

    const chanceEmojis: DiceEmoji[] = ['🎲', '🎯', '🎳', '🎰', '⚽'];
    if (
      !pendingAttachment &&
      !paidPostOpen &&
      !chat?.isEncrypted &&
      chanceEmojis.includes(cleanText as DiceEmoji)
    ) {
      const targetChatId = chatId;
      const targetChatType = activeChatType;
      const targetPeerUid = resolvedDirectPeerUid;
      const targetTopicId = activeTopicId;

      setText('');
      setComposerMultiLine(false);
      setReplyTo(null);
      setEmojiPickerOpen(false);
      saveChatDraft(currentUser.uid, targetChatId, '');
      sendTypingSignal('none');
      if (settings.inAppSounds && !isSilent) {
        playTelegramSound('send');
      }

      try {
        await sendChanceDiceMessage({
          chatId: targetChatId,
          chatType: targetChatType,
          sender: currentUser,
          peerUid: targetPeerUid,
          emoji: cleanText as DiceEmoji,
          topicId: targetTopicId,
        });
      } catch (err: unknown) {
        setAttachError(extractReadableError(err, t.msgSendFailed));
        setText((cur) => cur || cleanText);
      }
      return;
    }

    // Fail closed: encrypted chats never transmit plaintext or unencrypted media
    if (chat?.isEncrypted && !paidPostOpen && !activePassphrase) {
      setAttachError(
        lang === 'en'
          ? 'Enter the shared E2EE passphrase before sending messages or files in this encrypted chat.'
          : lang === 'ar'
          ? 'أدخل مفتاح التشفير المشترك قبل إرسال رسائل أو ملفات في هذه المحادثة المشفرة.'
          : 'پیش از ارسال پیام یا فایل در این گفت‌وگوی رمزگذاری‌شده، کلید رمز مشترک را وارد کنید.'
      );
      setE2eeModalOpen(true);
      return;
    }

    const useE2EE = Boolean(chat?.isEncrypted && activePassphrase && !paidPostOpen);
    let finalText = cleanText;
    if (useE2EE && cleanText) {
      try {
        finalText = await encryptMessageText(cleanText, activePassphrase, chatId);
      } catch (err: unknown) {
        setAttachError(extractReadableError(err, t.msgSendFailed));
        return;
      }
    }
    if (finalText.length > 4200) {
      setAttachError(`${t.maxLenErrPrefix} ${maxMessageLen} ${t.charsUnit}`);
      return;
    }

    const targetChatId = chatId;
    const targetChatType = activeChatType;
    const targetPeerUid = resolvedDirectPeerUid;
    const targetReplyTo = replyTo;
    const targetAutoDelete = chat?.autoDeleteSeconds;
    const targetTopicId = activeTopicId;
    const targetPaidOpen = paidPostOpen;
    const targetPaidStars = paidPriceStars;
    const targetPaidPreview = paidPreviewText.trim();
    const targetEffect = selectedEffect || undefined;
    const attachmentSnapshot = pendingAttachment;

    if (!attachmentSnapshot) {
      // Instant optimistic composer clear so user can type/send the next message immediately
      setText('');
      setComposerMultiLine(false);
      setReplyTo(null);
      setPaidPostOpen(false);
      setPaidPreviewText('');
      setEmojiPickerOpen(false);
      setSelectedEffect(null);
      saveChatDraft(currentUser.uid, targetChatId, '');
      sendTypingSignal('none');
      if (targetEffect) {
        setActiveEffectOverlay({ id: `send_${Date.now()}`, effect: targetEffect });
      }
      if (settings.inAppSounds && !isSilent) {
        playTelegramSound('send');
      }

      try {
        await sendChatMessage({
          chatId: targetChatId,
          chatType: targetChatType,
          sender: currentUser,
          peerUid: targetPeerUid,
          text: finalText,
          attachmentType: 'none',
          attachmentName: '',
          attachmentMime: '',
          attachmentSize: 0,
          attachmentData: '',
          attachmentCover: '',
          replyTo: targetReplyTo,
          isSilent,
          isEncryptedPayload: useE2EE,
          autoDeleteSeconds: targetAutoDelete,
          isViewOnce: false,
          topicId: targetTopicId,
          unlockPriceStars: targetPaidOpen
            ? Math.max(1, Math.min(50000, Math.floor(targetPaidStars || 1)))
            : undefined,
          lockedPreviewText: targetPaidOpen ? targetPaidPreview : undefined,
          messageEffect: targetEffect,
        });
      } catch (err: unknown) {
        setAttachError(extractReadableError(err, t.msgSendFailed));
        setText((cur) => cur || cleanText);
      }
      return;
    }

    // Attachment send preserves upload progress bar and completion toast
    setSending(true);
    try {
      const wasAudioAttachment = attachmentSnapshot.type === 'audio';
      if (attachmentSnapshot.dataUrl) {
        setSendProgressPct(5);
      }

      let finalAttachmentData = attachmentSnapshot.dataUrl;
      let finalAttachmentName = attachmentSnapshot.name;
      let finalAttachmentMime = attachmentSnapshot.mime;
      let finalAttachmentCover = attachmentSnapshot.coverData || '';

      if (useE2EE && attachmentSnapshot.dataUrl) {
        finalAttachmentData = await encryptAttachmentData(
          attachmentSnapshot.dataUrl,
          activePassphrase,
          targetChatId
        );
        // Redact metadata & cover thumbnail so unencrypted previews never leak in Firestore
        finalAttachmentName = 'encrypted_media';
        finalAttachmentMime = 'application/octet-stream';
        finalAttachmentCover = '';
      }

      await sendChatMessage({
        chatId: targetChatId,
        chatType: targetChatType,
        sender: currentUser,
        peerUid: targetPeerUid,
        text: finalText,
        attachmentType: attachmentSnapshot.type,
        attachmentName: finalAttachmentName,
        attachmentMime: finalAttachmentMime,
        attachmentSize: attachmentSnapshot.size,
        attachmentData: finalAttachmentData,
        attachmentCover: finalAttachmentCover,
        replyTo: targetReplyTo,
        isSilent,
        isEncryptedPayload: useE2EE,
        autoDeleteSeconds: targetAutoDelete,
        isViewOnce: attachmentSnapshot.type === 'image' ? isViewOnce : false,
        topicId: targetTopicId,
        unlockPriceStars: targetPaidOpen
          ? Math.max(1, Math.min(50000, Math.floor(targetPaidStars || 1)))
          : undefined,
        lockedPreviewText: targetPaidOpen ? targetPaidPreview : undefined,
        messageEffect: targetEffect,
        onUploadProgress: finalAttachmentData
          ? (pct) => setSendProgressPct(pct)
          : undefined,
      });

      if (targetEffect) {
        setActiveEffectOverlay({ id: `send_${Date.now()}`, effect: targetEffect });
      }
      sendTypingSignal('none');
      saveChatDraft(currentUser.uid, targetChatId, '');

      if (settings.inAppSounds && !isSilent) {
        playTelegramSound('send');
      }
      if (wasAudioAttachment) {
        showToast(t.uploadCompletedTitle);
      }

      setText('');
      setComposerMultiLine(false);
      setReplyTo(null);
      setPendingAttachment(null);
      setIsViewOnce(false);
      setPaidPostOpen(false);
      setPaidPreviewText('');
      setEmojiPickerOpen(false);
      setSelectedEffect(null);
    } catch (err: unknown) {
      setAttachError(extractReadableError(err, t.msgSendFailed));
    } finally {
      setSending(false);
      setSendProgressPct(null);
    }
  };

  const handleSendPoll = async (poll: NewPollPayload) => {
    if (!chatId || !canPost) return;
    await sendChatMessage({
      chatId,
      chatType: activeChatType,
      sender: currentUser,
      peerUid: resolvedDirectPeerUid,
      text: poll.question,
      attachmentType: 'poll',
      attachmentName: 'poll',
      attachmentMime: '',
      attachmentSize: 0,
      attachmentData: '',
      pollOptions: poll.options,
      pollAnonymous: poll.anonymous,
      pollMultiple: poll.multiple,
      pollCorrectIndex: poll.correctIndex,
      pollExplanation: poll.explanation,
      isEncryptedPayload: false,
      autoDeleteSeconds: chat?.autoDeleteSeconds,
      topicId: activeTopicId,
    });
    if (settings.inAppSounds) {
      playTelegramSound('send');
    }
  };

  const handleSendSticker = async (stickerEmoji: string) => {
    if (!chatId || !canPost) return;
    const targetChatId = chatId;
    const targetChatType = activeChatType;
    const targetPeerUid = resolvedDirectPeerUid;
    const targetReplyTo = replyTo;
    const targetAutoDelete = chat?.autoDeleteSeconds;
    const targetTopicId = activeTopicId;

    setEmojiPickerOpen(false);
    setAttachError('');
    setReplyTo(null);
    sendTypingSignal('none');
    if (settings.inAppSounds) {
      playTelegramSound('send');
    }

    try {
      await sendChatMessage({
        chatId: targetChatId,
        chatType: targetChatType,
        sender: currentUser,
        peerUid: targetPeerUid,
        text: stickerEmoji,
        attachmentType: 'none',
        attachmentName: '',
        attachmentMime: '',
        attachmentSize: 0,
        attachmentData: '',
        replyTo: targetReplyTo,
        isEncryptedPayload: false,
        autoDeleteSeconds: targetAutoDelete,
        topicId: targetTopicId,
      });
    } catch (err: unknown) {
      setAttachError(extractReadableError(err, t.stickerSendFailed));
    }
  };

  const handleQuickPlayGame = useCallback(
    async (emoji: DiceEmoji) => {
      if (!chatId || !canPost) return;
      if (settings.inAppSounds) playTelegramSound('send');
      try {
        await sendChanceDiceMessage({
          chatId,
          chatType: activeChatType,
          sender: currentUser,
          peerUid: resolvedDirectPeerUid,
          emoji,
          topicId: activeTopicId,
        });
      } catch (err: unknown) {
        showToast(extractReadableError(err, t.errUnexpected));
      }
    },
    [
      chatId,
      canPost,
      activeChatType,
      currentUser,
      resolvedDirectPeerUid,
      activeTopicId,
      settings.inAppSounds,
      showToast,
      t.errUnexpected,
    ]
  );

  const handleLaunchBotAction = useCallback(
    async (kind: BotCardKind) => {
      if (!chatId || !canPost) return;
      const result = runBotAction(kind, lang);
      setEmojiPickerOpen(false);
      if (settings.inAppSounds) playTelegramSound('send');
      try {
        await sendBotCardMessage({
          chatId,
          chatType: activeChatType,
          sender: currentUser,
          peerUid: resolvedDirectPeerUid,
          botKind: result.kind,
          title: result.title,
          subtitle: result.subtitle,
          bodyText: result.bodyText,
          topicId: activeTopicId,
        });
      } catch (err: unknown) {
        showToast(extractReadableError(err, t.msgSendFailed));
      }
    },
    [
      chatId,
      canPost,
      lang,
      activeChatType,
      currentUser,
      resolvedDirectPeerUid,
      activeTopicId,
      settings.inAppSounds,
      showToast,
      t.msgSendFailed,
    ]
  );

  const handleQuickRematchDuel = useCallback(
    async (emoji: DiceEmoji, stakeStars: number) => {
      if (!chatId || !canPost || launchingDuel) return;
      setLaunchingDuel(true);
      try {
        await createDiceDuel({
          chatId,
          chatType: activeChatType,
          creator: currentUser,
          isCreatorAdmin: isAdmin,
          peerUid: inboxEntry?.peerUid || peerProfile?.uid,
          emoji,
          stakeStars,
          topicId: activeTopicId,
        });
        if (settings.inAppSounds) playTelegramSound('send');
      } catch (err: unknown) {
        showToast(extractReadableError(err, t.errUnexpected));
      } finally {
        setLaunchingDuel(false);
      }
    },
    [
      chatId,
      canPost,
      launchingDuel,
      activeChatType,
      currentUser,
      isAdmin,
      inboxEntry?.peerUid,
      peerProfile?.uid,
      activeTopicId,
      settings.inAppSounds,
      showToast,
      t.errUnexpected,
    ]
  );

  const handleQueueScheduled = (sendAtMs: number, isSilent: boolean) => {
    if (!chatId || !text.trim()) return;
    onScheduleMessage({
      id: `sch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      chatId,
      chatType: activeChatType,
      peerUid: resolvedDirectPeerUid,
      text: text.trim(),
      sendAt: sendAtMs,
      isSilent,
    });
    setText('');
    setScheduleModalOpen(false);
    setSendOptionsOpen(false);
    setShowScheduledTray(true);
  };

  const jumpToMessage = useCallback((messageId: string) => {
    const el = document.getElementById(`msg_${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(messageId);
      window.setTimeout(() => setHighlightedMsgId(null), 1600);
    }
  }, []);

  // Jump to message requested by Global Search (#5)
  useEffect(() => {
    if (!pendingJumpMsgId || !chatId) return;
    let attempts = 0;
    let timerId: number | null = null;
    const tryJump = () => {
      const el = document.getElementById(`msg_${pendingJumpMsgId}`);
      if (el) {
        jumpToMessage(pendingJumpMsgId);
        onJumpHandled?.();
        return;
      }
      attempts += 1;
      if (attempts < 12) {
        timerId = window.setTimeout(tryJump, 150);
      } else {
        onJumpHandled?.();
      }
    };
    tryJump();
    return () => {
      if (timerId) window.clearTimeout(timerId);
    };
  }, [pendingJumpMsgId, chatId, messages.length, jumpToMessage, onJumpHandled]);

  // Reset mention popup on chat switch
  useEffect(() => {
    setMentionQuery(null);
    setMentionStartIdx(-1);
    setMentionActiveIdx(0);
  }, [chatId]);

  // Lazily fetch missing group/channel member profiles when @ mention popup opens (#8)
  useEffect(() => {
    if (mentionQuery === null || !chatId) return;
    if (activeChatType !== 'group' && activeChatType !== 'channel') return;
    const missingUids = chatMembers
      .map((m) => m.uid)
      .filter((uid) => uid && uid !== currentUser.uid && !peerProfiles[uid])
      .slice(0, 20);
    if (missingUids.length === 0 || !onPeersLoaded) return;
    let cancelled = false;
    Promise.all(missingUids.map((uid) => getUserProfile(uid).catch(() => null))).then(
      (res) => {
        if (cancelled) return;
        const valid = res.filter((p): p is UserProfile => Boolean(p));
        if (valid.length > 0) onPeersLoaded(valid);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [mentionQuery, chatId, activeChatType, chatMembers, currentUser.uid, peerProfiles, onPeersLoaded]);

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    if (activeChatType !== 'group' && activeChatType !== 'channel') return [];
    const q = mentionQuery.toLowerCase();
    const seen = new Set<string>();
    const list: UserProfile[] = [];
    for (const m of chatMembers) {
      if (!m.uid || m.uid === currentUser.uid || seen.has(m.uid)) continue;
      const p = peerProfiles[m.uid];
      if (!p || !p.username) continue;
      if (
        !q ||
        p.username.toLowerCase().includes(q) ||
        p.displayName.toLowerCase().includes(q)
      ) {
        seen.add(m.uid);
        list.push(p);
      }
    }
    return list.slice(0, 8);
  }, [mentionQuery, activeChatType, chatMembers, currentUser.uid, peerProfiles]);

  const insertMention = useCallback(
    (username: string) => {
      if (mentionStartIdx < 0) return;
      const el = composerInputRef.current;
      const cursorPos = el?.selectionStart ?? text.length;
      const before = text.slice(0, mentionStartIdx);
      const after = text.slice(cursorPos);
      const inserted = `@${username} `;
      const next = `${before}${inserted}${after}`;
      setText(next);
      setMentionQuery(null);
      setMentionStartIdx(-1);
      setMentionActiveIdx(0);
      if (!editingMsg && chatId) {
        saveChatDraft(currentUser.uid, chatId, next);
      }
      window.setTimeout(() => {
        if (el) {
          el.focus();
          const pos = before.length + inserted.length;
          el.setSelectionRange(pos, pos);
        }
      }, 0);
    },
    [mentionStartIdx, text, editingMsg, chatId, currentUser.uid]
  );

  const myMentionRegex = useMemo(() => {
    const uname = (currentUser.username || '').trim();
    if (!uname) return null;
    const escaped = uname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`@${escaped}(?![a-zA-Z0-9_])`, 'i');
  }, [currentUser.username]);

  const startVoiceRecording = async () => {
    if (!chatId || !canPost || sending || isRecording) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setAttachError(t.voiceMicErr);
      return;
    }

    setAttachError('');
    setAttachMenuOpen(false);
    setEmojiPickerOpen(false);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const mimeType = pickSupportedAudioMime();
      let recorder: MediaRecorder;
      try {
        recorder = mimeType
          ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 })
          : new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
      } catch {
        recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);
      }

      audioChunksRef.current = [];
      shouldSendRecordingRef.current = false;
      recordStartMsRef.current = Date.now();
      setRecordingSeconds(0);
      setIsRecording(true);
      sendTypingSignal('recording');

      // Optional real-time audio level meter
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
          }
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 32;
          source.connect(analyser);
          const dataArr = new Uint8Array(analyser.frequencyBinCount);
          levelTimerRef.current = window.setInterval(() => {
            analyser.getByteFrequencyData(dataArr);
            const avg =
              dataArr.reduce((acc, v) => acc + v, 0) / Math.max(1, dataArr.length);
            const normalized = Math.min(1, Math.max(0.15, avg / 95));
            setVoiceLevels((prev) => [...prev.slice(1), normalized]);
          }, 90);
        }
      } catch {
        // Non-fatal if AudioContext unavailable
      }

      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds(Math.floor((Date.now() - recordStartMsRef.current) / 1000));
      }, 250);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const shouldSend = shouldSendRecordingRef.current;
        const durationSec = Math.max(
          1,
          Math.round((Date.now() - recordStartMsRef.current) / 1000)
        );
        const chunks = [...audioChunksRef.current];
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        cleanupRecordingResources();
        setIsRecording(false);
        setRecordingSeconds(0);
        sendTypingSignal('none');

        if (!shouldSend || chunks.length === 0) return;

        const blob = new Blob(chunks, { type: finalMime });
        if (blob.size < 120) {
          setAttachError(t.voiceEmptyErr);
          return;
        }
        if (blob.size > maxFileBytes) {
          setAttachError(
            `${t.fileTooLargeErr} (${formatBytes(blob.size)} / ${formatBytes(maxFileBytes)})`
          );
          return;
        }

        setSending(true);
        try {
          const dataUrl = await blobToDataUrl(blob);
          await sendChatMessage({
            chatId,
            chatType: activeChatType,
            sender: currentUser,
            peerUid: resolvedDirectPeerUid,
            text: '',
            attachmentType: 'voice',
            attachmentName: `voice:${durationSec}`,
            attachmentMime: blob.type || finalMime,
            attachmentSize: blob.size,
            attachmentData: dataUrl,
            replyTo,
            isEncryptedPayload: false,
            autoDeleteSeconds: chat?.autoDeleteSeconds,
            topicId: activeTopicId,
          });
          if (settings.inAppSounds) {
            playTelegramSound('send');
          }
          setReplyTo(null);
        } catch (err: unknown) {
          setAttachError(extractReadableError(err, t.voiceSendFailed));
        } finally {
          setSending(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
    } catch {
      cleanupRecordingResources();
      setIsRecording(false);
      sendTypingSignal('none');
      setAttachError(t.voicePermErr);
    }
  };

  const stopVoiceRecording = (send: boolean) => {
    shouldSendRecordingRef.current = send;
    sendTypingSignal('none');
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      if (send && rec.state === 'recording' && typeof rec.requestData === 'function') {
        try {
          rec.requestData();
        } catch {
          // Ignore
        }
      }
      rec.stop();
    } else {
      cleanupRecordingResources();
      setIsRecording(false);
    }
  };

  const handleTriggerBurst = useCallback((id: string, emoji: string) => {
    setBurstParticle({ id: `${id}_${Date.now()}`, emoji });
    setTimeout(() => setBurstParticle(null), 900);
  }, []);

  const openMessageContextMenu = useCallback(
    (e: React.MouseEvent<HTMLElement>, msg: ChatMessage, isMine: boolean) => {
      e.preventDefault();
      e.stopPropagation();

      const vw = typeof window !== 'undefined' ? window.innerWidth : 800;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 700;
      const bubbleRect = e.currentTarget.getBoundingClientRect();
      const feedRect = feedRef.current?.getBoundingClientRect();
      const minTop = feedRect ? Math.max(60, feedRect.top + 6) : 60;
      const maxBottom = feedRect ? Math.min(vh - 12, feedRect.bottom - 6) : vh - 76;

      const menuW = Math.min(256, vw - 24);
      const estMenuH = 315;
      const hasPointer = e.clientX > 0 || e.clientY > 0;

      const rawX = hasPointer
        ? e.type === 'contextmenu'
          ? e.clientX - (isRtl ? menuW - 24 : 24)
          : e.clientX - menuW / 2
        : isMine
        ? bubbleRect.left
        : bubbleRect.right - menuW;
      const left = Math.max(12, Math.min(vw - menuW - 12, rawX));

      const anchorY = hasPointer ? e.clientY : bubbleRect.top + Math.min(36, bubbleRect.height / 2);
      const spaceAbove = anchorY - minTop;
      const spaceBelow = maxBottom - anchorY;
      const openBelow = spaceAbove < estMenuH ? spaceBelow >= spaceAbove : false;

      let nextState: {
        msgId: string;
        left: number;
        anchorY: number;
        openBelow: boolean;
        maxHeight: number;
      };

      if (openBelow) {
        const clampedTop = Math.max(minTop, Math.min(vh - 180, anchorY + 6));
        const maxHeight = Math.max(160, Math.min(380, vh - clampedTop - 12));
        nextState = {
          msgId: msg.id,
          left,
          anchorY: clampedTop,
          openBelow: true,
          maxHeight,
        };
      } else {
        const clampedAnchor = Math.min(vh - 16, Math.max(minTop + 160, anchorY));
        const bottomDist = Math.max(12, vh - clampedAnchor + 6);
        const maxHeight = Math.max(160, Math.min(380, vh - bottomDist - minTop));
        nextState = {
          msgId: msg.id,
          left,
          anchorY: bottomDist,
          openBelow: false,
          maxHeight,
        };
      }

      setContextMenu((prev) => (prev?.msgId === msg.id ? null : nextState));
    },
    [isRtl]
  );

  const headerType = chat?.type || inboxEntry?.type || 'direct';
  const headerTitle =
    peerProfile?.displayName ||
    (headerType === 'saved' ? t.drawerSaved : chat?.title || inboxEntry?.title || t.chatFallback);
  const headerAvatar =
    peerProfile?.privacyPhoto === 'nobody'
      ? ''
      : peerProfile?.avatarUrl ?? chat?.avatarUrl ?? inboxEntry?.avatarUrl;

  const maxPeerReadMs = useMemo(
    () =>
      chatMembers.reduce((max, m) => {
        if (m.uid === currentUser.uid || !m.lastReadAt) return max;
        return Math.max(max, m.lastReadAt.toMillis());
      }, 0),
    [chatMembers, currentUser.uid]
  );

  const displayedMessages = useMemo(() => {
    const topicFiltered =
      chat?.topicsEnabled && selectedTopicId !== 'all'
        ? visibleMessages.filter((m) => m.topicId === selectedTopicId)
        : visibleMessages;
    const trimmed = msgSearch.trim().toLowerCase();
    if (!trimmed) return topicFiltered;
    return topicFiltered.filter((m) => {
      const body = m.isEncryptedPayload ? decryptedMap[m.id] || '' : m.text || '';
      return (
        body.toLowerCase().includes(trimmed) ||
        (m.attachmentName || '').toLowerCase().includes(trimmed)
      );
    });
  }, [visibleMessages, chat?.topicsEnabled, selectedTopicId, msgSearch, decryptedMap]);

  const audioQueueMsgs = useMemo(
    () =>
      displayedMessages.filter(
        (m) =>
          m.attachmentType === 'audio' &&
          (Boolean(m.attachmentData) || (m.attachmentChunks ?? 0) > 0)
      ),
    [displayedMessages]
  );

  const renderedMessageRows = useMemo(() => {
    if (!chatId || displayedMessages.length === 0) return null;
    return displayedMessages.map((msg) => {
      const isMine = msg.senderId === currentUser.uid;
      const canDeleteMessage =
        isMine ||
        isAdmin ||
        headerType === 'direct' ||
        headerType === 'saved' ||
        chat?.ownerId === currentUser.uid;
      const bodyText = msg.isEncryptedPayload
        ? decryptedMap[msg.id] || '...'
        : msg.text;
      const isGiantEmoji =
        settings.largeEmojis &&
        !msg.isEncryptedPayload &&
        msg.attachmentType === 'none' &&
        isEmojiOnlyMessage(bodyText);
      const mentionsMe = Boolean(
        !isMine &&
          !isGiantEmoji &&
          !msg.isEncryptedPayload &&
          myMentionRegex &&
          bodyText &&
          myMentionRegex.test(bodyText)
      );

      // Group reactions deduplicating by userId across per-user reactionMap and legacy reactions array
      const byUid = new Map<string, string>();
      for (const r of msg.reactions || []) {
        const idx = r.lastIndexOf(':');
        if (idx === -1) continue;
        byUid.set(r.slice(idx + 1), r.slice(0, idx));
      }
      if (msg.reactionMap && typeof msg.reactionMap === 'object') {
        for (const [uid, em] of Object.entries(msg.reactionMap)) {
          if (typeof em === 'string' && em) {
            byUid.set(uid, em);
          }
        }
      }
      const reactionMap: Record<string, { count: number; mine: boolean }> = {};
      for (const [uid, em] of byUid.entries()) {
        if (!reactionMap[em]) reactionMap[em] = { count: 0, mine: false };
        reactionMap[em].count += 1;
        if (uid === currentUser.uid) reactionMap[em].mine = true;
      }

      const isSwiping = swipeState.msgId === msg.id;
      const swipeDx = isSwiping ? swipeState.dx : 0;
      const isSent = !pendingMsgIds.has(msg.id) && Boolean(msg.createdAt);
      const isSeen =
        isSent &&
        (headerType === 'saved' ||
          (msg.createdAt ? maxPeerReadMs >= msg.createdAt.toMillis() : false));

      return (
        <div
          id={`msg_${msg.id}`}
          key={msg.id}
          onTouchStart={(e) => {
            if (e.touches.length !== 1) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest('button, a, input, textarea, audio, video')) return;
            const touch = e.touches[0];
            swipeTouchRef.current = {
              msg,
              startX: touch.clientX,
              startY: touch.clientY,
              lastDx: 0,
              lock: 'none',
              hapticFired: false,
            };
          }}
          onTouchMove={(e) => {
            const st = swipeTouchRef.current;
            if (!st || st.msg.id !== msg.id || e.touches.length !== 1) return;
            const touch = e.touches[0];
            const dx = touch.clientX - st.startX;
            const dy = touch.clientY - st.startY;
            if (st.lock === 'none') {
              if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
                st.lock = 'v';
                return;
              }
              if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.25) {
                st.lock = 'h';
              } else {
                return;
              }
            }
            if (st.lock !== 'h') return;
            // Support swiping left like Telegram mobile across LTR and RTL
            const clamped = Math.max(-72, Math.min(0, dx < 0 ? dx : -Math.min(72, dx * 0.6)));
            st.lastDx = clamped;
            if (Math.abs(clamped) >= 52 && !st.hapticFired) {
              st.hapticFired = true;
              navigator.vibrate?.(12);
            }
            setSwipeState({ msgId: msg.id, dx: clamped });
          }}
          onTouchEnd={() => {
            const st = swipeTouchRef.current;
            swipeTouchRef.current = null;
            if (st && st.msg.id === msg.id && st.lock === 'h' && Math.abs(st.lastDx) >= 52) {
              setReplyTo(msg);
              setEditingMsg(null);
              setContextMenu(null);
              window.setTimeout(() => composerInputRef.current?.focus(), 60);
            }
            setSwipeState({ msgId: '', dx: 0 });
          }}
          onTouchCancel={() => {
            swipeTouchRef.current = null;
            setSwipeState({ msgId: '', dx: 0 });
          }}
          className={`relative flex flex-col ${isMine ? 'items-start' : 'items-end'} ${
            highlightedMsgId === msg.id
              ? 'ring-2 ring-[var(--tg-accent)] rounded-2xl transition-all'
              : ''
          }`}
        >
          {swipeDx < -8 && (
            <div
              style={{
                opacity: Math.min(1, Math.abs(swipeDx) / 52),
                transform: `translateY(-50%) scale(${Math.min(1.1, 0.75 + Math.abs(swipeDx) / 140)})`,
              }}
              className="pointer-events-none absolute top-1/2 right-3 z-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/35 text-white text-[11px] font-medium backdrop-blur-xs"
            >
              <Reply className="w-3.5 h-3.5" />
              <span>{t.swipeToReplyHint}</span>
            </div>
          )}
          <div
            onContextMenu={(e) => openMessageContextMenu(e, msg, isMine)}
            onClick={(e) => openMessageContextMenu(e, msg, isMine)}
            style={{
              ...(isGiantEmoji ? undefined : { borderRadius: `${settings.bubbleRadius}px` }),
              transform: swipeDx !== 0 ? `translateX(${swipeDx}px)` : undefined,
              transition: isSwiping ? 'none' : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className={`relative group max-w-[85%] sm:max-w-[72%] ${
              isGiantEmoji
                ? 'px-2 py-1'
                : `px-3.5 py-2 shadow-xs ${
                    isMine
                      ? `bg-[#EEFFDE] dark:bg-[#2B5278] text-slate-900 dark:text-white ${isRtl ? 'rounded-tr-sm' : 'rounded-tl-sm'}`
                      : `bg-white dark:bg-[#182533] text-slate-900 dark:text-white ${isRtl ? 'rounded-tl-sm' : 'rounded-tr-sm'} ${
                          mentionsMe
                            ? 'border-s-4 border-[var(--tg-accent)] bg-[var(--tg-accent-soft)]/50 dark:bg-[#1D3145]'
                            : ''
                        }`
                  }`
            }`}
          >
            {mentionsMe && (
              <span
                title={t.mentionBadgeTitle}
                aria-label={t.mentionBadgeTitle}
                className="inline-flex items-center justify-center w-4.5 h-4.5 rounded-full bg-[var(--tg-accent)] text-white absolute -top-2 -start-2 shadow-sm pointer-events-none"
              >
                <AtSign className="w-2.5 h-2.5" />
              </span>
            )}
            {canDeleteMessage && (
              <button
                type="button"
                title={t.deleteMsg}
                aria-label={t.deleteMsg}
                onClick={(e) => {
                  e.stopPropagation();
                  deleteChatMessage(
                    chatId,
                    msg.id,
                    currentUser.uid,
                    msg.attachmentChunks || 0
                  );
                  setContextMenu((prev) => (prev?.msgId === msg.id ? null : prev));
                }}
                className={`opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity absolute top-1.5 ${
                  isMine ? '-end-8' : '-start-8'
                } w-6 h-6 rounded-full bg-white/95 dark:bg-[#1F2C3A]/95 shadow-xs border border-slate-200/80 dark:border-slate-700 text-slate-400 hover:text-rose-500 flex items-center justify-center cursor-pointer`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Group/Channel sender header */}
            {!isMine && headerType !== 'direct' && headerType !== 'saved' && !isGiantEmoji && (
              <div className="flex items-center gap-1 text-xs font-semibold text-[var(--tg-accent)] mb-1 min-w-0">
                <span className="truncate leading-snug">{msg.senderName}</span>
                {(peerProfiles[msg.senderId]?.isVerified ||
                  peerProfiles[msg.senderId]?.isPremiumDemo ||
                  peerProfiles[msg.senderId]?.featuredGiftEmoji) && (
                  <span className="inline-flex items-center gap-1 shrink-0">
                    {peerProfiles[msg.senderId]?.isVerified && <VerifiedBadge size={13} />}
                    {peerProfiles[msg.senderId]?.isPremiumDemo && (
                      <PremiumBadge emoji={peerProfiles[msg.senderId]?.premiumEmoji} size={13} />
                    )}
                    {peerProfiles[msg.senderId]?.featuredGiftEmoji && (
                      <FeaturedGiftBadge
                        emoji={peerProfiles[msg.senderId]?.featuredGiftEmoji || ''}
                        title={
                          peerProfiles[msg.senderId]?.featuredGiftTitle ||
                          t.pinnedOnProfileBadge
                        }
                        size={12}
                      />
                    )}
                  </span>
                )}
              </div>
            )}

            {/* Forwarded Header */}
            {msg.forwardedFrom && !isGiantEmoji && (
              <div className="text-[11px] font-medium text-[var(--tg-accent)] mb-1 flex items-center gap-1">
                <Forward className="w-3 h-3" />
                <span>
                  {t.forwardedFrom} {msg.forwardedFrom}
                </span>
              </div>
            )}

            {/* Reply Quote */}
            {msg.replyToId && !isGiantEmoji && (
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  jumpToMessage(msg.replyToId);
                }}
                className="mb-1.5 ps-2.5 border-s-2 border-[var(--tg-accent)] bg-black/5 dark:bg-white/5 rounded-e-lg py-1 pe-2 text-xs cursor-pointer"
              >
                <div className="font-semibold text-[var(--tg-accent)] truncate">
                  {msg.replyToSender}
                </div>
                <div className="text-slate-600 dark:text-slate-300 truncate">
                  {msg.replyToText}
                </div>
              </div>
            )}

            {(msg.unlockPriceStars || 0) > 0 && !isMine && !unlockedMsgIds.has(msg.id) ? (
              <div
                onClick={(e) => e.stopPropagation()}
                className="mb-1.5 p-3.5 rounded-2xl bg-gradient-to-br from-amber-500/15 via-orange-500/10 to-violet-500/15 border border-amber-400/40 space-y-2.5 min-w-[220px]"
              >
                <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-amber-700 dark:text-amber-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    <span>{t.paidPostLockedBadge}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 text-[11px] font-mono-nums">
                    <StarEmblem size={12} />
                    {msg.unlockPriceStars}
                  </span>
                </div>
                {msg.lockedPreviewText ? (
                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                    {msg.lockedPreviewText}
                  </p>
                ) : (
                  <div className="space-y-1.5 select-none pointer-events-none blur-[4px] opacity-60">
                    <div className="h-3 w-44 rounded bg-slate-400/40" />
                    <div className="h-3 w-32 rounded bg-slate-400/40" />
                  </div>
                )}
                <button
                  type="button"
                  disabled={unlockingMsgId === msg.id}
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (!chatId || unlockingMsgId === msg.id) return;
                    setUnlockingMsgId(msg.id);
                    try {
                      await unlockPaidMessage({
                        chatId,
                        message: msg,
                        buyer: currentUser,
                        isBuyerAdmin: isAdmin,
                      });
                      setUnlockedMsgIds((prev) => {
                        const next = new Set(prev);
                        next.add(msg.id);
                        return next;
                      });
                      if (settings.inAppSounds) playTelegramSound('send');
                      showToast(`${t.paidPostUnlockedLabel} ✨`);
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : t.errUnexpected);
                    } finally {
                      setUnlockingMsgId(null);
                    }
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-105 text-white text-xs font-extrabold shadow-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {unlockingMsgId === msg.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LockOpen className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {t.paidPostUnlockBtn} ({isAdmin ? '0' : msg.unlockPriceStars} ⭐)
                  </span>
                </button>
              </div>
            ) : (
              <>
                {(msg.unlockPriceStars || 0) > 0 && (
                  <div className="mb-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                    <LockOpen className="w-3 h-3" />
                    <span>
                      {msg.unlockPriceStars} ⭐ · {msg.unlocksCount || 0} {t.paidPostUnlockCount}
                    </span>
                  </div>
                )}

                {/* Image Attachment (Standard or View-Once) */}
                {msg.attachmentType === 'image' && (msg.attachmentData || (msg.attachmentChunks ?? 0) > 0) && (
                  msg.isViewOnce ? (
                    isMine ? (
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          let src = msg.attachmentData;
                          if (!src && (msg.attachmentChunks ?? 0) > 0) {
                            setDownloadingMsgId(msg.id);
                            try {
                              src = await downloadMessageAttachment(chatId, msg);
                            } finally {
                              setDownloadingMsgId(null);
                            }
                          }
                          if (src && isEncryptedMediaPayload(src)) {
                            const key = getInMemoryChatKey(chatId);
                            if (!key) {
                              setE2eeModalOpen(true);
                              return;
                            }
                            const dec = await decryptAttachmentData(src, key, chatId);
                            if (!dec.ok) {
                              showToast(t.decryptWrongKey || 'Invalid E2EE key');
                              return;
                            }
                            src = dec.value;
                          }
                          if (src) setViewOnceModal({ msg, dataUrl: src });
                        }}
                        className="relative mb-1.5 overflow-hidden rounded-xl cursor-pointer group/vo block"
                      >
                        {msg.attachmentData && !isEncryptedMediaPayload(msg.attachmentData) && (
                          <img
                            src={msg.attachmentData}
                            alt={t.viewOnceLabel}
                            loading="lazy"
                            className="max-h-60 w-auto rounded-xl object-cover brightness-90 group-hover/vo:brightness-75 transition"
                          />
                        )}
                        <span className="absolute top-2 end-2 px-2 py-0.5 rounded-full bg-black/60 text-white text-[10px] font-semibold flex items-center gap-1 backdrop-blur-xs">
                          <Flame className="w-3 h-3 text-amber-400" />
                          <span>{t.viewOnceLabel}</span>
                        </span>
                      </button>
                    ) : consumedViewOnceIds.has(msg.id) ? (
                      <div className="mb-1.5 px-3 py-2.5 rounded-xl bg-black/5 dark:bg-white/8 flex items-center gap-2 text-xs text-slate-500 dark:text-[#7F91A4]">
                        <Flame className="w-4 h-4 opacity-60 shrink-0" />
                        <span>{t.viewOnceOpened}</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (downloadingMsgId === msg.id) return;
                          let src = msg.attachmentData;
                          if (!src && (msg.attachmentChunks ?? 0) > 0) {
                            setDownloadingMsgId(msg.id);
                            try {
                              src = await downloadMessageAttachment(chatId, msg);
                            } finally {
                              setDownloadingMsgId(null);
                            }
                          }
                          if (!src) return;
                          if (isEncryptedMediaPayload(src)) {
                            const key = getInMemoryChatKey(chatId);
                            if (!key) {
                              setE2eeModalOpen(true);
                              return;
                            }
                            const dec = await decryptAttachmentData(src, key, chatId);
                            if (!dec.ok) {
                              showToast(t.decryptWrongKey || 'Invalid E2EE key');
                              return;
                            }
                            src = dec.value;
                          }
                          setConsumedViewOnceIds((prev) => {
                            const next = new Set(prev);
                            next.add(msg.id);
                            return next;
                          });
                          void consumeViewOncePhoto(chatId, msg.id, currentUser.uid);
                          setViewOnceModal({ msg, dataUrl: src });
                        }}
                        className="mb-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--tg-accent-soft)] hover:brightness-95 border border-[var(--tg-accent)]/25 flex items-center gap-2.5 text-xs font-semibold text-[var(--tg-accent)] cursor-pointer transition"
                      >
                        {downloadingMsgId === msg.id ? (
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-[var(--tg-accent)] text-white flex items-center justify-center shrink-0">
                            <Flame className="w-4 h-4" />
                          </div>
                        )}
                        <div className="text-start">
                          <div>{t.viewOnceLabel}</div>
                          <div className="text-[10px] font-normal opacity-80">
                            {t.tapToViewOncePhoto}
                          </div>
                        </div>
                      </button>
                    )
                  ) : msg.attachmentData ? (
                    isEncryptedMediaPayload(msg.attachmentData) ? (
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const key = getInMemoryChatKey(chatId);
                          if (!key) {
                            setE2eeModalOpen(true);
                            return;
                          }
                          const dec = await decryptAttachmentData(msg.attachmentData, key, chatId);
                          if (dec.ok) {
                            setLightboxImage(dec.value);
                          } else {
                            showToast(t.decryptWrongKey || 'Invalid E2EE key');
                          }
                        }}
                        className="mb-1.5 px-3.5 py-2.5 rounded-xl bg-black/5 dark:bg-white/8 hover:bg-black/10 flex items-center gap-2 text-xs font-medium cursor-pointer"
                      >
                        <Lock className="w-4 h-4 text-[var(--tg-accent)] shrink-0" />
                        <span>{t.encryptedMediaLabel || '🔒 Encrypted media (tap to decrypt)'}</span>
                      </button>
                    ) : (
                      <div className="mb-1.5 overflow-hidden rounded-xl">
                        <img
                          src={msg.attachmentData}
                          alt={msg.attachmentName}
                          loading="lazy"
                          decoding="async"
                          onClick={(e) => {
                            e.stopPropagation();
                            setLightboxImage(msg.attachmentData);
                          }}
                          className="max-h-72 w-auto rounded-xl object-cover cursor-zoom-in hover:brightness-95 transition"
                        />
                      </div>
                    )
                  ) : null
                )}

                {/* Legacy Video Note Fallback */}
                {msg.attachmentType === 'video_note' && (
                  <div className="mb-1 flex items-center gap-1.5 text-xs opacity-80">
                    <Video className="w-4 h-4 shrink-0" />
                    <span>{t.videoNoteLabel}</span>
                  </div>
                )}

                {/* Voice Message Player */}
                {msg.attachmentType === 'voice' && (msg.attachmentData || (msg.attachmentChunks ?? 0) > 0) && (
                  <VoiceMessagePlayer
                    chatId={chatId}
                    chatTitle={headerTitle}
                    msg={msg}
                    isMine={isMine}
                    onNotify={showToast}
                  />
                )}

                {/* Music Track Player */}
                {msg.attachmentType === 'audio' && (msg.attachmentData || (msg.attachmentChunks ?? 0) > 0) && (
                  <MusicMessagePlayer
                    chatId={chatId}
                    chatTitle={headerTitle}
                    currentUid={currentUser.uid}
                    msg={msg}
                    isMine={isMine}
                    queueMsgs={audioQueueMsgs}
                    onNotify={showToast}
                    onProfileUpdated={onProfileUpdated}
                  />
                )}

                {/* Poll / Quiz Card */}
                {msg.attachmentType === 'poll' && (
                  <Suspense fallback={null}>
                    <PollCard chatId={chatId} msg={msg} currentUser={currentUser} />
                  </Suspense>
                )}

                {/* Chance Dice & 2-Player Duel Card */}
                {(msg.attachmentType === 'dice' || msg.attachmentType === 'dice_duel') && (
                  <div onClick={(e) => e.stopPropagation()} className="mb-1">
                    <Suspense fallback={null}>
                      <DiceGameCard
                        message={msg}
                        currentUser={currentUser}
                        isAdmin={isAdmin}
                        isMine={isMine}
                        soundEnabled={settings.inAppSounds}
                        onNotify={showToast}
                        onRollAgain={handleQuickPlayGame}
                        onRematchDuel={handleQuickRematchDuel}
                      />
                    </Suspense>
                  </div>
                )}

                {/* Channel / Group Giveaway Card */}
                {msg.attachmentType === 'giveaway' && (
                  <div onClick={(e) => e.stopPropagation()} className="mb-1">
                    <Suspense fallback={null}>
                      <GiveawayCard
                        message={msg}
                        currentUser={currentUser}
                        isAdmin={isAdmin}
                        isMine={isMine}
                        onNotify={showToast}
                        onWonStars={(amount, gwName) =>
                          onUnboxGift?.({
                            title: gwName || t.giveawayTitle,
                            subtitle: t.giveawayWinnerBadge,
                            emoji: '⭐',
                            rarity: 'legendary',
                            backdrop: 'amber_sun',
                            priceStars: amount,
                          })
                        }
                      />
                    </Suspense>
                  </div>
                )}

                {/* Telegram Stars & NFT Gift Bubble Card */}
                {msg.attachmentType === 'gift' &&
                  (() => {
                    const meta = decodeGiftAttachmentMeta(
                      msg.attachmentName,
                      msg.attachmentMime
                    );
                    if (!meta) return null;
                    const isStarsGift = meta.catalogId === 'stars';
                    const catItem = getCatalogItemById(meta.catalogId);
                    const effectiveRarity = catItem?.rarity ?? meta.rarity;
                    const effectiveBackdrop = catItem?.backdrop ?? meta.backdrop;
                    const giftTitle = isStarsGift
                      ? meta.kind === 'admin_grant'
                        ? t.adminStarsGrantCardTitle
                        : t.starsGiftCardTitle
                      : catItem
                      ? getLocalizedCatalogTitle(catItem, lang)
                      : meta.catalogId;
                    const rStyle = getRarityBadgeStyle(effectiveRarity);

                    return (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.9, y: 8 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        whileHover={{ scale: 1.03, y: -3 }}
                        whileTap={{ scale: 0.97 }}
                        transition={{ type: 'spring', stiffness: 380, damping: 22 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onUnboxGift) {
                            onUnboxGift({
                              title: giftTitle,
                              subtitle: isStarsGift ? t.starsGiftCardTitle : t.giftCardBadge,
                              emoji: isStarsGift ? '⭐' : meta.emoji,
                              rarity: isStarsGift ? 'legendary' : effectiveRarity,
                              backdrop: effectiveBackdrop,
                              serialNumber: meta.serialNumber,
                              priceStars: meta.priceStars,
                              senderName: msg.senderName,
                              note: bodyText || undefined,
                            });
                          } else {
                            onOpenStarsStore({
                              recipient: peerProfile,
                              chatId,
                              chatType: headerType,
                              tab: isStarsGift ? 'sendStars' : 'market',
                            });
                          }
                        }}
                        className={`group relative overflow-hidden mb-1.5 p-3.5 rounded-2xl bg-gradient-to-br ${
                          effectiveRarity === 'mythic' && !isStarsGift
                            ? 'from-cyan-500/20 via-emerald-500/12 to-violet-500/20 border-cyan-400/50'
                            : 'from-amber-500/18 via-orange-500/12 to-violet-500/18 border-amber-400/45'
                        } border flex flex-col items-center text-center gap-2 min-w-[205px] max-w-[260px] cursor-pointer shadow-sm hover:shadow-md transition-shadow`}
                      >
                        <div
                          aria-hidden="true"
                          className="cg-foil-sweep pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/25 to-transparent"
                        />
                        <span
                          aria-hidden="true"
                          className="cg-twinkle-1 pointer-events-none absolute top-2 start-3 text-[10px] text-amber-300"
                        >
                          ✦
                        </span>
                        <span
                          aria-hidden="true"
                          className="cg-twinkle-2 pointer-events-none absolute top-3 end-3 text-[9px] text-amber-200"
                        >
                          ✦
                        </span>

                        <div className="relative z-10 text-[10px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-300">
                          {t.giftCardBadge}
                        </div>
                        {isStarsGift ? (
                          <div className="relative z-10 w-18 h-18 rounded-2xl bg-gradient-to-br from-amber-400 via-orange-500 to-amber-600 shadow-lg flex items-center justify-center ring-2 ring-amber-300/70 overflow-hidden">
                            <span
                              aria-hidden="true"
                              className="cg-conic-spin-fast pointer-events-none absolute -inset-5 bg-[conic-gradient(from_0deg,transparent_0deg,rgba(255,255,255,0.34)_55deg,transparent_120deg,rgba(255,230,140,0.28)_200deg,transparent_280deg)]"
                            />
                            <StarEmblem size={44} className="relative z-10" />
                          </div>
                        ) : (
                          <div className="relative z-10">
                            <NftArtwork
                              emoji={meta.emoji}
                              backdrop={effectiveBackdrop}
                              rarity={effectiveRarity}
                              serialNumber={meta.serialNumber}
                              size="md"
                            />
                          </div>
                        )}
                        <div className="relative z-10 space-y-1">
                          <div className="text-sm font-bold text-slate-900 dark:text-white">
                            {giftTitle}
                          </div>
                          <div className="flex items-center justify-center gap-1.5 flex-wrap">
                            {isStarsGift ? (
                              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-mono-nums font-bold inline-flex items-center gap-1">
                                <StarEmblem size={12} />
                                <span>+{meta.priceStars}</span>
                              </span>
                            ) : (
                              <>
                                {meta.serialNumber > 0 && (
                                  <span
                                    dir="ltr"
                                    className="px-2 py-0.5 rounded-full bg-black/8 dark:bg-white/10 text-[10px] font-mono-nums font-bold text-slate-700 dark:text-slate-200"
                                  >
                                    #{meta.serialNumber}
                                  </span>
                                )}
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${rStyle.bg} ${rStyle.text} ${rStyle.border}`}
                                >
                                  {meta.priceStars} ★
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        {bodyText && (
                          <p className="relative z-10 text-xs text-slate-700 dark:text-slate-200 bg-white/60 dark:bg-black/20 px-2.5 py-1.5 rounded-xl w-full break-words">
                            {bodyText}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            onOpenStarsStore({
                              recipient: peerProfile,
                              chatId,
                              chatType: headerType,
                              tab: isStarsGift ? 'sendStars' : 'market',
                            });
                          }}
                          className="relative z-10 text-[10px] font-semibold text-[var(--tg-accent)] hover:underline cursor-pointer"
                        >
                          {t.openStarsStoreBtn}
                        </button>
                      </motion.div>
                    );
                  })()}

                {/* File Attachment */}
                {msg.attachmentType === 'file' && (msg.attachmentData || (msg.attachmentChunks ?? 0) > 0) && (
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      if (!chatId || downloadingMsgId === msg.id) return;
                      setDownloadingMsgId(msg.id);
                      try {
                        let dataUrl = await downloadMessageAttachment(chatId, msg);
                        if (dataUrl && isEncryptedMediaPayload(dataUrl)) {
                          const key = getInMemoryChatKey(chatId);
                          if (!key) {
                            setE2eeModalOpen(true);
                            return;
                          }
                          const dec = await decryptAttachmentData(dataUrl, key, chatId);
                          if (!dec.ok) {
                            showToast(t.decryptWrongKey || 'Invalid E2EE key');
                            return;
                          }
                          dataUrl = dec.value;
                        }
                        if (dataUrl) {
                          const link = document.createElement('a');
                          link.href = dataUrl;
                          link.download = msg.attachmentName || 'file';
                          document.body.appendChild(link);
                          link.click();
                          document.body.removeChild(link);
                        }
                      } finally {
                        setDownloadingMsgId(null);
                      }
                    }}
                    className="w-full text-start mb-1.5 flex items-center gap-3 p-2.5 rounded-xl bg-black/5 dark:bg-white/8 hover:bg-black/10 transition-colors cursor-pointer"
                  >
                    <div className="w-10 h-10 rounded-full bg-[var(--tg-accent)] text-white flex items-center justify-center shrink-0">
                      <FileIcon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate">
                        {msg.attachmentName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] font-mono-nums">
                        {formatBytes(msg.attachmentSize)}
                      </div>
                    </div>
                    {downloadingMsgId === msg.id ? (
                      <Loader2 className="w-4 h-4 text-[var(--tg-accent)] animate-spin shrink-0" />
                    ) : (
                      <Download className="w-4 h-4 text-[var(--tg-accent)] shrink-0" />
                    )}
                  </button>
                )}

                {/* Channel / Group Boost Card */}
                {msg.attachmentType === 'boost' && (() => {
                  const boostStars = msg.attachmentSize || Number(msg.text) || 10;
                  const totalAfter = Number(msg.attachmentMime) || chat?.boostStarsTotal || boostStars;
                  const boostLv = getChannelBoostLevel(totalAfter).level;
                  return (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.94, y: 6 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setChatInfoOpen(true);
                      }}
                      className="mb-1.5 p-3 rounded-2xl bg-gradient-to-br from-amber-500/18 via-orange-500/12 to-yellow-500/15 border border-amber-400/45 flex items-center gap-3 min-w-[215px] max-w-[285px] cursor-pointer hover:brightness-105 transition-all"
                    >
                      <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-md flex items-center justify-center shrink-0">
                        <Zap className="w-5 h-5 fill-current" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-extrabold text-amber-700 dark:text-amber-300 leading-snug">
                          {msg.senderName} {t.boostFeedHeadline}
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[11px] font-mono-nums font-bold text-slate-700 dark:text-slate-200">
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300">
                            <StarEmblem size={12} />
                            +{boostStars}
                          </span>
                          <span className="opacity-60">•</span>
                          <span>
                            {t.boostLevelLabel} {boostLv}
                          </span>
                        </div>
                      </div>
                    </motion.div>
                  );
                })()}

                {/* Telegram-Style Shared Contact Card */}
                {msg.attachmentType === 'contact' && (() => {
                  const contactUid = msg.attachmentName;
                  const cachedPeer = peerProfiles[contactUid];
                  const contactName =
                    msg.text || cachedPeer?.displayName || t.contactCardLabel;
                  const contactUsername = msg.attachmentMime || cachedPeer?.username || '';
                  const contactAvatar =
                    msg.attachmentData || cachedPeer?.avatarUrl || '';
                  const isBusy = openingContactMsgId === msg.id;

                  return (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="mb-1.5 p-3 rounded-2xl bg-black/5 dark:bg-white/8 border border-black/8 dark:border-white/10 min-w-[215px] max-w-[285px] space-y-2.5"
                    >
                      <div className="flex items-center gap-2.5">
                        <Avatar
                          src={contactAvatar}
                          name={contactName}
                          seed={contactUid || msg.id}
                          size="md"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--tg-accent)]">
                            {t.contactCardLabel}
                          </div>
                          <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {contactName}
                          </div>
                          {contactUsername && (
                            <div
                              dir="ltr"
                              className="text-[11px] text-slate-500 dark:text-[#7F91A4] truncate"
                            >
                              @{contactUsername}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 pt-1 border-t border-black/8 dark:border-white/10">
                        {contactUid && contactUid !== currentUser.uid && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setOpeningContactMsgId(msg.id);
                              try {
                                const fallbackUser: UserProfile = {
                                  uid: contactUid,
                                  displayName: contactName,
                                  username: contactUsername,
                                  bio: '',
                                  birthday: '',
                                  avatarUrl: contactAvatar,
                                  isVerified: false,
                                  isPremiumDemo: false,
                                  premiumEmoji: '',
                                  accentColor: 'blue',
                                  isBanned: false,
                                  isPublicDirectory: false,
                                  lastSeen: null,
                                  createdAt: null,
                                  updatedAt: null,
                                };
                                const targetUser =
                                  cachedPeer ||
                                  (await getUserProfile(contactUid)) ||
                                  fallbackUser;
                                const directCid = await startDirectChat(
                                  currentUser,
                                  targetUser
                                );
                                onSelectChat?.(directCid);
                              } catch (err) {
                                showToast(
                                  err instanceof Error ? err.message : t.errUnexpected
                                );
                              } finally {
                                setOpeningContactMsgId(null);
                              }
                            }}
                            className="flex-1 min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[var(--tg-accent)] text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:brightness-105 cursor-pointer disabled:opacity-60"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <MessageCircle className="w-3.5 h-3.5" />
                            )}
                            <span>{t.contactSendMessageBtn}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setOpeningContactMsgId(msg.id);
                            try {
                              const fallbackUser: UserProfile = {
                                uid: contactUid,
                                displayName: contactName,
                                username: contactUsername,
                                bio: '',
                                birthday: '',
                                avatarUrl: contactAvatar,
                                isVerified: false,
                                isPremiumDemo: false,
                                premiumEmoji: '',
                                accentColor: 'blue',
                                isBanned: false,
                                isPublicDirectory: false,
                                lastSeen: null,
                                createdAt: null,
                                updatedAt: null,
                              };
                              const targetUser =
                                (contactUid === currentUser.uid
                                  ? currentUser
                                  : cachedPeer ||
                                    (contactUid ? await getUserProfile(contactUid) : null)) ||
                                fallbackUser;
                              onInspectProfile(targetUser);
                            } finally {
                              setOpeningContactMsgId(null);
                            }
                          }}
                          className="flex-1 min-h-[36px] px-2.5 py-1.5 rounded-xl bg-black/8 dark:bg-white/10 hover:bg-black/14 dark:hover:bg-white/15 text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <span>{t.contactViewProfileBtn}</span>
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Interactive Bot Mini-App Card */}
                {msg.attachmentType === 'bot' && (() => {
                  const botKind = (msg.attachmentName || '').replace(/^bot:/, '') as BotCardKind | 'welcome';
                  const lines = (bodyText || '').split('\n');
                  const cardTitle = lines[0] || msg.attachmentMime || 'Bot';
                  const cardBody = lines.slice(1).join('\n').trim();
                  const isFal = botKind === 'fal';
                  const isWelcome = botKind === 'welcome';
                  return (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className={`my-0.5 p-3 rounded-2xl border space-y-2 ${
                        isFal
                          ? 'bg-gradient-to-br from-emerald-500/12 via-teal-500/8 to-amber-500/12 border-emerald-500/30'
                          : isWelcome
                          ? 'bg-gradient-to-br from-sky-500/12 to-indigo-500/10 border-sky-500/30'
                          : 'bg-slate-900/5 dark:bg-white/5 border-slate-300/60 dark:border-slate-700/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-[var(--tg-accent)] text-white flex items-center justify-center shrink-0">
                            <Bot className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {cardTitle}
                            </div>
                            {msg.attachmentMime && (
                              <div className="text-[10px] text-slate-500 dark:text-[#7F91A4] truncate">
                                {msg.attachmentMime}
                              </div>
                            )}
                          </div>
                        </div>
                        {isFal && canPost && (
                          <button
                            type="button"
                            onClick={() => void handleLaunchBotAction('fal')}
                            className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold shrink-0 cursor-pointer"
                          >
                            {t.botGetAnotherFal}
                          </button>
                        )}
                      </div>
                      {cardBody && (
                        <div className="text-xs leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words">
                          {cardBody}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Message Body or Telegram Animated Sticker / Giant Emoji */}
                {msg.attachmentType === 'poll' ||
                msg.attachmentType === 'gift' ||
                msg.attachmentType === 'dice' ||
                msg.attachmentType === 'dice_duel' ||
                msg.attachmentType === 'giveaway' ||
                msg.attachmentType === 'boost' ||
                msg.attachmentType === 'bot' ||
                msg.attachmentType === 'contact' ? null : isGiantEmoji ? (
                  (() => {
                    const emojiList = splitGraphemes(bodyText);
                    const stickerSize =
                      emojiList.length === 1
                        ? 'sticker'
                        : emojiList.length === 2
                        ? 'double'
                        : 'triple';
                    return (
                      <div className="relative flex items-center gap-2 py-1">
                        {emojiList.map((em, idx) => (
                          <TelegramAnimatedEmoji
                            key={`${msg.id}_${idx}`}
                            emoji={em}
                            size={stickerSize}
                            delayIndex={idx}
                            onTap={(tapped) => handleTriggerBurst(msg.id, tapped)}
                          />
                        ))}
                        {burstParticle?.id.startsWith(msg.id) && (
                          <BurstParticles emoji={burstParticle.emoji} />
                        )}
                      </div>
                    );
                  })()
                ) : (
                  bodyText && (
                    <>
                      <TelegramRichText
                        text={bodyText}
                        fontSize={settings.textSize}
                      />
                      {!msg.isEncryptedPayload && <LinkPreviewCard text={bodyText} />}
                    </>
                  )
                )}

                {/* Inline Message Translation Output */}
                {translationsMap[msg.id] && (() => {
                  const tr = translationsMap[msg.id];
                  return (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="mt-2 pt-2 border-t border-black/10 dark:border-white/12 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 text-[10px] font-bold text-[var(--tg-accent)]">
                          <Languages className="w-3 h-3 shrink-0" />
                          <span>{t.translatedFromLabel}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          {(['fa', 'en', 'ar'] as const).map((code) => (
                            <button
                              key={code}
                              type="button"
                              disabled={tr.loading}
                              onClick={() =>
                                triggerMessageTranslation(msg.id, bodyText, code)
                              }
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase cursor-pointer transition-colors ${
                                tr.targetLang === code
                                  ? 'bg-[var(--tg-accent)] text-white'
                                  : 'bg-black/8 dark:bg-white/10 text-slate-600 dark:text-slate-300 hover:bg-black/15'
                              }`}
                            >
                              {code}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              setTranslationsMap((prev) => {
                                const next = { ...prev };
                                delete next[msg.id];
                                return next;
                              })
                            }
                            className="w-5 h-5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-slate-400 flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      {tr.loading ? (
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-300">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--tg-accent)]" />
                          <span>{t.translatingLabel}</span>
                        </div>
                      ) : tr.error ? (
                        <div className="text-xs text-rose-500">{tr.error}</div>
                      ) : (
                        <div
                          dir={tr.targetLang === 'en' ? 'ltr' : 'rtl'}
                          className="text-xs leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words"
                        >
                          {tr.text}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </>
            )}

            {/* Reactions & Golden Star Reactions Row */}
            {(Object.keys(reactionMap).length > 0 || (msg.starReactionsTotal || 0) > 0) && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {(msg.starReactionsTotal || 0) > 0 && (
                  <motion.button
                    whileTap={{ scale: 1.2 }}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isMine && !isAdmin) {
                        showToast(t.starReactionSelfHint);
                        return;
                      }
                      setStarReactTargetMsg(msg);
                    }}
                    className="px-2 py-0.5 rounded-full text-xs flex items-center gap-1 cursor-pointer bg-gradient-to-r from-amber-400/25 to-orange-400/25 border border-amber-400/50 text-amber-700 dark:text-amber-200 font-bold"
                  >
                    <StarEmblem size={12} />
                    <span className="font-mono-nums text-[11px]">
                      {msg.starReactionsTotal}
                    </span>
                  </motion.button>
                )}
                {Object.entries(reactionMap).map(([em, info]) => (
                  <motion.button
                    key={em}
                    whileTap={{ scale: 1.25 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTriggerBurst(msg.id, em);
                      toggleMessageReaction(chatId, msg, em, currentUser.uid);
                    }}
                    className={`px-2 py-0.5 rounded-full text-xs flex items-center gap-1 cursor-pointer transition-colors ${
                      info.mine
                        ? 'bg-[var(--tg-accent)] text-white'
                        : 'bg-black/8 dark:bg-white/10 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span>{em}</span>
                    <span className="font-mono-nums text-[11px]">{info.count}</span>
                  </motion.button>
                ))}
              </div>
            )}

            {/* Timestamp, Channel Views, Silent Icon & Read Ticks */}
            <div
              className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] font-mono-nums ${
                isGiantEmoji
                  ? 'px-2 py-0.5 rounded-full bg-black/30 text-white w-fit'
                  : isMine
                  ? 'text-[var(--tg-time-out)]'
                  : 'text-slate-400 dark:text-[#7F91A4]'
              }`}
            >
              {headerType === 'channel' && (
                <span className="inline-flex items-center gap-0.5">
                  <Eye className="w-3 h-3" />
                  <span>{msg.viewsCount ?? 1}</span>
                </span>
              )}
              {msg.messageEffect && (
                <button
                  type="button"
                  title={t.effectReplayHint}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveEffectOverlay({
                      id: `replay_${msg.id}_${Date.now()}`,
                      effect: msg.messageEffect!,
                    });
                  }}
                  className="px-1.5 py-0.5 rounded-full bg-black/8 dark:bg-white/10 hover:bg-black/15 text-[11px] leading-none cursor-pointer"
                >
                  {getEffectEmoji(msg.messageEffect)}
                </button>
              )}
              {msg.isSilent && (
                <span title={t.sendSilent}>
                  <VolumeX className="w-3 h-3 opacity-80" />
                </span>
              )}
              {msg.isEdited && <span>{t.edited}</span>}
              <span>
                {msg.createdAt
                  ? msg.createdAt.toDate().toLocaleTimeString(locale, {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '...'}
              </span>
              {isMine &&
                (isSent ? (
                  <span
                    title={isSeen ? t.seenLabel : t.sentLabel}
                    className={`inline-flex ${
                      isSeen
                        ? 'text-[#3390EC] dark:text-sky-300'
                        : 'opacity-75'
                    }`}
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                  </span>
                ) : (
                  <Check className="w-3.5 h-3.5 opacity-75" />
                ))}
            </div>

            {/* Channel Post Comments Bar */}
            {headerType === 'channel' && !isGiantEmoji && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCommentsTargetMsg(msg);
                }}
                className="mt-2 pt-1.5 w-full border-t border-black/8 dark:border-white/10 flex items-center justify-between gap-2 text-xs font-medium text-[var(--tg-accent)] hover:opacity-80 cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>
                    {(msg.commentsCount || 0) > 0
                      ? `${msg.commentsCount} ${t.commentsLabel}`
                      : t.leaveComment}
                  </span>
                </span>
                {isRtl ? (
                  <ChevronLeft className="w-3.5 h-3.5 opacity-75" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 opacity-75" />
                )}
              </button>
            )}
          </div>
        </div>
      );
    });
  }, [
    chatId,
    displayedMessages,
    currentUser,
    isAdmin,
    headerType,
    headerTitle,
    chat?.ownerId,
    chat?.boostStarsTotal,
    decryptedMap,
    settings.largeEmojis,
    settings.bubbleRadius,
    settings.textSize,
    settings.inAppSounds,
    swipeState,
    pendingMsgIds,
    maxPeerReadMs,
    highlightedMsgId,
    isRtl,
    t,
    lang,
    locale,
    peerProfiles,
    peerProfile,
    unlockedMsgIds,
    unlockingMsgId,
    consumedViewOnceIds,
    downloadingMsgId,
    openingContactMsgId,
    audioQueueMsgs,
    burstParticle,
    translationsMap,
    openMessageContextMenu,
    jumpToMessage,
    handleTriggerBurst,
    triggerMessageTranslation,
    showToast,
    handleQuickPlayGame,
    handleQuickRematchDuel,
    onProfileUpdated,
    onUnboxGift,
    myMentionRegex,
    onOpenStarsStore,
    onSelectChat,
    onInspectProfile,
  ]);

  if (!chatId) {
    return (
      <main className={`hidden md:flex flex-1 flex-col items-center justify-center ${wallpaperClass} p-8 text-center`}>
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          className="px-6 py-3 rounded-full bg-black/25 dark:bg-black/40 backdrop-blur-md text-white text-sm font-medium"
        >
          {t.selectChatPrompt}
        </motion.div>
      </main>
    );
  }

  const latestAnn = announcements[0];

  const activeTypingMembers = chatMembers.filter(
    (m) =>
      m.uid !== currentUser.uid &&
      m.typingMode &&
      m.typingMode !== 'none' &&
      m.typingAt &&
      typeof m.typingAt.toMillis === 'function' &&
      typingNowMs - m.typingAt.toMillis() < 7500
  );
  const firstTypingMember = activeTypingMembers[0];
  const isPeerRecording = activeTypingMembers.some((m) => m.typingMode === 'recording');
  const typingStatusLabel = firstTypingMember
    ? headerType === 'group' && peerProfiles[firstTypingMember.uid]?.displayName
      ? `${peerProfiles[firstTypingMember.uid].displayName}: ${
          isPeerRecording ? t.recordingVoiceIndicator : t.typingIndicator
        }`
      : isPeerRecording
      ? t.recordingVoiceIndicator
      : t.typingIndicator
    : '';

  const autoDeleteSeconds = chat?.autoDeleteSeconds || 0;
  const autoDeleteBadge =
    autoDeleteSeconds === 86400
      ? t.autoDeleteBadge24h
      : autoDeleteSeconds === 604800
      ? t.autoDeleteBadge7d
      : autoDeleteSeconds === 2592000
      ? t.autoDeleteBadge30d
      : '';
  const canManageAutoDelete =
    headerType === 'direct' ||
    headerType === 'saved' ||
    chat?.ownerId === currentUser.uid ||
    isAdmin;

  const activeContextMsg = contextMenu
    ? displayedMessages.find((m) => m.id === contextMenu.msgId) || null
    : null;

  return (
    <main className={`flex-1 flex flex-col h-full min-h-0 min-w-0 overflow-hidden ${wallpaperClass} relative`}>
      <MessageEffectsOverlay
        active={activeEffectOverlay}
        onComplete={() => setActiveEffectOverlay(null)}
      />
      {/* Sticky Telegram Chat Header */}
      <header className="h-14 px-3 sm:px-4 bg-white dark:bg-[#17212B] border-b border-slate-200 dark:border-[#101921] flex items-center justify-between gap-2 sm:gap-3 shrink-0 z-20">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            onClick={onBackMobile}
            aria-label={t.back}
            className="md:hidden w-10 h-10 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-slate-600 dark:text-slate-200 cursor-pointer shrink-0"
          >
            {isRtl ? <ArrowRight className="w-5 h-5" /> : <ArrowLeft className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              if (peerProfile) {
                onInspectProfile(peerProfile);
              } else if (headerType === 'group' || headerType === 'channel') {
                setChatInfoOpen(true);
              }
            }}
            className={`flex items-center gap-2.5 sm:gap-3 min-w-0 min-h-[44px] py-1 px-1.5 -ms-1.5 rounded-xl text-start transition-colors ${
              peerProfile || headerType === 'group' || headerType === 'channel'
                ? 'cursor-pointer hover:bg-slate-100/70 dark:hover:bg-white/5 active:bg-slate-100 dark:active:bg-white/10'
                : 'cursor-default'
            }`}
          >
            <Avatar
              src={headerAvatar}
              name={headerTitle}
              seed={chatId}
              size="sm"
              chatType={headerType}
              isPremium={peerProfile?.isPremiumDemo}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate leading-snug">
                  {headerTitle}
                </h2>
                {(peerProfile?.isVerified ||
                  chat?.isVerified ||
                  peerProfile?.isPremiumDemo ||
                  peerProfile?.featuredGiftEmoji ||
                  chat?.isEncrypted) && (
                  <span className="inline-flex items-center gap-1 shrink-0">
                    {(peerProfile?.isVerified || chat?.isVerified) && <VerifiedBadge size={15} />}
                    {peerProfile?.isPremiumDemo && (
                      <PremiumBadge emoji={peerProfile.premiumEmoji} size={14} />
                    )}
                    {peerProfile?.featuredGiftEmoji && (
                      <FeaturedGiftBadge
                        emoji={peerProfile.featuredGiftEmoji}
                        title={peerProfile.featuredGiftTitle || t.pinnedOnProfileBadge}
                        size={15}
                      />
                    )}
                    {chat?.isEncrypted && (
                      <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    )}
                  </span>
                )}
                {autoDeleteBadge && (
                  <span
                    title={t.autoDeleteTitle}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-400 text-[10px] font-semibold shrink-0"
                  >
                    <Timer className="w-2.5 h-2.5" />
                    <span>{autoDeleteBadge}</span>
                  </span>
                )}
                {inboxEntry?.isMuted && (
                  <BellOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
              </div>
              {typingStatusLabel ? (
                <p className="text-[11px] font-medium text-[var(--tg-accent)] truncate flex items-center gap-1">
                  {isPeerRecording ? (
                    <Mic className="w-3 h-3 animate-pulse shrink-0" />
                  ) : (
                    <span className="inline-flex gap-0.5 items-center shrink-0">
                      <span className="w-1 h-1 rounded-full bg-[var(--tg-accent)] animate-bounce" />
                      <span className="w-1 h-1 rounded-full bg-[var(--tg-accent)] animate-bounce [animation-delay:120ms]" />
                      <span className="w-1 h-1 rounded-full bg-[var(--tg-accent)] animate-bounce [animation-delay:240ms]" />
                    </span>
                  )}
                  <span className="truncate">{typingStatusLabel}</span>
                </p>
              ) : (
                <p className="text-[11px] text-slate-500 dark:text-[#7F91A4] truncate">
                  {headerType === 'saved'
                    ? t.savedCloudSub
                    : headerType === 'channel'
                    ? t.channelHeaderSub
                    : headerType === 'group'
                    ? t.groupHeaderSub
                    : peerProfile
                    ? formatLastSeenText(
                        peerProfile.lastSeen,
                        peerProfile.privacyLastSeen || 'everybody',
                        lang
                      )
                    : t.online}
                </p>
              )}
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {(headerType === 'channel' || headerType === 'group') && (
            <button
              type="button"
              onClick={() => setChatInfoOpen(true)}
              title={t.boostSectionTitle}
              className="h-9 px-2.5 rounded-full bg-amber-500/12 hover:bg-amber-500/20 border border-amber-400/35 text-amber-600 dark:text-amber-300 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
            >
              <Zap className="w-3.5 h-3.5" />
              <span className="font-mono-nums">
                {t.boostLevelLabel} {getChannelBoostLevel(chat?.boostStarsTotal || 0).level}
              </span>
              {(chat?.boostStarsTotal || 0) > 0 && (
                <span className="hidden sm:inline font-mono-nums opacity-80">
                  ({chat?.boostStarsTotal} ⭐)
                </span>
              )}
            </button>
          )}
          {peerProfile && headerType === 'direct' && (
            <button
              type="button"
              onClick={() =>
                onOpenStarsStore({
                  recipient: peerProfile,
                  chatId,
                  chatType: headerType,
                  tab: 'market',
                })
              }
              title={t.sendGiftAction}
              className="w-9 h-9 rounded-full flex items-center justify-center text-amber-500 hover:bg-amber-500/12 transition-colors cursor-pointer"
            >
              <Gift className="w-4 h-4" />
            </button>
          )}
          {inboxEntry && (
            <button
              onClick={() =>
                toggleMuteInboxChat(currentUser.uid, chatId, !inboxEntry.isMuted)
              }
              title={inboxEntry.isMuted ? t.unmuteNotifs : t.muteChatTitle}
              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 dark:text-[#7F91A4] hover:bg-slate-100 dark:hover:bg-[#202B36] transition-colors cursor-pointer"
            >
              {inboxEntry.isMuted ? (
                <BellOff className="w-4 h-4 text-amber-500" />
              ) : (
                <Bell className="w-4 h-4" />
              )}
            </button>
          )}

          {canManageAutoDelete && (
            <button
              onClick={() => setAutoDeleteModalOpen(true)}
              title={t.autoDeleteTitle}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                autoDeleteSeconds > 0
                  ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
                  : 'text-slate-500 dark:text-[#7F91A4] hover:bg-slate-100 dark:hover:bg-[#202B36]'
              }`}
            >
              <Timer className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={() => setE2eeModalOpen(true)}
            title={t.e2eeTitle}
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              chat?.isEncrypted
                ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                : 'text-slate-500 dark:text-[#7F91A4] hover:bg-slate-100 dark:hover:bg-[#202B36]'
            }`}
          >
            {chat?.isEncrypted ? (
              <Lock className="w-4 h-4" />
            ) : (
              <LockOpen className="w-4 h-4" />
            )}
          </button>

          <button
            onClick={() => setSearchOpen((v) => !v)}
            title={t.searchMessagesTitle}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 dark:text-[#7F91A4] hover:bg-slate-100 dark:hover:bg-[#202B36] transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              setDeleteForAll(false);
              setDeleteChatConfirmOpen(true);
            }}
            title={t.deleteChat}
            aria-label={t.deleteChat}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 dark:text-[#7F91A4] hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-500 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Group Topics Filter Tabs */}
      {chat?.topicsEnabled && chatTopics.length > 0 && (
        <div className="bg-white/95 dark:bg-[#17212B]/95 border-b border-slate-200 dark:border-[#101921] px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto z-15 shrink-0">
          <button
            type="button"
            onClick={() => setSelectedTopicId('all')}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              selectedTopicId === 'all'
                ? 'bg-[var(--tg-accent)] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#202B36]'
            }`}
          >
            {t.topicsAllTab}
          </button>
          {chatTopics.map((tp) => (
            <button
              key={tp.id}
              type="button"
              onClick={() => setSelectedTopicId(tp.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors flex items-center gap-1 ${
                selectedTopicId === tp.id
                  ? 'bg-[var(--tg-accent)] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#202B36]'
              }`}
            >
              <span>{tp.emoji}</span>
              <span>{tp.title}</span>
            </button>
          ))}
        </div>
      )}

      {/* Pinned Message Telegram Top Bar */}
      {chat?.pinnedMessageId && (
        <div
          onClick={() => jumpToMessage(chat.pinnedMessageId!)}
          className="bg-white/95 dark:bg-[#17212B]/95 backdrop-blur-xs border-b border-slate-200 dark:border-[#101921] px-4 py-2 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-[#202B36] transition-colors z-10"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-0.5 h-7 bg-[var(--tg-accent)] rounded-full shrink-0" />
            <Pin className="w-4 h-4 text-[var(--tg-accent)] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-[var(--tg-accent)]">
                {t.pinnedMsgLabel}
              </div>
              <div className="text-xs text-slate-700 dark:text-slate-200 truncate">
                {chat.pinnedMessageText || t.viewMsg}
              </div>
            </div>
          </div>
          {canPost && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                unpinChatMessage(chatId);
              }}
              title={t.unpin}
              className="w-7 h-7 rounded-full hover:bg-slate-200/70 dark:hover:bg-white/10 flex items-center justify-center text-slate-400 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Blocked User Banner */}
      {isPeerBlocked && peerProfile && (
        <div className="bg-rose-50 dark:bg-rose-950/60 border-b border-rose-200 dark:border-rose-900 px-4 py-2 flex items-center justify-between gap-2 text-xs text-rose-600 dark:text-rose-300 z-10">
          <span>{t.youBlockedUser}</span>
          <button
            type="button"
            onClick={() => onToggleBlockUser(peerProfile.uid)}
            className="px-3 py-1 rounded-lg bg-rose-500 text-white font-medium cursor-pointer"
          >
            {t.unblock}
          </button>
        </div>
      )}

      {/* Scheduled Messages Bar */}
      {chatScheduled.length > 0 && (
        <div className="bg-amber-50/95 dark:bg-amber-950/50 border-b border-amber-200/70 dark:border-amber-800/50 px-4 py-2 text-xs z-10">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowScheduledTray((v) => !v)}
              className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300 cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>
                {chatScheduled.length} {t.scheduledCountLabel}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowScheduledTray((v) => !v)}
              className="text-[11px] text-amber-700 dark:text-amber-400 underline cursor-pointer"
            >
              {showScheduledTray ? t.close : t.view}
            </button>
          </div>
          {showScheduledTray && (
            <div className="mt-2 space-y-1.5 max-h-32 overflow-y-auto">
              {chatScheduled.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/80 dark:bg-[#17212B]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-900 dark:text-white">
                      {item.text}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono-nums">
                      {t.scheduledSendAt}{' '}
                      {new Date(item.sendAt).toLocaleTimeString(locale, {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCancelScheduledMessage(item.id)}
                    className="px-2 py-1 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                  >
                    {t.deleteLabel}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* In-Chat Search & Date Jump Bar */}
      <AnimatePresence>
        {searchOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="bg-white dark:bg-[#17212B] border-b border-slate-200 dark:border-[#101921] px-4 py-2 overflow-hidden z-10"
          >
            <div className="max-w-xl mx-auto flex flex-wrap sm:flex-nowrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <input
                  type="text"
                  autoFocus
                  value={msgSearch}
                  onChange={(e) => setMsgSearch(e.target.value)}
                  placeholder={t.searchInChatPlaceholder}
                  className="w-full h-9 ps-3 pe-8 rounded-lg bg-slate-100 dark:bg-[#242F3D] text-base sm:text-xs text-slate-900 dark:text-white focus:outline-none"
                />
                <button
                  onClick={() => {
                    setMsgSearch('');
                    setSearchDate('');
                    setDateJumpHint('');
                    setSearchOpen(false);
                  }}
                  className="absolute end-2 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Calendar className="w-3.5 h-3.5 text-[var(--tg-accent)] shrink-0" />
                <input
                  type="date"
                  dir="ltr"
                  aria-label={t.jumpToDateLabel}
                  title={t.jumpToDateLabel}
                  value={searchDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearchDate(val);
                    setDateJumpHint('');
                    if (!val) return;
                    const targetMs = new Date(`${val}T00:00:00`).getTime();
                    const found = visibleMessages.find(
                      (m) => m.createdAt && m.createdAt.toMillis() >= targetMs
                    );
                    if (found) {
                      jumpToMessage(found.id);
                    } else {
                      setDateJumpHint(t.noMsgsOnDate);
                    }
                  }}
                  className="h-9 px-2.5 rounded-lg bg-slate-100 dark:bg-[#242F3D] text-xs font-mono-nums text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
                />
              </div>
            </div>
            {dateJumpHint && (
              <div className="max-w-xl mx-auto mt-1 text-[11px] text-amber-600 dark:text-amber-400">
                {dateJumpHint}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Global Admin Announcement Banner */}
      {latestAnn && dismissedAnnouncementId !== latestAnn.id && (
        <div className="bg-[var(--tg-accent)]/10 dark:bg-[#1E2E3E] border-b border-[var(--tg-accent)]/20 px-4 py-2 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Megaphone className="w-4 h-4 text-[var(--tg-accent)] shrink-0" />
            <span className="font-semibold text-slate-900 dark:text-white shrink-0">
              {latestAnn.title}:
            </span>
            <span className="text-slate-600 dark:text-slate-300 truncate">
              {latestAnn.body}
            </span>
          </div>
          <button
            onClick={() => setDismissedAnnouncementId(latestAnn.id)}
            className="text-slate-400 hover:text-slate-600 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Feed Subscription Error Banner */}
      {feedError && (
        <div className="bg-rose-50 dark:bg-rose-950/60 border-b border-rose-200 dark:border-rose-900 px-4 py-2 flex items-center justify-between gap-2 text-xs text-rose-600 dark:text-rose-300 z-10">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span className="truncate">{feedError}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setFeedRetryNonce((n) => n + 1)}
              className="px-2.5 py-1 rounded-lg bg-rose-500 text-white font-medium cursor-pointer"
            >
              {t.retryBtn}
            </button>
            <button
              type="button"
              onClick={() => setFeedError('')}
              className="text-rose-400 hover:text-rose-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Messages Feed */}
      <div
        ref={feedRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
          setShowScrollBottom(distFromBottom > 260);
          if (contextMenu) setContextMenu(null);
        }}
        onClick={() => {
          setContextMenu(null);
          setSendOptionsOpen(false);
        }}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-6 py-4 space-y-2.5 relative"
      >
        <div className="max-w-3xl mx-auto space-y-2.5">
          {visibleMessages.length >= messageLimit && !msgSearch && (
            <div className="flex justify-center pt-1 pb-2">
              <button
                type="button"
                onClick={() => setMessageLimit((prev) => prev + 50)}
                className="px-4 py-1.5 rounded-full bg-black/20 dark:bg-white/10 hover:bg-black/30 dark:hover:bg-white/15 text-white text-xs font-medium backdrop-blur-xs transition-colors cursor-pointer"
              >
                {t.showOlderMsgs}
              </button>
            </div>
          )}

          {loadingMessages && displayedMessages.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-white drop-shadow-xs" />
              <span className="px-4 py-1.5 rounded-full bg-black/25 dark:bg-black/40 backdrop-blur-md text-white text-xs">
                {t.loadingMsgs}
              </span>
            </div>
          ) : displayedMessages.length === 0 ? (
            <div className="py-16 flex justify-center">
              <div className="px-5 py-2.5 rounded-2xl bg-black/25 dark:bg-black/40 backdrop-blur-md text-white text-xs">
                {msgSearch
                  ? t.noSearchMsgs
                  : t.emptyChatMsgs}
              </div>
            </div>
          ) : (
            renderedMessageRows
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Scroll to bottom FAB */}
        <AnimatePresence>
          {showScrollBottom && (
            <motion.button
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              type="button"
              onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })}
              aria-label={t.jumpToBottom}
              className="fixed bottom-20 end-6 z-20 w-10 h-10 rounded-full bg-white dark:bg-[#1F2C3A] border border-slate-200 dark:border-slate-700 shadow-lg text-slate-600 dark:text-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
            >
              <ArrowDown className="w-4 h-4" />
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Composer Bar */}
      {currentUser.isBanned ? (
        <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-rose-50 dark:bg-rose-950/60 border-t border-rose-200 dark:border-rose-900 text-center text-xs text-rose-600 dark:text-rose-300 shrink-0">
          {t.bannedBanner}
        </div>
      ) : !canPost ? (
        <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white dark:bg-[#17212B] border-t border-slate-200 dark:border-[#101921] text-center text-xs text-slate-500 dark:text-[#7F91A4] shrink-0">
          {t.channelReadonlyBanner}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#17212B] border-t border-slate-200 dark:border-[#101921] px-3 sm:px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] relative z-20 shrink-0">
          <div className="max-w-3xl mx-auto">
            {/* Reply / Edit Banner */}
            <AnimatePresence>
              {(replyTo || editingMsg) && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="mb-2 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs"
                >
                  <div className="min-w-0 ps-2 border-s-2 border-[var(--tg-accent)]">
                    <div className="font-semibold text-[var(--tg-accent)]">
                      {editingMsg ? t.editingMsgBanner : `${t.replyToBanner} ${replyTo?.senderName}`}
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 truncate">
                      {editingMsg
                        ? editingMsg.text
                        : replyTo?.isEncryptedPayload
                        ? t.encryptedMsgLabel
                        : replyTo?.text || replyTo?.attachmentName}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setReplyTo(null);
                      setEditingMsg(null);
                      if (editingMsg) setText('');
                    }}
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {preparingMedia && (
              <div className="mb-2 flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--tg-accent-soft)] text-xs text-[var(--tg-accent)]">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>{t.preparingFile}</span>
              </div>
            )}

            {sending && sendProgressPct !== null && (
              <div className="mb-2 px-3 py-2 rounded-xl bg-[var(--tg-accent-soft)] text-xs space-y-1">
                <div className="flex items-center justify-between text-[var(--tg-accent)] font-semibold">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>{t.uploadingProgressLabel}</span>
                  </span>
                  <span className="font-mono-nums font-bold">{sendProgressPct}%</span>
                </div>
                <div dir="ltr" className="h-1.5 w-full rounded-full bg-white/70 dark:bg-[#17212B] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-rose-500 to-[var(--tg-accent)] transition-all duration-200"
                    style={{ width: `${Math.max(4, sendProgressPct)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Pending Attachment Preview (with View-Once Photo Toggle) */}
            {pendingAttachment && (
              <div className="mb-2 flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[var(--tg-accent-soft)] text-xs">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {pendingAttachment.type === 'image' ? (
                    <img
                      src={pendingAttachment.dataUrl}
                      alt=""
                      className="w-10 h-10 rounded-lg object-cover shrink-0"
                    />
                  ) : pendingAttachment.type === 'audio' ? (
                    pendingAttachment.coverData ? (
                      <img
                        src={pendingAttachment.coverData}
                        alt={t.coverPreviewAlt}
                        className="w-11 h-11 rounded-xl object-cover shrink-0 shadow-xs border border-black/10 dark:border-white/10"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-500 to-[var(--tg-accent)] text-white flex items-center justify-center shrink-0">
                        <Music className="w-4 h-4" />
                      </div>
                    )
                  ) : (
                    <FileIcon className="w-5 h-5 text-[var(--tg-accent)] shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    {pendingAttachment.type === 'audio' ? (
                      <input
                        type="text"
                        maxLength={140}
                        value={pendingAttachment.name}
                        onChange={(e) =>
                          setPendingAttachment((prev) =>
                            prev ? { ...prev, name: e.target.value } : prev
                          )
                        }
                        placeholder={t.musicTitlePlaceholder}
                        className="w-full px-2 py-1 rounded-lg bg-white/80 dark:bg-[#17212B] text-xs font-medium text-slate-900 dark:text-white focus:outline-none mb-0.5"
                      />
                    ) : (
                      <div className="font-medium text-slate-900 dark:text-white truncate">
                        {pendingAttachment.name}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-500 font-mono-nums">
                      {formatBytes(pendingAttachment.size)}
                      {pendingAttachment.type === 'audio' &&
                        pendingAttachment.mime.includes('|') &&
                        Number(pendingAttachment.mime.split('|')[1]) > 0 && (
                          <span> • {formatAudioDuration(Number(pendingAttachment.mime.split('|')[1]))}</span>
                        )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {pendingAttachment.type === 'image' && (
                    <>
                      <button
                        type="button"
                        onClick={() => setImageEditorOpen(true)}
                        title={t.editImageBtn}
                        className="px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors bg-white/80 dark:bg-[#1F2C3A] text-slate-700 dark:text-slate-200 hover:bg-[var(--tg-accent)] hover:text-white border border-slate-200 dark:border-slate-700"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>{t.editImageBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsViewOnce((v) => !v)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                          isViewOnce
                            ? 'bg-amber-500 text-white shadow-xs'
                            : 'bg-white/80 dark:bg-[#1F2C3A] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <Flame className="w-3 h-3" />
                        <span>{t.viewOnceToggle}</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => {
                      setPendingAttachment(null);
                      setIsViewOnce(false);
                    }}
                    className="text-slate-400 hover:text-rose-500 cursor-pointer disabled:opacity-40"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Paid / Locked Post Compact Settings Strip */}
            {paidPostOpen && (
              <div className="mb-2 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-400/35 flex flex-wrap items-center gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-300 shrink-0">
                  <Lock className="w-3.5 h-3.5" />
                  <span>{t.paidPostToggle}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <input
                    type="number"
                    min={1}
                    max={50000}
                    dir="ltr"
                    value={paidPriceStars}
                    onChange={(e) => setPaidPriceStars(Math.max(1, Number(e.target.value) || 1))}
                    aria-label={t.paidPostPricePlaceholder}
                    className="w-20 h-7 px-2 rounded-lg bg-white dark:bg-[#17212B] text-xs font-mono-nums text-slate-900 dark:text-white focus:outline-none"
                  />
                  <span className="text-[11px] font-bold text-amber-600 dark:text-amber-300">⭐</span>
                </div>
                <input
                  type="text"
                  maxLength={120}
                  value={paidPreviewText}
                  onChange={(e) => setPaidPreviewText(e.target.value)}
                  placeholder={t.paidPostPreviewPlaceholder}
                  className="flex-1 min-w-[140px] h-7 px-2.5 rounded-lg bg-white dark:bg-[#17212B] text-xs text-slate-900 dark:text-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setPaidPostOpen(false);
                    setPaidPreviewText('');
                  }}
                  className="text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {featureToast && (
              <div className="mb-2 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-700 dark:text-amber-200 text-xs font-semibold flex items-center justify-between gap-2">
                <span>{featureToast}</span>
                <button
                  type="button"
                  onClick={() => setFeatureToast('')}
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {attachError && (
              <div className="mb-2 text-xs text-rose-500">{attachError}</div>
            )}

            {/* Telegram Animated Stickers, Emoji & Games Picker Popover */}
            <AnimatePresence>
              {emojiPickerOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 12, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.96 }}
                  className="mb-2 bg-white dark:bg-[#1F2C3A] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-3"
                >
                  {/* Top Switcher: Stickers vs Emojis vs Games */}
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 border-b border-slate-100 dark:border-slate-700 pb-2">
                    <div className="flex items-center gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-[#17212B]">
                      <button
                        type="button"
                        onClick={() => setPickerMode('stickers')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          pickerMode === 'stickers'
                            ? 'bg-[var(--tg-accent)] text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {t.animatedStickers}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPickerMode('emojis')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          pickerMode === 'emojis'
                            ? 'bg-[var(--tg-accent)] text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {t.emojis}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPickerMode('games')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1 ${
                          pickerMode === 'games'
                            ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Gamepad2 className="w-3.5 h-3.5" />
                        <span>{t.gamesTabLabel}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPickerMode('bots')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1 ${
                          pickerMode === 'bots'
                            ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Bot className="w-3.5 h-3.5" />
                        <span>{t.botsTabLabel}</span>
                      </button>
                    </div>

                    {(pickerMode === 'stickers' || pickerMode === 'emojis') && (
                      <div className="flex items-center gap-1 overflow-x-auto">
                        {(pickerMode === 'stickers' ? TELEGRAM_STICKER_PACKS : EMOJI_CATEGORIES).map(
                          (cat, idx) => {
                            const active =
                              pickerMode === 'stickers'
                                ? stickerPackIdx === idx
                                : emojiCategoryIdx === idx;
                            const catLabel =
                              pickerMode === 'stickers'
                                ? cat.id === 'tg_expressive'
                                  ? t.packExpressive
                                  : t.packReactions
                                : cat.id === 'smileys'
                                ? t.catSmileys
                                : cat.id === 'hearts'
                                ? t.catHearts
                                : t.catObjects;
                            return (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() =>
                                  pickerMode === 'stickers'
                                    ? setStickerPackIdx(idx)
                                    : setEmojiCategoryIdx(idx)
                                }
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                                  active
                                    ? 'bg-[var(--tg-accent-soft)] text-[var(--tg-accent)]'
                                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10'
                                }`}
                              >
                                {catLabel}
                              </button>
                            );
                          }
                        )}
                      </div>
                    )}
                  </div>

                  {pickerMode === 'stickers' ? (
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-52 overflow-y-auto p-1">
                      {TELEGRAM_STICKER_PACKS[stickerPackIdx].stickers.map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleSendSticker(st)}
                          title={t.sendAnimatedSticker}
                          className="h-14 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <TelegramAnimatedEmoji emoji={st} size="picker" />
                        </button>
                      ))}
                    </div>
                  ) : pickerMode === 'emojis' ? (
                    <div className="grid grid-cols-8 gap-1.5 max-h-44 overflow-y-auto">
                      {EMOJI_CATEGORIES[emojiCategoryIdx].emojis.map((em) => (
                        <motion.button
                          key={em}
                          type="button"
                          whileHover={{ scale: 1.35 }}
                          whileTap={{ scale: 0.85 }}
                          onClick={() => setText((prev) => prev + em)}
                          className="h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-xl flex items-center justify-center cursor-pointer"
                        >
                          {em}
                        </motion.button>
                      ))}
                    </div>
                  ) : pickerMode === 'games' ? (
                    <div className="space-y-3 max-h-72 overflow-y-auto pe-0.5">
                      <div>
                        <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-2">
                          {t.gamesSoloSection}
                        </div>
                        <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
                          {(
                            [
                              { emoji: '🎲' as DiceEmoji, title: t.gameDiceTitle, previewVal: 6 },
                              { emoji: '🎯' as DiceEmoji, title: t.gameDartTitle, previewVal: 6 },
                              { emoji: '🎳' as DiceEmoji, title: t.gameBowlingTitle, previewVal: 6 },
                              { emoji: '🎰' as DiceEmoji, title: t.gameSlotTitle, previewVal: 64 },
                              { emoji: '⚽' as DiceEmoji, title: t.gameSoccerTitle, previewVal: 5 },
                            ]
                          ).map((item) => (
                            <motion.button
                              key={item.emoji}
                              type="button"
                              whileHover={{ y: -2, scale: 1.03 }}
                              whileTap={{ scale: 0.95 }}
                              onClick={() => {
                                if (!chatId || !canPost) return;
                                setEmojiPickerOpen(false);
                                void handleQuickPlayGame(item.emoji);
                              }}
                              className="p-1.5 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 hover:border-amber-400/70 flex flex-col items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
                            >
                              <Suspense
                                fallback={
                                  <div className="w-12 h-12 rounded-xl bg-slate-800 flex items-center justify-center text-xl">
                                    {item.emoji}
                                  </div>
                                }
                              >
                                <GameStageVisual
                                  emoji={item.emoji}
                                  value={item.previewVal}
                                  rolling={false}
                                  replayNonce={0}
                                  size="sm"
                                />
                              </Suspense>
                              <span className="text-[10px] font-bold text-slate-100 truncate max-w-full px-0.5">
                                {item.title}
                              </span>
                            </motion.button>
                          ))}
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-slate-100 dark:border-slate-700 space-y-2">
                        <div className="text-[11px] font-bold text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
                          <Swords className="w-3.5 h-3.5" />
                          <span>{t.gamesDuelSection}</span>
                        </div>
                        <div className="grid grid-cols-5 gap-1.5">
                          {(
                            [
                              { emoji: '🎲' as DiceEmoji, title: t.gameDiceTitle },
                              { emoji: '🎯' as DiceEmoji, title: t.gameDartTitle },
                              { emoji: '🎳' as DiceEmoji, title: t.gameBowlingTitle },
                              { emoji: '🎰' as DiceEmoji, title: t.gameSlotTitle },
                              { emoji: '⚽' as DiceEmoji, title: t.gameSoccerTitle },
                            ]
                          ).map((item) => (
                            <button
                              key={item.emoji}
                              type="button"
                              onClick={() => setDuelEmoji(item.emoji)}
                              className={`py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer border transition ${
                                duelEmoji === item.emoji
                                  ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-200'
                                  : 'border-transparent bg-slate-100 dark:bg-[#17212B] text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#202B36]'
                              }`}
                            >
                              <span className="text-lg leading-none">{item.emoji}</span>
                              <span className="text-[10px] font-semibold truncate max-w-full">
                                {item.title}
                              </span>
                            </button>
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {[0, 10, 25, 50, 100].map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setDuelStake(amt)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                                duelStake === amt
                                  ? 'bg-amber-500 text-white'
                                  : 'bg-slate-100 dark:bg-[#17212B] text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {amt === 0 ? '0 ⭐' : `${amt} ⭐`}
                            </button>
                          ))}
                          <input
                            type="number"
                            min={0}
                            max={50000}
                            dir="ltr"
                            value={duelStake}
                            onChange={(e) => setDuelStake(Math.max(0, Number(e.target.value) || 0))}
                            aria-label={t.duelStakeLabel}
                            className="w-20 h-7 px-2 rounded-lg bg-slate-100 dark:bg-[#17212B] text-xs font-mono-nums text-slate-900 dark:text-white focus:outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={launchingDuel}
                          onClick={async () => {
                            if (!chatId || !canPost || launchingDuel) return;
                            setLaunchingDuel(true);
                            try {
                              await createDiceDuel({
                                chatId,
                                chatType: headerType,
                                creator: currentUser,
                                isCreatorAdmin: isAdmin,
                                peerUid: inboxEntry?.peerUid || peerProfile?.uid,
                                emoji: duelEmoji,
                                stakeStars: duelStake,
                                topicId: activeTopicId,
                              });
                              setEmojiPickerOpen(false);
                              if (settings.inAppSounds) playTelegramSound('send');
                            } catch (err) {
                              showToast(err instanceof Error ? err.message : t.errUnexpected);
                            } finally {
                              setLaunchingDuel(false);
                            }
                          }}
                          className="w-full py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-105 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          {launchingDuel ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Swords className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {t.launchDuelBtn} ({duelEmoji} {duelStake > 0 ? `${duelStake} ⭐` : ''})
                          </span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-72 overflow-y-auto pe-0.5">
                      <div className="text-[11px] font-medium text-slate-500 dark:text-[#7F91A4]">
                        {t.botsPickerHint}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(
                          [
                            { kind: 'fal' as BotCardKind, icon: '📜', title: t.botFalName, desc: t.botFalDesc, cmd: '/fal' },
                            { kind: 'fact' as BotCardKind, icon: '🧠', title: t.botFactName, desc: t.botFactDesc, cmd: '/fact' },
                            { kind: 'quote' as BotCardKind, icon: '💎', title: t.botQuoteName, desc: t.botQuoteDesc, cmd: '/quote' },
                            { kind: 'choice' as BotCardKind, icon: '🔮', title: t.botChoiceName, desc: t.botChoiceDesc, cmd: '/choice' },
                            { kind: 'help' as BotCardKind, icon: '🤖', title: t.botHelpName, desc: t.botHelpDesc, cmd: '/help' },
                          ]
                        ).map((item) => (
                          <button
                            key={item.kind}
                            type="button"
                            onClick={() => void handleLaunchBotAction(item.kind)}
                            className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#17212B] hover:bg-slate-100 dark:hover:bg-[#242F3D] border border-slate-200/80 dark:border-slate-700/80 text-start flex items-center gap-2.5 cursor-pointer transition-colors"
                          >
                            <span className="w-9 h-9 rounded-xl bg-emerald-500/12 text-lg flex items-center justify-center shrink-0">
                              {item.icon}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {item.title}
                                </span>
                                <span className="text-[10px] font-latin text-emerald-600 dark:text-emerald-400 shrink-0" dir="ltr">
                                  {item.cmd}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] truncate">
                                {item.desc}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {selectedEffect && !editingMsg && (
              <div className="mb-1.5 flex items-center justify-between gap-2 px-3 py-1 rounded-xl bg-amber-500/12 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300">
                <span className="flex items-center gap-1.5 font-medium">
                  <span>{getEffectEmoji(selectedEffect)}</span>
                  <span>
                    {t.messageEffectLabel}: {t[MESSAGE_EFFECTS.find((e) => e.id === selectedEffect)?.labelKey || 'effectSparkles']}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedEffect(null)}
                  className="text-[11px] font-semibold hover:underline cursor-pointer"
                >
                  {t.clearEffectBtn}
                </button>
              </div>
            )}

            {/* Input Row or Active Voice Recording Bar */}
            {isRecording ? (
              <div className="flex items-center justify-between gap-2 sm:gap-3 h-10 px-2 rounded-2xl bg-[#F4F4F5] dark:bg-[#242F3D]">
                <button
                  type="button"
                  onClick={() => stopVoiceRecording(false)}
                  className="px-3 h-8 rounded-xl text-rose-500 hover:bg-rose-500/10 flex items-center gap-1.5 text-xs font-medium cursor-pointer shrink-0 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{t.cancel}</span>
                </button>

                <div className="flex items-center gap-2.5 min-w-0 flex-1 justify-center">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                  <span className="text-xs font-mono-nums font-semibold text-slate-800 dark:text-white shrink-0">
                    {formatAudioDuration(recordingSeconds)}
                  </span>
                  <div className="flex items-center gap-0.5 h-6">
                    {voiceLevels.map((lvl, idx) => (
                      <span
                        key={idx}
                        className="w-1 rounded-full bg-[var(--tg-accent)] transition-all duration-75"
                        style={{ height: `${Math.round(lvl * 22)}px` }}
                      />
                    ))}
                  </div>
                </div>

                <motion.button
                  whileTap={{ scale: 0.9 }}
                  type="button"
                  onClick={() => stopVoiceRecording(true)}
                  aria-label={t.sendVoice}
                  className="w-9 h-9 rounded-full bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  <Send className="w-4 h-4" />
                </motion.button>
              </div>
            ) : (
              <form onSubmit={handleSend} className="flex items-end gap-1 sm:gap-2 relative">
                {/* Attach Menu */}
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen((v) => !v);
                      setEmojiPickerOpen(false);
                    }}
                    aria-label={t.attachmentAria}
                    className="w-8 h-10 sm:w-10 sm:h-10 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-slate-500 dark:text-[#7F91A4] cursor-pointer"
                  >
                    <Paperclip className="w-5 h-5" />
                  </button>

                  <AnimatePresence>
                    {attachMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 8, scale: 0.94 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 8, scale: 0.94 }}
                        className="absolute bottom-12 start-0 bg-white dark:bg-[#1F2C3A] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-1.5 min-w-[205px] z-30"
                      >
                        <button
                          type="button"
                          onClick={() => imageInputRef.current?.click()}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <ImageIcon className="w-4 h-4 text-[#3390EC]" />
                          <span>{t.sendImage}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => audioInputRef.current?.click()}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <Music className="w-4 h-4 text-rose-500" />
                          <span>{t.sendMusicAction}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <FileIcon className="w-4 h-4 text-emerald-500" />
                          <span>
                            {t.sendFileUpTo} {formatBytes(maxFileBytes)})
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            setPollModalOpen(true);
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <BarChart3 className="w-4 h-4 text-violet-500" />
                          <span>{t.createPollQuiz}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            setShareContactOpen(true);
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 text-xs font-medium text-sky-600 dark:text-sky-300 cursor-pointer"
                        >
                          <UserPlus className="w-4 h-4 text-sky-500" />
                          <span>{t.shareContactAction}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            onOpenStarsStore({
                              recipient: peerProfile,
                              chatId,
                              chatType: headerType,
                              tab: 'market',
                            });
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 text-xs font-medium text-amber-600 dark:text-amber-300 cursor-pointer"
                        >
                          <Gift className="w-4 h-4 text-amber-500" />
                          <span>{t.sendGiftAction}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            setPaidPostOpen((v) => !v);
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 text-xs font-medium text-amber-600 dark:text-amber-300 cursor-pointer"
                        >
                          <Lock className="w-4 h-4 text-amber-500" />
                          <span>{t.paidPostToggle}</span>
                        </button>
                        {(headerType === 'group' || headerType === 'channel') && canPost && (
                          <button
                            type="button"
                            onClick={() => {
                              setAttachMenuOpen(false);
                              setGwError('');
                              setGiveawayModalOpen(true);
                            }}
                            className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 text-xs font-medium text-emerald-600 dark:text-emerald-300 cursor-pointer"
                          >
                            <Sparkles className="w-4 h-4 text-emerald-500" />
                            <span>{t.createGiveawayBtn}</span>
                          </button>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePickImage}
                    className="hidden"
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={handlePickFile}
                    className="hidden"
                  />
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac"
                    onChange={handlePickAudio}
                    className="hidden"
                  />
                </div>

                <button
                  type="button"
                  onMouseEnter={() => preloadStickerPacksAndPremium()}
                  onPointerDown={() => preloadStickerPacksAndPremium()}
                  onClick={() => {
                    preloadStickerPacksAndPremium();
                    setEmojiPickerOpen((v) => !v);
                    setAttachMenuOpen(false);
                  }}
                  aria-label={t.emojis}
                  className="w-8 h-10 sm:w-10 sm:h-10 shrink-0 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-slate-500 dark:text-[#7F91A4] cursor-pointer"
                >
                  <Smile className="w-5 h-5" />
                </button>

                <div className="flex-1 min-w-0 relative">
                  {mentionQuery !== null && mentionCandidates.length > 0 && (
                    <div className="absolute bottom-full mb-2 inset-x-0 max-h-56 overflow-y-auto rounded-2xl bg-white dark:bg-[#1F2C3A] border border-slate-200 dark:border-slate-700 shadow-2xl p-1.5 z-40">
                      <div className="px-2.5 py-1 text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                        <AtSign className="w-3 h-3 text-[var(--tg-accent)]" />
                        <span>{t.mentionPopupTitle}</span>
                      </div>
                      {mentionCandidates.map((u, idx) => (
                        <button
                          key={u.uid}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            insertMention(u.username);
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-xl flex items-center gap-2 text-start cursor-pointer transition-colors ${
                            idx === mentionActiveIdx
                              ? 'bg-[var(--tg-accent-soft)] text-[var(--tg-accent)]'
                              : 'hover:bg-slate-100 dark:hover:bg-white/10 text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          <Avatar src={u.avatarUrl} name={u.displayName} seed={u.uid} size="xs" />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold truncate">{u.displayName}</div>
                            <div dir="ltr" className="text-[10px] text-slate-400 truncate font-latin">
                              @{u.username}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  <textarea
                    ref={composerInputRef}
                    rows={
                      text && composerMultiLine
                        ? Math.min(4, Math.max(2, text.split('\n').length, Math.ceil(text.length / 26)))
                        : 1
                    }
                    maxLength={maxMessageLen}
                    value={text}
                    onChange={(e) => {
                      const val = e.target.value;
                      setText(val);
                      if (!val) {
                        setComposerMultiLine(false);
                      } else if (val.includes('\n') || e.currentTarget.scrollHeight > 46) {
                        setComposerMultiLine(true);
                      } else if (val.length <= 18) {
                        setComposerMultiLine(false);
                      }
                      if (activeChatType === 'group' || activeChatType === 'channel') {
                        const caret = e.currentTarget.selectionStart ?? val.length;
                        const beforeCaret = val.slice(0, caret);
                        const match = /(?:^|\s)@([a-zA-Z0-9_]*)$/.exec(beforeCaret);
                        if (match) {
                          const atIdx = beforeCaret.lastIndexOf('@');
                          setMentionStartIdx(atIdx);
                          setMentionQuery(match[1] || '');
                          setMentionActiveIdx(0);
                        } else {
                          setMentionQuery(null);
                          setMentionStartIdx(-1);
                        }
                      }
                      if (!editingMsg && chatId) {
                        saveChatDraft(currentUser.uid, chatId, val);
                      }
                      sendTypingSignal(val.trim() ? 'typing' : 'none');
                    }}
                    onBlur={() => {
                      sendTypingSignal('none');
                      window.setTimeout(() => {
                        setMentionQuery(null);
                        setMentionStartIdx(-1);
                      }, 120);
                    }}
                    onKeyDown={(e) => {
                      if (mentionQuery !== null && mentionCandidates.length > 0) {
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setMentionActiveIdx((i) => (i + 1) % mentionCandidates.length);
                          return;
                        }
                        if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setMentionActiveIdx(
                            (i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length
                          );
                          return;
                        }
                        if (e.key === 'Enter' || e.key === 'Tab') {
                          e.preventDefault();
                          const picked = mentionCandidates[mentionActiveIdx] || mentionCandidates[0];
                          if (picked) insertMention(picked.username);
                          return;
                        }
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          setMentionQuery(null);
                          setMentionStartIdx(-1);
                          return;
                        }
                      }
                      const sendKey = settings.sendWithEnter
                        ? e.key === 'Enter' && !e.shiftKey
                        : e.key === 'Enter' && (e.ctrlKey || e.metaKey);
                      if (sendKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    placeholder={
                      chat?.isEncrypted && activePassphrase
                        ? t.writeEncryptedPlaceholder
                        : t.writeMsgPlaceholder
                    }
                    className={`block w-full px-3 sm:px-4 rounded-2xl bg-[#F4F4F5] dark:bg-[#242F3D] text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#7F91A4] focus:outline-none resize-none ${
                      text && composerMultiLine
                        ? 'min-h-[40px] max-h-28 py-1.5 leading-6 sm:leading-5 overflow-y-auto'
                        : `h-10 max-h-10 min-h-0 py-1.5 leading-7 overflow-hidden ${
                            !text ? 'whitespace-nowrap text-ellipsis' : ''
                          }`
                    }`}
                  />
                  {text.length > maxMessageLen * 0.8 && (
                    <span className="absolute end-3 bottom-1 text-[10px] font-mono-nums text-slate-400">
                      {text.length}/{maxMessageLen}
                    </span>
                  )}
                </div>

                {!editingMsg && !isRecording && (
                  <button
                    type="button"
                    onClick={toggleDictation}
                    title={isDictating ? t.dictateListeningLabel : t.dictateVoiceBtn}
                    aria-label={isDictating ? t.dictateListeningLabel : t.dictateVoiceBtn}
                    className={`w-8 h-10 sm:w-9 sm:h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                      isDictating
                        ? 'bg-rose-500 text-white animate-pulse'
                        : 'hover:bg-slate-100 dark:hover:bg-[#202B36] text-slate-500 dark:text-[#7F91A4]'
                    }`}
                  >
                    <Captions className="w-4 h-4" />
                  </button>
                )}

                {!text.trim() && !pendingAttachment && !editingMsg && !sending ? (
                  <motion.button
                    whileTap={{ scale: 0.9 }}
                    type="button"
                    onClick={() => {
                      stopDictation();
                      startVoiceRecording();
                    }}
                    title={t.recordVoice}
                    aria-label={t.recordVoice}
                    className="w-9 h-10 sm:w-10 sm:h-10 rounded-full bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  >
                    <Mic className="w-4 h-4" />
                  </motion.button>
                ) : (
                  <div className="relative flex items-center gap-1 shrink-0">
                    <AnimatePresence>
                      {sendOptionsOpen && !editingMsg && (
                        <motion.div
                          initial={{ opacity: 0, y: 8, scale: 0.94 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 8, scale: 0.94 }}
                          onClick={(e) => e.stopPropagation()}
                          className="absolute bottom-12 end-0 bg-white dark:bg-[#1F2C3A] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-1.5 min-w-[185px] z-30 space-y-0.5 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => handleSend(undefined, true)}
                            className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            <VolumeX className="w-4 h-4 text-[var(--tg-accent)]" />
                            <span>{t.sendSilent}</span>
                          </button>
                          {text.trim() && !pendingAttachment && (
                            <button
                              type="button"
                              onClick={() => {
                                setSendOptionsOpen(false);
                                const def = new Date(Date.now() + 10 * 60_000);
                                const localIso = new Date(
                                  def.getTime() - def.getTimezoneOffset() * 60_000
                                )
                                  .toISOString()
                                  .slice(0, 16);
                                setScheduleDatetime(localIso);
                                setScheduleModalOpen(true);
                              }}
                              className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              <Clock className="w-4 h-4 text-amber-500" />
                              <span>{t.scheduleMsg}</span>
                            </button>
                          )}
                          <div className="my-1 border-t border-slate-100 dark:border-slate-700" />
                          <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 flex items-center gap-1">
                            <Wand2 className="w-3 h-3" />
                            <span>{t.messageEffectLabel}</span>
                          </div>
                          <div className="grid grid-cols-5 gap-1 px-1 pb-1">
                            {MESSAGE_EFFECTS.map((ef) => {
                              const active = selectedEffect === ef.id;
                              return (
                                <button
                                  key={ef.id}
                                  type="button"
                                  title={t[ef.labelKey]}
                                  onClick={() => {
                                    setSelectedEffect(active ? null : ef.id);
                                    setSendOptionsOpen(false);
                                  }}
                                  className={`h-8 rounded-lg text-base flex items-center justify-center cursor-pointer transition ${
                                    active
                                      ? 'bg-[var(--tg-accent)] text-white shadow-xs'
                                      : 'hover:bg-slate-100 dark:hover:bg-white/10'
                                  }`}
                                >
                                  {ef.emoji}
                                </button>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {!editingMsg && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSendOptionsOpen((v) => !v);
                        }}
                        title={t.sendSilentOrSchedule}
                        className={`w-8 h-10 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center cursor-pointer ${
                          selectedEffect
                            ? 'text-amber-500'
                            : 'text-slate-400 hover:text-[var(--tg-accent)]'
                        }`}
                      >
                        {selectedEffect ? (
                          <span className="text-base leading-none">{getEffectEmoji(selectedEffect)}</span>
                        ) : (
                          <Clock className="w-4 h-4" />
                        )}
                      </button>
                    )}

                    <motion.button
                      whileTap={{ scale: 0.9 }}
                      type="submit"
                      onContextMenu={(e) => {
                        e.preventDefault();
                        if (!editingMsg) setSendOptionsOpen((v) => !v);
                      }}
                      disabled={sending || (!text.trim() && !pendingAttachment)}
                      aria-label={t.sendBtn}
                      className="w-10 h-10 rounded-full bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] disabled:opacity-45 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                    >
                      {sending ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                    </motion.button>
                  </div>
                )}
              </form>
            )}
          </div>
        </div>
      )}

      {/* Image Lightbox Modal */}
      <AnimatePresence>
        {lightboxImage && (
          <div
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <button
              onClick={() => setLightboxImage(null)}
              className="fixed top-4 end-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <a
              href={lightboxImage}
              download="coolgram-photo.jpg"
              onClick={(e) => e.stopPropagation()}
              className="fixed top-4 start-4 px-4 h-10 rounded-full bg-white/15 text-white text-xs flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{t.download}</span>
            </a>
            <motion.img
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              src={lightboxImage}
              alt={t.photoPreviewAlt}
              className="max-h-[88vh] max-w-[92vw] rounded-2xl object-contain"
            />
          </div>
        )}
      </AnimatePresence>

      {/* Secret E2EE Key Modal */}
      <AnimatePresence>
        {e2eeModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setE2eeModalOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-sm bg-white dark:bg-[#17212B] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xl z-10"
            >
              <div className="flex items-center gap-2.5 mb-3">
                <div className="w-10 h-10 rounded-full bg-emerald-500/12 text-emerald-500 flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {t.e2eeModalTitle}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-[#7F91A4]">
                    {t.e2eeModalSub}
                  </p>
                </div>
              </div>

              <form onSubmit={handleSavePassphrase} className="space-y-3">
                <input
                  type="password"
                  value={passphraseInput}
                  onChange={(e) => setPassphraseInput(e.target.value)}
                  placeholder={t.e2eeInputPlaceholder}
                  className="w-full h-10 px-3.5 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-sm text-slate-900 dark:text-white focus:outline-none"
                />
                {fingerprint && (
                  <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
                    <span>{t.keyFingerprint}</span>
                    <span className="font-mono-nums" dir="ltr">
                      {fingerprint}
                    </span>
                  </div>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setE2eeModalOpen(false)}
                    className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    {t.close}
                  </button>
                  <button
                    type="submit"
                    className="flex-1 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer"
                  >
                    {t.applyKey}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Conversation Confirmation Modal */}
      <AnimatePresence>
        {deleteChatConfirmOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !deletingChat && setDeleteChatConfirmOpen(false)}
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
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {headerType === 'saved'
                      ? t.deleteSavedTitle
                      : `${t.deleteChatWithPrefix} ${headerTitle}`}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#7F91A4] mt-0.5">
                    {headerType === 'saved'
                      ? t.deleteSavedDesc
                      : t.deleteChatDesc}
                  </p>
                </div>
              </div>

              {(headerType === 'direct' ||
                ((headerType === 'group' || headerType === 'channel') &&
                  (chat?.ownerId === currentUser.uid || isAdmin))) && (
                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-[#202B36] text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deleteForAll}
                    onChange={(e) => setDeleteForAll(e.target.checked)}
                    className="w-4 h-4 accent-rose-500 rounded cursor-pointer"
                  />
                  <span>
                    {headerType === 'direct'
                      ? t.deleteForBoth
                      : headerType === 'channel'
                      ? t.deleteChannelAll
                      : t.deleteGroupAllMembers}
                  </span>
                </label>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={deletingChat}
                  onClick={() => setDeleteChatConfirmOpen(false)}
                  className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  disabled={deletingChat}
                  onClick={async () => {
                    setDeletingChat(true);
                    try {
                      await deleteConversation({
                        uid: currentUser.uid,
                        chatId,
                        chatType: headerType,
                        peerUid: inboxEntry?.peerUid || peerProfile?.uid,
                        isOwner: chat?.ownerId === currentUser.uid,
                        isAdmin,
                        deleteForEveryone: deleteForAll,
                      });
                      setDeleteChatConfirmOpen(false);
                      onChatDeleted(chatId);
                    } catch (err: unknown) {
                      showToast(err instanceof Error ? err.message : t.errUnexpected);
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

      {/* Schedule Message Modal */}
      <AnimatePresence>
        {scheduleModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setScheduleModalOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-sm bg-white dark:bg-[#17212B] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xl z-10 space-y-4"
            >
              <div className="flex items-center gap-2.5">
                <Clock className="w-5 h-5 text-amber-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t.scheduleMsg}
                </h3>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => handleQueueScheduled(Date.now() + 60_000, false)}
                  className="py-2 rounded-xl bg-slate-100 dark:bg-[#242F3D] hover:bg-[var(--tg-accent-soft)] text-slate-700 dark:text-slate-200 font-medium cursor-pointer"
                >
                  {t.in1Min}
                </button>
                <button
                  type="button"
                  onClick={() => handleQueueScheduled(Date.now() + 5 * 60_000, false)}
                  className="py-2 rounded-xl bg-slate-100 dark:bg-[#242F3D] hover:bg-[var(--tg-accent-soft)] text-slate-700 dark:text-slate-200 font-medium cursor-pointer"
                >
                  {t.in5Min}
                </button>
                <button
                  type="button"
                  onClick={() => handleQueueScheduled(Date.now() + 3600_000, false)}
                  className="py-2 rounded-xl bg-slate-100 dark:bg-[#242F3D] hover:bg-[var(--tg-accent-soft)] text-slate-700 dark:text-slate-200 font-medium cursor-pointer"
                >
                  {t.in1Hour}
                </button>
              </div>

              <input
                type="datetime-local"
                dir="ltr"
                value={scheduleDatetime}
                onChange={(e) => setScheduleDatetime(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs font-mono-nums text-slate-900 dark:text-white"
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setScheduleModalOpen(false)}
                  className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ts = new Date(scheduleDatetime).getTime();
                    if (Number.isFinite(ts) && ts > Date.now()) {
                      handleQueueScheduled(ts, false);
                    }
                  }}
                  className="flex-1 h-10 rounded-xl bg-[var(--tg-accent)] text-white text-xs font-medium cursor-pointer"
                >
                  {t.saveSchedule}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <Suspense fallback={null}>
        {pollModalOpen && (
          <PollCreateModal
            open={pollModalOpen}
            onClose={() => setPollModalOpen(false)}
            onSubmit={handleSendPoll}
          />
        )}

        {commentsTargetMsg && chatId && (
          <ChannelCommentsModal
            open={Boolean(commentsTargetMsg)}
            chatId={chatId}
            chatOwnerId={chat?.ownerId}
            message={
              visibleMessages.find((m) => m.id === commentsTargetMsg.id) || commentsTargetMsg
            }
            currentUser={currentUser}
            isAdmin={isAdmin}
            onClose={() => setCommentsTargetMsg(null)}
          />
        )}

        {forwardMsg && (
          <ForwardModal
            open={Boolean(forwardMsg)}
            inboxChats={inboxChats}
            peerProfiles={peerProfiles}
            onClose={() => setForwardMsg(null)}
            onForward={async (target, hideSenderName) => {
              if (!forwardMsg || !chatId) return;
              await forwardChatMessage({
                sourceChatId: chatId,
                msg: forwardMsg,
                targetChatId: target.chatId,
                targetChatType: target.type,
                targetPeerUid: target.peerUid,
                sender: currentUser,
                hideSenderName,
                decryptedText: forwardMsg.isEncryptedPayload
                  ? decryptedMap[forwardMsg.id]
                  : undefined,
              });
            }}
          />
        )}

        {chatInfoOpen && (
          <ChatInfoModal
            open={chatInfoOpen}
            chat={chat}
            inboxEntry={inboxEntry}
            currentUser={currentUser}
            isAdmin={isAdmin}
            activeChatWallpaper={chatId ? settings.chatWallpapers?.[chatId] || null : null}
            onSetChatWallpaper={
              chatId && onSetChatWallpaper
                ? (wp) => onSetChatWallpaper(chatId, wp)
                : undefined
            }
            onInspectProfile={onInspectProfile}
            onChatVerifiedChanged={onChatVerifiedChanged}
            onClose={() => setChatInfoOpen(false)}
          />
        )}

        {imageEditorOpen && pendingAttachment?.type === 'image' && (
          <ImageEditorModal
            open={imageEditorOpen}
            dataUrl={pendingAttachment.dataUrl}
            fileName={pendingAttachment.name}
            onSave={(editedDataUrl, editedSize) => {
              setPendingAttachment((prev) =>
                prev
                  ? {
                      ...prev,
                      dataUrl: editedDataUrl,
                      size: editedSize,
                      mime: 'image/jpeg',
                    }
                  : prev
              );
              setImageEditorOpen(false);
            }}
            onClose={() => setImageEditorOpen(false)}
          />
        )}
      </Suspense>

      {/* Protected View-Once Photo Lightbox */}
      <AnimatePresence>
        {viewOnceModal && (
          <div
            onClick={() => setViewOnceModal(null)}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed inset-0 z-50 bg-black/92 backdrop-blur-md flex flex-col items-center justify-center p-4 select-none"
          >
            <div className="fixed top-4 inset-x-4 flex items-center justify-between text-white">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 text-xs font-semibold">
                <Flame className="w-4 h-4 text-amber-400" />
                <span>{t.viewOnceModalTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setViewOnceModal(null)}
                className="w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <motion.img
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              src={viewOnceModal.dataUrl}
              alt={t.viewOnceModalTitle}
              draggable={false}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[78vh] max-w-[92vw] rounded-2xl object-contain pointer-events-none"
            />
            <div className="mt-4 px-4 py-2 rounded-full bg-white/10 text-white/80 text-[11px] flex items-center gap-2">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>{t.viewOnceProtectedHint}</span>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Auto-Delete Timer Modal */}
      <AnimatePresence>
        {autoDeleteModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !savingAutoDelete && setAutoDeleteModalOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-sm bg-white dark:bg-[#17212B] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xl z-10 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-amber-500/12 text-amber-500 flex items-center justify-center">
                    <Timer className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {t.autoDeleteTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setAutoDeleteModalOpen(false)}
                  className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                {(
                  [
                    { val: 0, label: t.autoDeleteOff },
                    { val: 86400, label: t.autoDelete24h },
                    { val: 604800, label: t.autoDelete7d },
                    { val: 2592000, label: t.autoDelete30d },
                  ] as const
                ).map((opt) => {
                  const selected = autoDeleteSeconds === opt.val;
                  return (
                    <button
                      key={opt.val}
                      type="button"
                      disabled={savingAutoDelete}
                      onClick={async () => {
                        if (!chatId) return;
                        setSavingAutoDelete(true);
                        try {
                          await updateChatAutoDelete(chatId, opt.val);
                          setAutoDeleteModalOpen(false);
                        } catch (err: unknown) {
                          showToast(err instanceof Error ? err.message : t.saveChangesErr);
                        } finally {
                          setSavingAutoDelete(false);
                        }
                      }}
                      className={`w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between text-xs font-medium transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[var(--tg-accent)] text-white'
                          : 'bg-slate-100 dark:bg-[#242F3D] text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#2B3949]'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {selected && <Check className="w-4 h-4" />}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Golden Star Reaction Modal */}
      <AnimatePresence>
        {starReactTargetMsg && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !sendingStarReact && setStarReactTargetMsg(null)}
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-xs bg-white dark:bg-[#17212B] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xl z-10 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <StarEmblem size={22} animated />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {t.starReactionTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setStarReactTargetMsg(null)}
                  className="w-7 h-7 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {[1, 5, 10, 25, 50, 100].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={sendingStarReact}
                    onClick={async () => {
                      if (!chatId || sendingStarReact) return;
                      setSendingStarReact(true);
                      try {
                        await sendStarReactionToMessage({
                          chatId,
                          message: starReactTargetMsg,
                          sender: currentUser,
                          isSenderAdmin: isAdmin,
                          starsCount: amt,
                        });
                        setStarReactTargetMsg(null);
                        if (settings.inAppSounds) playTelegramSound('send');
                        showToast(`${t.starReactionSent} (+${amt} ⭐)`);
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : t.errUnexpected);
                      } finally {
                        setSendingStarReact(false);
                      }
                    }}
                    className="py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-700 dark:text-amber-300 text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <StarEmblem size={13} />
                    <span>+{amt}</span>
                  </button>
                ))}
              </div>

              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={1000}
                  dir="ltr"
                  value={customStarReactAmount}
                  onChange={(e) =>
                    setCustomStarReactAmount(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))
                  }
                  className="flex-1 h-9 px-3 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs font-mono-nums text-slate-900 dark:text-white focus:outline-none"
                />
                <button
                  type="button"
                  disabled={sendingStarReact}
                  onClick={async () => {
                    if (!chatId || sendingStarReact) return;
                    setSendingStarReact(true);
                    try {
                      await sendStarReactionToMessage({
                        chatId,
                        message: starReactTargetMsg,
                        sender: currentUser,
                        isSenderAdmin: isAdmin,
                        starsCount: customStarReactAmount,
                      });
                      setStarReactTargetMsg(null);
                      if (settings.inAppSounds) playTelegramSound('send');
                      showToast(`${t.starReactionSent} (+${customStarReactAmount} ⭐)`);
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : t.errUnexpected);
                    } finally {
                      setSendingStarReact(false);
                    }
                  }}
                  className="px-4 h-9 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {t.sendBtn}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Channel / Group Giveaway Modal */}
      <AnimatePresence>
        {giveawayModalOpen && chat && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !gwCreating && setGiveawayModalOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-sm bg-white dark:bg-[#17212B] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xl z-10 space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center">
                    <Gift className="w-4.5 h-4.5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {t.createGiveawayBtn}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setGiveawayModalOpen(false)}
                  className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {gwError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 text-rose-500 text-xs">{gwError}</div>
              )}

              <input
                type="text"
                maxLength={120}
                value={gwTitle}
                onChange={(e) => setGwTitle(e.target.value)}
                placeholder={t.giveawayTitlePlaceholder}
                className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs text-slate-900 dark:text-white focus:outline-none"
              />

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    {t.giveawayPrizeLabel}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    dir="ltr"
                    value={gwPrizeStars}
                    onChange={(e) => setGwPrizeStars(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full h-9 px-3 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs font-mono-nums text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    {t.giveawayWinnersLabel}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    dir="ltr"
                    value={gwWinnersCount}
                    onChange={(e) =>
                      setGwWinnersCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))
                    }
                    className="w-full h-9 px-3 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs font-mono-nums text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {t.giveawayDurationLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  max={43200}
                  dir="ltr"
                  value={gwDurationMin}
                  onChange={(e) => setGwDurationMin(Math.max(1, Number(e.target.value) || 60))}
                  className="w-full h-9 px-3 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs font-mono-nums text-slate-900 dark:text-white focus:outline-none"
                />
              </div>

              <button
                type="button"
                disabled={gwCreating}
                onClick={async () => {
                  if (gwCreating) return;
                  setGwCreating(true);
                  setGwError('');
                  try {
                    await createChannelGiveaway({
                      chat,
                      creator: currentUser,
                      isCreatorAdmin: isAdmin,
                      title: gwTitle,
                      prizeStars: gwPrizeStars,
                      winnersCount: gwWinnersCount,
                      durationMinutes: gwDurationMin,
                      topicId: activeTopicId,
                    });
                    setGwTitle('');
                    setGiveawayModalOpen(false);
                    if (settings.inAppSounds) playTelegramSound('send');
                  } catch (err) {
                    setGwError(err instanceof Error ? err.message : t.errUnexpected);
                  } finally {
                    setGwCreating(false);
                  }
                }}
                className="w-full h-10 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-105 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {gwCreating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  {t.createGiveawayBtn} ({isAdmin ? '∞' : gwPrizeStars * gwWinnersCount} ⭐)
                </span>
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Share Contact Modal */}
      <AnimatePresence>
        {shareContactOpen && (() => {
          const mergedMap = new Map<string, UserProfile>();
          Object.values(peerProfiles).forEach((p) => {
            if (p && p.uid && p.uid !== currentUser.uid) mergedMap.set(p.uid, p);
          });
          directoryContacts.forEach((p) => {
            if (p && p.uid && p.uid !== currentUser.uid) mergedMap.set(p.uid, p);
          });
          if (searchedContact && searchedContact.uid !== currentUser.uid) {
            mergedMap.set(searchedContact.uid, searchedContact);
          }

          const needle = contactSearch.trim().toLowerCase().replace(/^@/, '');
          const filteredContacts = Array.from(mergedMap.values()).filter((u) => {
            if (!needle) return true;
            return (
              u.displayName.toLowerCase().includes(needle) ||
              (u.username || '').toLowerCase().includes(needle)
            );
          });

          const sendSelectedContact = async (target: UserProfile) => {
            if (!chatId || sendingContact) return;
            setSendingContact(true);
            try {
              await sendChatMessage({
                chatId,
                chatType: activeChatType,
                sender: currentUser,
                peerUid: resolvedDirectPeerUid,
                text: target.displayName.slice(0, 64),
                attachmentType: 'contact',
                attachmentName: target.uid.slice(0, 160),
                attachmentMime: (target.username || '').slice(0, 120),
                attachmentSize: 0,
                attachmentData: target.avatarUrl || '',
                isEncryptedPayload: false,
                autoDeleteSeconds: chat?.autoDeleteSeconds,
                topicId: activeTopicId,
              });
              setShareContactOpen(false);
              if (settings.inAppSounds) playTelegramSound('send');
            } catch (err) {
              showToast(extractReadableError(err, t.errUnexpected));
            } finally {
              setSendingContact(false);
            }
          };

          const runUsernameLookup = async (e?: React.FormEvent) => {
            if (e) e.preventDefault();
            if (!needle || searchingContact) return;
            setSearchingContact(true);
            try {
              const found = await findUserByUsername(needle);
              setSearchedContact(found);
            } finally {
              setSearchingContact(false);
            }
          };

          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => !sendingContact && setShareContactOpen(false)}
                className="fixed inset-0 bg-black/50 backdrop-blur-xs"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="relative w-full max-w-sm bg-white dark:bg-[#17212B] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xl z-10 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center">
                      <UserPlus className="w-4.5 h-4.5" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {t.shareContactTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShareContactOpen(false)}
                    className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={runUsernameLookup} className="flex gap-1.5">
                  <input
                    type="text"
                    value={contactSearch}
                    onChange={(e) => setContactSearch(e.target.value)}
                    placeholder={t.shareContactSearchPlaceholder}
                    className="flex-1 h-10 px-3 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs text-slate-900 dark:text-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={searchingContact || !needle}
                    className="w-10 h-10 rounded-xl bg-[var(--tg-accent)] text-white flex items-center justify-center cursor-pointer disabled:opacity-50"
                  >
                    {searchingContact ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                  </button>
                </form>

                <button
                  type="button"
                  disabled={sendingContact}
                  onClick={() => sendSelectedContact(currentUser)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[var(--tg-accent)]/12 hover:bg-[var(--tg-accent)]/20 border border-[var(--tg-accent)]/30 text-[var(--tg-accent)] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{t.shareMyContactBtn}</span>
                </button>

                <div className="max-h-60 overflow-y-auto space-y-1.5 pe-0.5">
                  {filteredContacts.length === 0 ? (
                    <div className="text-center py-6 text-xs text-slate-500 dark:text-[#7F91A4]">
                      {t.userNotFound}
                    </div>
                  ) : (
                    filteredContacts.map((u) => (
                      <button
                        key={u.uid}
                        type="button"
                        disabled={sendingContact}
                        onClick={() => sendSelectedContact(u)}
                        className="w-full min-h-[44px] p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-[#242F3D] flex items-center gap-2.5 text-start transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <Avatar
                          src={u.avatarUrl}
                          name={u.displayName}
                          seed={u.uid}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {u.displayName}
                          </div>
                          {u.username && (
                            <div
                              dir="ltr"
                              className="text-[11px] text-slate-500 dark:text-[#7F91A4] truncate"
                            >
                              @{u.username}
                            </div>
                          )}
                        </div>
                        <Send className="w-3.5 h-3.5 text-[var(--tg-accent)] shrink-0" />
                      </button>
                    ))
                  )}
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* Viewport-clamped Message Context Menu Overlay */}
      <AnimatePresence>
        {contextMenu && activeContextMsg && (() => {
          const isCtxMine = activeContextMsg.senderId === currentUser.uid;
          const canDeleteCtxMsg =
            isCtxMine ||
            isAdmin ||
            headerType === 'direct' ||
            headerType === 'saved' ||
            chat?.ownerId === currentUser.uid;
          const ctxBodyText = activeContextMsg.isEncryptedPayload
            ? decryptedMap[activeContextMsg.id] || '...'
            : activeContextMsg.text || '';

          return (
            <div key={contextMenu.msgId} className="fixed inset-0 z-50">
              <div
                onClick={() => setContextMenu(null)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextMenu(null);
                }}
                className="fixed inset-0"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.94, y: contextMenu.openBelow ? -6 : 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: contextMenu.openBelow ? -6 : 6 }}
                transition={{ duration: 0.14 }}
                onClick={(e) => e.stopPropagation()}
                onContextMenu={(e) => e.preventDefault()}
                style={{
                  left: `${contextMenu.left}px`,
                  ...(contextMenu.openBelow
                    ? { top: `${contextMenu.anchorY}px` }
                    : { bottom: `${contextMenu.anchorY}px` }),
                  maxHeight: `${contextMenu.maxHeight}px`,
                }}
                className="fixed w-[248px] max-w-[calc(100vw-24px)] overflow-y-auto overscroll-contain bg-white dark:bg-[#1F2C3A] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 p-2 z-10"
              >
                <div className="flex items-center justify-between gap-1 pb-2 mb-1.5 border-b border-slate-100 dark:border-slate-700/80">
                  {(!isCtxMine || isAdmin) && (
                    <motion.button
                      whileHover={{ scale: 1.3 }}
                      whileTap={{ scale: 0.9 }}
                      title={t.starReactionTitle}
                      onClick={() => {
                        setContextMenu(null);
                        setStarReactTargetMsg(activeContextMsg);
                      }}
                      className="w-7 h-7 rounded-full bg-amber-500/15 hover:bg-amber-500/25 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <StarEmblem size={16} />
                    </motion.button>
                  )}
                  {QUICK_REACTIONS.map((em) => (
                    <motion.button
                      key={em}
                      whileHover={{ scale: 1.35 }}
                      whileTap={{ scale: 0.9 }}
                      onClick={() => {
                        handleTriggerBurst(activeContextMsg.id, em);
                        toggleMessageReaction(chatId, activeContextMsg, em, currentUser.uid);
                        setContextMenu(null);
                      }}
                      className="w-7 h-7 flex items-center justify-center text-base cursor-pointer shrink-0"
                    >
                      {em}
                    </motion.button>
                  ))}
                </div>

                <div className="space-y-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTo(activeContextMsg);
                      setEditingMsg(null);
                      setContextMenu(null);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <Reply className="w-3.5 h-3.5" />
                    <span>{t.reply}</span>
                  </button>

                  {!activeContextMsg.isViewOnce && activeContextMsg.attachmentType !== 'gift' && (
                    <button
                      type="button"
                      onClick={() => {
                        setForwardMsg(activeContextMsg);
                        setContextMenu(null);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Forward className="w-3.5 h-3.5" />
                      <span>{t.forward}</span>
                    </button>
                  )}

                  {canPost && (
                    <button
                      type="button"
                      onClick={() => {
                        if (chat?.pinnedMessageId === activeContextMsg.id) {
                          unpinChatMessage(chatId);
                        } else {
                          const preview =
                            ctxBodyText ||
                            (activeContextMsg.attachmentType === 'voice'
                              ? t.voiceShort
                              : activeContextMsg.attachmentType === 'audio'
                              ? `🎵 ${activeContextMsg.attachmentName || t.musicTrackLabel}`
                              : activeContextMsg.attachmentName || t.msgWord);
                          pinChatMessage(chatId, activeContextMsg.id, preview);
                        }
                        setContextMenu(null);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      {chat?.pinnedMessageId === activeContextMsg.id ? (
                        <>
                          <PinOff className="w-3.5 h-3.5" />
                          <span>{t.unpin}</span>
                        </>
                      ) : (
                        <>
                          <Pin className="w-3.5 h-3.5" />
                          <span>{t.pinTop}</span>
                        </>
                      )}
                    </button>
                  )}

                  {ctxBodyText && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(ctxBodyText).catch(() => {});
                        setContextMenu(null);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{t.copyText}</span>
                    </button>
                  )}

                  {ctxBodyText &&
                    ctxBodyText !== '...' &&
                    activeContextMsg.attachmentType !== 'boost' &&
                    activeContextMsg.attachmentType !== 'contact' && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerMessageTranslation(activeContextMsg.id, ctxBodyText, lang);
                          setContextMenu(null);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <Languages className="w-3.5 h-3.5 text-[var(--tg-accent)]" />
                        <span>{t.translateAction}</span>
                      </button>
                    )}

                  {isCtxMine &&
                    !activeContextMsg.isEncryptedPayload &&
                    activeContextMsg.text &&
                    activeContextMsg.attachmentType !== 'poll' &&
                    activeContextMsg.attachmentType !== 'gift' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMsg(activeContextMsg);
                          setReplyTo(null);
                          setText(activeContextMsg.text);
                          setContextMenu(null);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>{t.editMsg}</span>
                      </button>
                    )}

                  {canDeleteCtxMsg && (
                    <button
                      type="button"
                      onClick={() => {
                        deleteChatMessage(
                          chatId,
                          activeContextMsg.id,
                          currentUser.uid,
                          activeContextMsg.attachmentChunks || 0
                        );
                        setContextMenu(null);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/15 flex items-center gap-2 text-rose-600 dark:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.deleteMsg}</span>
                    </button>
                  )}
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>
    </main>
  );
}

function VoiceMessagePlayer({
  chatId,
  chatTitle,
  msg,
  isMine,
  onNotify,
}: {
  chatId: string;
  chatTitle: string;
  msg: ChatMessage;
  isMine: boolean;
  onNotify: (message: string) => void;
}) {
  const { t } = useTranslation();
  const {
    track,
    playing: globalPlaying,
    loadingMsgId,
    currentTime: globalCurrentTime,
    duration: globalDuration,
    playbackRate,
    togglePlayMessage,
    cycleSpeed,
    seekTo,
  } = useAudioPlayer();

  const [localTranscript, setLocalTranscript] = useState<string>('');
  const [expanded, setExpanded] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [transcribeError, setTranscribeError] = useState('');
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const cachedTranscript = (msg.transcript || '').trim();
  const effectiveTranscript = cachedTranscript || localTranscript;

  const handleTranscribeClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (transcribing) return;

    if (effectiveTranscript) {
      setTranscribeError('');
      setExpanded((prev) => !prev);
      return;
    }

    setTranscribing(true);
    setTranscribeError('');
    setExpanded(true);

    try {
      let audioSrc = msg.attachmentData || (await downloadMessageAttachment(chatId, msg));
      if (!audioSrc) {
        setTranscribeError(t.transcribeErr);
        return;
      }

      const wasEncrypted = isEncryptedMediaPayload(audioSrc);
      if (wasEncrypted) {
        const key = getInMemoryChatKey(chatId);
        const decrypted = await decryptAttachmentData(audioSrc, key, chatId);
        if (!decrypted.ok || !decrypted.value) {
          setTranscribeError(t.decryptWrongKey);
          return;
        }
        audioSrc = decrypted.value;
      }

      const result = await transcribeVoiceAudio(audioSrc, msg.attachmentMime);
      if (!result) {
        setTranscribeError(t.transcribeEmpty);
        return;
      }

      setLocalTranscript(result);
      // Never persist decrypted transcripts for E2EE voice messages.
      if (!msg.isEncryptedPayload && !wasEncrypted) {
        void saveMessageTranscript(chatId, msg.id, result);
      }
    } catch (err) {
      const serverMsg = err instanceof Error ? err.message : '';
      setTranscribeError(serverMsg && serverMsg.length < 180 ? serverMsg : t.transcribeErr);
    } finally {
      setTranscribing(false);
    }
  };

  const handleCopyTranscript = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!effectiveTranscript) return;
    try {
      await navigator.clipboard.writeText(effectiveTranscript);
      setCopied(true);
      onNotify(t.transcriptCopied);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const initialSec = msg.attachmentName.startsWith('voice:')
    ? Number(msg.attachmentName.slice(6)) || 0
    : 0;

  const isCurrent = track?.msgId === msg.id;
  const playing = isCurrent && globalPlaying;
  const loadingAudio = loadingMsgId === msg.id;
  const currentTime = isCurrent ? globalCurrentTime : 0;
  const duration = isCurrent && globalDuration > 0 ? globalDuration : initialSec;

  const bars = React.useMemo(() => {
    const out: number[] = [];
    let hash = 0;
    for (let i = 0; i < msg.id.length; i++) {
      hash = (hash * 31 + msg.id.charCodeAt(i)) >>> 0;
    }
    for (let i = 0; i < 24; i++) {
      hash = (hash * 1664525 + 1013904223) >>> 0;
      out.push(28 + (hash % 72));
    }
    return out;
  }, [msg.id]);

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="min-w-[215px] sm:min-w-[250px] max-w-[320px] py-0.5"
    >
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void togglePlayMessage({
              chatId,
              chatTitle,
              msg,
              preloadedSrc: msg.attachmentData || undefined,
            });
          }}
          aria-label={playing ? t.pauseVoice : t.playVoice}
          className="w-10 h-10 rounded-full bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          {loadingAudio ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : playing ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current translate-x-[1px]" />
          )}
        </button>

        <div className="flex-1 min-w-0">
          <div
            dir="ltr"
            onClick={(e) => {
              e.stopPropagation();
              if (!isCurrent || duration <= 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
              seekTo(ratio * duration);
            }}
            className="flex items-center gap-[2px] h-7 cursor-pointer"
          >
            {bars.map((heightPct, idx) => {
              const barRatio = (idx + 1) / bars.length;
              const active = barRatio <= progress;
              return (
                <span
                  key={idx}
                  className={`flex-1 rounded-full transition-colors ${
                    active
                      ? 'bg-[var(--tg-accent)]'
                      : isMine
                      ? 'bg-emerald-900/20 dark:bg-white/25'
                      : 'bg-slate-300 dark:bg-white/25'
                  }`}
                  style={{ height: `${heightPct}%` }}
                />
              );
            })}
          </div>

          <div className="mt-0.5 flex items-center justify-between gap-1.5 text-[11px] font-mono-nums text-slate-500 dark:text-[#7F91A4]">
            <span>
              {playing || currentTime > 0
                ? `${formatAudioDuration(currentTime)} / ${formatAudioDuration(duration)}`
                : formatAudioDuration(duration)}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleTranscribeClick}
                disabled={transcribing}
                title={
                  transcribing
                    ? t.transcribingVoice
                    : effectiveTranscript
                    ? expanded
                      ? t.hideTranscript
                      : t.showTranscript
                    : t.transcribeVoiceBtn
                }
                aria-label={
                  effectiveTranscript
                    ? expanded
                      ? t.hideTranscript
                      : t.showTranscript
                    : t.transcribeVoiceBtn
                }
                aria-expanded={expanded}
                dir="ltr"
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold flex items-center gap-0.5 cursor-pointer transition-colors disabled:opacity-70 ${
                  expanded || effectiveTranscript
                    ? 'bg-[var(--tg-accent)]/18 text-[var(--tg-accent)] hover:bg-[var(--tg-accent)]/26'
                    : 'bg-black/6 dark:bg-white/10 hover:bg-black/12 dark:hover:bg-white/16 text-slate-600 dark:text-[#B8C7D6]'
                }`}
              >
                {transcribing ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <>
                    <Captions className="w-3 h-3" />
                    <span>→A</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  cycleSpeed();
                }}
                title={t.speedCycleHint}
                aria-label={t.speedCycleHint}
                className="px-1.5 py-0.5 rounded-md bg-black/6 dark:bg-white/10 hover:bg-black/10 text-[10px] font-semibold cursor-pointer"
              >
                {playbackRate}x
              </button>
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="voice-transcript"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div
              className={`mt-2 rounded-lg border px-2.5 py-2 text-[12.5px] leading-relaxed ${
                isMine
                  ? 'border-emerald-900/12 bg-emerald-900/[0.04] text-slate-800 dark:border-white/12 dark:bg-white/[0.06] dark:text-[#E7F0F9]'
                  : 'border-slate-200/80 bg-slate-50/90 text-slate-800 dark:border-white/10 dark:bg-black/20 dark:text-[#E7F0F9]'
              }`}
            >
              {transcribing ? (
                <div className="flex items-center gap-2 text-[11.5px] text-slate-500 dark:text-[#98AFC4]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--tg-accent)] shrink-0" />
                  <span>{t.transcribingVoice}</span>
                </div>
              ) : transcribeError ? (
                <div className="flex items-center justify-between gap-2 text-[11.5px] text-rose-600 dark:text-rose-300">
                  <span dir="auto" className="min-w-0 break-words">
                    {transcribeError}
                  </span>
                  <button
                    type="button"
                    onClick={handleTranscribeClick}
                    className="shrink-0 px-2 py-0.5 rounded bg-rose-500/12 hover:bg-rose-500/20 text-[10.5px] font-medium cursor-pointer"
                  >
                    ↻
                  </button>
                </div>
              ) : (
                <>
                  <div className="mb-1 flex items-center justify-between gap-2 text-[10px] font-medium text-slate-500 dark:text-[#7F91A4]">
                    <span className="flex items-center gap-1">
                      <Captions className="w-3 h-3 text-[var(--tg-accent)]" />
                      {t.transcriptLabel}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleCopyTranscript}
                        title={t.copyText}
                        aria-label={t.copyText}
                        className="p-0.5 rounded hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer"
                      >
                        {copied ? (
                          <Check className="w-3 h-3 text-emerald-500" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpanded(false);
                        }}
                        title={t.hideTranscript}
                        aria-label={t.hideTranscript}
                        className="p-0.5 rounded hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <p dir="auto" className="whitespace-pre-wrap break-words select-text">
                    {effectiveTranscript}
                  </p>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function BurstParticles({ emoji }: { emoji: string }) {
  const offsets = [
    { x: -34, y: -38, r: -25 },
    { x: 0, y: -52, r: 0 },
    { x: 34, y: -38, r: 25 },
    { x: -46, y: -10, r: -40 },
    { x: 46, y: -10, r: 40 },
  ];
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      {offsets.map((o, i) => (
        <motion.span
          key={i}
          initial={{ opacity: 1, x: 0, y: 0, scale: 0.6 }}
          animate={{ opacity: 0, x: o.x, y: o.y, rotate: o.r, scale: 1.2 }}
          transition={{ duration: 0.75, ease: 'easeOut' }}
          className="absolute text-xl"
        >
          {emoji}
        </motion.span>
      ))}
    </div>
  );
}

function MusicMessagePlayer({
  chatId,
  chatTitle,
  currentUid,
  msg,
  isMine,
  queueMsgs,
  onNotify,
  onProfileUpdated,
}: {
  chatId: string;
  chatTitle: string;
  currentUid: string;
  msg: ChatMessage;
  isMine: boolean;
  queueMsgs: ChatMessage[];
  onNotify: (msg: string) => void;
  onProfileUpdated?: (partial: Partial<UserProfile>) => void;
}) {
  const { t } = useTranslation();
  const {
    track,
    playing: globalPlaying,
    loadingMsgId,
    currentTime: globalCurrentTime,
    duration: globalDuration,
    togglePlayMessage,
    seekTo,
  } = useAudioPlayer();

  const [savingToProfile, setSavingToProfile] = useState(false);
  const [savedToProfile, setSavedToProfile] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const meta = extractAudioMessageMeta(msg);
  const isCurrent = track?.msgId === msg.id;
  const playing = isCurrent && globalPlaying;
  const loadingAudio = loadingMsgId === msg.id;
  const currentTime = isCurrent ? globalCurrentTime : 0;
  const duration = isCurrent && globalDuration > 0 ? globalDuration : meta.duration;
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const handleSaveToProfile = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (savingToProfile || savedToProfile) return;
    setSavingToProfile(true);
    try {
      let audioData = await downloadMessageAttachment(chatId, msg);
      if (audioData && isEncryptedMediaPayload(audioData)) {
        const key = getInMemoryChatKey(chatId);
        if (!key) throw new Error(t.decryptWrongKey || 'E2EE key required');
        const dec = await decryptAttachmentData(audioData, key, chatId);
        if (!dec.ok) throw new Error(t.decryptWrongKey || 'Invalid E2EE key');
        audioData = dec.value;
      }
      if (!audioData) throw new Error(t.errUnexpected);
      const detectedDur =
        duration > 0 ? duration : await getAudioDurationFromFileOrUrl(audioData);
      const created = await addProfileMusicTrack({
        uid: currentUid,
        title: meta.title,
        artist: meta.artist,
        duration: detectedDur,
        mime: msg.attachmentMime.split('|')[0] || 'audio/mpeg',
        size: msg.attachmentSize,
        audioData,
        coverData: msg.attachmentCover || '',
        pinToProfile: true,
      });
      onProfileUpdated?.({
        profileMusicTrackId: created.id,
        profileMusicTitle: created.title,
        profileMusicArtist: created.artist,
        profileMusicDuration: created.duration,
        profileMusicCover: created.coverData || '',
      });
      setSavedToProfile(true);
      onNotify(t.addedToProfileMusicMsg);
    } catch (err) {
      onNotify(extractReadableError(err, t.errUnexpected));
    } finally {
      setSavingToProfile(false);
    }
  };

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (downloading) return;
    setDownloading(true);
    try {
      let dataUrl = await downloadMessageAttachment(chatId, msg);
      if (dataUrl && isEncryptedMediaPayload(dataUrl)) {
        const key = getInMemoryChatKey(chatId);
        if (!key) {
          onNotify(t.decryptWrongKey || 'E2EE key required');
          return;
        }
        const dec = await decryptAttachmentData(dataUrl, key, chatId);
        if (!dec.ok) {
          onNotify(t.decryptWrongKey || 'Invalid E2EE key');
          return;
        }
        dataUrl = dec.value;
      }
      if (dataUrl) {
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = `${meta.title || 'music'}.mp3`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="mb-1.5 min-w-[235px] max-w-[320px] p-2.5 rounded-2xl bg-black/5 dark:bg-white/8 border border-black/8 dark:border-white/10 space-y-2"
    >
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void togglePlayMessage({
              chatId,
              chatTitle,
              msg,
              preloadedSrc: msg.attachmentData || undefined,
              queueMsgs,
            });
          }}
          aria-label={playing ? t.pauseVoice : t.playVoice}
          className="relative w-12 h-12 rounded-xl bg-gradient-to-br from-rose-500 via-[var(--tg-accent)] to-indigo-500 text-white shadow-sm flex items-center justify-center shrink-0 cursor-pointer hover:brightness-105 transition overflow-hidden"
        >
          {msg.attachmentCover && (
            <img
              src={msg.attachmentCover}
              alt={meta.title}
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
          <span
            className={`relative z-10 w-full h-full flex items-center justify-center ${
              msg.attachmentCover ? 'bg-black/35' : ''
            }`}
          >
            {loadingAudio ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : playing ? (
              <Pause className="w-4.5 h-4.5 fill-current" />
            ) : (
              <Play className="w-4.5 h-4.5 fill-current translate-x-[1px]" />
            )}
          </span>
          {playing && (
            <Disc3 className="w-3.5 h-3.5 absolute bottom-0.5 end-0.5 z-20 text-amber-200 animate-spin drop-shadow" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
            {meta.title}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] truncate">
            {meta.artist || t.musicTrackLabel}
          </div>
          <div className="mt-1 flex items-center gap-2 text-[10px] font-mono-nums text-slate-500 dark:text-[#7F91A4]">
            <span>
              {duration > 0
                ? playing || currentTime > 0
                  ? `${formatAudioDuration(currentTime)} / ${formatAudioDuration(duration)}`
                  : formatAudioDuration(duration)
                : '🎵'}
            </span>
            {msg.attachmentSize > 0 && (
              <>
                <span>•</span>
                <span>{formatBytes(msg.attachmentSize)}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={savingToProfile}
            onClick={handleSaveToProfile}
            title={savedToProfile ? t.pinnedProfileMusicBadge : t.addMusicToProfileBtn}
            aria-label={t.addMusicToProfileBtn}
            className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              savedToProfile
                ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                : 'bg-black/6 dark:bg-white/10 hover:bg-[var(--tg-accent-soft)] text-[var(--tg-accent)]'
            }`}
          >
            {savingToProfile ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : savedToProfile ? (
              <Check className="w-4 h-4" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownload}
            title={t.download}
            aria-label={t.download}
            className="w-8 h-8 rounded-full bg-black/6 dark:bg-white/10 hover:bg-black/10 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
          >
            {downloading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Scrubbable progress track */}
      <div
        dir="ltr"
        onClick={(e) => {
          e.stopPropagation();
          if (!isCurrent || duration <= 0) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
          seekTo(ratio * duration);
        }}
        className={`h-1.5 w-full rounded-full overflow-hidden cursor-pointer ${
          isMine ? 'bg-emerald-900/20 dark:bg-white/20' : 'bg-slate-300 dark:bg-white/20'
        }`}
      >
        <div
          className="h-full bg-[var(--tg-accent)] transition-all duration-100"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
}


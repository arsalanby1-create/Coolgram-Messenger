import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Film,
  Image as ImageIcon,
  Loader2,
  Plus,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Story, StoryView, UserProfile } from '../types/messenger';
import {
  createStory,
  deleteStory,
  getUserProfile,
  loadActiveStories,
  loadStoryVideoData,
  loadStoryViews,
  markStoryViewed,
  sendChatMessage,
  startDirectChat,
} from '../lib/messengerService';
import { compressImageFile, dataUrlToBlobUrl, readVideoFileAsDataUrl } from '../lib/media';
import { Avatar, PremiumBadge, VerifiedBadge } from './Badges';
import { useTranslation } from '../lib/i18n';

const STORY_GRADIENTS = [
  'linear-gradient(135deg, #2B7CD3 0%, #6C5CE7 100%)',
  'linear-gradient(135deg, #00B4DB 0%, #0083B0 100%)',
  'linear-gradient(135deg, #F857A6 0%, #FF5858 100%)',
  'linear-gradient(135deg, #11998E 0%, #38EF7D 100%)',
  'linear-gradient(135deg, #F7971E 0%, #FFD200 100%)',
  'linear-gradient(135deg, #1E293B 0%, #0F172A 100%)',
];

const STORY_REACTIONS = ['❤️', '🔥', '😍', '👏', '😂'];

function readSeenStoryIds(uid: string): Set<string> {
  try {
    const raw = localStorage.getItem(`cg_seen_stories_${uid}`);
    const arr = raw ? (JSON.parse(raw) as string[]) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function writeSeenStoryIds(uid: string, ids: Set<string>): void {
  try {
    localStorage.setItem(
      `cg_seen_stories_${uid}`,
      JSON.stringify(Array.from(ids).slice(-120))
    );
  } catch {
    // Ignore
  }
}

interface StoriesBarProps {
  currentUser: UserProfile;
  onOpenDirectChat: (chatId: string) => void;
}

export function StoriesBar({ currentUser, onOpenDirectChat }: StoriesBarProps) {
  const { t, isRtl, locale } = useTranslation();
  const [stories, setStories] = useState<Story[]>([]);
  const [seenIds, setSeenIds] = useState<Set<string>>(() =>
    readSeenStoryIds(currentUser.uid)
  );
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [viewerAuthorId, setViewerAuthorId] = useState<string | null>(null);
  const [viewerStoryIdx, setViewerStoryIdx] = useState(0);

  // Creator state
  const [storyText, setStoryText] = useState('');
  const [storyImage, setStoryImage] = useState('');
  const [storyVideo, setStoryVideo] = useState('');
  const [storyGradient, setStoryGradient] = useState(STORY_GRADIENTS[0]);
  const [creatorErr, setCreatorErr] = useState('');
  const [publishing, setPublishing] = useState(false);

  // Viewer interactive state
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replyToast, setReplyToast] = useState('');
  const [viewsModalOpen, setViewsModalOpen] = useState(false);
  const [storyViews, setStoryViews] = useState<StoryView[]>([]);
  const [loadingViews, setLoadingViews] = useState(false);
  const [paused, setPaused] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  const [activeVideoSrc, setActiveVideoSrc] = useState('');
  const [loadingStoryVideo, setLoadingStoryVideo] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const viewerVideoRef = useRef<HTMLVideoElement | null>(null);

  const refreshStories = async () => {
    try {
      const list = await loadActiveStories(currentUser.uid);
      setStories(list);
    } catch {
      // Keep existing stories on transient fetch error
    }
  };

  useEffect(() => {
    const bootTimer = window.setTimeout(() => {
      void refreshStories();
    }, 450);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshStories();
      }
    }, 90_000);
    return () => {
      window.clearTimeout(bootTimer);
      window.clearInterval(timer);
    };
  }, [currentUser.uid]);

  const groupedAuthors = useMemo(() => {
    const map = new Map<
      string,
      {
        authorId: string;
        authorName: string;
        authorAvatar: string;
        authorVerified: boolean;
        authorPremiumEmoji: string;
        items: Story[];
        hasUnseen: boolean;
      }
    >();

    for (const s of stories) {
      const existing = map.get(s.authorId);
      const unseen = s.authorId !== currentUser.uid && !seenIds.has(s.id);
      if (existing) {
        existing.items.push(s);
        if (unseen) existing.hasUnseen = true;
      } else {
        map.set(s.authorId, {
          authorId: s.authorId,
          authorName: s.authorName,
          authorAvatar: s.authorAvatar,
          authorVerified: s.authorVerified,
          authorPremiumEmoji: s.authorPremiumEmoji,
          items: [s],
          hasUnseen: unseen,
        });
      }
    }

    const arr = Array.from(map.values());
    arr.sort((a, b) => {
      if (a.authorId === currentUser.uid) return -1;
      if (b.authorId === currentUser.uid) return 1;
      if (a.hasUnseen !== b.hasUnseen) return a.hasUnseen ? -1 : 1;
      return 0;
    });
    return arr;
  }, [stories, seenIds, currentUser.uid]);

  const ownGroup = groupedAuthors.find((g) => g.authorId === currentUser.uid);
  const otherGroups = groupedAuthors.filter((g) => g.authorId !== currentUser.uid);
  const activeGroup = groupedAuthors.find((g) => g.authorId === viewerAuthorId) || null;
  const activeStory = activeGroup?.items[viewerStoryIdx] || null;

  // Mark story viewed & load video chunks if needed
  useEffect(() => {
    setReplyText('');
    setReplyToast('');
    setPaused(false);
    setActiveVideoSrc('');
    setLoadingStoryVideo(false);
    if (!activeStory) return;
    setSeenIds((prev) => {
      if (prev.has(activeStory.id)) return prev;
      const next = new Set(prev);
      next.add(activeStory.id);
      writeSeenStoryIds(currentUser.uid, next);
      return next;
    });
    if (activeStory.authorId !== currentUser.uid) {
      void markStoryViewed(activeStory, currentUser);
    }
    let createdBlobUrl = '';
    if (activeStory.mediaType === 'video') {
      let cancelled = false;
      setLoadingStoryVideo(true);
      void loadStoryVideoData(activeStory)
        .then((src) => {
          if (!cancelled && src) {
            const blobUrl = dataUrlToBlobUrl(src);
            if (blobUrl.startsWith('blob:')) createdBlobUrl = blobUrl;
            setActiveVideoSrc(blobUrl);
          }
        })
        .finally(() => {
          if (!cancelled) setLoadingStoryVideo(false);
        });
      return () => {
        cancelled = true;
        if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
      };
    }
  }, [activeStory?.id]);

  // Sync play/pause on active video element
  useEffect(() => {
    const vid = viewerVideoRef.current;
    if (!vid || !activeVideoSrc) return;
    if (paused || viewsModalOpen) {
      vid.pause();
    } else {
      vid.play().catch(() => {
        if (!vid.muted) {
          vid.muted = true;
          setVideoMuted(true);
          vid.play().catch(() => {});
        }
      });
    }
  }, [paused, viewsModalOpen, activeVideoSrc]);

  const handleNextStoryRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!activeGroup || !activeStory || paused || viewsModalOpen) return;
    if (activeStory.mediaType === 'video') return;
    const timer = window.setTimeout(() => {
      handleNextStoryRef.current();
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [activeGroup?.authorId, viewerStoryIdx, paused, viewsModalOpen, activeStory?.mediaType]);

  const handleNextStory = () => {
    if (!activeGroup) return;
    if (viewerStoryIdx + 1 < activeGroup.items.length) {
      setViewerStoryIdx((i) => i + 1);
      return;
    }
    const groupIdx = groupedAuthors.findIndex(
      (g) => g.authorId === activeGroup.authorId
    );
    if (groupIdx >= 0 && groupIdx + 1 < groupedAuthors.length) {
      setViewerAuthorId(groupedAuthors[groupIdx + 1].authorId);
      setViewerStoryIdx(0);
    } else {
      setViewerAuthorId(null);
      setViewerStoryIdx(0);
    }
  };
  handleNextStoryRef.current = handleNextStory;

  const handlePrevStory = () => {
    if (!activeGroup) return;
    if (viewerStoryIdx > 0) {
      setViewerStoryIdx((i) => i - 1);
      return;
    }
    const groupIdx = groupedAuthors.findIndex(
      (g) => g.authorId === activeGroup.authorId
    );
    if (groupIdx > 0) {
      const prevGroup = groupedAuthors[groupIdx - 1];
      setViewerAuthorId(prevGroup.authorId);
      setViewerStoryIdx(Math.max(0, prevGroup.items.length - 1));
    }
  };

  const handlePublishStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storyText.trim() && !storyImage && !storyVideo) {
      setCreatorErr(t.storyTextOrMediaErr);
      return;
    }
    setCreatorErr('');
    setPublishing(true);
    try {
      await createStory({
        author: currentUser,
        mediaType: storyVideo ? 'video' : storyImage ? 'image' : 'text',
        text: storyText,
        bgGradient: storyGradient,
        imageData: storyImage,
        videoData: storyVideo,
      });
      setStoryText('');
      setStoryImage('');
      setStoryVideo('');
      setCreatorOpen(false);
      await refreshStories();
    } catch (err: unknown) {
      setCreatorErr(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setPublishing(false);
    }
  };

  const handleSendStoryReply = async (content: string) => {
    if (!activeStory || !content.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      const targetUser = await getUserProfile(activeStory.authorId);
      if (!targetUser) return;
      const cid = await startDirectChat(currentUser, targetUser);
      const quote = activeStory.text ? ` (${activeStory.text.slice(0, 45)})` : '';
      await sendChatMessage({
        chatId: cid,
        chatType: 'direct',
        sender: currentUser,
        peerUid: targetUser.uid,
        text: `📸 ${t.storiesTitle}${quote}:\n${content.trim()}`,
        attachmentType: 'none',
        attachmentName: '',
        attachmentMime: '',
        attachmentSize: 0,
        attachmentData: '',
        isEncryptedPayload: false,
      });
      setReplyText('');
      setReplyToast(t.storyReplySent);
      window.setTimeout(() => setReplyToast(''), 1800);
    } catch {
      setReplyToast(t.msgSendFailed);
      window.setTimeout(() => setReplyToast(''), 2500);
    } finally {
      setSendingReply(false);
    }
  };

  const handleOpenViews = async () => {
    if (!activeStory) return;
    setViewsModalOpen(true);
    setLoadingViews(true);
    try {
      const list = await loadStoryViews(activeStory.id);
      setStoryViews(list);
    } finally {
      setLoadingViews(false);
    }
  };

  return (
    <>
      <div className="px-3 py-2 border-b border-slate-100 dark:border-[#101921] flex items-center gap-3 overflow-x-auto no-scrollbar shrink-0">
        {/* Current User Story / Add Story */}
        <div className="flex flex-col items-center gap-1 shrink-0 w-14">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (ownGroup && ownGroup.items.length > 0) {
                  setViewerAuthorId(currentUser.uid);
                  setViewerStoryIdx(0);
                } else {
                  setCreatorOpen(true);
                }
              }}
              className={`w-12 h-12 rounded-full p-0.5 cursor-pointer transition-transform active:scale-95 ${
                ownGroup
                  ? 'bg-gradient-to-tr from-[#3390EC] via-[#6C5CE7] to-[#2DD4BF]'
                  : 'bg-slate-200 dark:bg-[#242F3D]'
              }`}
            >
              <div className="w-full h-full rounded-full bg-white dark:bg-[#17212B] p-0.5 flex items-center justify-center overflow-hidden">
                <Avatar
                  src={currentUser.avatarUrl}
                  name={currentUser.displayName}
                  size="sm"
                />
              </div>
            </button>
            <button
              type="button"
              aria-label={t.addStory}
              onClick={(e) => {
                e.stopPropagation();
                setCreatorOpen(true);
              }}
              className="absolute -bottom-0.5 -end-0.5 w-5 h-5 rounded-full bg-[var(--tg-accent)] text-white border-2 border-white dark:border-[#17212B] flex items-center justify-center shadow-xs cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
          <span className="text-[10px] font-medium text-slate-600 dark:text-[#7F91A4] truncate w-full text-center">
            {ownGroup ? t.yourStory : t.addStory}
          </span>
        </div>

        {/* Active Peer Stories */}
        {otherGroups.map((group) => (
          <button
            key={group.authorId}
            type="button"
            onClick={() => {
              setViewerAuthorId(group.authorId);
              setViewerStoryIdx(0);
            }}
            className="flex flex-col items-center gap-1 shrink-0 w-14 cursor-pointer group"
          >
            <div
              className={`w-12 h-12 rounded-full p-0.5 transition-transform group-active:scale-95 ${
                group.hasUnseen
                  ? 'bg-gradient-to-tr from-[#3390EC] via-[#8B5CF6] to-[#EC4899]'
                  : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <div className="w-full h-full rounded-full bg-white dark:bg-[#17212B] p-0.5 flex items-center justify-center overflow-hidden">
                <Avatar
                  src={group.authorAvatar}
                  name={group.authorName}
                  size="sm"
                />
              </div>
            </div>
            <span className="text-[10px] font-medium text-slate-700 dark:text-slate-300 truncate w-full text-center">
              {group.authorName.split(' ')[0]}
            </span>
          </button>
        ))}
      </div>

      {/* Story Creator Modal */}
      <AnimatePresence>
        {creatorOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !publishing && setCreatorOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="relative w-full max-w-md bg-white dark:bg-[#17212B] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden z-10 flex flex-col max-h-[90vh]"
            >
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t.storyModalTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setCreatorOpen(false)}
                  className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handlePublishStory} className="p-5 space-y-4 overflow-y-auto">
                {/* Live Story Card Preview */}
                <div
                  style={{ background: storyGradient }}
                  className="relative h-64 rounded-2xl overflow-hidden flex items-center justify-center p-5 text-center shadow-inner"
                >
                  {storyImage && (
                    <img
                      src={storyImage}
                      alt=""
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                  {storyVideo && (
                    <video
                      src={storyVideo}
                      autoPlay
                      muted
                      loop
                      playsInline
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                  <div className="relative z-10 w-full">
                    <textarea
                      rows={3}
                      maxLength={300}
                      value={storyText}
                      onChange={(e) => setStoryText(e.target.value)}
                      placeholder={t.storyTextPlaceholder}
                      className={`w-full text-center text-white placeholder:text-white/75 font-semibold text-base bg-transparent focus:outline-none resize-none ${
                        storyImage || storyVideo ? 'bg-black/40 rounded-xl p-3 backdrop-blur-xs' : ''
                      }`}
                    />
                  </div>
                  {(storyImage || storyVideo) && (
                    <button
                      type="button"
                      onClick={() => {
                        setStoryImage('');
                        setStoryVideo('');
                      }}
                      className="absolute top-3 end-3 z-20 w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Gradient, Photo & Video Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {STORY_GRADIENTS.map((grad) => (
                      <button
                        key={grad}
                        type="button"
                        onClick={() => setStoryGradient(grad)}
                        style={{ background: grad }}
                        className={`w-7 h-7 rounded-full cursor-pointer transition-transform ${
                          storyGradient === grad
                            ? 'ring-2 ring-[var(--tg-accent)] ring-offset-2 dark:ring-offset-[#17212B] scale-110'
                            : ''
                        }`}
                      />
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImageIcon className="w-4 h-4 text-[var(--tg-accent)]" />
                      <span>{t.storyImageLabel}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => videoInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Film className="w-4 h-4 text-violet-500" />
                      <span>{t.storyVideoLabel}</span>
                    </button>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      try {
                        const comp = await compressImageFile(f, 1080, 420000);
                        setStoryVideo('');
                        setStoryImage(comp.dataUrl);
                        setCreatorErr('');
                      } catch (err: unknown) {
                        setCreatorErr(
                          err instanceof Error ? err.message : t.errImageUpload
                        );
                      }
                    }}
                    className="hidden"
                  />
                  <input
                    ref={videoInputRef}
                    type="file"
                    accept="video/*"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      try {
                        const vid = await readVideoFileAsDataUrl(f, 8 * 1024 * 1024);
                        setStoryImage('');
                        setStoryVideo(vid.dataUrl);
                        setCreatorErr('');
                      } catch (err: unknown) {
                        setCreatorErr(
                          err instanceof Error ? err.message : t.videoPrepErr
                        );
                      }
                    }}
                    className="hidden"
                  />
                </div>

                {creatorErr && (
                  <div className="text-xs text-rose-500">{creatorErr}</div>
                )}

                <button
                  type="submit"
                  disabled={publishing}
                  className="w-full h-11 rounded-xl bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
                >
                  {publishing && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{t.publishStory}</span>
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Fullscreen Story Viewer Modal */}
      <AnimatePresence>
        {activeGroup && activeStory && (
          <div className="fixed inset-0 z-[70] bg-black/95 flex items-center justify-center">
            <div
              onMouseDown={() => setPaused(true)}
              onMouseUp={() => setPaused(false)}
              onMouseLeave={() => setPaused(false)}
              onTouchStart={() => setPaused(true)}
              onTouchEnd={() => setPaused(false)}
              className="relative w-full max-w-md h-[100dvh] sm:h-[88vh] sm:rounded-3xl overflow-hidden flex flex-col justify-between shadow-2xl"
              style={{
                background: activeStory.bgGradient || STORY_GRADIENTS[0],
              }}
            >
              {activeStory.imageData && (
                <img
                  src={activeStory.imageData}
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover"
                />
              )}

              {activeStory.mediaType === 'video' && (
                activeVideoSrc ? (
                  <video
                    ref={viewerVideoRef}
                    src={activeVideoSrc}
                    autoPlay
                    muted={videoMuted}
                    playsInline
                    preload="auto"
                    onEnded={() => handleNextStory()}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                ) : loadingStoryVideo ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/50 z-10">
                    <Loader2 className="w-8 h-8 animate-spin text-white" />
                  </div>
                ) : null
              )}

              {/* Top Progress Bars & Header */}
              <div className="relative z-20 p-4 bg-gradient-to-b from-black/70 via-black/30 to-transparent space-y-3">
                <div className="flex gap-1" dir="ltr">
                  {activeGroup.items.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex-1 h-1 rounded-full bg-white/30 overflow-hidden"
                    >
                      <div
                        className={`h-full bg-white transition-all duration-300 ${
                          idx < viewerStoryIdx
                            ? 'w-full'
                            : idx === viewerStoryIdx
                            ? 'w-full animate-pulse'
                            : 'w-0'
                        }`}
                      />
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2 text-white">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      src={activeStory.authorAvatar}
                      name={activeStory.authorName}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 text-sm font-bold truncate">
                        <span className="truncate">{activeStory.authorName}</span>
                        {activeStory.authorVerified && <VerifiedBadge size={14} />}
                        {activeStory.authorPremiumEmoji && (
                          <PremiumBadge emoji={activeStory.authorPremiumEmoji} size={13} />
                        )}
                      </div>
                      <div className="text-[11px] text-white/75 font-mono-nums">
                        {activeStory.createdAt
                          ? activeStory.createdAt.toDate().toLocaleTimeString(locale, {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {activeStory.mediaType === 'video' && (
                      <button
                        type="button"
                        aria-label={videoMuted ? t.unmuteVideo : t.muteVideo}
                        onClick={(e) => {
                          e.stopPropagation();
                          setVideoMuted((m) => !m);
                        }}
                        className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                      >
                        {videoMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      </button>
                    )}
                    {activeStory.authorId === currentUser.uid && (
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          await deleteStory(activeStory.id, activeStory.videoChunks || 0);
                          setViewerAuthorId(null);
                          await refreshStories();
                        }}
                        className="w-9 h-9 rounded-full bg-white/15 hover:bg-rose-500/80 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setViewerAuthorId(null);
                        setViewsModalOpen(false);
                      }}
                      className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Center Caption + Tap Zones */}
              <div className="relative z-10 flex-1 flex items-center justify-center px-6 text-center">
                <button
                  type="button"
                  aria-label="Previous story"
                  onClick={(e) => {
                    e.stopPropagation();
                    isRtl ? handleNextStory() : handlePrevStory();
                  }}
                  className="absolute inset-y-0 start-0 w-1/4 flex items-center justify-start ps-2 opacity-0 hover:opacity-100 transition-opacity text-white/80 cursor-pointer"
                >
                  {isRtl ? <ChevronRight className="w-7 h-7" /> : <ChevronLeft className="w-7 h-7" />}
                </button>

                {activeStory.text && (
                  <p
                    className={`text-white text-lg font-semibold leading-relaxed drop-shadow-md ${
                      activeStory.imageData || activeStory.mediaType === 'video'
                        ? 'px-4 py-2.5 rounded-2xl bg-black/45 backdrop-blur-xs'
                        : ''
                    }`}
                  >
                    {activeStory.text}
                  </p>
                )}

                <button
                  type="button"
                  aria-label="Next story"
                  onClick={(e) => {
                    e.stopPropagation();
                    isRtl ? handlePrevStory() : handleNextStory();
                  }}
                  className="absolute inset-y-0 end-0 w-1/4 flex items-center justify-end pe-2 opacity-0 hover:opacity-100 transition-opacity text-white/80 cursor-pointer"
                >
                  {isRtl ? <ChevronLeft className="w-7 h-7" /> : <ChevronRight className="w-7 h-7" />}
                </button>
              </div>

              {/* Footer: Viewer count (own) OR Reply + Reactions */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative z-20 p-4 bg-gradient-to-t from-black/80 via-black/45 to-transparent space-y-2.5"
              >
                {replyToast && (
                  <div className="text-center text-xs font-medium text-emerald-300">
                    {replyToast}
                  </div>
                )}

                {activeStory.authorId === currentUser.uid ? (
                  <button
                    type="button"
                    onClick={handleOpenViews}
                    className="w-full h-11 rounded-2xl bg-white/15 hover:bg-white/25 backdrop-blur-md text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                    <span className="font-mono-nums">
                      {activeStory.viewsCount} {t.storyViewCountUnit}
                    </span>
                  </button>
                ) : (
                  <>
                    <div className="flex items-center justify-center gap-2">
                      {STORY_REACTIONS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => handleSendStoryReply(em)}
                          className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/30 text-lg flex items-center justify-center cursor-pointer transition-transform active:scale-125"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSendStoryReply(replyText);
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        maxLength={250}
                        value={replyText}
                        onFocus={() => setPaused(true)}
                        onBlur={() => setPaused(false)}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder={t.replyToStoryPlaceholder}
                        className="flex-1 h-10 px-4 rounded-full bg-white/15 backdrop-blur-md text-white placeholder:text-white/70 text-xs focus:outline-none border border-white/20"
                      />
                      <button
                        type="submit"
                        disabled={sendingReply || !replyText.trim()}
                        className="w-10 h-10 rounded-full bg-[var(--tg-accent)] text-white flex items-center justify-center shrink-0 disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  </>
                )}
              </div>

              {/* Views Sheet */}
              {viewsModalOpen && (
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    setViewsModalOpen(false);
                  }}
                  className="absolute inset-0 z-30 bg-black/65 flex items-end"
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="w-full max-h-[65%] bg-white dark:bg-[#17212B] rounded-t-3xl p-4 flex flex-col"
                  >
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <Eye className="w-4 h-4 text-[var(--tg-accent)]" />
                        <span>
                          {t.storyViews} ({storyViews.length})
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setViewsModalOpen(false)}
                        className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-4 h-4 text-slate-500" />
                      </button>
                    </div>
                    <div className="flex-1 overflow-y-auto py-2 space-y-1.5">
                      {loadingViews ? (
                        <div className="py-8 flex justify-center">
                          <Loader2 className="w-5 h-5 animate-spin text-[var(--tg-accent)]" />
                        </div>
                      ) : storyViews.length === 0 ? (
                        <div className="py-8 text-center text-xs text-slate-500">
                          {t.noViewsYet}
                        </div>
                      ) : (
                        storyViews.map((v) => (
                          <button
                            key={v.uid}
                            type="button"
                            onClick={async () => {
                              const prof = await getUserProfile(v.uid);
                              if (prof) {
                                const cid = await startDirectChat(currentUser, prof);
                                setViewsModalOpen(false);
                                setViewerAuthorId(null);
                                onOpenDirectChat(cid);
                              }
                            }}
                            className="w-full p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-between text-start cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5">
                              <Avatar
                                src={v.viewerAvatar}
                                name={v.viewerName}
                                size="sm"
                              />
                              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                {v.viewerName}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-400 font-mono-nums">
                              {v.viewedAt
                                ? v.viewedAt.toDate().toLocaleTimeString(locale, {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : ''}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

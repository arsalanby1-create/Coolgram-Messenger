import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AtSign,
  Ban,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Disc3,
  FileText,
  Gift,
  Loader2,
  MessageCircle,
  Music,
  Palette,
  Pause,
  Pin,
  PinOff,
  Play,
  Plus,
  Trash2,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { db, extractReadableError } from '../lib/firebase';
import type {
  AccentColor,
  GiftUnboxingPayload,
  OwnedNftGift,
  ProfileMusicTrack,
  UserProfile,
} from '../types/messenger';
import {
  addProfileMusicTrack,
  deleteProfileMusicTrack,
  downloadProfileMusicData,
  getDirectChatId,
  isUsernameAvailable,
  loadUserNftGifts,
  loadUserProfileMusic,
  pinProfileMusicTrack,
  setProfileThemeBackdrop,
  updateOwnProfile,
} from '../lib/messengerService';
import { NFT_BACKDROPS, getCatalogItemById, getLocalizedCatalogTitle } from '../lib/starsCatalog';
import { formatLastSeenText } from '../lib/settings';
import {
  compressImageFile,
  formatAudioDuration,
  formatBytes,
  getAudioDurationFromFileOrUrl,
  parseAudioFileTitleArtist,
  readBinaryFileAsDataUrl,
} from '../lib/media';
import { extractAudioMetadata } from '../lib/audioMetadata';
import { useAudioPlayer } from '../lib/audioPlayer';
import { Avatar, PremiumBadge, VerifiedBadge } from './Badges';
import { FeaturedGiftBadge, NftArtwork, StarEmblem } from './NftArtwork';
import { useTranslation } from '../lib/i18n';
import { SharedMediaTabs } from './SharedMediaTabs';

interface ProfileModalProps {
  open: boolean;
  currentUser: UserProfile;
  targetUser: UserProfile | null; // null = edit own profile
  isBlocked?: boolean;
  onToggleBlock?: (uid: string) => void;
  onProfileUpdated?: (partial: Partial<UserProfile>) => void;
  onClose: () => void;
  onStartChatWithUser: (user: UserProfile) => void;
  onOpenStarsStore?: (opts?: {
    recipient?: UserProfile | null;
    tab?: 'market' | 'p2p' | 'collection' | 'sendStars';
  }) => void;
  onUnboxGift?: (payload: GiftUnboxingPayload) => void;
}

export function ProfileModal({
  open,
  currentUser,
  targetUser,
  isBlocked = false,
  onToggleBlock,
  onProfileUpdated,
  onClose,
  onStartChatWithUser,
  onOpenStarsStore,
  onUnboxGift,
}: ProfileModalProps) {
  const { t, lang } = useTranslation();
  const {
    track: activeAudioTrack,
    playing: globalAudioPlaying,
    loadingMsgId: loadingAudioId,
    togglePlayProfileTrack,
  } = useAudioPlayer();
  const isOwn = !targetUser || targetUser.uid === currentUser.uid;
  const profileUid = targetUser?.uid || currentUser.uid;
  const [livePeerProfile, setLivePeerProfile] = useState<UserProfile | null>(null);
  const profile = isOwn
    ? currentUser
    : livePeerProfile && livePeerProfile.uid === profileUid
    ? livePeerProfile
    : targetUser || currentUser;
  const themeBackdrop = profile.profileThemeBackdrop ? NFT_BACKDROPS[profile.profileThemeBackdrop] : null;

  const [profileGifts, setProfileGifts] = useState<OwnedNftGift[]>([]);
  const [loadingProfileGifts, setLoadingProfileGifts] = useState(false);

  const [profileTracks, setProfileTracks] = useState<ProfileMusicTrack[]>([]);
  const [loadingProfileMusic, setLoadingProfileMusic] = useState(false);
  const [musicPlaylistOpen, setMusicPlaylistOpen] = useState(false);
  const [addMusicOpen, setAddMusicOpen] = useState(false);
  const [pickedAudioFile, setPickedAudioFile] = useState<File | null>(null);
  const [pickedAudioDuration, setPickedAudioDuration] = useState(0);
  const [pickedCoverData, setPickedCoverData] = useState('');
  const [musicTitleInput, setMusicTitleInput] = useState('');
  const [musicArtistInput, setMusicArtistInput] = useState('');
  const [uploadingMusic, setUploadingMusic] = useState(false);
  const [uploadProgressPct, setUploadProgressPct] = useState(0);
  const [musicNotice, setMusicNotice] = useState('');
  const [musicError, setMusicError] = useState('');
  const [musicBusyId, setMusicBusyId] = useState<string | null>(null);
  const [optimisticPinnedTrack, setOptimisticPinnedTrack] = useState<ProfileMusicTrack | null | undefined>(
    undefined
  );
  const [savedTrackIds, setSavedTrackIds] = useState<Set<string>>(() => new Set());
  const musicInputRef = useRef<HTMLInputElement | null>(null);
  const selectedMusicFileRef = useRef<File | null>(null);
  const preloadedAudioPromiseRef = useRef<{
    file: File;
    promise: Promise<{ dataUrl: string; mime: string; size: number }>;
  } | null>(null);

  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [username, setUsername] = useState(currentUser.username);
  const [bio, setBio] = useState(currentUser.bio);
  const [birthday, setBirthday] = useState(currentUser.birthday);
  const [avatarUrl, setAvatarUrl] = useState(currentUser.avatarUrl);
  const [isPublicDirectory, setIsPublicDirectory] = useState(
    currentUser.isPublicDirectory
  );
  const [accentColor, setAccentColor] = useState<AccentColor>(
    currentUser.accentColor
  );
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('available');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedToast, setSavedToast] = useState(false);
  const wasOpenRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!open) {
      setLivePeerProfile(null);
      return;
    }
    let cancelled = false;
    setLoadingProfileGifts(true);
    setLoadingProfileMusic(true);
    setMusicNotice('');
    setMusicError('');
    setAddMusicOpen(false);
    setPickedAudioFile(null);
    setPickedAudioDuration(0);
    setPickedCoverData('');
    setUploadProgressPct(0);
    setOptimisticPinnedTrack(undefined);
    selectedMusicFileRef.current = null;
    preloadedAudioPromiseRef.current = null;
    setLivePeerProfile(isOwn ? null : targetUser);

    loadUserNftGifts(profileUid)
      .then((gifts) => {
        if (!cancelled) setProfileGifts(gifts);
      })
      .catch(() => {
        if (!cancelled) setProfileGifts([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingProfileGifts(false);
      });

    // Live subscription to peer's profile doc so starsBalance/bio/birthday/avatar/pinned music stay up to date
    const unsubUser = !isOwn
      ? onSnapshot(
          doc(db, 'users', profileUid),
          (snap) => {
            if (!cancelled && snap.exists()) {
              setLivePeerProfile(snap.data() as UserProfile);
            }
          },
          () => {}
        )
      : () => {};

    // Live subscription to profileMusic collection + server-first initial fetch
    const musicQ = query(
      collection(db, 'users', profileUid, 'profileMusic'),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const unsubMusic = onSnapshot(
      musicQ,
      (snap) => {
        if (cancelled) return;
        setProfileTracks(snap.docs.map((d) => d.data() as ProfileMusicTrack));
        if (!snap.metadata.fromCache) {
          setLoadingProfileMusic(false);
        }
      },
      (err) => {
        if (!cancelled) {
          setMusicError(extractReadableError(err, t.errUnexpected));
          setLoadingProfileMusic(false);
        }
      }
    );

    loadUserProfileMusic(profileUid)
      .then((tracks) => {
        if (!cancelled) setProfileTracks(tracks);
      })
      .catch((err) => {
        if (!cancelled) {
          setMusicError(extractReadableError(err, t.errUnexpected));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingProfileMusic(false);
      });

    return () => {
      cancelled = true;
      unsubUser();
      unsubMusic();
    };
  }, [open, profileUid, isOwn]);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!open) {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      return;
    }
    if (justOpened && isOwn) {
      setDisplayName(currentUser.displayName);
      setUsername(currentUser.username);
      setBio(currentUser.bio);
      setBirthday(currentUser.birthday);
      setAvatarUrl(currentUser.avatarUrl);
      setIsPublicDirectory(currentUser.isPublicDirectory);
      setAccentColor(currentUser.accentColor);
      setError('');
      setSavedToast(false);
      setSaving(false);
    }
  }, [open, isOwn, currentUser]);

  useEffect(() => {
    if (!open || !isOwn) return;
    const clean = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,32}$/.test(clean)) {
      setUsernameStatus('invalid');
      return;
    }
    if (clean === currentUser.username) {
      setUsernameStatus('available');
      return;
    }
    setUsernameStatus('checking');
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const ok = await isUsernameAvailable(clean, currentUser.uid);
        if (!cancelled) {
          setUsernameStatus(ok ? 'available' : 'taken');
        }
      } catch {
        if (!cancelled) {
          setUsernameStatus('idle');
        }
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, open, isOwn, currentUser.username, currentUser.uid]);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 360, 45000);
      setAvatarUrl(compressed.dataUrl);
      setError('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t.errImageUpload);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError('');

    const cleanName = displayName.trim();
    const cleanUsername = username.trim().toLowerCase();
    if (!cleanName || !/^[a-z0-9_]{3,32}$/.test(cleanUsername)) {
      setUsernameStatus(/^[a-z0-9_]{3,32}$/.test(cleanUsername) ? usernameStatus : 'invalid');
      setError(t.invalidUsernamePick);
      return;
    }
    if (usernameStatus === 'taken' || usernameStatus === 'invalid') {
      setError(t.invalidUsernamePick);
      return;
    }

    setSaving(true);

    const finishSuccess = () => {
      if (!mountedRef.current) return;
      onProfileUpdated?.({
        displayName: cleanName,
        username: cleanUsername,
        bio: bio.trim(),
        birthday: birthday.trim(),
        ...(avatarUrl !== currentUser.avatarUrl ? { avatarUrl } : {}),
        isPublicDirectory,
        accentColor,
      });
      setSaving(false);
      setSavedToast(true);
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) onClose();
      }, 550);
    };

    try {
      if (cleanUsername !== currentUser.username && usernameStatus !== 'available') {
        const available = await isUsernameAvailable(cleanUsername, currentUser.uid);
        if (!available) {
          if (mountedRef.current) {
            setUsernameStatus('taken');
            setError(t.invalidUsernamePick);
            setSaving(false);
          }
          return;
        }
        if (mountedRef.current) setUsernameStatus('available');
      }

      await updateOwnProfile(currentUser.uid, currentUser.username, {
        displayName: cleanName,
        username: cleanUsername,
        bio,
        birthday,
        avatarUrl: avatarUrl !== currentUser.avatarUrl ? avatarUrl : undefined,
        isPublicDirectory,
        accentColor,
      });
      finishSuccess();
    } catch (err: unknown) {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      if (mountedRef.current) {
        setSaving(false);
        setSavedToast(false);
        setError(extractReadableError(err, t.saveChangesErr));
      }
    }
  };

  const maxMusicBytes = currentUser.isPremiumDemo ? 30 * 1024 * 1024 : 25 * 1024 * 1024;
  const effectivePinnedId =
    optimisticPinnedTrack !== undefined
      ? optimisticPinnedTrack?.id || ''
      : profile.profileMusicTrackId || '';
  const fallbackPinnedMetaTrack: ProfileMusicTrack | null =
    profile.profileMusicTrackId && profile.profileMusicTitle
      ? {
          id: profile.profileMusicTrackId,
          uid: profile.uid,
          title: profile.profileMusicTitle,
          artist: profile.profileMusicArtist || '',
          duration: profile.profileMusicDuration || 0,
          mime: 'audio/mpeg',
          size: 0,
          audioData: '',
          coverData: profile.profileMusicCover || '',
          createdAt: null,
        }
      : null;
  const pinnedTrack =
    optimisticPinnedTrack !== undefined
      ? optimisticPinnedTrack
      : profileTracks.find((tr) => tr.id === effectivePinnedId) ||
        profileTracks[0] ||
        fallbackPinnedMetaTrack;

  const handleSelectProfileAudioFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMusicError('');
    setMusicNotice('');
    if (file.size > maxMusicBytes) {
      setMusicError(`${t.fileTooLargeErr} (${formatBytes(maxMusicBytes)})`);
      return;
    }
    const parsed = parseAudioFileTitleArtist(file.name);
    selectedMusicFileRef.current = file;
    preloadedAudioPromiseRef.current = {
      file,
      promise: readBinaryFileAsDataUrl(file, maxMusicBytes),
    };
    setPickedAudioFile(file);
    setPickedAudioDuration(0);
    setPickedCoverData('');
    setUploadProgressPct(0);
    setMusicTitleInput(parsed.title);
    setMusicArtistInput(parsed.artist);
    setAddMusicOpen(true);

    void Promise.all([extractAudioMetadata(file), getAudioDurationFromFileOrUrl(file)])
      .then(([meta, dur]) => {
        if (!mountedRef.current || selectedMusicFileRef.current !== file) return;
        if (meta.title) setMusicTitleInput(meta.title);
        if (meta.artist) setMusicArtistInput(meta.artist);
        if (meta.coverData) setPickedCoverData(meta.coverData);
        if (dur > 0) setPickedAudioDuration(dur);
      })
      .catch(() => {});
  };

  const handleUploadProfileMusic = async () => {
    if (!pickedAudioFile || uploadingMusic) return;
    setMusicError('');
    setMusicNotice('');
    setUploadingMusic(true);
    setUploadProgressPct(3);
    try {
      const readPromise =
        preloadedAudioPromiseRef.current?.file === pickedAudioFile
          ? preloadedAudioPromiseRef.current.promise
          : readBinaryFileAsDataUrl(pickedAudioFile, maxMusicBytes);
      const [loaded, dur] = await Promise.all([
        readPromise,
        pickedAudioDuration > 0
          ? Promise.resolve(pickedAudioDuration)
          : getAudioDurationFromFileOrUrl(pickedAudioFile),
      ]);
      if (mountedRef.current) setUploadProgressPct(8);
      const created = await addProfileMusicTrack({
        uid: currentUser.uid,
        title: musicTitleInput.trim() || pickedAudioFile.name,
        artist: musicArtistInput.trim(),
        duration: dur,
        mime: loaded.mime || pickedAudioFile.type || 'audio/mpeg',
        size: loaded.size,
        audioData: loaded.dataUrl,
        coverData: pickedCoverData,
        pinToProfile: true,
        onUploadProgress: (pct) => {
          if (mountedRef.current) setUploadProgressPct(pct);
        },
      });
      if (mountedRef.current) {
        onProfileUpdated?.({
          profileMusicTrackId: created.id,
          profileMusicTitle: created.title,
          profileMusicArtist: created.artist,
          profileMusicDuration: created.duration,
          profileMusicCover: created.coverData || '',
        });
        setProfileTracks((prev) =>
          prev.some((item) => item.id === created.id) ? prev : [created, ...prev]
        );
        setOptimisticPinnedTrack(created);
        setMusicPlaylistOpen(true);
        setPickedAudioFile(null);
        setPickedAudioDuration(0);
        setPickedCoverData('');
        selectedMusicFileRef.current = null;
        preloadedAudioPromiseRef.current = null;
        setMusicTitleInput('');
        setMusicArtistInput('');
        setAddMusicOpen(false);
        setMusicNotice(t.uploadCompletedTitle);
      }
    } catch (err) {
      if (mountedRef.current) {
        setMusicError(extractReadableError(err, t.errUnexpected));
      }
    } finally {
      if (mountedRef.current) {
        setUploadingMusic(false);
        setUploadProgressPct(0);
      }
    }
  };

  const handleSavePeerTrackToMyProfile = async (tr: ProfileMusicTrack) => {
    if (musicBusyId === tr.id || savedTrackIds.has(tr.id)) return;
    setMusicBusyId(tr.id);
    setMusicError('');
    setMusicNotice('');
    try {
      const audioData = await downloadProfileMusicData(profile.uid, tr);
      if (!audioData) throw new Error(t.errUnexpected);
      const created = await addProfileMusicTrack({
        uid: currentUser.uid,
        title: tr.title,
        artist: tr.artist,
        duration: tr.duration,
        mime: tr.mime,
        size: tr.size,
        audioData,
        coverData: tr.coverData || '',
        pinToProfile: true,
      });
      onProfileUpdated?.({
        profileMusicTrackId: created.id,
        profileMusicTitle: created.title,
        profileMusicArtist: created.artist,
        profileMusicDuration: created.duration,
        profileMusicCover: created.coverData || '',
      });
      setSavedTrackIds((prev) => {
        const next = new Set(prev);
        next.add(tr.id);
        return next;
      });
      setMusicNotice(t.addedToProfileMusicMsg);
    } catch (err) {
      setMusicError(extractReadableError(err, t.errUnexpected));
    } finally {
      setMusicBusyId(null);
    }
  };

  const renderProfileMusicSection = () => {
    const hasFeaturedMeta = Boolean(
      pinnedTrack || (optimisticPinnedTrack === undefined && profile.profileMusicTitle)
    );
    if (!isOwn && !hasFeaturedMeta && !loadingProfileMusic && !musicError && profileTracks.length === 0) {
      return null;
    }

    const featuredTitle = pinnedTrack?.title || profile.profileMusicTitle || '';
    const featuredArtist = pinnedTrack?.artist || profile.profileMusicArtist || '';
    const featuredDuration = pinnedTrack?.duration ?? profile.profileMusicDuration ?? 0;
    const featuredCover =
      pinnedTrack?.coverData ||
      (optimisticPinnedTrack === undefined ? profile.profileMusicCover : '') ||
      '';
    const isFeaturedPlaying = Boolean(
      pinnedTrack && activeAudioTrack?.msgId === pinnedTrack.id && globalAudioPlaying
    );
    const isFeaturedLoading = Boolean(pinnedTrack && loadingAudioId === pinnedTrack.id);

    return (
      <div className="space-y-2">
        {/* Featured Telegram Profile Music Bar */}
        {hasFeaturedMeta && (
          <div className="rounded-2xl px-3 py-2.5 bg-gradient-to-r from-[var(--tg-accent-soft)] via-rose-500/8 to-indigo-500/8 border border-[var(--tg-accent)]/20 flex items-center gap-2.5">
            <button
              type="button"
              disabled={!pinnedTrack || isFeaturedLoading}
              onClick={() => {
                if (!pinnedTrack) return;
                void togglePlayProfileTrack({
                  uid: profile.uid,
                  ownerName: profile.displayName,
                  track: pinnedTrack,
                  queueTracks: profileTracks,
                });
              }}
              aria-label={isFeaturedPlaying ? t.pauseVoice : t.playVoice}
              className="relative w-11 h-11 rounded-xl bg-gradient-to-br from-rose-500 via-[var(--tg-accent)] to-indigo-500 text-white flex items-center justify-center shrink-0 shadow-xs cursor-pointer disabled:opacity-60 hover:brightness-105 transition overflow-hidden"
            >
              {featuredCover && (
                <img
                  src={featuredCover}
                  alt={featuredTitle || t.coverPreviewAlt}
                  className="absolute inset-0 w-full h-full object-cover"
                />
              )}
              <span
                className={`relative z-10 w-full h-full flex items-center justify-center ${
                  featuredCover ? 'bg-black/35' : ''
                }`}
              >
                {isFeaturedLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isFeaturedPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current translate-x-[0.5px]" />
                )}
              </span>
              {isFeaturedPlaying && (
                <Disc3 className="w-3.5 h-3.5 absolute bottom-0.5 end-0.5 z-20 text-amber-200 animate-spin drop-shadow" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMusicPlaylistOpen((v) => !v)}
              className="min-w-0 flex-1 text-start cursor-pointer"
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white truncate">
                <Music className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                <span className="truncate">{featuredTitle}</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] truncate flex items-center gap-1.5">
                <span className="truncate">{featuredArtist || t.pinnedProfileMusicBadge}</span>
                {featuredDuration > 0 && (
                  <>
                    <span>•</span>
                    <span className="font-mono-nums">{formatAudioDuration(featuredDuration)}</span>
                  </>
                )}
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              {!isOwn && pinnedTrack && (
                <button
                  type="button"
                  disabled={musicBusyId === pinnedTrack.id}
                  onClick={() => void handleSavePeerTrackToMyProfile(pinnedTrack)}
                  title={t.saveToMyProfileBtn}
                  aria-label={t.saveToMyProfileBtn}
                  className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                    savedTrackIds.has(pinnedTrack.id)
                      ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                      : 'bg-white/70 dark:bg-[#17212B] hover:bg-[var(--tg-accent)] hover:text-white text-[var(--tg-accent)]'
                  }`}
                >
                  {musicBusyId === pinnedTrack.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : savedTrackIds.has(pinnedTrack.id) ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setMusicPlaylistOpen((v) => !v)}
                className="px-2 h-8 rounded-full bg-white/70 dark:bg-[#17212B] text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1 cursor-pointer"
              >
                <span className="font-mono-nums">{profileTracks.length}</span>
                {musicPlaylistOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        )}

        {/* Own Profile Quick Add Music Header */}
        {isOwn && (
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => setMusicPlaylistOpen((v) => !v)}
              className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Music className="w-3.5 h-3.5 text-rose-500" />
              <span>
                {t.profileMusicSectionTitle} ({profileTracks.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => musicInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t.addMusicToProfileBtn}</span>
            </button>
          </div>
        )}

        <input
          ref={musicInputRef}
          type="file"
          accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac"
          onChange={handleSelectProfileAudioFile}
          className="hidden"
        />

        {musicError && (
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs">
            {musicError}
          </div>
        )}
        {musicNotice && (
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{musicNotice}</span>
          </div>
        )}

        {/* Upload Selected Audio Track Panel (Own Profile) */}
        {isOwn && addMusicOpen && pickedAudioFile && (
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                {pickedCoverData ? (
                  <img
                    src={pickedCoverData}
                    alt={t.coverPreviewAlt}
                    className="w-12 h-12 rounded-xl object-cover shrink-0 shadow-xs border border-black/10 dark:border-white/10"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-rose-500 via-[var(--tg-accent)] to-indigo-500 text-white flex items-center justify-center shrink-0">
                    <Music className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-800 dark:text-white truncate">
                    {pickedAudioFile.name}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-nums flex items-center gap-1.5 mt-0.5">
                    <span>{formatBytes(pickedAudioFile.size)}</span>
                    {pickedAudioDuration > 0 && (
                      <>
                        <span>•</span>
                        <span>{formatAudioDuration(pickedAudioDuration)}</span>
                      </>
                    )}
                    <span className="opacity-70">
                      ({t.maxUploadSizeHint} {formatBytes(maxMusicBytes)})
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={uploadingMusic}
                onClick={() => {
                  setAddMusicOpen(false);
                  setPickedAudioFile(null);
                  setPickedCoverData('');
                  setPickedAudioDuration(0);
                  selectedMusicFileRef.current = null;
                  preloadedAudioPromiseRef.current = null;
                }}
                className="text-slate-400 hover:text-rose-500 cursor-pointer disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              maxLength={120}
              value={musicTitleInput}
              onChange={(e) => setMusicTitleInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleUploadProfileMusic();
                }
              }}
              placeholder={t.musicTitlePlaceholder}
              className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#17212B] text-xs text-slate-900 dark:text-white focus:outline-none"
            />
            <input
              type="text"
              maxLength={80}
              value={musicArtistInput}
              onChange={(e) => setMusicArtistInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleUploadProfileMusic();
                }
              }}
              placeholder={t.musicArtistPlaceholder}
              className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#17212B] text-xs text-slate-900 dark:text-white focus:outline-none"
            />
            {uploadingMusic && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-[#7F91A4]">
                  <span>{t.uploadingProgressLabel}</span>
                  <span className="font-mono-nums font-bold text-[var(--tg-accent)]">
                    {uploadProgressPct}%
                  </span>
                </div>
                <div dir="ltr" className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#17212B] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-rose-500 to-[var(--tg-accent)] transition-all duration-200"
                    style={{ width: `${Math.max(4, uploadProgressPct)}%` }}
                  />
                </div>
              </div>
            )}
            <button
              type="button"
              disabled={uploadingMusic}
              onClick={() => void handleUploadProfileMusic()}
              className="w-full h-9 rounded-xl bg-gradient-to-r from-rose-500 to-[var(--tg-accent)] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-75"
            >
              {uploadingMusic ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>
                    {t.uploadingMusic} ({uploadProgressPct}%)
                  </span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t.uploadMusicBtn}</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Expandable Profile Music Playlist */}
        {(musicPlaylistOpen || (!hasFeaturedMeta && profileTracks.length > 0)) && (
          <div className="p-2.5 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 space-y-1.5 max-h-52 overflow-y-auto">
            {loadingProfileMusic ? (
              <div className="py-4 flex justify-center">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--tg-accent)]" />
              </div>
            ) : profileTracks.length === 0 ? (
              <div className="py-3 text-center text-[11px] text-slate-400">
                {t.noProfileMusicYet}
              </div>
            ) : (
              profileTracks.map((tr) => {
                const isPinned = effectivePinnedId === tr.id;
                const isPlayingThis = activeAudioTrack?.msgId === tr.id && globalAudioPlaying;
                const isLoadingThis = loadingAudioId === tr.id;
                return (
                  <div
                    key={tr.id}
                    className="p-2 rounded-xl bg-white dark:bg-[#17212B] flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        void togglePlayProfileTrack({
                          uid: profile.uid,
                          ownerName: profile.displayName,
                          track: tr,
                          queueTracks: profileTracks,
                        })
                      }
                      className="flex items-center gap-2 min-w-0 flex-1 text-start cursor-pointer"
                    >
                      <div className="relative w-9 h-9 rounded-lg bg-rose-500 text-white flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                        {tr.coverData && (
                          <img
                            src={tr.coverData}
                            alt={tr.title}
                            className="absolute inset-0 w-full h-full object-cover"
                          />
                        )}
                        <span
                          className={`relative z-10 w-full h-full flex items-center justify-center ${
                            tr.coverData ? 'bg-black/35' : ''
                          }`}
                        >
                          {isLoadingThis ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isPlayingThis ? (
                            <Pause className="w-3.5 h-3.5 fill-current" />
                          ) : (
                            <Play className="w-3.5 h-3.5 fill-current translate-x-[0.5px]" />
                          )}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {tr.title}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate font-mono-nums">
                          {tr.artist ? `${tr.artist} • ` : ''}
                          {tr.duration > 0 ? formatAudioDuration(tr.duration) : formatBytes(tr.size)}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {isOwn ? (
                        <>
                          <button
                            type="button"
                            disabled={musicBusyId === tr.id}
                            onClick={async () => {
                              setMusicBusyId(tr.id);
                              setMusicError('');
                              try {
                                const nextPinned = isPinned ? null : tr;
                                await pinProfileMusicTrack(currentUser.uid, nextPinned);
                                setOptimisticPinnedTrack(nextPinned);
                                onProfileUpdated?.({
                                  profileMusicTrackId: nextPinned ? nextPinned.id : '',
                                  profileMusicTitle: nextPinned ? nextPinned.title : '',
                                  profileMusicArtist: nextPinned ? nextPinned.artist : '',
                                  profileMusicDuration: nextPinned ? nextPinned.duration : 0,
                                  profileMusicCover: nextPinned ? nextPinned.coverData || '' : '',
                                });
                              } catch (err) {
                                setMusicError(
                                  extractReadableError(err, t.errUnexpected)
                                );
                              } finally {
                                setMusicBusyId(null);
                              }
                            }}
                            title={isPinned ? t.unpinProfileMusicBtn : t.pinToProfileMusicBtn}
                            className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                              isPinned
                                ? 'bg-[var(--tg-accent-soft)] text-[var(--tg-accent)]'
                                : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10'
                            }`}
                          >
                            {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            disabled={musicBusyId === tr.id}
                            onClick={async () => {
                              setMusicBusyId(tr.id);
                              setMusicError('');
                              try {
                                await deleteProfileMusicTrack(currentUser.uid, tr, isPinned);
                                const remaining = profileTracks.filter((item) => item.id !== tr.id);
                                setProfileTracks(remaining);
                                if (isPinned) {
                                  setOptimisticPinnedTrack(null);
                                  onProfileUpdated?.({
                                    profileMusicTrackId: '',
                                    profileMusicTitle: '',
                                    profileMusicArtist: '',
                                    profileMusicDuration: 0,
                                    profileMusicCover: '',
                                  });
                                }
                              } catch (err) {
                                setMusicError(
                                  extractReadableError(err, t.errUnexpected)
                                );
                              } finally {
                                setMusicBusyId(null);
                              }
                            }}
                            title={t.deleteMusicBtn}
                            className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={musicBusyId === tr.id}
                          onClick={() => void handleSavePeerTrackToMyProfile(tr)}
                          title={t.saveToMyProfileBtn}
                          className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                            savedTrackIds.has(tr.id)
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'text-[var(--tg-accent)] hover:bg-[var(--tg-accent-soft)]'
                          }`}
                        >
                          {musicBusyId === tr.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : savedTrackIds.has(tr.id) ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <AnimatePresence>
      {open && (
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
                {isOwn ? t.myProfile : t.userInfo}
              </h3>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!isOwn ? (
              <div className="relative p-6 space-y-5 overflow-y-auto">
                {themeBackdrop && (
                  <div
                    className={`pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-br ${themeBackdrop.gradientClass} opacity-85`}
                  >
                    <div className="absolute inset-0 bg-gradient-to-b from-transparent to-white dark:to-[#17212B]" />
                  </div>
                )}
                <div className="relative z-10 flex flex-col items-center text-center">
                  <Avatar
                    src={profile.privacyPhoto === 'nobody' ? '' : profile.avatarUrl}
                    name={profile.displayName}
                    size="xl"
                    isPremium={profile.isPremiumDemo}
                  />
                  <div className="mt-4 flex items-center justify-center flex-wrap gap-1.5 max-w-full">
                    <h4 className="text-xl font-bold text-slate-900 dark:text-white leading-snug truncate max-w-[260px]">
                      {profile.displayName}
                    </h4>
                    {(profile.isVerified ||
                      profile.isPremiumDemo ||
                      profile.featuredGiftEmoji) && (
                      <span className="inline-flex items-center gap-1.5 shrink-0">
                        {profile.isVerified && <VerifiedBadge size={18} />}
                        {profile.isPremiumDemo && (
                          <PremiumBadge emoji={profile.premiumEmoji} size={18} />
                        )}
                        {profile.featuredGiftEmoji && (
                          <FeaturedGiftBadge
                            emoji={profile.featuredGiftEmoji}
                            title={profile.featuredGiftTitle || t.pinnedOnProfileBadge}
                            size={17}
                          />
                        )}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(`@${profile.username}`).catch(() => {})}
                    title={t.copyId}
                    className="mt-0.5 inline-flex items-center gap-1 text-sm text-[var(--tg-accent)] font-latin hover:underline cursor-pointer"
                    dir="ltr"
                  >
                    <span>@{profile.username}</span>
                    <Copy className="w-3 h-3" />
                  </button>
                  <div className="text-xs text-slate-500 dark:text-[#7F91A4] mt-1">
                    {formatLastSeenText(profile.lastSeen, profile.privacyLastSeen || 'everybody', lang)}
                  </div>
                </div>

                {renderProfileMusicSection()}

                <div className="space-y-3 bg-slate-50 dark:bg-[#0E1621] rounded-2xl p-4">
                  <div>
                    <div className="text-[11px] text-slate-400 mb-0.5">{t.bioLabel}</div>
                    <div className="text-sm text-slate-800 dark:text-slate-200">
                      {profile.bio || t.noBio}
                    </div>
                  </div>
                  {profile.birthday && profile.privacyBirthday !== 'nobody' && (
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800">
                      <div className="text-[11px] text-slate-400 mb-0.5">{t.birthdayLabel}</div>
                      <div className="text-sm text-slate-800 dark:text-slate-200">
                        {profile.birthday}
                      </div>
                    </div>
                  )}
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div className="text-[11px] text-slate-400">{t.starsBalanceLabel}</div>
                    <div className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-600 dark:text-amber-400 font-mono-nums">
                      <StarEmblem size={16} />
                      <span>{(profile.starsBalance ?? 0).toLocaleString()}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      onStartChatWithUser(profile);
                      onClose();
                    }}
                    className="flex-1 min-w-[140px] h-11 rounded-xl bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>{t.sendMessage}</span>
                  </button>
                  {onOpenStarsStore && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenStarsStore({ recipient: profile, tab: 'market' });
                      }}
                      className="px-3.5 h-11 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-105 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      <Gift className="w-4 h-4" />
                      <span>{t.giftToFriendBtn}</span>
                    </button>
                  )}
                  {onToggleBlock && (
                    <button
                      type="button"
                      onClick={() => onToggleBlock(profile.uid)}
                      className={`px-4 h-11 rounded-xl border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                        isBlocked
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      <Ban className="w-4 h-4" />
                      <span>{isBlocked ? t.unblock : t.block}</span>
                    </button>
                  )}
                </div>

                {/* User NFT Gift Collection */}
                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      <Gift className="w-4 h-4 text-amber-500" />
                      <span>{t.profileCollectiblesTitle}</span>
                    </div>
                    <span className="text-[11px] font-mono-nums text-slate-400">
                      {profileGifts.length}
                    </span>
                  </div>
                  {loadingProfileGifts ? (
                    <div className="py-4 flex justify-center">
                      <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
                    </div>
                  ) : profileGifts.length === 0 ? (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0E1621] text-[11px] text-slate-500 dark:text-[#7F91A4] text-center">
                      {t.noNftsYet}
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {profileGifts.slice(0, 6).map((g, idx) => {
                        const cat = getCatalogItemById(g.catalogId);
                        const giftTitle = cat
                          ? getLocalizedCatalogTitle(cat, lang)
                          : g.title;
                        const effectiveRarity = cat?.rarity ?? g.rarity;
                        const effectiveBackdrop = cat?.backdrop ?? g.backdrop;
                        return (
                          <motion.div
                            key={g.id}
                            initial={{ opacity: 0, scale: 0.9, y: 8 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            whileHover={{ y: -3, scale: 1.03 }}
                            transition={{
                              type: 'spring',
                              stiffness: 360,
                              damping: 24,
                              delay: Math.min(idx * 0.04, 0.2),
                            }}
                            title={`${giftTitle} #${g.serialNumber}`}
                            onClick={() =>
                              onUnboxGift?.({
                                title: giftTitle,
                                emoji: g.emoji,
                                rarity: effectiveRarity,
                                backdrop: effectiveBackdrop,
                                priceStars: g.priceStars,
                                serialNumber: g.serialNumber,
                                senderName: g.isAnonymous ? t.anonymousSenderLabel : g.senderName,
                                note: g.message,
                                gift: g,
                              })
                            }
                            className={`p-2 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border ${
                              effectiveRarity === 'mythic'
                                ? 'border-cyan-400/50 dark:border-cyan-400/40'
                                : 'border-slate-200/80 dark:border-slate-800'
                            } flex flex-col items-center text-center shadow-xs hover:border-amber-400/50 transition-colors cursor-pointer`}
                          >
                            <NftArtwork
                              emoji={g.emoji}
                              backdrop={effectiveBackdrop}
                              rarity={effectiveRarity}
                              serialNumber={g.serialNumber}
                              size="sm"
                            />
                            <div className="mt-1.5 text-[10px] font-semibold text-slate-800 dark:text-slate-200 truncate w-full">
                              {giftTitle}
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <SharedMediaTabs
                    chatId={getDirectChatId(currentUser.uid, profile.uid)}
                  />
                </div>
              </div>
            ) : (
              <form onSubmit={handleSave} className="relative p-5 space-y-4 overflow-y-auto">
                {themeBackdrop && (
                  <div
                    className={`pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-br ${themeBackdrop.gradientClass} opacity-80`}
                  >
                    <div className="absolute inset-0 bg-gradient-to-b from-transparent to-white dark:to-[#17212B]" />
                  </div>
                )}
                <div className="relative z-10 flex flex-col items-center">
                  <label className="relative cursor-pointer group">
                    <Avatar
                      src={avatarUrl}
                      name={displayName}
                      size="xl"
                      isPremium={currentUser.isPremiumDemo}
                    />
                    <span className="absolute bottom-0 end-0 w-8 h-8 rounded-full bg-[var(--tg-accent)] text-white flex items-center justify-center shadow-md">
                      <Camera className="w-4 h-4" />
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarChange}
                      className="hidden"
                    />
                  </label>
                  <div className="mt-2.5 flex items-center justify-center flex-wrap gap-1.5 max-w-full text-sm font-semibold text-slate-900 dark:text-white">
                    <span className="truncate max-w-[240px] leading-snug">{displayName}</span>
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
                            size={16}
                          />
                        )}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex items-center justify-center flex-wrap gap-1.5">
                    {onOpenStarsStore && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenStarsStore({ tab: 'collection' });
                        }}
                        className="px-3 py-1.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <StarEmblem size={14} />
                        <span>
                          {t.openStarsStoreBtn} ({profileGifts.length})
                        </span>
                      </button>
                    )}
                    {currentUser.profileThemeBackdrop && (
                      <button
                        type="button"
                        onClick={async () => {
                          setError('');
                          try {
                            await setProfileThemeBackdrop(currentUser.uid, '');
                            onProfileUpdated?.({ profileThemeBackdrop: '' });
                          } catch (err) {
                            setError(err instanceof Error ? err.message : t.saveChangesErr);
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-rose-500/15 text-slate-600 dark:text-slate-300 hover:text-rose-500 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Palette className="w-3.5 h-3.5" />
                        <span>{t.clearProfileThemeBtn}</span>
                      </button>
                    )}
                  </div>
                </div>

                {renderProfileMusicSection()}

                {error && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs">
                    {error}
                  </div>
                )}
                {savedToast && (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs">
                    {t.profileSaved}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {t.displayNameLabel}
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute start-3.5 top-3" />
                    <input
                      type="text"
                      required
                      maxLength={64}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full h-10 ps-10 pe-3 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-sm text-slate-900 dark:text-white focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {t.usernameLabel}
                  </label>
                  <div className="relative">
                    <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      required
                      dir="ltr"
                      maxLength={32}
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase())}
                      className="w-full h-10 pl-10 pr-10 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-sm font-latin text-slate-900 dark:text-white focus:outline-none"
                    />
                    <span className="absolute right-3.5 top-3">
                      {usernameStatus === 'checking' && (
                        <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                      )}
                      {usernameStatus === 'available' && (
                        <Check className="w-4 h-4 text-emerald-500" />
                      )}
                      {(usernameStatus === 'taken' || usernameStatus === 'invalid') && (
                        <X className="w-4 h-4 text-rose-500" />
                      )}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      {t.birthdayLabel}
                    </label>
                    <div className="relative">
                      <Calendar className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                      <input
                        type="text"
                        maxLength={20}
                        value={birthday}
                        onChange={(e) => setBirthday(e.target.value)}
                        placeholder="1999/08/05"
                        className="w-full h-10 ps-9 pe-3 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-sm text-slate-900 dark:text-white focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      {t.directoryLabel}
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsPublicDirectory((v) => !v)}
                      className={`w-full h-10 px-3 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                        isPublicDirectory
                          ? 'bg-[var(--tg-accent-soft)] text-[var(--tg-accent)]'
                          : 'bg-slate-100 dark:bg-[#242F3D] text-slate-500'
                      }`}
                    >
                      {isPublicDirectory ? t.publicShort : t.hiddenShort}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {t.bioLabel}
                  </label>
                  <div className="relative">
                    <FileText className="w-4 h-4 text-slate-400 absolute start-3.5 top-3" />
                    <textarea
                      rows={2}
                      maxLength={200}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      className="w-full ps-10 pe-3 py-2 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-sm text-slate-900 dark:text-white focus:outline-none resize-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full h-11 rounded-xl bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : t.saveChanges}
                </button>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

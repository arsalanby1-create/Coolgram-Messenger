import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  Disc3,
  Loader2,
  Mic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  SkipBack,
  SkipForward,
  Timer,
  X,
} from 'lucide-react';
import type { ChatMessage, ProfileMusicTrack } from '../types/messenger';
import { downloadMessageAttachment, downloadProfileMusicData } from './messengerService';
import { decryptAttachmentData, getInMemoryChatKey, isEncryptedMediaPayload } from './crypto';
import { formatAudioDuration } from './media';
import { useTranslation } from './i18n';

export type AudioRepeatMode = 'off' | 'all' | 'one';
export type AudioPlaybackRate = 0.75 | 1 | 1.25 | 1.5 | 2;

const PLAYBACK_RATES: AudioPlaybackRate[] = [0.75, 1, 1.25, 1.5, 2];
const SLEEP_TIMER_PRESETS_MIN = [0, 15, 30, 45, 60];

function readSavedPlaybackRate(): AudioPlaybackRate {
  try {
    const raw = Number(localStorage.getItem('tg_audio_speed'));
    if (PLAYBACK_RATES.includes(raw as AudioPlaybackRate)) {
      return raw as AudioPlaybackRate;
    }
  } catch {
    // Ignore
  }
  return 1;
}

export interface ActiveAudioTrack {
  chatId: string;
  msgId: string;
  senderName: string;
  chatTitle: string;
  duration: number;
  kind: 'voice' | 'music';
  title: string;
  artist: string;
  coverData?: string;
  uid?: string;
}

export type AudioQueueItem =
  | { kind: 'message'; chatId: string; chatTitle: string; msg: ChatMessage }
  | { kind: 'profile'; uid: string; ownerName: string; track: ProfileMusicTrack };

export function extractAudioMessageMeta(msg: ChatMessage): {
  title: string;
  artist: string;
  duration: number;
} {
  let duration = 0;
  if (msg.attachmentName.startsWith('voice:')) {
    duration = Number(msg.attachmentName.slice(6)) || 0;
  } else if (msg.attachmentMime.includes('|')) {
    duration = Number(msg.attachmentMime.split('|')[1]) || 0;
  }

  if (msg.attachmentType !== 'audio') {
    return { title: msg.senderName, artist: '', duration };
  }

  const rawName = (msg.attachmentName || '').trim();
  const emParts = rawName.split(' — ');
  if (emParts.length >= 2) {
    return {
      title: emParts[0].trim(),
      artist: emParts.slice(1).join(' — ').trim(),
      duration,
    };
  }
  const dashParts = rawName.split(' - ');
  if (dashParts.length >= 2) {
    return {
      title: dashParts.slice(1).join(' - ').trim(),
      artist: dashParts[0].trim(),
      duration,
    };
  }
  return {
    title: rawName || 'Music',
    artist: '',
    duration,
  };
}

interface AudioPlayerContextValue {
  track: ActiveAudioTrack | null;
  playing: boolean;
  loadingMsgId: string | null;
  currentTime: number;
  duration: number;
  playbackRate: AudioPlaybackRate;
  repeatMode: AudioRepeatMode;
  sleepTimerSecondsLeft: number | null;
  hasPrev: boolean;
  hasNext: boolean;
  togglePlayMessage: (params: {
    chatId: string;
    chatTitle: string;
    msg: ChatMessage;
    preloadedSrc?: string;
    queueMsgs?: ChatMessage[];
  }) => Promise<void>;
  togglePlayProfileTrack: (params: {
    uid: string;
    ownerName: string;
    track: ProfileMusicTrack;
    queueTracks?: ProfileMusicTrack[];
  }) => Promise<void>;
  togglePlayPause: () => void;
  playNext: () => Promise<void>;
  playPrev: () => Promise<void>;
  toggleRepeat: () => void;
  cycleSpeed: () => void;
  setPlaybackSpeed: (rate: AudioPlaybackRate) => void;
  cycleSleepTimer: () => void;
  seekTo: (seconds: number) => void;
  stopAudio: () => void;
}

const AudioPlayerContext = createContext<AudioPlayerContextValue>({
  track: null,
  playing: false,
  loadingMsgId: null,
  currentTime: 0,
  duration: 0,
  playbackRate: 1,
  repeatMode: 'off',
  sleepTimerSecondsLeft: null,
  hasPrev: false,
  hasNext: false,
  togglePlayMessage: async () => {},
  togglePlayProfileTrack: async () => {},
  togglePlayPause: () => {},
  playNext: async () => {},
  playPrev: async () => {},
  toggleRepeat: () => {},
  cycleSpeed: () => {},
  setPlaybackSpeed: () => {},
  cycleSleepTimer: () => {},
  seekTo: () => {},
  stopAudio: () => {},
});

export function AudioPlayerProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const srcCacheRef = useRef<Map<string, string>>(new Map());
  const [track, setTrack] = useState<ActiveAudioTrack | null>(null);
  const [queue, setQueue] = useState<AudioQueueItem[]>([]);
  const [playing, setPlaying] = useState(false);
  const [loadingMsgId, setLoadingMsgId] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<AudioPlaybackRate>(() => readSavedPlaybackRate());
  const [repeatMode, setRepeatMode] = useState<AudioRepeatMode>('off');
  const [sleepTimerSecondsLeft, setSleepTimerSecondsLeft] = useState<number | null>(null);

  const trackRef = useRef<ActiveAudioTrack | null>(null);
  const queueRef = useRef<AudioQueueItem[]>([]);
  const repeatRef = useRef<AudioRepeatMode>('off');
  const rateRef = useRef<AudioPlaybackRate>(playbackRate);

  trackRef.current = track;
  queueRef.current = queue;
  repeatRef.current = repeatMode;
  rateRef.current = playbackRate;

  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.playbackRate = playbackRate;
    }
    try {
      localStorage.setItem('tg_audio_speed', String(playbackRate));
    } catch {
      // Ignore
    }
  }, [playbackRate]);

  const playRequestIdRef = useRef(0);

  useEffect(() => {
    if (sleepTimerSecondsLeft === null) return;
    if (sleepTimerSecondsLeft <= 0) {
      if (audioRef.current) audioRef.current.pause();
      setPlaying(false);
      setSleepTimerSecondsLeft(null);
      return;
    }
    const id = window.setInterval(() => {
      setSleepTimerSecondsLeft((prev) => {
        if (prev === null) return null;
        return Math.max(0, prev - 1);
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimerSecondsLeft]);

  const stopAudio = useCallback(() => {
    playRequestIdRef.current += 1;
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    setPlaying(false);
    setTrack(null);
    setQueue([]);
    setCurrentTime(0);
    setDuration(0);
    setSleepTimerSecondsLeft(null);
  }, []);

  const playQueueItemDirect = useCallback(async (item: AudioQueueItem, preloadedSrc?: string) => {
    const el = audioRef.current;
    if (!el) return;

    const reqId = ++playRequestIdRef.current;
    const itemId = item.kind === 'message' ? item.msg.id : item.track.id;
    let src =
      preloadedSrc ||
      (item.kind === 'message' ? item.msg.attachmentData : item.track.audioData) ||
      srcCacheRef.current.get(itemId) ||
      '';

    const isEncrypted = isEncryptedMediaPayload(src);
    if (!src) {
      setLoadingMsgId(itemId);
      try {
        src =
          item.kind === 'message'
            ? await downloadMessageAttachment(item.chatId, item.msg)
            : await downloadProfileMusicData(item.uid, item.track);
        if (src && !isEncryptedMediaPayload(src)) {
          srcCacheRef.current.set(itemId, src);
        }
      } catch {
        return;
      } finally {
        setLoadingMsgId((prev) => (prev === itemId ? null : prev));
      }
    }
    if (!src || playRequestIdRef.current !== reqId) return;

    if (item.kind === 'message' && (isEncrypted || isEncryptedMediaPayload(src))) {
      const key = getInMemoryChatKey(item.chatId);
      if (!key) return;
      const dec = await decryptAttachmentData(src, key, item.chatId);
      if (!dec.ok || playRequestIdRef.current !== reqId) return;
      src = dec.value;
    }

    if (item.kind === 'message') {
      const meta = extractAudioMessageMeta(item.msg);
      const isMusic = item.msg.attachmentType === 'audio';
      setTrack({
        chatId: item.chatId,
        msgId: item.msg.id,
        senderName: item.msg.senderName,
        chatTitle: item.chatTitle,
        duration: meta.duration,
        kind: isMusic ? 'music' : 'voice',
        title: isMusic ? meta.title : item.msg.senderName,
        artist: isMusic ? meta.artist : item.chatTitle,
        coverData: isMusic ? (item.msg.attachmentCover || '') : '',
      });
      setCurrentTime(0);
      setDuration(meta.duration);
    } else {
      setTrack({
        chatId: '',
        msgId: item.track.id,
        senderName: item.track.artist || item.ownerName,
        chatTitle: item.ownerName,
        duration: item.track.duration || 0,
        kind: 'music',
        title: item.track.title,
        artist: item.track.artist || item.ownerName,
        coverData: item.track.coverData || '',
        uid: item.uid,
      });
      setCurrentTime(0);
      setDuration(item.track.duration || 0);
    }

    if (el.src !== src) {
      el.src = src;
      el.load();
    }
    el.playbackRate = rateRef.current;
    try {
      await el.play();
    } catch {
      setPlaying(false);
    }
  }, []);

  const togglePlayMessage = useCallback(
    async ({
      chatId,
      chatTitle,
      msg,
      preloadedSrc,
      queueMsgs,
    }: {
      chatId: string;
      chatTitle: string;
      msg: ChatMessage;
      preloadedSrc?: string;
      queueMsgs?: ChatMessage[];
    }) => {
      const el = audioRef.current;
      if (!el || loadingMsgId === msg.id) return;

      if (trackRef.current?.msgId === msg.id && el.src) {
        if (playing) {
          el.pause();
        } else {
          el.playbackRate = rateRef.current;
          await el.play().catch(() => setPlaying(false));
        }
        return;
      }

      const nextQueue: AudioQueueItem[] =
        queueMsgs && queueMsgs.length > 0
          ? queueMsgs.map((m) => ({ kind: 'message', chatId, chatTitle, msg: m }))
          : [{ kind: 'message', chatId, chatTitle, msg }];
      setQueue(nextQueue);

      await playQueueItemDirect({ kind: 'message', chatId, chatTitle, msg }, preloadedSrc);
    },
    [loadingMsgId, playing, playQueueItemDirect]
  );

  const togglePlayProfileTrack = useCallback(
    async ({
      uid,
      ownerName,
      track: profileTrack,
      queueTracks,
    }: {
      uid: string;
      ownerName: string;
      track: ProfileMusicTrack;
      queueTracks?: ProfileMusicTrack[];
    }) => {
      const el = audioRef.current;
      if (!el || loadingMsgId === profileTrack.id) return;

      if (trackRef.current?.msgId === profileTrack.id && el.src) {
        if (playing) {
          el.pause();
        } else {
          el.playbackRate = rateRef.current;
          await el.play().catch(() => setPlaying(false));
        }
        return;
      }

      const nextQueue: AudioQueueItem[] =
        queueTracks && queueTracks.length > 0
          ? queueTracks.map((tr) => ({ kind: 'profile', uid, ownerName, track: tr }))
          : [{ kind: 'profile', uid, ownerName, track: profileTrack }];
      setQueue(nextQueue);

      await playQueueItemDirect({ kind: 'profile', uid, ownerName, track: profileTrack });
    },
    [loadingMsgId, playing, playQueueItemDirect]
  );

  const currentIdx = track
    ? queue.findIndex((item) => (item.kind === 'message' ? item.msg.id : item.track.id) === track.msgId)
    : -1;
  const hasPrev = queue.length > 1 && (currentIdx > 0 || repeatMode === 'all');
  const hasNext = queue.length > 1 && (currentIdx >= 0 && (currentIdx < queue.length - 1 || repeatMode === 'all'));

  const playNext = useCallback(async () => {
    const q = queueRef.current;
    const active = trackRef.current;
    if (!active || q.length <= 1) return;
    const idx = q.findIndex((item) => (item.kind === 'message' ? item.msg.id : item.track.id) === active.msgId);
    if (idx === -1) return;
    const nextIdx = idx < q.length - 1 ? idx + 1 : repeatRef.current === 'all' ? 0 : -1;
    if (nextIdx >= 0 && q[nextIdx]) {
      await playQueueItemDirect(q[nextIdx]);
    }
  }, [playQueueItemDirect]);

  const playPrev = useCallback(async () => {
    const el = audioRef.current;
    if (el && el.currentTime > 3) {
      el.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const q = queueRef.current;
    const active = trackRef.current;
    if (!active || q.length <= 1) return;
    const idx = q.findIndex((item) => (item.kind === 'message' ? item.msg.id : item.track.id) === active.msgId);
    if (idx === -1) return;
    const prevIdx = idx > 0 ? idx - 1 : repeatRef.current === 'all' ? q.length - 1 : -1;
    if (prevIdx >= 0 && q[prevIdx]) {
      await playQueueItemDirect(q[prevIdx]);
    }
  }, [playQueueItemDirect]);

  const toggleRepeat = useCallback(() => {
    setRepeatMode((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const togglePlayPause = () => {
    const el = audioRef.current;
    if (!el || !track) return;
    if (playing) {
      el.pause();
    } else {
      el.playbackRate = playbackRate;
      el.play().catch(() => setPlaying(false));
    }
  };

  const setPlaybackSpeed = useCallback((rate: AudioPlaybackRate) => {
    setPlaybackRate(rate);
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  }, []);

  const cycleSpeed = useCallback(() => {
    const nextOrder: AudioPlaybackRate[] = [1, 1.25, 1.5, 2, 0.75];
    const idx = nextOrder.indexOf(rateRef.current);
    const next = nextOrder[(idx + 1) % nextOrder.length];
    setPlaybackSpeed(next);
  }, [setPlaybackSpeed]);

  const cycleSleepTimer = useCallback(() => {
    setSleepTimerSecondsLeft((prev) => {
      if (prev === null) return SLEEP_TIMER_PRESETS_MIN[1] * 60;
      const minsLeft = Math.ceil(prev / 60);
      const nextPreset = SLEEP_TIMER_PRESETS_MIN.find((m) => m > minsLeft);
      if (!nextPreset) return null;
      return nextPreset * 60;
    });
  }, []);

  const seekTo = (seconds: number) => {
    const el = audioRef.current;
    if (!el || !track) return;
    const clamped = Math.max(0, Math.min(duration || 0, seconds));
    el.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const handleTrackEnded = () => {
    const el = audioRef.current;
    if (repeatRef.current === 'one' && el) {
      el.currentTime = 0;
      setCurrentTime(0);
      el.play().catch(() => setPlaying(false));
      return;
    }
    const q = queueRef.current;
    const active = trackRef.current;
    if (active && q.length > 1) {
      const idx = q.findIndex((item) => (item.kind === 'message' ? item.msg.id : item.track.id) === active.msgId);
      const nextIdx = idx >= 0 && idx < q.length - 1 ? idx + 1 : repeatRef.current === 'all' ? 0 : -1;
      if (nextIdx >= 0 && q[nextIdx]) {
        void playQueueItemDirect(q[nextIdx]);
        return;
      }
    }
    setPlaying(false);
    setCurrentTime(0);
  };

  useEffect(() => {
    const handleSignOut = () => {
      stopAudio();
    };
    window.addEventListener('coolgram:signout', handleSignOut);
    return () => window.removeEventListener('coolgram:signout', handleSignOut);
  }, [stopAudio]);

  return (
    <AudioPlayerContext.Provider
      value={{
        track,
        playing,
        loadingMsgId,
        currentTime,
        duration,
        playbackRate,
        repeatMode,
        sleepTimerSecondsLeft,
        hasPrev,
        hasNext,
        togglePlayMessage,
        togglePlayProfileTrack,
        togglePlayPause,
        playNext,
        playPrev,
        toggleRepeat,
        cycleSpeed,
        setPlaybackSpeed,
        cycleSleepTimer,
        seekTo,
        stopAudio,
      }}
    >
      <audio
        ref={audioRef}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onError={() => {
          setPlaying(false);
          setLoadingMsgId(null);
        }}
        onEnded={handleTrackEnded}
      />
      {children}
    </AudioPlayerContext.Provider>
  );
}

export function useAudioPlayer() {
  return useContext(AudioPlayerContext);
}

export function GlobalAudioPlayerBar({
  onJumpToChat,
}: {
  onJumpToChat: (chatId: string) => void;
}) {
  const { t, isRtl } = useTranslation();
  const {
    track,
    playing,
    loadingMsgId,
    currentTime,
    duration,
    playbackRate,
    repeatMode,
    sleepTimerSecondsLeft,
    hasPrev,
    hasNext,
    togglePlayPause,
    playNext,
    playPrev,
    toggleRepeat,
    cycleSpeed,
    cycleSleepTimer,
    seekTo,
    stopAudio,
  } = useAudioPlayer();

  if (!track) return null;

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const isMusic = track.kind === 'music';

  return (
    <div className="h-12 px-3 sm:px-4 bg-white dark:bg-[#17212B] border-b border-slate-200 dark:border-[#101921] flex items-center justify-between gap-2.5 shrink-0 z-30 shadow-xs">
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
        {(hasPrev || hasNext) && (
          <button
            type="button"
            disabled={!hasPrev}
            onClick={() => void playPrev()}
            aria-label={t.prevTrackBtn}
            title={t.prevTrackBtn}
            className="w-7 h-7 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-35 text-slate-600 dark:text-[#A3B4C6] flex items-center justify-center shrink-0 cursor-pointer disabled:cursor-default"
          >
            <SkipBack className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
          </button>
        )}

        <button
          type="button"
          onClick={togglePlayPause}
          aria-label={playing ? t.pauseVoice : t.playVoice}
          className="relative w-8 h-8 rounded-lg bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors overflow-hidden shadow-xs"
        >
          {track.coverData && isMusic && (
            <img
              src={track.coverData}
              alt={track.title}
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
          <span
            className={`relative z-10 w-full h-full flex items-center justify-center ${
              track.coverData && isMusic ? 'bg-black/35' : ''
            }`}
          >
            {loadingMsgId === track.msgId ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : playing ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current translate-x-[0.5px]" />
            )}
          </span>
        </button>

        {(hasPrev || hasNext) && (
          <button
            type="button"
            disabled={!hasNext}
            onClick={() => void playNext()}
            aria-label={t.nextTrackBtn}
            title={t.nextTrackBtn}
            className="w-7 h-7 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-35 text-slate-600 dark:text-[#A3B4C6] flex items-center justify-center shrink-0 cursor-pointer disabled:cursor-default"
          >
            <SkipForward className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
          </button>
        )}

        <div
          onClick={() => {
            if (track.chatId) {
              onJumpToChat(track.chatId);
            }
          }}
          className={`min-w-0 flex-1 text-start ${track.chatId ? 'hover:opacity-85 cursor-pointer' : ''}`}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white truncate">
            {isMusic ? (
              <Disc3
                className={`w-3.5 h-3.5 text-[var(--tg-accent)] shrink-0 ${
                  playing ? 'animate-spin' : ''
                }`}
              />
            ) : (
              <Mic className="w-3.5 h-3.5 text-[var(--tg-accent)] shrink-0" />
            )}
            <span className="truncate">{isMusic ? track.title : track.senderName}</span>
            {(isMusic ? track.artist || track.chatTitle : track.chatTitle || t.voiceMessageLabel) && (
              <>
                <span className="text-slate-400 font-normal shrink-0">•</span>
                <span className="text-slate-500 dark:text-[#7F91A4] font-normal truncate">
                  {isMusic
                    ? track.artist || track.chatTitle
                    : track.chatTitle || t.voiceMessageLabel}
                </span>
              </>
            )}
          </div>
          <div
            dir="ltr"
            onClick={(e) => {
              e.stopPropagation();
              if (duration <= 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
              seekTo(ratio * duration);
            }}
            className="mt-1 h-1.5 w-full max-w-xs rounded-full bg-slate-200 dark:bg-[#242F3D] overflow-hidden cursor-pointer"
          >
            <div
              className="h-full bg-[var(--tg-accent)] transition-all duration-100"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <span className="hidden sm:inline text-[11px] font-mono-nums text-slate-500 dark:text-[#7F91A4]">
          {formatAudioDuration(currentTime)} / {formatAudioDuration(duration)}
        </span>
        {isMusic && (
          <button
            type="button"
            title={t.repeatTrackBtn}
            aria-label={t.repeatTrackBtn}
            onClick={toggleRepeat}
            className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
              repeatMode !== 'off'
                ? 'bg-[var(--tg-accent-soft)] text-[var(--tg-accent)]'
                : 'bg-slate-100 dark:bg-[#242F3D] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
            }`}
          >
            {repeatMode === 'one' ? (
              <Repeat1 className="w-3.5 h-3.5" />
            ) : (
              <Repeat className="w-3.5 h-3.5" />
            )}
          </button>
        )}
        <button
          type="button"
          title={
            sleepTimerSecondsLeft !== null
              ? `${t.sleepTimerTitle}: ${formatAudioDuration(sleepTimerSecondsLeft)}`
              : `${t.sleepTimerTitle} (${t.sleepTimerOff})`
          }
          onClick={cycleSleepTimer}
          className={`px-1.5 h-7 rounded-lg flex items-center gap-1 text-[10px] font-mono-nums font-bold cursor-pointer transition-colors ${
            sleepTimerSecondsLeft !== null
              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
              : 'bg-slate-100 dark:bg-[#242F3D] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
          }`}
        >
          <Timer className="w-3.5 h-3.5" />
          {sleepTimerSecondsLeft !== null && (
            <span>{formatAudioDuration(sleepTimerSecondsLeft)}</span>
          )}
        </button>
        <button
          type="button"
          title={t.speedCycleHint}
          onClick={cycleSpeed}
          className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#242F3D] hover:bg-[var(--tg-accent-soft)] text-[11px] font-bold font-mono-nums text-[var(--tg-accent)] cursor-pointer"
        >
          {playbackRate}x
        </button>
        <button
          type="button"
          aria-label={t.closePlayer}
          onClick={stopAudio}
          className="w-7 h-7 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

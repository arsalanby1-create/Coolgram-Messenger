import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  File as FileIcon,
  Image as ImageIcon,
  Link2,
  Loader2,
  Mic,
  Music,
  Pause,
  Play,
  X,
} from 'lucide-react';
import type { ChatMessage } from '../types/messenger';
import {
  downloadMessageAttachment,
  loadChatSharedMessages,
} from '../lib/messengerService';
import {
  decryptAttachmentData,
  getInMemoryChatKey,
  isEncryptedMediaPayload,
} from '../lib/crypto';
import { formatAudioDuration, formatBytes } from '../lib/media';
import { extractAudioMessageMeta, useAudioPlayer } from '../lib/audioPlayer';
import { useTranslation } from '../lib/i18n';

type SharedTab = 'media' | 'files' | 'music' | 'voice' | 'links';

const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;

export function SharedMediaTabs({ chatId }: { chatId: string }) {
  const { t, locale } = useTranslation();
  const {
    track,
    playing,
    loadingMsgId,
    togglePlayMessage,
  } = useAudioPlayer();
  const [tab, setTab] = useState<SharedTab>('media');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loadChatSharedMessages(chatId)
      .then((list) => {
        if (!cancelled) setMessages(list);
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chatId]);

  const mediaItems = useMemo(
    () =>
      messages.filter(
        (m) =>
          m.attachmentType === 'image' &&
          !m.isViewOnce &&
          Boolean(m.attachmentData)
      ),
    [messages]
  );

  const fileItems = useMemo(
    () =>
      messages.filter(
        (m) =>
          m.attachmentType === 'file' &&
          (Boolean(m.attachmentData) || (m.attachmentChunks ?? 0) > 0)
      ),
    [messages]
  );

  const musicItems = useMemo(
    () =>
      messages.filter(
        (m) =>
          m.attachmentType === 'audio' &&
          (Boolean(m.attachmentData) || (m.attachmentChunks ?? 0) > 0)
      ),
    [messages]
  );

  const voiceItems = useMemo(
    () =>
      messages.filter(
        (m) =>
          m.attachmentType === 'voice' &&
          (Boolean(m.attachmentData) || (m.attachmentChunks ?? 0) > 0)
      ),
    [messages]
  );

  const linkItems = useMemo(() => {
    const out: { id: string; url: string; context: string; dateStr: string }[] = [];
    for (const m of messages) {
      if (m.isEncryptedPayload || !m.text) continue;
      const matches = m.text.match(URL_REGEX);
      if (!matches) continue;
      for (const rawUrl of matches) {
        try {
          const parsed = new URL(rawUrl);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
          out.push({
            id: `${m.id}_${out.length}`,
            url: parsed.toString(),
            context: m.text.slice(0, 80),
            dateStr: m.createdAt
              ? m.createdAt.toDate().toLocaleDateString(locale, {
                  month: 'short',
                  day: 'numeric',
                })
              : '',
          });
        } catch {
          // Skip malformed URL
        }
      }
    }
    return out;
  }, [messages, locale]);

  const handleDownload = async (msg: ChatMessage) => {
    if (downloadingId === msg.id) return;
    setDownloadingId(msg.id);
    try {
      let dataUrl = await downloadMessageAttachment(chatId, msg);
      if (dataUrl && isEncryptedMediaPayload(dataUrl)) {
        const key = getInMemoryChatKey(chatId);
        if (!key) return;
        const dec = await decryptAttachmentData(dataUrl, key, chatId);
        if (!dec.ok) return;
        dataUrl = dec.value;
      }
      if (!dataUrl) return;
      if (!/^(data:|blob:|https?:\/\/)/i.test(dataUrl)) return;
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = msg.attachmentName || 'file';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
        {t.sharedMediaTitle}
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-5 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-[#0E1621]">
        {(
          [
            { id: 'media', label: t.tabMedia, count: mediaItems.length, Icon: ImageIcon },
            { id: 'files', label: t.tabFiles, count: fileItems.length, Icon: FileIcon },
            { id: 'music', label: t.tabMusic, count: musicItems.length, Icon: Music },
            { id: 'voice', label: t.tabVoice, count: voiceItems.length, Icon: Mic },
            { id: 'links', label: t.tabLinks, count: linkItems.length, Icon: Link2 },
          ] as const
        ).map(({ id, label, count, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`py-2 px-1 rounded-xl text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors ${
              tab === id
                ? 'bg-white dark:bg-[#17212B] text-[var(--tg-accent)] shadow-xs'
                : 'text-slate-500 dark:text-[#7F91A4]'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{label}</span>
            {count > 0 && (
              <span className="font-mono-nums text-[9px] opacity-75">
                ({count})
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab Body */}
      {loading ? (
        <div className="py-6 flex justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-[var(--tg-accent)]" />
        </div>
      ) : tab === 'media' ? (
        mediaItems.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-400">
            {t.noSharedMedia}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1.5 max-h-56 overflow-y-auto">
            {mediaItems.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setPreviewImg(m.attachmentData)}
                className="aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-[#0E1621] cursor-pointer"
              >
                <img
                  src={m.attachmentData}
                  alt={m.attachmentName}
                  loading="lazy"
                  className="w-full h-full object-cover hover:scale-105 transition-transform"
                />
              </button>
            ))}
          </div>
        )
      ) : tab === 'files' ? (
        fileItems.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-400">
            {t.noSharedFiles}
          </div>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {fileItems.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleDownload(m)}
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-between gap-2 text-start cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-[var(--tg-accent)] text-white flex items-center justify-center shrink-0">
                    <FileIcon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
                      {m.attachmentName}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono-nums">
                      {formatBytes(m.attachmentSize)}
                    </div>
                  </div>
                </div>
                {downloadingId === m.id ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--tg-accent)] shrink-0" />
                ) : (
                  <Download className="w-4 h-4 text-[var(--tg-accent)] shrink-0" />
                )}
              </button>
            ))}
          </div>
        )
      ) : tab === 'music' ? (
        musicItems.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-400">
            {t.noSharedMusic}
          </div>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {musicItems.map((m) => {
              const meta = extractAudioMessageMeta(m);
              const isCurrent = track?.msgId === m.id;
              const isPlayingThis = isCurrent && playing;
              const isLoadingThis = loadingMsgId === m.id;
              return (
                <div
                  key={m.id}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#0E1621] flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() =>
                      void togglePlayMessage({
                        chatId,
                        chatTitle: '',
                        msg: m,
                        preloadedSrc: m.attachmentData || undefined,
                        queueMsgs: musicItems,
                      })
                    }
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-start cursor-pointer"
                  >
                    <div className="relative w-9 h-9 rounded-lg bg-rose-500 text-white flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                      {m.attachmentCover && (
                        <img
                          src={m.attachmentCover}
                          alt={meta.title}
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                      )}
                      <span
                        className={`relative z-10 w-full h-full flex items-center justify-center ${
                          m.attachmentCover ? 'bg-black/35' : ''
                        }`}
                      >
                        {isLoadingThis ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : isPlayingThis ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current translate-x-[0.5px]" />
                        )}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {meta.title}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate font-mono-nums">
                        {meta.artist ? `${meta.artist} • ` : ''}
                        {meta.duration > 0 ? `${formatAudioDuration(meta.duration)} • ` : ''}
                        {formatBytes(m.attachmentSize)}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(m)}
                    aria-label={t.download}
                    className="w-7 h-7 rounded-full hover:bg-slate-200 dark:hover:bg-white/10 text-slate-400 hover:text-[var(--tg-accent)] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    {downloadingId === m.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )
      ) : tab === 'voice' ? (
        voiceItems.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-400">
            {t.noSharedVoice}
          </div>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {voiceItems.map((m) => (
              <SharedVoiceItem key={m.id} chatId={chatId} msg={m} />
            ))}
          </div>
        )
      ) : linkItems.length === 0 ? (
        <div className="py-5 text-center text-xs text-slate-400">
          {t.noSharedLinks}
        </div>
      ) : (
        <div className="space-y-1.5 max-h-56 overflow-y-auto">
          {linkItems.map((item) => (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-between gap-2 text-start"
            >
              <div className="min-w-0">
                <div
                  className="text-xs font-medium text-[var(--tg-accent)] truncate font-latin"
                  dir="ltr"
                >
                  {item.url}
                </div>
                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                  {item.context} • {item.dateStr}
                </div>
              </div>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </a>
          ))}
        </div>
      )}

      {previewImg && (
        <div
          onClick={() => setPreviewImg(null)}
          className="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setPreviewImg(null)}
            className="fixed top-4 end-4 w-9 h-9 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={previewImg}
            alt=""
            className="max-h-[85vh] max-w-[90vw] rounded-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
}

function SharedVoiceItem({ chatId, msg }: { chatId: string; msg: ChatMessage }) {
  const { locale, t } = useTranslation();
  const [src, setSrc] = useState(msg.attachmentData || '');
  const [loading, setLoading] = useState(false);

  const handleLoadAudio = async () => {
    if (src || loading) return;
    setLoading(true);
    try {
      let dataUrl = await downloadMessageAttachment(chatId, msg);
      if (dataUrl && isEncryptedMediaPayload(dataUrl)) {
        const key = getInMemoryChatKey(chatId);
        if (!key) return;
        const dec = await decryptAttachmentData(dataUrl, key, chatId);
        if (!dec.ok) return;
        dataUrl = dec.value;
      }
      if (dataUrl) setSrc(dataUrl);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0E1621] space-y-1.5">
      <div className="flex items-center justify-between text-[11px] text-slate-500">
        <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
          {msg.senderName}
        </span>
        <span className="font-mono-nums">
          {msg.createdAt
            ? msg.createdAt.toDate().toLocaleDateString(locale, {
                month: 'short',
                day: 'numeric',
              })
            : ''}
        </span>
      </div>
      {src ? (
        <audio controls src={src} className="w-full h-8" />
      ) : (
        <button
          type="button"
          onClick={handleLoadAudio}
          disabled={loading}
          className="w-full h-8 px-3 rounded-lg bg-[var(--tg-accent-soft)] text-[var(--tg-accent)] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Mic className="w-3.5 h-3.5" />
          )}
          <span>{t.playVoice}</span>
        </button>
      )}
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  getCachedEmojiLottie,
  getEmojiAnimationProfile,
  getEmojiNotoUrls,
  getSyncLottiePlayer,
  isEmojiLottieFailed,
  loadEmojiLottieData,
  loadLottiePlayer,
} from '../lib/emoji';

const ANIM_CLASS_MAP: Record<string, string> = {
  heartbeat: 'tg-anim-heartbeat',
  fire: 'tg-anim-fire',
  laugh: 'tg-anim-laugh',
  cry: 'tg-anim-cry',
  celebrate: 'tg-anim-celebrate',
  rocket: 'tg-anim-rocket',
  shock: 'tg-anim-shock',
  sparkle: 'tg-anim-sparkle',
  gesture: 'tg-anim-gesture',
  bounce: 'tg-anim-bounce',
};

interface NotoLottiePlayerProps {
  emoji: string;
  className?: string;
  fallbackFontStyle?: React.CSSProperties;
  delayIndex?: number;
  eagerWebpFallback?: boolean;
}

export function NotoLottiePlayer({
  emoji,
  className = '',
  fallbackFontStyle,
  delayIndex = 0,
  eagerWebpFallback = false,
}: NotoLottiePlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const profile = useMemo(() => getEmojiAnimationProfile(emoji), [emoji]);
  const webpCandidates = useMemo(() => getEmojiNotoUrls(emoji), [emoji]);

  const [lottieData, setLottieData] = useState<Record<string, unknown> | null>(() =>
    getCachedEmojiLottie(emoji)
  );
  const [lottieReady, setLottieReady] = useState(false);
  const [lottieFailed, setLottieFailed] = useState(() => isEmojiLottieFailed(emoji));
  const [webpIndex, setWebpIndex] = useState(0);
  const [webpLoaded, setWebpLoaded] = useState(false);
  const [webpFailed, setWebpFailed] = useState(false);

  // 1. Load tiny (~2-15 KB) Noto Lottie JSON in parallel with the Lottie player module
  useEffect(() => {
    let cancelled = false;
    const cached = getCachedEmojiLottie(emoji);
    if (cached) {
      setLottieData(cached);
      setLottieFailed(false);
      if (!getSyncLottiePlayer()) {
        void loadLottiePlayer().catch(() => {});
      }
      return;
    }

    if (isEmojiLottieFailed(emoji)) {
      setLottieData(null);
      setLottieFailed(true);
      return;
    }

    setLottieData(null);
    setLottieReady(false);
    setLottieFailed(false);
    setWebpIndex(0);
    setWebpLoaded(false);
    setWebpFailed(false);

    void loadLottiePlayer().catch(() => {});
    loadEmojiLottieData(emoji).then((data) => {
      if (cancelled) return;
      if (data) {
        setLottieData(data);
      } else {
        setLottieFailed(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [emoji]);

  // 2. Mount Lottie vector animation (synchronously when player is already loaded)
  useEffect(() => {
    if (!lottieData || !containerRef.current) return;
    let destroyed = false;
    let animInstance: { destroy: () => void; goToAndStop: (v: number, isFrame?: boolean) => void } | null = null;
    const host = containerRef.current;

    const mountWithPlayer = (lottie: NonNullable<ReturnType<typeof getSyncLottiePlayer>>) => {
      if (destroyed || !host) return;
      host.replaceChildren();
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      animInstance = lottie.loadAnimation({
        container: host,
        renderer: 'svg',
        loop: !prefersReduced,
        autoplay: !prefersReduced,
        animationData: lottieData,
        rendererSettings: {
          preserveAspectRatio: 'xMidYMid meet',
          progressiveLoad: false,
        },
      });

      if (prefersReduced) {
        animInstance.goToAndStop(0, true);
      }
      setLottieReady(true);
    };

    const syncPlayer = getSyncLottiePlayer();
    if (syncPlayer) {
      mountWithPlayer(syncPlayer);
    } else {
      loadLottiePlayer()
        .then(mountWithPlayer)
        .catch(() => {
          if (!destroyed) {
            setLottieFailed(true);
          }
        });
    }

    return () => {
      destroyed = true;
      setLottieReady(false);
      if (animInstance) {
        try {
          animInstance.destroy();
        } catch {
          // Ignore teardown errors
        }
      }
      if (host) {
        host.replaceChildren();
      }
    };
  }, [lottieData]);

  const animClass = ANIM_CLASS_MAP[profile.kind] || 'tg-anim-bounce';
  const currentWebpUrl = webpCandidates[webpIndex] || '';
  const showFallbackEmoji = !lottieReady && (!lottieFailed || !webpLoaded || webpFailed);

  return (
    <span className={`relative inline-flex items-center justify-center w-full h-full ${className}`}>
      {/* Vector Lottie Layer (Fast ~2-15 KB, crisp at any resolution) */}
      <div
        ref={containerRef}
        aria-hidden={!lottieReady}
        className={`relative z-10 w-full h-full flex items-center justify-center ${
          lottieReady ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Fallback Noto WebP Layer (only requested if Lottie JSON unavailable) */}
      {lottieFailed && !webpFailed && currentWebpUrl && (
        <img
          src={currentWebpUrl}
          alt={emoji}
          loading={eagerWebpFallback ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          onLoad={() => setWebpLoaded(true)}
          onError={() => {
            if (webpIndex + 1 < webpCandidates.length) {
              setWebpIndex((i) => i + 1);
            } else {
              setWebpFailed(true);
            }
          }}
          className={`absolute inset-0 z-10 w-full h-full object-contain ${
            webpLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Instant Kinetic Emoji Layer (visible immediately at 0ms until Lottie finishes) */}
      {showFallbackEmoji && (
        <span
          style={{
            ...fallbackFontStyle,
            animationDelay: `${delayIndex * 90}ms`,
          }}
          className={`absolute inset-0 z-10 inline-flex items-center justify-center leading-none ${animClass}`}
        >
          {emoji}
        </span>
      )}
    </span>
  );
}

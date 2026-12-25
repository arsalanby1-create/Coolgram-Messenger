import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Dices, RotateCcw, Swords, Trophy } from 'lucide-react';
import type { ChatMessage, DiceDuel, DiceEmoji, UserProfile } from '../types/messenger';
import {
  acceptAndRollDiceDuel,
  claimDiceDuelPrize,
  isDiceJackpot,
  subscribeDiceDuel,
} from '../lib/messengerService';
import { useTranslation } from '../lib/i18n';
import { StarEmblem } from './NftArtwork';
import { decodeSlotReels, GameStageVisual, playGameCue } from './GameStageVisual';

interface DiceGameCardProps {
  message: ChatMessage;
  currentUser: UserProfile;
  isAdmin: boolean;
  isMine: boolean;
  soundEnabled?: boolean;
  onNotify?: (text: string) => void;
  onRollAgain?: (emoji: DiceEmoji) => void;
  onRematchDuel?: (emoji: DiceEmoji, stakeStars: number) => void;
}

function getGameTitle(
  emoji: DiceEmoji,
  t: ReturnType<typeof useTranslation>['t']
): string {
  if (emoji === '🎰') return t.gameSlotTitle;
  if (emoji === '🎯') return t.gameDartTitle;
  if (emoji === '🎳') return t.gameBowlingTitle;
  if (emoji === '⚽') return t.gameSoccerTitle;
  return t.gameDiceTitle;
}

function getGameOutcomeText(
  emoji: DiceEmoji,
  value: number,
  t: ReturnType<typeof useTranslation>['t']
): { primary: string; detail: string } {
  if (emoji === '🎰') {
    const reels = decodeSlotReels(value);
    const matched = reels[0] === reels[1] && reels[1] === reels[2];
    return {
      primary: reels.join('  '),
      detail: matched ? t.duelJackpotLabel : `${value} / 64`,
    };
  }
  if (emoji === '🎯') {
    return {
      primary: value === 6 ? t.gameBullseyeResult : `${value} / 6`,
      detail: `${value} / 6`,
    };
  }
  if (emoji === '🎳') {
    const pinsDown =
      value === 6 ? 10 : value === 5 ? 8 : value === 4 ? 6 : value === 3 ? 4 : value === 2 ? 2 : 1;
    return {
      primary: value === 6 ? t.gameStrikeResult : `${pinsDown} / 10`,
      detail: `${value} / 6`,
    };
  }
  if (emoji === '⚽') {
    const isGoal = value >= 4;
    return {
      primary: isGoal ? t.gameGoalResult : t.gameSavedResult,
      detail: `${value} / 5`,
    };
  }
  return {
    primary: `${value} / 6`,
    detail: value === 6 ? t.duelJackpotLabel : '',
  };
}

export function DiceGameCard({
  message,
  currentUser,
  isAdmin,
  isMine,
  soundEnabled = true,
  onNotify,
  onRollAgain,
  onRematchDuel,
}: DiceGameCardProps) {
  const { t } = useTranslation();
  const [duel, setDuel] = useState<DiceDuel | null>(null);
  const [busy, setBusy] = useState(false);
  const [rollingCooldown, setRollingCooldown] = useState(false);

  const isRecent =
    !message.createdAt || Date.now() - message.createdAt.toMillis() < 8000;
  const [rolling, setRolling] = useState(isRecent);
  const [replayNonce, setReplayNonce] = useState(0);
  const userClickedReplayRef = useRef(false);

  // Track challenger roll animation when a duel transitions to settled
  const prevDuelStatusRef = useRef<string | undefined>(undefined);
  const [challengerRolling, setChallengerRolling] = useState(false);
  const [duelReplayNonce, setDuelReplayNonce] = useState(0);

  const rollDurationMs =
    message.attachmentName === '🎰' ? 1050 : 920;

  useEffect(() => {
    if (!rolling) return;
    if (soundEnabled && userClickedReplayRef.current) {
      playGameCue('tick');
    }
    const timer = window.setTimeout(() => {
      setRolling(false);
      if (soundEnabled && userClickedReplayRef.current) {
        const em = (message.attachmentName || '🎲') as DiceEmoji;
        const val = Math.max(1, message.attachmentSize || 1);
        const win = message.attachmentMime === 'jackpot' || isDiceJackpot(em, val);
        playGameCue(win ? 'win' : 'lose');
      }
      userClickedReplayRef.current = false;
    }, rollDurationMs);
    return () => window.clearTimeout(timer);
  }, [rolling, replayNonce, rollDurationMs, soundEnabled, message.attachmentName, message.attachmentSize, message.attachmentMime]);

  useEffect(() => {
    if (message.attachmentType !== 'dice_duel' || !message.attachmentName) return;
    return subscribeDiceDuel(message.attachmentName, setDuel);
  }, [message.attachmentType, message.attachmentName]);

  useEffect(() => {
    if (!duel) return;
    if (prevDuelStatusRef.current === 'open' && duel.status === 'settled') {
      setChallengerRolling(true);
      setDuelReplayNonce((n) => n + 1);
    }
    prevDuelStatusRef.current = duel.status;
  }, [duel?.status, duel]);

  useEffect(() => {
    if (!challengerRolling) return;
    const timer = window.setTimeout(() => {
      setChallengerRolling(false);
      if (soundEnabled && duel) {
        playGameCue(duel.winnerId === currentUser.uid ? 'win' : 'tick');
      }
    }, 1050);
    return () => window.clearTimeout(timer);
  }, [challengerRolling, duelReplayNonce, soundEnabled, duel, currentUser.uid]);

  if (message.attachmentType === 'dice') {
    const emoji = (message.attachmentName || '🎲') as DiceEmoji;
    const value = Math.max(1, message.attachmentSize || 1);
    const jackpot = message.attachmentMime === 'jackpot' || isDiceJackpot(emoji, value);
    const gameTitle = getGameTitle(emoji, t);
    const outcome = getGameOutcomeText(emoji, value, t);
    const statusText = rolling
      ? emoji === '🎰'
        ? t.gameSpinningStatus
        : t.gameRollingStatus
      : outcome.primary;

    const triggerReplay = (e?: React.MouseEvent) => {
      e?.stopPropagation();
      userClickedReplayRef.current = true;
      setRolling(true);
      setReplayNonce((n) => n + 1);
    };

    const triggerRollAgain = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!onRollAgain || rollingCooldown) return;
      setRollingCooldown(true);
      if (soundEnabled) playGameCue('tick');
      onRollAgain(emoji);
      window.setTimeout(() => setRollingCooldown(false), 380);
    };

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-[248px] sm:w-[272px] rounded-2xl p-3 border transition ${
          jackpot && !rolling
            ? 'bg-gradient-to-br from-slate-900 via-[#1E293B] to-[#0F172A] text-white border-amber-400/75 shadow-lg shadow-amber-500/15'
            : isMine
            ? 'bg-[#0F172A] text-white border-white/15 shadow-sm'
            : 'bg-slate-900 text-white border-slate-700/80 shadow-sm'
        }`}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={triggerReplay}
            aria-label={t.gameReplayAnimBtn}
            title={t.gameReplayAnimBtn}
            className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-2xl"
          >
            <GameStageVisual
              emoji={emoji}
              value={value}
              rolling={rolling}
              replayNonce={replayNonce}
              size="lg"
            />
          </button>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300 truncate">
              <span>{gameTitle}</span>
              {!rolling && outcome.detail && outcome.detail !== outcome.primary && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-400">{outcome.detail}</span>
                </>
              )}
            </div>

            <motion.div
              key={`${statusText}_${rolling ? 'r' : 'f'}`}
              initial={{ opacity: 0.5, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className={`text-base font-extrabold tracking-tight font-mono tabular-nums truncate ${
                !rolling && jackpot ? 'text-amber-300' : 'text-white'
              }`}
            >
              {statusText}
            </motion.div>

            {!rolling && jackpot && (
              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
                <Trophy className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.duelJackpotLabel}</span>
              </div>
            )}
          </div>
        </div>

        <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center gap-1.5">
          {onRollAgain && (
            <button
              type="button"
              disabled={rollingCooldown}
              onClick={triggerRollAgain}
              className="flex-1 min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Dices className="w-3.5 h-3.5 shrink-0" />
              <span>{t.gameRollAgainBtn}</span>
            </button>
          )}
          <button
            type="button"
            onClick={triggerReplay}
            aria-label={t.gameReplayAnimBtn}
            title={t.gameReplayAnimBtn}
            className={`${
              onRollAgain ? 'w-9' : 'flex-1 px-3'
            } min-h-[36px] rounded-xl bg-white/10 hover:bg-white/18 text-slate-200 flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer transition whitespace-nowrap shrink-0`}
          >
            <RotateCcw className={`w-3.5 h-3.5 ${rolling ? 'animate-spin' : ''}`} />
            {!onRollAgain && <span>{t.gameReplayAnimBtn}</span>}
          </button>
        </div>
      </div>
    );
  }

  // 2-Player Star Duel card
  const emoji = (duel?.emoji || message.attachmentMime || '🎲') as DiceEmoji;
  const stakeStars = duel?.stakeStars ?? (message.attachmentSize || 0);
  const isCreator = (duel?.creatorId || message.senderId) === currentUser.uid;
  const isChallenger = duel?.challengerId === currentUser.uid;
  const isWinner = duel?.winnerId === currentUser.uid;
  const isDraw = duel?.winnerId === 'draw';
  const alreadyClaimed =
    (isCreator && Boolean(duel?.claimedByCreator)) ||
    (isChallenger && Boolean(duel?.claimedByChallenger));
  const canAccept = duel?.status === 'open' && !isCreator;
  const canClaim =
    duel?.status === 'settled' &&
    !challengerRolling &&
    stakeStars > 0 &&
    (isWinner || isDraw) &&
    !alreadyClaimed &&
    (isCreator || isChallenger);

  const duelCreatorOutcome = duel ? getGameOutcomeText(emoji, duel.creatorRoll, t) : null;
  const duelChallengerOutcome =
    duel?.status === 'settled' ? getGameOutcomeText(emoji, duel.challengerRoll, t) : null;

  const handleAccept = async () => {
    if (!duel || busy) return;
    setBusy(true);
    setChallengerRolling(true);
    setDuelReplayNonce((n) => n + 1);
    if (soundEnabled) playGameCue('tick');
    try {
      await acceptAndRollDiceDuel({
        duel,
        challenger: currentUser,
        isChallengerAdmin: isAdmin,
      });
    } catch (err) {
      setChallengerRolling(false);
      onNotify?.(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setBusy(false);
    }
  };

  const handleClaim = async () => {
    if (!duel || busy) return;
    setBusy(true);
    try {
      const won = await claimDiceDuelPrize({
        duel,
        player: currentUser,
        isPlayerAdmin: isAdmin,
      });
      if (won > 0) {
        if (soundEnabled) playGameCue('win');
        onNotify?.(`+${won} ⭐`);
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setBusy(false);
    }
  };

  const creatorWon = duel?.status === 'settled' && !challengerRolling && duel.winnerId === duel.creatorId;
  const challengerWon =
    duel?.status === 'settled' && !challengerRolling && duel.winnerId === duel.challengerId;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="w-[264px] sm:w-[300px] rounded-2xl p-3.5 border bg-[#0F172A] text-white border-amber-400/35 shadow-md space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200 min-w-0">
          <Swords className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="truncate">{t.gamesDuelSection}</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="text-slate-300 shrink-0">{getGameTitle(emoji, t)}</span>
        </div>
        {stakeStars > 0 && (
          <span className="inline-flex items-center gap-1 text-amber-300 text-xs font-extrabold font-mono tabular-nums shrink-0">
            <StarEmblem size={12} animated />
            <span>{stakeStars * 2}</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
        {/* Player 1 */}
        <div
          className={`rounded-xl p-2 flex flex-col items-center gap-1.5 border transition ${
            creatorWon
              ? 'bg-emerald-500/15 border-emerald-400/60'
              : 'bg-white/5 border-white/10'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-300 truncate max-w-[92px]">
            {duel?.creatorName || message.senderName}
          </div>
          <GameStageVisual
            emoji={emoji}
            value={duel?.creatorRoll || 1}
            rolling={false}
            replayNonce={duelReplayNonce}
            size="sm"
          />
          <div className="text-xs font-extrabold font-mono tabular-nums text-white truncate max-w-[96px]">
            {duelCreatorOutcome ? duelCreatorOutcome.primary : '…'}
          </div>
        </div>

        <div className="text-[11px] font-black tracking-wider text-amber-400 px-0.5 select-none">
          VS
        </div>

        {/* Player 2 */}
        <div
          className={`rounded-xl p-2 flex flex-col items-center gap-1.5 border transition ${
            challengerWon
              ? 'bg-emerald-500/15 border-emerald-400/60'
              : 'bg-white/5 border-white/10'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-300 truncate max-w-[92px]">
            {duel?.status === 'settled' ? duel.challengerName : '❓'}
          </div>
          {duel?.status === 'settled' || challengerRolling ? (
            <GameStageVisual
              emoji={emoji}
              value={duel?.challengerRoll || 1}
              rolling={challengerRolling}
              replayNonce={duelReplayNonce}
              size="sm"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl border border-dashed border-slate-600 bg-slate-800/60 flex items-center justify-center text-lg text-slate-400">
              {emoji}
            </div>
          )}
          <div className="text-xs font-extrabold font-mono tabular-nums text-white truncate max-w-[96px]">
            {challengerRolling
              ? t.gameRollingStatus
              : duelChallengerOutcome
              ? duelChallengerOutcome.primary
              : '—'}
          </div>
        </div>
      </div>

      {duel?.status === 'open' && (
        canAccept ? (
          <button
            type="button"
            onClick={handleAccept}
            disabled={busy}
            className="w-full min-h-[38px] py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold shadow-md transition disabled:opacity-60 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Swords className="w-3.5 h-3.5 shrink-0" />
            <span>{t.duelAcceptRollBtn}</span>
            {stakeStars > 0 && (
              <span className="font-mono tabular-nums opacity-90">({stakeStars} ⭐)</span>
            )}
          </button>
        ) : (
          <div className="text-[11px] text-center text-slate-300 py-1 font-medium">
            {t.duelWaitingLabel}
          </div>
        )
      )}

      {duel?.status === 'settled' && !challengerRolling && (
        <div className="space-y-2 pt-1 border-t border-white/10">
          <div className="text-center text-xs font-bold text-amber-300 flex items-center justify-center gap-1.5">
            {!isDraw && <Trophy className="w-3.5 h-3.5 shrink-0" />}
            <span>
              {isDraw
                ? t.duelDrawLabel
                : `${t.duelWinnerLabel} ${
                    duel.winnerId === duel.creatorId ? duel.creatorName : duel.challengerName
                  }`}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {canClaim && (
              <button
                type="button"
                onClick={handleClaim}
                disabled={busy}
                className="flex-1 min-h-[36px] py-1.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shadow transition disabled:opacity-60 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <StarEmblem size={13} animated />
                <span>{t.duelClaimPrizeBtn}</span>
              </button>
            )}
            {onRematchDuel && (
              <button
                type="button"
                onClick={() => onRematchDuel(emoji, stakeStars)}
                className="flex-1 min-h-[36px] py-1.5 px-3 rounded-xl bg-white/10 hover:bg-white/18 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>{t.duelRematchBtn}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

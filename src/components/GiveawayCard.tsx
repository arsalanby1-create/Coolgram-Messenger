import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Gift, Sparkles, Users } from 'lucide-react';
import type { ChatMessage, GiveawayItem, UserProfile } from '../types/messenger';
import {
  claimGiveawayPrize,
  drawGiveawayWinners,
  joinGiveaway,
  subscribeGiveaway,
} from '../lib/messengerService';
import { useTranslation } from '../lib/i18n';
import { StarEmblem } from './NftArtwork';

interface GiveawayCardProps {
  message: ChatMessage;
  currentUser: UserProfile;
  isAdmin: boolean;
  isMine: boolean;
  onNotify?: (text: string) => void;
  onWonStars?: (amount: number, title: string) => void;
}

export function GiveawayCard({
  message,
  currentUser,
  isAdmin,
  isMine,
  onNotify,
  onWonStars,
}: GiveawayCardProps) {
  const { t } = useTranslation();
  const [giveaway, setGiveaway] = useState<GiveawayItem | null>(null);
  const [busy, setBusy] = useState(false);

  const giveawayId = message.attachmentName;
  useEffect(() => {
    if (!giveawayId) return;
    return subscribeGiveaway(giveawayId, setGiveaway);
  }, [giveawayId]);

  const [fallbackPrizeRaw, fallbackWinnersRaw] = (message.attachmentMime || '').split('|');
  const prizeStars = giveaway?.prizeStars ?? (Number(fallbackPrizeRaw) || 0);
  const winnersCount = giveaway?.winnersCount ?? (Number(fallbackWinnersRaw) || 1);
  const totalEscrow = giveaway?.totalEscrowStars ?? (message.attachmentSize || prizeStars * winnersCount);

  const hasJoined = Boolean(giveaway?.participantUids.includes(currentUser.uid));
  const isWinner = Boolean(giveaway?.winnerUids.includes(currentUser.uid));
  const hasClaimed = Boolean(giveaway?.claimedUids.includes(currentUser.uid));
  const canManage = isAdmin || (giveaway ? giveaway.creatorId === currentUser.uid : isMine);

  const handleJoin = async () => {
    if (!giveaway || busy) return;
    setBusy(true);
    try {
      await joinGiveaway(giveaway, currentUser.uid);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setBusy(false);
    }
  };

  const handleDraw = async () => {
    if (!giveaway || busy) return;
    setBusy(true);
    try {
      await drawGiveawayWinners(giveaway);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setBusy(false);
    }
  };

  const handleClaim = async () => {
    if (!giveaway || busy) return;
    setBusy(true);
    try {
      const won = await claimGiveawayPrize({
        giveaway,
        winner: currentUser,
        isWinnerAdmin: isAdmin,
      });
      if (won > 0) {
        onWonStars?.(won, giveaway.title);
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`min-w-[245px] max-w-[310px] rounded-2xl p-3.5 border space-y-2.5 ${
        isMine
          ? 'bg-gradient-to-br from-amber-400/20 via-white/10 to-orange-400/15 border-amber-300/40'
          : 'bg-gradient-to-br from-amber-500/12 via-orange-500/8 to-rose-500/10 border-amber-400/35'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-white shadow-sm shrink-0">
            <Gift className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-extrabold text-amber-600 dark:text-amber-300 flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              <span>{t.giveawayTitle}</span>
            </div>
            <div className="text-xs font-bold leading-snug truncate max-w-[180px]">
              {giveaway?.title || message.text}
            </div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500 text-white text-[11px] font-black shadow-sm shrink-0">
          <StarEmblem size={12} animated />
          {totalEscrow.toLocaleString()}
        </span>
      </div>

      <div className="flex items-center justify-between text-[11px] opacity-85 px-1">
        <span className="inline-flex items-center gap-1">
          <Users className="w-3.5 h-3.5" />
          {giveaway?.participantsCount ?? 0} {t.giveawayParticipantsLabel}
        </span>
        <span className="inline-flex items-center gap-1 font-semibold">
          <Award className="w-3.5 h-3.5 text-amber-500" />
          {winnersCount} × {prizeStars} ⭐
        </span>
      </div>

      {giveaway?.status === 'active' && (
        <div className="space-y-1.5">
          {hasJoined ? (
            <div className="w-full py-2 px-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>{t.giveawayJoinedBadge}</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleJoin}
              disabled={busy}
              className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-105 text-white text-xs font-extrabold shadow transition disabled:opacity-60"
            >
              {t.giveawayJoinBtn}
            </button>
          )}

          {canManage && (
            <button
              type="button"
              onClick={handleDraw}
              disabled={busy}
              className="w-full py-1.5 px-3 rounded-xl bg-black/10 dark:bg-white/10 hover:bg-black/15 dark:hover:bg-white/15 text-[11px] font-bold transition disabled:opacity-60"
            >
              {t.giveawayDrawBtn}
            </button>
          )}
        </div>
      )}

      {giveaway?.status === 'ended' && (
        <div className="space-y-1.5">
          <div className="text-[11px] text-center font-bold opacity-80">
            {t.giveawayEndedBadge} ({giveaway.winnerUids.length} {t.giveawayWinnersCountLabel})
          </div>
          {isWinner && !hasClaimed && (
            <button
              type="button"
              onClick={handleClaim}
              disabled={busy}
              className="w-full py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-extrabold shadow-md transition disabled:opacity-60 flex items-center justify-center gap-1.5"
            >
              <StarEmblem size={14} animated />
              <span>
                {t.giveawayWinnerBadge} — {t.giveawayClaimBtn} (+{prizeStars})
              </span>
            </button>
          )}
          {isWinner && hasClaimed && (
            <div className="w-full py-1.5 px-3 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-xs font-bold text-center">
              ✓ {t.giveawayClaimedBadge}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  BarChart3,
  Eye,
  Heart,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Users,
  X,
} from 'lucide-react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Chat, ChatMember, ChatMessage, UserProfile } from '../types/messenger';
import { getUserProfile } from '../lib/messengerService';
import { Avatar, VerifiedBadge } from './Badges';
import { useTranslation } from '../lib/i18n';

interface AnalyticsStats {
  totalMsgs: number;
  totalReactions: number;
  totalViews: number;
  mediaCount: number;
  activeMembersCount: number;
  dailyCounts: Array<{ label: string; dateKey: string; count: number }>;
  typeCounts: Array<{ key: string; label: string; count: number; color: string }>;
  topMembers: Array<{
    uid: string;
    name: string;
    count: number;
    profile: UserProfile | null;
  }>;
  topReacted: Array<{
    id: string;
    text: string;
    reactions: number;
    senderName: string;
  }>;
}

export function GroupAnalyticsModal({
  open,
  chat,
  members,
  onClose,
}: {
  open: boolean;
  chat: Chat;
  members: Array<ChatMember & { profile?: UserProfile | null }>;
  onClose: () => void;
}) {
  const { t, locale } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<AnalyticsStats | null>(null);
  const membersRef = React.useRef(members);
  membersRef.current = members;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);

    (async () => {
      try {
        const snap = await getDocs(
          query(
            collection(db, 'chats', chat.id, 'messages'),
            orderBy('createdAt', 'desc'),
            limit(150)
          )
        );
        if (cancelled) return;
        const msgs = snap.docs.map((d) => d.data() as ChatMessage);

        // Build last 14 day buckets
        const buckets: Array<{ label: string; dateKey: string; count: number }> = [];
        const bucketMap = new Map<string, number>();
        const now = new Date();
        for (let i = 13; i >= 0; i--) {
          const dt = new Date(now);
          dt.setHours(0, 0, 0, 0);
          dt.setDate(dt.getDate() - i);
          const key = `${dt.getFullYear()}-${dt.getMonth() + 1}-${dt.getDate()}`;
          const label = dt.toLocaleDateString(locale, { month: 'numeric', day: 'numeric' });
          bucketMap.set(key, buckets.length);
          buckets.push({ label, dateKey: key, count: 0 });
        }

        let totalReactions = 0;
        let totalViews = 0;
        let textCount = 0;
        let imageCount = 0;
        let audioCount = 0;
        let fileCount = 0;
        let pollCount = 0;

        const senderStats = new Map<string, { name: string; count: number }>();
        const reactedList: AnalyticsStats['topReacted'] = [];

        for (const m of msgs) {
          if (m.createdAt?.toDate) {
            const d = m.createdAt.toDate();
            const key = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
            const idx = bucketMap.get(key);
            if (idx !== undefined) buckets[idx].count += 1;
          }

          const rxUids = new Set<string>();
          if (m.reactionMap && typeof m.reactionMap === 'object') {
            Object.keys(m.reactionMap).forEach((u) => rxUids.add(u));
          }
          if (Array.isArray(m.reactions)) {
            m.reactions.forEach((token) => {
              const sep = token.lastIndexOf(':');
              if (sep >= 0) rxUids.add(token.slice(sep + 1));
            });
          }
          const rxCount = rxUids.size;
          totalReactions += rxCount;
          totalViews += m.viewsCount || 0;

          if (m.attachmentType === 'poll') pollCount += 1;
          else if (m.attachmentType === 'image') imageCount += 1;
          else if (m.attachmentType === 'audio' || m.attachmentType === 'voice') audioCount += 1;
          else if (m.attachmentType === 'file') fileCount += 1;
          else textCount += 1;

          if (m.senderId) {
            const cur = senderStats.get(m.senderId) || {
              name: m.senderName || m.senderId.slice(0, 6),
              count: 0,
            };
            cur.count += 1;
            senderStats.set(m.senderId, cur);
          }

          if (rxCount > 0) {
            reactedList.push({
              id: m.id,
              text:
                m.text?.trim() ||
                m.attachmentName ||
                t.analyticsMediaShared,
              reactions: rxCount,
              senderName: m.senderName || '',
            });
          }
        }

        const memberProfileMap = new Map<string, UserProfile | null>();
        membersRef.current.forEach((mb) => memberProfileMap.set(mb.uid, mb.profile ?? null));

        const topSenderEntries = Array.from(senderStats.entries())
          .sort((a, b) => b[1].count - a[1].count)
          .slice(0, 5);

        const topMembers = await Promise.all(
          topSenderEntries.map(async ([uid, info]) => {
            let prof = memberProfileMap.get(uid) ?? null;
            if (!prof) {
              prof = await getUserProfile(uid).catch(() => null);
            }
            return {
              uid,
              name: prof?.displayName || info.name,
              count: info.count,
              profile: prof,
            };
          })
        );

        reactedList.sort((a, b) => b.reactions - a.reactions);

        if (cancelled) return;
        setStats({
          totalMsgs: msgs.length,
          totalReactions,
          totalViews,
          mediaCount: imageCount + audioCount + fileCount,
          activeMembersCount: senderStats.size,
          dailyCounts: buckets,
          typeCounts: [
            { key: 'text', label: t.analyticsTypeText, count: textCount, color: '#3390ec' },
            { key: 'image', label: t.analyticsTypeImage, count: imageCount, color: '#10b981' },
            { key: 'audio', label: t.analyticsTypeAudio, count: audioCount, color: '#8b5cf6' },
            { key: 'file', label: t.analyticsTypeFile, count: fileCount, color: '#f59e0b' },
            { key: 'poll', label: t.analyticsTypePoll, count: pollCount, color: '#f43f5e' },
          ].filter((item) => item.count > 0),
          topMembers,
          topReacted: reactedList.slice(0, 4),
        });
      } catch {
        if (!cancelled) setStats(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, chat.id, locale, t.analyticsMediaShared, t.analyticsTypeAudio, t.analyticsTypeFile, t.analyticsTypeImage, t.analyticsTypePoll, t.analyticsTypeText]);

  if (!open) return null;

  const maxDaily = stats
    ? Math.max(1, ...stats.dailyCounts.map((b) => b.count))
    : 1;
  const maxMember = stats && stats.topMembers[0] ? Math.max(1, stats.topMembers[0].count) : 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-xs"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="relative w-full max-w-lg max-h-[90dvh] bg-white dark:bg-[#17212B] rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden z-10"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--tg-accent-soft)] text-[var(--tg-accent)] flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {t.analyticsDashboardTitle}
              </h3>
              <p className="text-[11px] text-slate-400 truncate">{chat.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--tg-accent)]" />
            </div>
          ) : !stats || stats.totalMsgs === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">{t.analyticsNoData}</div>
          ) : (
            <>
              {/* KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <KpiCard
                  icon={<MessageSquare className="w-4 h-4 text-[var(--tg-accent)]" />}
                  label={t.analyticsTotalMsgs}
                  value={stats.totalMsgs.toLocaleString()}
                />
                <KpiCard
                  icon={<Users className="w-4 h-4 text-emerald-500" />}
                  label={t.analyticsActiveMembers}
                  value={stats.activeMembersCount.toLocaleString()}
                />
                <KpiCard
                  icon={<Heart className="w-4 h-4 text-rose-500" />}
                  label={t.analyticsTotalReactions}
                  value={stats.totalReactions.toLocaleString()}
                />
                <KpiCard
                  icon={
                    chat.type === 'channel' ? (
                      <Eye className="w-4 h-4 text-amber-500" />
                    ) : (
                      <ImageIcon className="w-4 h-4 text-violet-500" />
                    )
                  }
                  label={
                    chat.type === 'channel'
                      ? t.analyticsTotalViewsLabel
                      : t.analyticsMediaShared
                  }
                  value={
                    chat.type === 'channel'
                      ? stats.totalViews.toLocaleString()
                      : stats.mediaCount.toLocaleString()
                  }
                />
              </div>

              {/* 14-Day Activity Chart */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 space-y-3">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {t.analyticsLast14Days}
                </div>
                <div dir="ltr" className="h-32 flex items-end gap-1.5 pt-4">
                  {stats.dailyCounts.map((b) => {
                    const pct = b.count > 0 ? Math.max(8, (b.count / maxDaily) * 100) : 3;
                    return (
                      <div
                        key={b.dateKey}
                        title={`${b.label}: ${b.count}`}
                        className="flex-1 h-full flex flex-col items-center justify-end gap-1 group"
                      >
                        <span className="text-[9px] font-mono-nums text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity">
                          {b.count}
                        </span>
                        <div
                          style={{ height: `${pct}%` }}
                          className={`w-full rounded-t-md transition-all ${
                            b.count > 0
                              ? 'bg-[var(--tg-accent)] group-hover:brightness-110'
                              : 'bg-slate-200 dark:bg-slate-700/60'
                          }`}
                        />
                        <span className="text-[8px] font-mono-nums text-slate-400 truncate max-w-full">
                          {b.label.split('/')[0]}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Message Type Breakdown */}
              {stats.typeCounts.length > 0 && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 space-y-3">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {t.analyticsMsgBreakdown}
                  </div>
                  <div className="h-3 rounded-full overflow-hidden flex bg-slate-200 dark:bg-slate-800">
                    {stats.typeCounts.map((tc) => (
                      <div
                        key={tc.key}
                        style={{
                          width: `${(tc.count / stats.totalMsgs) * 100}%`,
                          backgroundColor: tc.color,
                        }}
                        title={`${tc.label}: ${tc.count}`}
                      />
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px]">
                    {stats.typeCounts.map((tc) => (
                      <div key={tc.key} className="flex items-center gap-1.5">
                        <span
                          style={{ backgroundColor: tc.color }}
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                        />
                        <span className="text-slate-600 dark:text-slate-300">{tc.label}</span>
                        <span className="font-mono-nums font-bold text-slate-800 dark:text-white">
                          {Math.round((tc.count / stats.totalMsgs) * 100)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Top Active Members */}
              {stats.topMembers.length > 0 && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 space-y-3">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {t.analyticsTopMembers}
                  </div>
                  <div className="space-y-2.5">
                    {stats.topMembers.map((m) => (
                      <div key={m.uid} className="flex items-center gap-2.5">
                        <Avatar
                          src={m.profile?.avatarUrl}
                          name={m.name}
                          seed={m.uid}
                          size="xs"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="flex items-center gap-1 font-semibold text-slate-800 dark:text-white truncate">
                              <span className="truncate">{m.name}</span>
                              {m.profile?.isVerified && <VerifiedBadge size={12} />}
                            </span>
                            <span className="font-mono-nums font-bold text-[var(--tg-accent)] shrink-0">
                              {m.count}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              style={{ width: `${(m.count / maxMember) * 100}%` }}
                              className="h-full rounded-full bg-[var(--tg-accent)]"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Most Reacted Messages */}
              {stats.topReacted.length > 0 && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 space-y-2.5">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {t.analyticsTopReacted}
                  </div>
                  <div className="space-y-2">
                    {stats.topReacted.map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="text-slate-800 dark:text-slate-100 truncate">
                            {item.text}
                          </div>
                          {item.senderName && (
                            <div className="text-[10px] text-slate-400 truncate">
                              {item.senderName}
                            </div>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/12 text-rose-500 font-mono-nums font-bold shrink-0">
                          <Heart className="w-3 h-3 fill-current" />
                          {item.reactions}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 space-y-1">
      <div className="flex items-center justify-between">{icon}</div>
      <div className="text-base font-black font-mono-nums text-slate-900 dark:text-white">
        {value}
      </div>
      <div className="text-[10px] text-slate-500 dark:text-[#7F91A4] leading-tight">
        {label}
      </div>
    </div>
  );
}

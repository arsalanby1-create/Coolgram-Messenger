import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  findUserByUsername,
  joinPublicChat,
  loadDirectoryAndPublicChats,
  startDirectChat,
} from '../lib/messengerService';
import { getTranslations } from '../lib/i18n';
import type {
  AppLanguage,
  Chat,
  UserChatInbox,
  UserProfile,
} from '../types/messenger';
import { AvatarBadge } from '../components/AvatarBadge';

interface ChatsListScreenProps {
  currentUser: UserProfile;
  inboxChats: UserChatInbox[];
  peerProfiles: Record<string, UserProfile>;
  isDark: boolean;
  lang: AppLanguage;
  onSelectChat: (chatId: string) => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
}

function formatTime(ts: UserChatInbox['lastMessageAt'], lang: AppLanguage): string {
  if (!ts) return '';
  try {
    const date = ts.toDate();
    return date.toLocaleTimeString(lang === 'en' ? 'en-US' : 'fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function ChatsListScreen({
  currentUser,
  inboxChats,
  peerProfiles,
  isDark,
  lang,
  onSelectChat,
  onOpenSettings,
  onToggleTheme,
}: ChatsListScreenProps) {
  const t = getTranslations(lang);
  const isRtl = lang !== 'en';
  const [search, setSearch] = useState('');
  const [searchingGlobal, setSearchingGlobal] = useState(false);
  const [foundUser, setFoundUser] = useState<UserProfile | null>(null);
  const [publicChats, setPublicChats] = useState<Chat[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<UserProfile[]>([]);

  useEffect(() => {
    loadDirectoryAndPublicChats()
      .then((res) => {
        setPublicChats(res.chats);
        setDirectoryUsers(res.users.filter((u) => u.uid !== currentUser.uid));
      })
      .catch(() => {});
  }, [currentUser.uid]);

  useEffect(() => {
    const clean = search.replace(/^@/, '').trim().toLowerCase();
    if (clean.length < 3 || !/^[a-z0-9_]+$/.test(clean)) {
      setFoundUser(null);
      return;
    }
    let cancelled = false;
    setSearchingGlobal(true);
    const timer = setTimeout(async () => {
      try {
        const res = await findUserByUsername(clean);
        if (!cancelled) setFoundUser(res);
      } catch {
        if (!cancelled) setFoundUser(null);
      } finally {
        if (!cancelled) setSearchingGlobal(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search]);

  const filteredInbox = useMemo(() => {
    const q = search.trim().toLowerCase();
    const visible = inboxChats.filter((c) => !c.isArchived);
    const sorted = [...visible].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      const aMs = a.lastMessageAt?.toMillis() ?? 0;
      const bMs = b.lastMessageAt?.toMillis() ?? 0;
      return bMs - aMs;
    });
    if (!q) return sorted;
    return sorted.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.lastMessageText.toLowerCase().includes(q)
    );
  }, [inboxChats, search]);

  const bg = isDark ? '#17212B' : '#FFFFFF';
  const subBg = isDark ? '#0E1621' : '#F4F6F9';
  const textPrimary = isDark ? '#F8FAFC' : '#0F172A';
  const textSecondary = isDark ? '#7F91A4' : '#64748B';
  const divider = isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: bg }]} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: divider }]}>
        <Pressable onPress={onOpenSettings} style={styles.headerProfile}>
          <AvatarBadge uri={currentUser.avatarUrl} name={currentUser.displayName} size={38} />
          <Text style={[styles.headerTitle, { color: textPrimary }]}>{t.chatsTitle}</Text>
        </Pressable>

        <View style={styles.headerActions}>
          <Pressable onPress={onToggleTheme} style={styles.iconBtn}>
            <Ionicons
              name={isDark ? 'sunny-outline' : 'moon-outline'}
              size={22}
              color={textPrimary}
            />
          </Pressable>
          <Pressable onPress={onOpenSettings} style={styles.iconBtn}>
            <Ionicons name="settings-outline" size={22} color={textPrimary} />
          </Pressable>
        </View>
      </View>

      {/* Search Bar */}
      <View style={[styles.searchWrap, { backgroundColor: bg }]}>
        <View style={[styles.searchBox, { backgroundColor: subBg }]}>
          <Ionicons name="search" size={18} color={textSecondary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t.searchPlaceholder}
            placeholderTextColor={textSecondary}
            style={[
              styles.searchInput,
              { color: textPrimary, textAlign: isRtl ? 'right' : 'left' },
            ]}
          />
          {searchingGlobal ? (
            <ActivityIndicator size="small" color="#3390EC" />
          ) : search ? (
            <Pressable onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color={textSecondary} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <FlatList
        data={filteredInbox}
        keyExtractor={(item) => item.chatId}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          foundUser && foundUser.uid !== currentUser.uid ? (
            <Pressable
              onPress={async () => {
                const cid = await startDirectChat(currentUser, foundUser);
                setSearch('');
                onSelectChat(cid);
              }}
              style={[styles.foundBanner, { borderBottomColor: divider }]}
            >
              <AvatarBadge uri={foundUser.avatarUrl} name={foundUser.displayName} size={44} />
              <View style={styles.chatBody}>
                <Text style={[styles.chatTitle, { color: textPrimary }]}>
                  {foundUser.displayName}
                </Text>
                <Text style={[styles.chatPreview, { color: '#3390EC' }]}>
                  @{foundUser.username}
                </Text>
              </View>
              <View style={styles.joinPill}>
                <Text style={styles.joinPillText}>{t.openBtn}</Text>
              </View>
            </Pressable>
          ) : null
        }
        renderItem={({ item }) => {
          const peer = item.peerUid ? peerProfiles[item.peerUid] : undefined;
          const title = item.type === 'saved' ? t.savedMessages : peer?.displayName || item.title;
          const avatar = item.type === 'direct' && peer ? peer.avatarUrl : item.avatarUrl;
          return (
            <Pressable
              onPress={() => onSelectChat(item.chatId)}
              style={({ pressed }) => [
                styles.chatRow,
                { borderBottomColor: divider },
                pressed && { backgroundColor: subBg },
              ]}
            >
              <AvatarBadge
                uri={avatar}
                name={title}
                size={52}
                isSaved={item.type === 'saved'}
              />
              <View style={styles.chatBody}>
                <View style={styles.chatTopRow}>
                  <View style={styles.titleRow}>
                    <Text numberOfLines={1} style={[styles.chatTitle, { color: textPrimary }]}>
                      {title}
                    </Text>
                    {peer?.isVerified && (
                      <Ionicons name="checkmark-circle" size={15} color="#3390EC" />
                    )}
                  </View>
                  <Text style={[styles.timeText, { color: textSecondary }]}>
                    {formatTime(item.lastMessageAt, lang)}
                  </Text>
                </View>

                <View style={styles.chatBottomRow}>
                  <Text numberOfLines={1} style={[styles.chatPreview, { color: textSecondary }]}>
                    {item.lastMessageText || ' '}
                  </Text>
                  {item.unreadCount > 0 ? (
                    <View style={styles.unreadBadge}>
                      <Text style={styles.unreadText}>
                        {item.unreadCount > 99 ? '99+' : item.unreadCount}
                      </Text>
                    </View>
                  ) : item.isPinned ? (
                    <Ionicons name="pin" size={14} color={textSecondary} />
                  ) : null}
                </View>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyText, { color: textSecondary }]}>{t.noChatsYet}</Text>
          </View>
        }
        ListFooterComponent={
          publicChats.length > 0 || directoryUsers.length > 0 ? (
            <View style={styles.discoverSection}>
              {publicChats.length > 0 && (
                <>
                  <Text style={[styles.sectionLabel, { color: textSecondary }]}>
                    {t.publicChats}
                  </Text>
                  {publicChats.slice(0, 6).map((ch) => (
                    <Pressable
                      key={ch.id}
                      onPress={async () => {
                        await joinPublicChat(currentUser.uid, ch);
                        onSelectChat(ch.id);
                      }}
                      style={[styles.discoverRow, { borderBottomColor: divider }]}
                    >
                      <AvatarBadge uri={ch.avatarUrl} name={ch.title} size={42} />
                      <View style={styles.chatBody}>
                        <Text numberOfLines={1} style={[styles.chatTitle, { color: textPrimary }]}>
                          {ch.title}
                        </Text>
                        <Text numberOfLines={1} style={[styles.chatPreview, { color: textSecondary }]}>
                          {ch.description || ch.lastMessageText}
                        </Text>
                      </View>
                      <View style={styles.joinPill}>
                        <Text style={styles.joinPillText}>{t.joinBtn}</Text>
                      </View>
                    </Pressable>
                  ))}
                </>
              )}

              {directoryUsers.length > 0 && (
                <>
                  <Text style={[styles.sectionLabel, { color: textSecondary, marginTop: 16 }]}>
                    {t.directoryUsers}
                  </Text>
                  {directoryUsers.slice(0, 8).map((u) => (
                    <Pressable
                      key={u.uid}
                      onPress={async () => {
                        const cid = await startDirectChat(currentUser, u);
                        onSelectChat(cid);
                      }}
                      style={[styles.discoverRow, { borderBottomColor: divider }]}
                    >
                      <AvatarBadge uri={u.avatarUrl} name={u.displayName} size={42} />
                      <View style={styles.chatBody}>
                        <Text numberOfLines={1} style={[styles.chatTitle, { color: textPrimary }]}>
                          {u.displayName}
                        </Text>
                        <Text style={[styles.chatPreview, { color: textSecondary }]}>
                          @{u.username}
                        </Text>
                      </View>
                      <Ionicons name="chatbubble-ellipses-outline" size={20} color="#3390EC" />
                    </Pressable>
                  ))}
                </>
              )}
            </View>
          ) : null
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  headerProfile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
  },
  headerTitle: { fontSize: 19, fontWeight: '700' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  searchWrap: { paddingHorizontal: 14, paddingVertical: 10 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    borderRadius: 14,
    paddingHorizontal: 12,
  },
  searchInput: { flex: 1, fontSize: 14, height: '100%' },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  foundBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    backgroundColor: 'rgba(51, 144, 236, 0.08)',
  },
  chatBody: { flex: 1, minWidth: 0 },
  chatTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 },
  chatTitle: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  timeText: { fontSize: 11 },
  chatBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
  },
  chatPreview: { fontSize: 13, flex: 1 },
  unreadBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#3390EC',
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  emptyWrap: { padding: 32, alignItems: 'center' },
  emptyText: { fontSize: 13, textAlign: 'center' },
  discoverSection: { padding: 14, paddingBottom: 32 },
  sectionLabel: { fontSize: 12, fontWeight: '700', marginBottom: 8 },
  discoverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  joinPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(51, 144, 236, 0.14)',
  },
  joinPillText: { color: '#3390EC', fontSize: 12, fontWeight: '600' },
});

import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { db, handleFirestoreError } from '../lib/firebase';
import {
  deleteChatMessage,
  markChatAsRead,
  sendChatMessage,
  setTypingStatus,
} from '../lib/messengerService';
import { getTranslations } from '../lib/i18n';
import {
  AppLanguage,
  Chat,
  ChatMember,
  ChatMessage,
  OperationType,
  UserChatInbox,
  UserProfile,
} from '../types/messenger';
import { AvatarBadge } from '../components/AvatarBadge';

interface ChatDetailScreenProps {
  chatId: string;
  currentUser: UserProfile;
  inboxEntry?: UserChatInbox;
  peerProfile?: UserProfile;
  isDark: boolean;
  lang: AppLanguage;
  onBack: () => void;
}

export function ChatDetailScreen({
  chatId,
  currentUser,
  inboxEntry,
  peerProfile,
  isDark,
  lang,
  onBack,
}: ChatDetailScreenProps) {
  const t = getTranslations(lang);
  const isRtl = lang !== 'en';

  const [chatDoc, setChatDoc] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [members, setMembers] = useState<Record<string, ChatMember>>({});
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const unsubChat = onSnapshot(
      doc(db, 'chats', chatId),
      (snap) => {
        if (snap.exists()) setChatDoc(snap.data() as Chat);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `chats/${chatId}`)
    );

    const unsubMembers = onSnapshot(
      query(collection(db, 'chats', chatId, 'members'), limit(50)),
      (snap) => {
        const map: Record<string, ChatMember> = {};
        snap.docs.forEach((d) => {
          const m = d.data() as ChatMember;
          map[m.uid] = m;
        });
        setMembers(map);
      }
    );

    const msgPath = `chats/${chatId}/messages`;
    const unsubMsgs = onSnapshot(
      query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'desc'), limit(80)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ChatMessage).reverse();
        setMessages(list);
        setLoading(false);
        markChatAsRead(currentUser.uid, chatId);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, msgPath);
      }
    );

    markChatAsRead(currentUser.uid, chatId);

    return () => {
      unsubChat();
      unsubMembers();
      unsubMsgs();
      setTypingStatus(currentUser.uid, chatId, 'none');
    };
  }, [chatId, currentUser.uid]);

  const chatType = chatDoc?.type || inboxEntry?.type || 'direct';
  const peerUid = inboxEntry?.peerUid || '';
  const peerMember = peerUid ? members[peerUid] : undefined;
  const myMember = members[currentUser.uid];
  const canPost = chatType !== 'channel' || myMember?.canPost === true || chatDoc?.ownerId === currentUser.uid;

  const isPeerTyping = (() => {
    if (!peerMember?.typingMode || peerMember.typingMode === 'none') return false;
    const ms = peerMember.typingAt?.toMillis() ?? 0;
    return Date.now() - ms < 6000;
  })();

  const peerLastReadMs = peerMember?.lastReadAt?.toMillis() ?? 0;

  const headerTitle =
    chatType === 'saved'
      ? t.savedMessages
      : peerProfile?.displayName || chatDoc?.title || inboxEntry?.title || 'CoolGram';

  const headerAvatar =
    chatType === 'direct' && peerProfile ? peerProfile.avatarUrl : chatDoc?.avatarUrl || inboxEntry?.avatarUrl;

  const headerSub = isPeerTyping
    ? t.typingIndicator
    : peerProfile?.lastSeen && Date.now() - peerProfile.lastSeen.toMillis() < 120000
    ? t.online
    : t.lastSeenRecently;

  const handleTextChange = (val: string) => {
    setText(val);
    if (!canPost) return;
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    if (val.trim().length > 0) {
      setTypingStatus(currentUser.uid, chatId, 'typing');
      typingTimerRef.current = setTimeout(() => {
        setTypingStatus(currentUser.uid, chatId, 'none');
      }, 3000);
    } else {
      setTypingStatus(currentUser.uid, chatId, 'none');
    }
  };

  const handleSendText = async () => {
    const clean = text.trim();
    if (!clean || sending || !canPost) return;
    setSending(true);
    setText('');
    setTypingStatus(currentUser.uid, chatId, 'none');
    const replyTarget = replyTo;
    setReplyTo(null);
    try {
      await sendChatMessage({
        chatId,
        chatType,
        sender: currentUser,
        peerUid,
        text: clean,
        attachmentType: 'none',
        replyTo: replyTarget,
      });
    } finally {
      setSending(false);
    }
  };

  const handlePickImage = async () => {
    if (!canPost || sending) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.45,
      base64: true,
    });
    if (res.canceled || !res.assets[0]?.base64) return;
    const dataUri = `data:image/jpeg;base64,${res.assets[0].base64}`;
    if (dataUri.length > 930000) {
      Alert.alert(t.appName, 'Image is too large.');
      return;
    }
    setSending(true);
    try {
      await sendChatMessage({
        chatId,
        chatType,
        sender: currentUser,
        peerUid,
        text: text.trim(),
        attachmentType: 'image',
        attachmentName: 'photo.jpg',
        attachmentMime: 'image/jpeg',
        attachmentSize: dataUri.length,
        attachmentData: dataUri,
        replyTo,
      });
      setText('');
      setReplyTo(null);
    } finally {
      setSending(false);
    }
  };

  const bg = isDark ? '#0E1621' : '#DFE7EF';
  const barBg = isDark ? '#17212B' : '#FFFFFF';
  const textPrimary = isDark ? '#F8FAFC' : '#0F172A';
  const textSecondary = isDark ? '#7F91A4' : '#64748B';
  const outBubble = isDark ? '#2B5278' : '#EEFFDE';
  const inBubble = isDark ? '#182533' : '#FFFFFF';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: barBg }]} edges={['top', 'left', 'right']}>
      {/* Top Bar */}
      <View style={[styles.header, { backgroundColor: barBg }]}>
        <Pressable onPress={onBack} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color={textPrimary} />
        </Pressable>
        <AvatarBadge
          uri={headerAvatar}
          name={headerTitle}
          size={40}
          isSaved={chatType === 'saved'}
        />
        <View style={styles.headerMeta}>
          <Text numberOfLines={1} style={[styles.headerTitle, { color: textPrimary }]}>
            {headerTitle}
          </Text>
          {chatType === 'direct' && (
            <Text style={[styles.headerSub, { color: isPeerTyping ? '#3390EC' : textSecondary }]}>
              {headerSub}
            </Text>
          )}
        </View>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[styles.chatBody, { backgroundColor: bg }]}
      >
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#3390EC" />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(m) => m.id}
            contentContainerStyle={styles.listContent}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={
              <View style={styles.center}>
                <Text style={{ color: textSecondary, fontSize: 13 }}>{t.emptyMessages}</Text>
              </View>
            }
            renderItem={({ item }) => {
              const isOwn = item.senderId === currentUser.uid;
              const msgMs = item.createdAt?.toMillis() ?? 0;
              const isRead = isOwn && chatType === 'direct' && peerLastReadMs > 0 && peerLastReadMs >= msgMs;
              const timeStr = item.createdAt
                ? item.createdAt.toDate().toLocaleTimeString(lang === 'en' ? 'en-US' : 'fa-IR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '';

              return (
                <Pressable
                  onPress={() => setReplyTo(item)}
                  onLongPress={() => {
                    if (!isOwn) return;
                    Alert.alert(item.senderName, item.text || 'Message', [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: () => deleteChatMessage(chatId, item.id),
                      },
                    ]);
                  }}
                  style={[
                    styles.bubbleRow,
                    { justifyContent: isOwn ? 'flex-end' : 'flex-start' },
                  ]}
                >
                  <View
                    style={[
                      styles.bubble,
                      {
                        backgroundColor: isOwn ? outBubble : inBubble,
                        borderBottomRightRadius: isOwn ? 4 : 18,
                        borderBottomLeftRadius: isOwn ? 18 : 4,
                      },
                    ]}
                  >
                    {!isOwn && chatType !== 'direct' && (
                      <Text style={styles.senderName}>{item.senderName}</Text>
                    )}

                    {item.replyToText ? (
                      <View style={styles.replyQuote}>
                        <Text numberOfLines={1} style={styles.replySender}>
                          {item.replyToSender}
                        </Text>
                        <Text numberOfLines={1} style={[styles.replyText, { color: textSecondary }]}>
                          {item.replyToText}
                        </Text>
                      </View>
                    ) : null}

                    {item.attachmentType === 'image' && item.attachmentData ? (
                      <Image
                        source={{ uri: item.attachmentData }}
                        style={styles.msgImage}
                        resizeMode="cover"
                      />
                    ) : null}

                    {item.text ? (
                      <Text
                        style={[
                          styles.msgText,
                          { color: textPrimary, textAlign: isRtl ? 'right' : 'left' },
                        ]}
                      >
                        {item.text}
                      </Text>
                    ) : null}

                    <View style={styles.metaRow}>
                      <Text style={[styles.msgTime, { color: textSecondary }]}>{timeStr}</Text>
                      {isOwn && (
                        <Ionicons
                          name={isRead ? 'checkmark-done' : 'checkmark'}
                          size={14}
                          color={isRead ? '#3390EC' : textSecondary}
                        />
                      )}
                    </View>
                  </View>
                </Pressable>
              );
            }}
          />
        )}

        {/* Reply Bar */}
        {replyTo ? (
          <View style={[styles.replyBar, { backgroundColor: barBg }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.replySender}>
                {t.replyTo} {replyTo.senderName}
              </Text>
              <Text numberOfLines={1} style={{ color: textSecondary, fontSize: 12 }}>
                {replyTo.text || replyTo.attachmentName}
              </Text>
            </View>
            <Pressable onPress={() => setReplyTo(null)} style={styles.iconHit}>
              <Ionicons name="close" size={20} color={textSecondary} />
            </Pressable>
          </View>
        ) : null}

        {/* Composer */}
        <SafeAreaView edges={['bottom']} style={{ backgroundColor: barBg }}>
          {canPost ? (
            <View style={[styles.composer, { backgroundColor: barBg }]}>
              <Pressable onPress={handlePickImage} style={styles.iconHit}>
                <Ionicons name="image-outline" size={24} color={textSecondary} />
              </Pressable>
              <TextInput
                value={text}
                onChangeText={handleTextChange}
                placeholder={t.writeMessage}
                placeholderTextColor={textSecondary}
                multiline
                style={[
                  styles.composerInput,
                  {
                    color: textPrimary,
                    backgroundColor: isDark ? '#0E1621' : '#F1F5F9',
                    textAlign: isRtl ? 'right' : 'left',
                  },
                ]}
              />
              <Pressable
                onPress={handleSendText}
                disabled={!text.trim() || sending}
                style={[
                  styles.sendBtn,
                  (!text.trim() || sending) && { opacity: 0.45 },
                ]}
              >
                <Ionicons name="send" size={18} color="#FFFFFF" />
              </Pressable>
            </View>
          ) : (
            <View style={[styles.readonlyBar, { backgroundColor: barBg }]}>
              <Text style={{ color: textSecondary, fontSize: 12 }}>{t.channelReadonly}</Text>
            </View>
          )}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerMeta: { flex: 1, minWidth: 0 },
  headerTitle: { fontSize: 16, fontWeight: '700' },
  headerSub: { fontSize: 12, marginTop: 1 },
  chatBody: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  listContent: { padding: 12, gap: 6 },
  bubbleRow: { flexDirection: 'row', marginVertical: 2 },
  bubble: {
    maxWidth: '82%',
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  senderName: { fontSize: 12, fontWeight: '700', color: '#3390EC', marginBottom: 2 },
  replyQuote: {
    borderLeftWidth: 3,
    borderLeftColor: '#3390EC',
    paddingLeft: 8,
    marginBottom: 4,
  },
  replySender: { fontSize: 11, fontWeight: '700', color: '#3390EC' },
  replyText: { fontSize: 12 },
  msgImage: { width: 220, height: 180, borderRadius: 12, marginBottom: 4 },
  msgText: { fontSize: 15, lineHeight: 21 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 3,
  },
  msgTime: { fontSize: 10 },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.06)',
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.06)',
  },
  iconHit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  composerInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 110,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#3390EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  readonlyBar: { padding: 14, alignItems: 'center' },
});

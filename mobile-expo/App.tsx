import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, db, handleFirestoreError, testConnection } from './src/lib/firebase';
import {
  ensureOfficialChannelJoined,
  getUserProfile,
  updateLastSeenHeartbeat,
} from './src/lib/messengerService';
import { getTranslations } from './src/lib/i18n';
import {
  AppLanguage,
  OperationType,
  UserChatInbox,
  UserProfile,
} from './src/types/messenger';
import { CoolGramLogo } from './src/components/CoolGramLogo';
import { AuthScreen } from './src/screens/AuthScreen';
import { ChatsListScreen } from './src/screens/ChatsListScreen';
import { ChatDetailScreen } from './src/screens/ChatDetailScreen';
import { ProfileSettingsScreen } from './src/screens/ProfileSettingsScreen';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [profileChecked, setProfileChecked] = useState(false);

  const [inboxChats, setInboxChats] = useState<UserChatInbox[]>([]);
  const [peerProfiles, setPeerProfiles] = useState<Record<string, UserProfile>>({});
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [isDark, setIsDark] = useState(false);
  const [lang, setLang] = useState<AppLanguage>('fa');

  useEffect(() => {
    testConnection();
    AsyncStorage.multiGet(['tg_theme', 'tg_language'])
      .then((pairs) => {
        const themeVal = pairs[0]?.[1];
        const langVal = pairs[1]?.[1];
        if (themeVal === 'dark') setIsDark(true);
        if (langVal === 'fa' || langVal === 'en' || langVal === 'ar') {
          setLang(langVal);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setCurrentUser(null);
        setProfileChecked(false);
        setInboxChats([]);
        setActiveChatId(null);
        setSettingsOpen(false);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        setCurrentUser(snap.exists() ? (snap.data() as UserProfile) : null);
        setProfileChecked(true);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );
    return unsub;
  }, [authReady, firebaseUser?.uid]);

  useEffect(() => {
    if (!authReady || (firebaseUser && !profileChecked)) return;
    SplashScreen.hideAsync().catch(() => {});
  }, [authReady, firebaseUser, profileChecked]);

  useEffect(() => {
    if (!firebaseUser || !currentUser) return;
    const uid = firebaseUser.uid;
    ensureOfficialChannelJoined(uid, firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL);
    updateLastSeenHeartbeat(uid);

    const q = query(
      collection(db, 'users', uid, 'chats'),
      orderBy('lastMessageAt', 'desc'),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setInboxChats(snap.docs.map((d) => d.data() as UserChatInbox));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/chats`)
    );

    const heartbeat = setInterval(() => {
      updateLastSeenHeartbeat(uid);
    }, 60000);

    return () => {
      unsub();
      clearInterval(heartbeat);
    };
  }, [firebaseUser?.uid, currentUser?.uid]);

  useEffect(() => {
    const missing = inboxChats
      .map((c) => c.peerUid)
      .filter((uid) => uid && !peerProfiles[uid]);
    if (missing.length === 0) return;
    let cancelled = false;
    Promise.all(Array.from(new Set(missing)).map((uid) => getUserProfile(uid)))
      .then((results) => {
        if (cancelled) return;
        const next: Record<string, UserProfile> = {};
        results.forEach((prof) => {
          if (prof) next[prof.uid] = prof;
        });
        if (Object.keys(next).length > 0) {
          setPeerProfiles((prev) => ({ ...prev, ...next }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [inboxChats]);

  const handleToggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      AsyncStorage.setItem('tg_theme', next ? 'dark' : 'light').catch(() => {});
      return next;
    });
  };

  const handleChangeLanguage = (next: AppLanguage) => {
    setLang(next);
    AsyncStorage.setItem('tg_language', next).catch(() => {});
  };

  const t = getTranslations(lang);

  let screen: React.ReactNode;
  if (!authReady || (firebaseUser && !profileChecked)) {
    screen = (
      <View
        style={[
          styles.loadingWrap,
          { backgroundColor: isDark ? '#0E1621' : '#F4F8FD' },
        ]}
      >
        <CoolGramLogo size={84} />
        <Text style={[styles.loadingTitle, { color: isDark ? '#F8FAFC' : '#0F172A' }]}>
          {t.appName}
        </Text>
        <Text style={[styles.loadingSub, { color: isDark ? '#8BA0B4' : '#64748B' }]}>
          {t.loadingApp}
        </Text>
        <ActivityIndicator size="small" color="#3390EC" style={{ marginTop: 18 }} />
      </View>
    );
  } else if (!firebaseUser || !currentUser) {
    screen = (
      <AuthScreen
        firebaseUser={firebaseUser}
        needsOnboarding={Boolean(firebaseUser && !currentUser)}
        isDark={isDark}
        lang={lang}
        onChangeLanguage={handleChangeLanguage}
        onToggleTheme={handleToggleTheme}
        onProfileCreated={() => {}}
      />
    );
  } else if (settingsOpen) {
    screen = (
      <ProfileSettingsScreen
        currentUser={currentUser}
        isDark={isDark}
        lang={lang}
        onToggleTheme={handleToggleTheme}
        onChangeLanguage={handleChangeLanguage}
        onBack={() => setSettingsOpen(false)}
      />
    );
  } else if (activeChatId) {
    const inboxEntry = inboxChats.find((c) => c.chatId === activeChatId);
    const peerProfile = inboxEntry?.peerUid ? peerProfiles[inboxEntry.peerUid] : undefined;
    screen = (
      <ChatDetailScreen
        chatId={activeChatId}
        currentUser={currentUser}
        inboxEntry={inboxEntry}
        peerProfile={peerProfile}
        isDark={isDark}
        lang={lang}
        onBack={() => setActiveChatId(null)}
      />
    );
  } else {
    screen = (
      <ChatsListScreen
        currentUser={currentUser}
        inboxChats={inboxChats}
        peerProfiles={peerProfiles}
        isDark={isDark}
        lang={lang}
        onSelectChat={(id) => setActiveChatId(id)}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleTheme={handleToggleTheme}
      />
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {screen}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingTitle: {
    fontSize: 22,
    fontWeight: '700',
    marginTop: 18,
  },
  loadingSub: {
    fontSize: 12,
    marginTop: 6,
  },
});

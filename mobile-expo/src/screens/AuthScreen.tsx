import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import {
  GoogleAuthProvider,
  signInWithCredential,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, FIREBASE_CONFIG } from '../lib/firebase';
import {
  createInitialUserProfile,
  isUsernameAvailable,
} from '../lib/messengerService';
import { getTranslations } from '../lib/i18n';
import type { AppLanguage } from '../types/messenger';
import { AvatarBadge } from '../components/AvatarBadge';
import { CoolGramLogo } from '../components/CoolGramLogo';

WebBrowser.maybeCompleteAuthSession();

interface AuthScreenProps {
  firebaseUser: User | null;
  needsOnboarding: boolean;
  isDark: boolean;
  lang: AppLanguage;
  onChangeLanguage: (next: AppLanguage) => void;
  onToggleTheme: () => void;
  onProfileCreated: () => void;
}

const LANG_PILLS: Array<{ code: AppLanguage; label: string }> = [
  { code: 'fa', label: 'فارسی' },
  { code: 'en', label: 'EN' },
  { code: 'ar', label: 'العربية' },
];

export function AuthScreen({
  firebaseUser,
  needsOnboarding,
  isDark,
  lang,
  onChangeLanguage,
  onToggleTheme,
  onProfileCreated,
}: AuthScreenProps) {
  const t = getTranslations(lang);
  const isRtl = lang !== 'en';

  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  // Onboarding state
  const [displayName, setDisplayName] = useState(firebaseUser?.displayName || '');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(firebaseUser?.photoURL || '');
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid' | 'error'
  >('idle');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    webClientId:
      process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || FIREBASE_CONFIG.oAuthClientId,
    androidClientId:
      process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || FIREBASE_CONFIG.oAuthClientId,
    iosClientId:
      process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || FIREBASE_CONFIG.oAuthClientId,
  });

  useEffect(() => {
    if (!response) return;
    if (response.type === 'success') {
      const idToken = response.params?.id_token;
      if (!idToken) {
        setSigningIn(false);
        setAuthError(t.googleSetupHint);
        return;
      }
      const credential = GoogleAuthProvider.credential(idToken);
      signInWithCredential(auth, credential)
        .catch((err) => {
          setAuthError(err instanceof Error ? err.message : t.googleCancelled);
        })
        .finally(() => setSigningIn(false));
    } else if (response.type === 'error') {
      setSigningIn(false);
      setAuthError(response.error?.message || t.googleSetupHint);
    } else {
      setSigningIn(false);
      if (response.type === 'dismiss' || response.type === 'cancel') {
        setAuthError(t.googleCancelled);
      }
    }
  }, [response]);

  useEffect(() => {
    if (firebaseUser) {
      setDisplayName(firebaseUser.displayName || '');
      setAvatarUrl(firebaseUser.photoURL || '');
      const suggested = (firebaseUser.email?.split('@')[0] || 'user')
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .slice(0, 20);
      setUsername(suggested.length >= 3 ? suggested : `user_${suggested}`);
    }
  }, [firebaseUser]);

  useEffect(() => {
    if (!needsOnboarding || !username) return;
    const clean = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,32}$/.test(clean)) {
      setUsernameStatus('invalid');
      return;
    }
    setUsernameStatus('checking');
    const timer = setTimeout(async () => {
      try {
        const ok = await isUsernameAvailable(clean);
        setUsernameStatus(ok ? 'available' : 'taken');
      } catch {
        setUsernameStatus('error');
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [username, needsOnboarding]);

  const handleGooglePress = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await promptAsync();
    } catch (err) {
      setSigningIn(false);
      setAuthError(err instanceof Error ? err.message : t.googleSetupHint);
    }
  };

  const handlePickAvatar = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.45,
      base64: true,
    });
    if (!res.canceled && res.assets[0]?.base64) {
      setAvatarUrl(`data:image/jpeg;base64,${res.assets[0].base64}`);
    }
  };

  const handleCompleteOnboarding = async () => {
    if (!firebaseUser) return;
    setFormError('');
    const cleanName = displayName.trim();
    const cleanUser = username.trim().toLowerCase();

    if (cleanName.length < 1 || cleanName.length > 64) {
      setFormError(t.errDisplayName);
      return;
    }
    if (!/^[a-z0-9_]{3,32}$/.test(cleanUser)) {
      setFormError(t.errUsernameRegex);
      return;
    }
    setSubmitting(true);
    try {
      const available = await isUsernameAvailable(cleanUser);
      if (!available) {
        setFormError(t.errUsernameTaken);
        setSubmitting(false);
        return;
      }
      await createInitialUserProfile({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        displayName: cleanName,
        username: cleanUser,
        bio: bio.trim(),
        avatarUrl,
      });
      onProfileCreated();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Error');
    } finally {
      setSubmitting(false);
    }
  };

  const bg = isDark ? '#0E1621' : '#F4F8FD';
  const cardBg = isDark ? '#17212B' : '#FFFFFF';
  const textPrimary = isDark ? '#F8FAFC' : '#0F172A';
  const textSecondary = isDark ? '#8BA0B4' : '#64748B';
  const inputBg = isDark ? '#0E1621' : '#F8FAFC';
  const borderColor = isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: bg }]}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <View style={[styles.langGroup, { backgroundColor: cardBg, borderColor }]}>
          {LANG_PILLS.map((opt) => {
            const active = lang === opt.code;
            return (
              <Pressable
                key={opt.code}
                onPress={() => onChangeLanguage(opt.code)}
                style={[
                  styles.langBtn,
                  active && { backgroundColor: '#3390EC' },
                ]}
              >
                <Text
                  style={[
                    styles.langText,
                    { color: active ? '#FFFFFF' : textSecondary },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={onToggleTheme}
          style={[styles.themeBtn, { backgroundColor: cardBg, borderColor }]}
        >
          <Ionicons
            name={isDark ? 'sunny' : 'moon'}
            size={20}
            color={textPrimary}
          />
        </Pressable>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {!needsOnboarding ? (
            <View style={styles.heroWrap}>
              <CoolGramLogo size={88} />
              <Text style={[styles.appTitle, { color: textPrimary }]}>
                {t.appName}
              </Text>
              <Text style={[styles.appSub, { color: textSecondary }]}>
                {t.appSubtitle}
              </Text>

              <View
                style={[
                  styles.card,
                  { backgroundColor: cardBg, borderColor },
                ]}
              >
                {authError ? (
                  <View style={styles.errorBox}>
                    <Text style={styles.errorText}>{authError}</Text>
                  </View>
                ) : null}

                <Pressable
                  disabled={!request || signingIn}
                  onPress={handleGooglePress}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] },
                    (!request || signingIn) && { opacity: 0.6 },
                  ]}
                >
                  {signingIn ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="logo-google" size={20} color="#FFFFFF" />
                      <Text style={styles.primaryBtnText}>{t.googleSignIn}</Text>
                    </>
                  )}
                </Pressable>
              </View>
            </View>
          ) : (
            <View
              style={[
                styles.card,
                { backgroundColor: cardBg, borderColor },
              ]}
            >
              <Text style={[styles.onboardTitle, { color: textPrimary }]}>
                {t.completeProfileTitle}
              </Text>
              <Text style={[styles.onboardSub, { color: textSecondary }]}>
                {t.completeProfileSub}
              </Text>

              <Pressable onPress={handlePickAvatar} style={styles.avatarWrap}>
                <AvatarBadge uri={avatarUrl} name={displayName || 'C'} size={84} />
                <View style={styles.cameraBadge}>
                  <Ionicons name="camera" size={16} color="#FFFFFF" />
                </View>
              </Pressable>

              {formError ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{formError}</Text>
                </View>
              ) : null}

              <Text style={[styles.label, { color: textSecondary, textAlign: isRtl ? 'right' : 'left' }]}>
                {t.fullName}
              </Text>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder={t.fullNamePlaceholder}
                placeholderTextColor={textSecondary}
                style={[
                  styles.input,
                  {
                    backgroundColor: inputBg,
                    borderColor,
                    color: textPrimary,
                    textAlign: isRtl ? 'right' : 'left',
                  },
                ]}
              />

              <Text style={[styles.label, { color: textSecondary, textAlign: isRtl ? 'right' : 'left' }]}>
                {t.usernameUnique}
              </Text>
              <TextInput
                value={username}
                onChangeText={(v) => setUsername(v.toLowerCase())}
                placeholder="ali_rezaei"
                placeholderTextColor={textSecondary}
                autoCapitalize="none"
                style={[
                  styles.input,
                  {
                    backgroundColor: inputBg,
                    borderColor,
                    color: textPrimary,
                    textAlign: 'left',
                  },
                ]}
              />
              {usernameStatus !== 'idle' && (
                <Text
                  style={[
                    styles.statusHint,
                    {
                      color:
                        usernameStatus === 'available'
                          ? '#10B981'
                          : usernameStatus === 'checking'
                          ? textSecondary
                          : '#F43F5E',
                    },
                  ]}
                >
                  {usernameStatus === 'available'
                    ? t.usernameValidAvail
                    : usernameStatus === 'taken'
                    ? t.usernameTaken
                    : usernameStatus === 'invalid'
                    ? t.usernameInvalid
                    : usernameStatus === 'error'
                    ? 'Error checking availability — retry'
                    : '...'}
                </Text>
              )}

              <Text style={[styles.label, { color: textSecondary, textAlign: isRtl ? 'right' : 'left' }]}>
                {t.bioOpt}
              </Text>
              <TextInput
                value={bio}
                onChangeText={setBio}
                placeholder={t.bioPlaceholder}
                placeholderTextColor={textSecondary}
                multiline
                style={[
                  styles.input,
                  styles.textArea,
                  {
                    backgroundColor: inputBg,
                    borderColor,
                    color: textPrimary,
                    textAlign: isRtl ? 'right' : 'left',
                  },
                ]}
              />

              <View style={styles.rowBtns}>
                <Pressable
                  onPress={() => signOut(auth)}
                  style={[styles.secondaryBtn, { borderColor }]}
                >
                  <Text style={[styles.secondaryBtnText, { color: textSecondary }]}>
                    {t.signOut}
                  </Text>
                </Pressable>
                <Pressable
                  disabled={
                    submitting ||
                    usernameStatus === 'checking' ||
                    usernameStatus === 'taken' ||
                    usernameStatus === 'invalid' ||
                    usernameStatus === 'error'
                  }
                  onPress={handleCompleteOnboarding}
                  style={[
                    styles.primaryBtn,
                    styles.flex,
                    (submitting || usernameStatus !== 'available') && { opacity: 0.6 },
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>{t.continueBtn}</Text>
                  )}
                </Pressable>
              </View>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  langGroup: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
  },
  langBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    minHeight: 36,
    justifyContent: 'center',
  },
  langText: { fontSize: 12, fontWeight: '600' },
  themeBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  heroWrap: {
    alignItems: 'center',
  },
  appTitle: {
    fontSize: 26,
    fontWeight: '700',
    marginTop: 20,
  },
  appSub: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 22,
    marginTop: 8,
    marginBottom: 24,
    maxWidth: 320,
  },
  card: {
    width: '100%',
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 4,
  },
  primaryBtn: {
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: '#3390EC',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  secondaryBtn: {
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  errorBox: {
    backgroundColor: 'rgba(244,63,94,0.12)',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    color: '#F43F5E',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  onboardTitle: {
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  onboardSub: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 16,
  },
  avatarWrap: {
    alignSelf: 'center',
    marginBottom: 18,
    position: 'relative',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#3390EC',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  textArea: {
    minHeight: 76,
    paddingTop: 12,
    textAlignVertical: 'top',
  },
  statusHint: {
    fontSize: 11,
    marginTop: 4,
  },
  rowBtns: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
});

import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { isUsernameAvailable, updateOwnProfile } from '../lib/messengerService';
import { getTranslations } from '../lib/i18n';
import type { AppLanguage, UserProfile } from '../types/messenger';
import { AvatarBadge } from '../components/AvatarBadge';

interface ProfileSettingsScreenProps {
  currentUser: UserProfile;
  isDark: boolean;
  lang: AppLanguage;
  onToggleTheme: () => void;
  onChangeLanguage: (next: AppLanguage) => void;
  onBack: () => void;
}

const LANGS: Array<{ code: AppLanguage; label: string }> = [
  { code: 'fa', label: 'فارسی' },
  { code: 'en', label: 'English' },
  { code: 'ar', label: 'العربية' },
];

export function ProfileSettingsScreen({
  currentUser,
  isDark,
  lang,
  onToggleTheme,
  onChangeLanguage,
  onBack,
}: ProfileSettingsScreenProps) {
  const t = getTranslations(lang);
  const isRtl = lang !== 'en';

  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [username, setUsername] = useState(currentUser.username);
  const [bio, setBio] = useState(currentUser.bio);
  const [avatarUrl, setAvatarUrl] = useState(currentUser.avatarUrl);
  const [saving, setSaving] = useState(false);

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

  const handleSave = async () => {
    const cleanName = displayName.trim();
    const cleanUser = username.trim().toLowerCase();
    if (!cleanName || cleanName.length > 64) {
      Alert.alert(t.appName, t.errDisplayName);
      return;
    }
    if (!/^[a-z0-9_]{3,32}$/.test(cleanUser)) {
      Alert.alert(t.appName, t.errUsernameRegex);
      return;
    }
    setSaving(true);
    try {
      const ok = await isUsernameAvailable(cleanUser, currentUser.uid);
      if (!ok) {
        Alert.alert(t.appName, t.errUsernameTaken);
        setSaving(false);
        return;
      }
      await updateOwnProfile(currentUser.uid, currentUser.username, {
        displayName: cleanName,
        username: cleanUser,
        bio: bio.trim(),
        avatarUrl,
        accentColor: currentUser.accentColor,
      });
      Alert.alert(t.appName, t.profileSaved);
    } catch (err) {
      Alert.alert(t.appName, err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const bg = isDark ? '#0E1621' : '#F4F6F9';
  const cardBg = isDark ? '#17212B' : '#FFFFFF';
  const textPrimary = isDark ? '#F8FAFC' : '#0F172A';
  const textSecondary = isDark ? '#7F91A4' : '#64748B';
  const borderColor = isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: bg }]} edges={['top', 'left', 'right']}>
      <View style={[styles.header, { backgroundColor: cardBg, borderBottomColor: borderColor }]}>
        <Pressable onPress={onBack} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color={textPrimary} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: textPrimary }]}>{t.settingsTitle}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
          <Pressable onPress={handlePickAvatar} style={styles.avatarWrap}>
            <AvatarBadge uri={avatarUrl} name={displayName || 'C'} size={86} />
            <View style={styles.cameraBadge}>
              <Ionicons name="camera" size={16} color="#FFFFFF" />
            </View>
          </Pressable>

          <Text style={[styles.label, { color: textSecondary, textAlign: isRtl ? 'right' : 'left' }]}>
            {t.fullName}
          </Text>
          <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            style={[
              styles.input,
              {
                backgroundColor: bg,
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
            autoCapitalize="none"
            style={[styles.input, { backgroundColor: bg, borderColor, color: textPrimary }]}
          />

          <Text style={[styles.label, { color: textSecondary, textAlign: isRtl ? 'right' : 'left' }]}>
            {t.bioOpt}
          </Text>
          <TextInput
            value={bio}
            onChangeText={setBio}
            multiline
            style={[
              styles.input,
              styles.textArea,
              {
                backgroundColor: bg,
                borderColor,
                color: textPrimary,
                textAlign: isRtl ? 'right' : 'left',
              },
            ]}
          />

          <Pressable
            disabled={saving}
            onPress={handleSave}
            style={[styles.saveBtn, saving && { opacity: 0.6 }]}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.saveBtnText}>{t.saveProfile}</Text>
            )}
          </Pressable>
        </View>

        <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
          <View style={styles.switchRow}>
            <Text style={[styles.rowTitle, { color: textPrimary }]}>{t.darkMode}</Text>
            <Switch value={isDark} onValueChange={onToggleTheme} trackColor={{ true: '#3390EC' }} />
          </View>

          <Text style={[styles.label, { color: textSecondary, marginTop: 14 }]}>
            {t.languageLabel}
          </Text>
          <View style={styles.langRow}>
            {LANGS.map((opt) => {
              const active = lang === opt.code;
              return (
                <Pressable
                  key={opt.code}
                  onPress={() => onChangeLanguage(opt.code)}
                  style={[
                    styles.langPill,
                    { borderColor },
                    active && { backgroundColor: '#3390EC', borderColor: '#3390EC' },
                  ]}
                >
                  <Text style={{ color: active ? '#FFFFFF' : textPrimary, fontWeight: '600', fontSize: 13 }}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Pressable
          onPress={() => signOut(auth)}
          style={[styles.signOutBtn, { backgroundColor: cardBg, borderColor }]}
        >
          <Ionicons name="log-out-outline" size={20} color="#F43F5E" />
          <Text style={styles.signOutText}>{t.signOut}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '700' },
  content: { padding: 16, gap: 16 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
  avatarWrap: { alignSelf: 'center', marginBottom: 12, position: 'relative' },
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
  label: { fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 10 },
  input: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  textArea: { minHeight: 72, paddingTop: 10, textAlignVertical: 'top' },
  saveBtn: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: '#3390EC',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  langRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  langPill: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutBtn: {
    minHeight: 50,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  signOutText: { color: '#F43F5E', fontSize: 15, fontWeight: '600' },
});

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Bell,
  BellOff,
  Check,
  Clock,
  Database,
  Eye,
  FolderPlus,
  Globe,
  HardDrive,
  Laptop,
  Lock,
  MessageSquare,
  Moon,
  Palette,
  Plus,
  Shield,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Unlock,
  User as UserIcon,
  Volume2,
  X,
  Loader2,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db, execWithServerAck } from '../lib/firebase';
import { hashPasscode } from '../lib/crypto';
import {
  AppSettings,
  ChatFolder,
  PrivacyOption,
  UserChatInbox,
  UserProfile,
  WallpaperId,
} from '../types/messenger';
import {
  findUserByUsername,
  getUserProfile,
  resetAllMuteNotifications,
  updatePrivacySettings,
} from '../lib/messengerService';
import {
  clearAppMediaCache,
  estimateStorageUsage,
  getDeviceSessionLabel,
  playTelegramSound,
} from '../lib/settings';
import { LANGUAGE_OPTIONS, useTranslation } from '../lib/i18n';
import { formatBytes } from '../lib/media';
import { Avatar, PremiumBadge, VerifiedBadge } from './Badges';
import { PWAInstallButton } from './PWAInstallButton';

type SettingsSection =
  | 'menu'
  | 'privacy'
  | 'chat'
  | 'folders'
  | 'notifications'
  | 'storage'
  | 'language';

const FOLDER_EMOJIS = ['📁', '💼', '👨‍👩‍👧', '📰', '🎮', '🎓', '⭐', '🔥'];

interface SettingsModalProps {
  open: boolean;
  initialSection?: SettingsSection;
  currentUser: UserProfile;
  settings: AppSettings;
  isDark: boolean;
  hasPasscode: boolean;
  inboxChats: UserChatInbox[];
  peerProfiles: Record<string, UserProfile>;
  onUpdateSettings: (next: AppSettings) => void;
  onToggleTheme: () => void;
  onPasscodeChanged: (newHash: string | null) => void;
  onLockNow: () => void;
  onOpenProfile: () => void;
  onOpenPremium: () => void;
  onClose: () => void;
}

export function SettingsModal({
  open,
  initialSection = 'menu',
  currentUser,
  settings,
  isDark,
  hasPasscode,
  inboxChats,
  peerProfiles,
  onUpdateSettings,
  onToggleTheme,
  onPasscodeChanged,
  onLockNow,
  onOpenProfile,
  onOpenPremium,
  onClose,
}: SettingsModalProps) {
  const { lang, isRtl, t, setLanguage } = useTranslation();
  const [section, setSection] = useState<SettingsSection>(initialSection);

  // Passcode state
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  // Privacy saving indicator
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  // Folders creator state
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderEmoji, setNewFolderEmoji] = useState('📁');
  const [newFolderFilter, setNewFolderFilter] =
    useState<ChatFolder['filter']>('unread');

  // Storage usage state
  const [storageInfo, setStorageInfo] = useState<{
    totalBytes: number;
    localStorageBytes: number;
    cacheBytes: number;
  } | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [cacheClearedToast, setCacheClearedToast] = useState(false);
  const [notifResetDone, setNotifResetDone] = useState(false);
  const [actionError, setActionError] = useState('');
  const [resolvedBlockedPeers, setResolvedBlockedPeers] = useState<Record<string, UserProfile>>({});
  const [blockUsernameInput, setBlockUsernameInput] = useState('');
  const [blockingUser, setBlockingUser] = useState(false);
  const [blockFeedback, setBlockFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (open) {
      setSection(initialSection);
      setCacheClearedToast(false);
      setNotifResetDone(false);
      setActionError('');
      setPinError('');
    }
  }, [open, initialSection]);

  useEffect(() => {
    setActionError('');
  }, [section]);

  useEffect(() => {
    if (open && section === 'storage') {
      estimateStorageUsage().then(setStorageInfo).catch(() => {});
    }
  }, [open, section]);

  useEffect(() => {
    if (!open || section !== 'privacy' || settings.blockedUids.length === 0) return;
    const missing = settings.blockedUids.filter(
      (uid) => !peerProfiles[uid] && !resolvedBlockedPeers[uid]
    );
    if (missing.length === 0) return;
    let cancelled = false;
    Promise.all(
      missing.map(async (uid) => {
        const prof = await getUserProfile(uid).catch(() => null);
        return [uid, prof] as const;
      })
    ).then((pairs) => {
      if (cancelled) return;
      const updates: Record<string, UserProfile> = {};
      for (const [uid, prof] of pairs) {
        if (prof) updates[uid] = prof;
      }
      if (Object.keys(updates).length > 0) {
        setResolvedBlockedPeers((prev) => ({ ...prev, ...updates }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, section, settings.blockedUids, peerProfiles, resolvedBlockedPeers]);

  const updateSetting = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onUpdateSettings({ ...settings, [key]: value });
  };

  const handlePrivacyChange = async (
    field: 'privacyLastSeen' | 'privacyPhoto' | 'privacyForward' | 'privacyBirthday',
    value: PrivacyOption
  ) => {
    setSavingPrivacy(true);
    setActionError('');
    try {
      await updatePrivacySettings(currentUser.uid, { [field]: value });
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : t.saveChangesErr);
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleSetPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin)) {
      setPinError(t.pinError);
      return;
    }
    setSavingPin(true);
    setPinError('');
    setActionError('');
    try {
      const hashed = await hashPasscode(pin, currentUser.uid);
      await execWithServerAck(
        () =>
          updateDoc(doc(db, 'users', currentUser.uid, 'private', 'info'), {
            passcodeEnabled: true,
            updatedAt: serverTimestamp(),
          }),
        { timeoutMs: 15000, maxAttempts: 3 }
      );
      localStorage.setItem(`tg_passcode_${currentUser.uid}`, hashed);
      onPasscodeChanged(hashed);
      setPin('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t.saveChangesErr;
      setPinError(msg);
      setActionError(msg);
    } finally {
      setSavingPin(false);
    }
  };

  const handleDisablePasscode = async () => {
    setSavingPin(true);
    setPinError('');
    setActionError('');
    try {
      await execWithServerAck(
        () =>
          updateDoc(doc(db, 'users', currentUser.uid, 'private', 'info'), {
            passcodeEnabled: false,
            updatedAt: serverTimestamp(),
          }),
        { timeoutMs: 15000, maxAttempts: 3 }
      );
      localStorage.removeItem(`tg_passcode_${currentUser.uid}`);
      onPasscodeChanged(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t.saveChangesErr;
      setPinError(msg);
      setActionError(msg);
    } finally {
      setSavingPin(false);
    }
  };

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean) return;
    const folder: ChatFolder = {
      id: `fld_${Date.now()}`,
      name: clean.slice(0, 20),
      emoji: newFolderEmoji,
      filter: newFolderFilter,
      chatIds: [],
    };
    updateSetting('folders', [...settings.folders, folder]);
    setNewFolderName('');
  };

  const handleToggleBrowserNotifications = async () => {
    if (settings.browserNotifications) {
      updateSetting('browserNotifications', false);
      return;
    }
    if (typeof Notification === 'undefined') return;
    if (Notification.permission === 'granted') {
      updateSetting('browserNotifications', true);
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      updateSetting('browserNotifications', true);
    }
  };

  const sessionInfo = getDeviceSessionLabel(lang);
  const mutedCount = inboxChats.filter((c) => c.isMuted).length;
  const activeLangOption = LANGUAGE_OPTIONS.find((opt) => opt.code === lang);

  const staticWallpapers: { id: WallpaperId; label: string; previewClass: string }[] = [
    { id: 'classic', label: t.wpClassic, previewClass: 'tg-wallpaper' },
    { id: 'ocean', label: t.wpOcean, previewClass: 'tg-wallpaper-ocean' },
    { id: 'violet', label: t.wpViolet, previewClass: 'tg-wallpaper-violet' },
    { id: 'forest', label: t.wpForest, previewClass: 'tg-wallpaper-forest' },
    { id: 'night', label: t.wpNight, previewClass: 'tg-wallpaper-night' },
    { id: 'minimal', label: t.wpMinimal, previewClass: 'tg-wallpaper-minimal' },
  ];

  const animatedWallpapers: { id: WallpaperId; label: string; previewClass: string }[] = [
    { id: 'aurora', label: t.wpAurora, previewClass: 'tg-wallpaper-aurora' },
    { id: 'starlight', label: t.wpStarlight, previewClass: 'tg-wallpaper-starlight' },
    { id: 'waves', label: t.wpWaves, previewClass: 'tg-wallpaper-waves' },
    { id: 'prism', label: t.wpPrism, previewClass: 'tg-wallpaper-prism' },
  ];

  const handleBlockByUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = blockUsernameInput.trim().replace(/^@/, '');
    if (!raw || blockingUser) return;
    setBlockingUser(true);
    setBlockFeedback(null);
    try {
      const found = await findUserByUsername(raw);
      if (!found) {
        setBlockFeedback({ type: 'err', text: t.userNotFound });
        return;
      }
      if (found.uid === currentUser.uid) {
        setBlockFeedback({ type: 'err', text: t.cannotBlockSelfMsg });
        return;
      }
      if (settings.blockedUids.includes(found.uid)) {
        setBlockFeedback({ type: 'err', text: t.alreadyBlockedMsg });
        return;
      }
      setResolvedBlockedPeers((prev) => ({ ...prev, [found.uid]: found }));
      updateSetting('blockedUids', [...settings.blockedUids, found.uid]);
      setBlockUsernameInput('');
      setBlockFeedback({ type: 'ok', text: t.userBlockedAdded });
    } catch (err: unknown) {
      setBlockFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : t.errUnexpected,
      });
    } finally {
      setBlockingUser(false);
    }
  };

  const sectionTitles: Record<SettingsSection, string> = {
    menu: t.settings,
    privacy: t.secPrivacy,
    chat: t.secChat,
    folders: t.secFolders,
    notifications: t.secNotifications,
    storage: t.secStorage,
    language: t.secLanguage,
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            className="relative w-full max-w-lg bg-white dark:bg-[#17212B] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden z-10 max-h-[90vh] flex flex-col"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                {section !== 'menu' && (
                  <button
                    type="button"
                    onClick={() => setSection('menu')}
                    aria-label={t.back}
                    className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    {isRtl ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
                  </button>
                )}
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {sectionTitles[section]}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t.close}
                className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-[#202B36] flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {actionError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs">
                  {actionError}
                </div>
              )}
              {section === 'menu' && (
                <>
                  {/* Profile Banner */}
                  <div className="p-4 rounded-2xl bg-gradient-to-br from-[#2B7CD3]/12 to-[#3390EC]/6 dark:from-[#202B36] dark:to-[#182533] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        src={currentUser.avatarUrl}
                        name={currentUser.displayName}
                        size="lg"
                        isPremium={currentUser.isPremiumDemo}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-base font-bold text-slate-900 dark:text-white truncate">
                            {currentUser.displayName}
                          </span>
                          {currentUser.isVerified && <VerifiedBadge size={16} />}
                          {currentUser.isPremiumDemo && (
                            <PremiumBadge emoji={currentUser.premiumEmoji} size={15} />
                          )}
                        </div>
                        <div className="text-xs text-[var(--tg-accent)] font-latin" dir="ltr">
                          @{currentUser.username}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] mt-0.5 truncate">
                          {currentUser.bio || t.noBio}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenProfile();
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[var(--tg-accent)] text-white text-xs font-medium shrink-0 cursor-pointer"
                    >
                      {t.edit}
                    </button>
                  </div>

                  {/* Telegram Settings Navigation List */}
                  <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                    <SettingsMenuRow
                      icon={<Shield className="w-5 h-5 text-emerald-500" />}
                      title={t.secPrivacy}
                      subtitle={t.secPrivacySub}
                      onClick={() => setSection('privacy')}
                    />
                    <SettingsMenuRow
                      icon={<MessageSquare className="w-5 h-5 text-[#3390EC]" />}
                      title={t.secChat}
                      subtitle={t.secChatSub}
                      onClick={() => setSection('chat')}
                    />
                    <SettingsMenuRow
                      icon={<FolderPlus className="w-5 h-5 text-amber-500" />}
                      title={t.secFolders}
                      subtitle={`${settings.folders.length} ${t.foldersSubCount}`}
                      onClick={() => setSection('folders')}
                    />
                    <SettingsMenuRow
                      icon={<Bell className="w-5 h-5 text-rose-500" />}
                      title={t.secNotifications}
                      subtitle={t.secNotificationsSub}
                      onClick={() => setSection('notifications')}
                    />
                    <SettingsMenuRow
                      icon={<Database className="w-5 h-5 text-cyan-500" />}
                      title={t.secStorage}
                      subtitle={t.secStorageSub}
                      onClick={() => setSection('storage')}
                    />
                    <SettingsMenuRow
                      icon={<Globe className="w-5 h-5 text-indigo-500" />}
                      title={t.secLanguage}
                      subtitle={activeLangOption ? `${activeLangOption.nativeName} (${activeLangOption.englishName})` : t.secLanguageDesc}
                      onClick={() => setSection('language')}
                    />
                    <SettingsMenuRow
                      icon={<Sparkles className="w-5 h-5 text-violet-500" />}
                      title={t.secPremium}
                      subtitle={
                        currentUser.isPremiumDemo
                          ? t.secPremiumActive
                          : t.secPremiumInactive
                      }
                      onClick={() => {
                        onClose();
                        onOpenPremium();
                      }}
                    />
                  </div>

                  <PWAInstallButton variant="card" />
                </>
              )}

              {section === 'language' && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500 dark:text-[#7F91A4] leading-relaxed">
                    {t.languageSectionHint}
                  </p>

                  <div className="space-y-2.5">
                    {LANGUAGE_OPTIONS.map((opt) => {
                      const active = lang === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          onClick={() => setLanguage(opt.code)}
                          className={`w-full p-3.5 rounded-2xl border-2 flex items-center justify-between gap-3 text-start transition-all cursor-pointer ${
                            active
                              ? 'border-[var(--tg-accent)] bg-[var(--tg-accent)]/8 dark:bg-[var(--tg-accent)]/12'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1621]/60 hover:border-slate-300 dark:hover:border-slate-700'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-slate-900 dark:text-white">
                                {opt.nativeName}
                              </span>
                              <span className="text-[11px] text-slate-400 dark:text-[#7F91A4]">
                                ({opt.englishName})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] mt-0.5">
                              {opt.hint}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {active && (
                              <span className="text-[11px] font-semibold text-[var(--tg-accent)]">
                                {t.selectedBadge}
                              </span>
                            )}
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
                                active
                                  ? 'bg-[var(--tg-accent)] text-white'
                                  : 'border border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {active && <Check className="w-3.5 h-3.5" />}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {section === 'privacy' && (
                <div className="space-y-4">
                  {/* Privacy Visibility Rules */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                        <Eye className="w-4 h-4 text-[var(--tg-accent)]" />
                        <span>{t.privacyProfileTitle}</span>
                      </div>
                      {savingPrivacy && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--tg-accent)]" />
                      )}
                    </div>

                    <PrivacyRow
                      label={t.privacyLastSeen}
                      value={currentUser.privacyLastSeen || 'everybody'}
                      everybodyLabel={t.everybody}
                      nobodyLabel={t.nobody}
                      onChange={(v) => handlePrivacyChange('privacyLastSeen', v)}
                    />
                    <PrivacyRow
                      label={t.privacyPhoto}
                      value={currentUser.privacyPhoto || 'everybody'}
                      everybodyLabel={t.everybody}
                      nobodyLabel={t.nobody}
                      onChange={(v) => handlePrivacyChange('privacyPhoto', v)}
                    />
                    <PrivacyRow
                      label={t.privacyForward}
                      value={currentUser.privacyForward || 'everybody'}
                      everybodyLabel={t.everybody}
                      nobodyLabel={t.nobody}
                      onChange={(v) => handlePrivacyChange('privacyForward', v)}
                    />
                    <PrivacyRow
                      label={t.privacyBirthday}
                      value={currentUser.privacyBirthday || 'everybody'}
                      everybodyLabel={t.everybody}
                      nobodyLabel={t.nobody}
                      onChange={(v) => handlePrivacyChange('privacyBirthday', v)}
                    />
                  </div>

                  {/* Passcode Lock & Auto Lock */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Lock className="w-4 h-4 text-[var(--tg-accent)]" />
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {t.passcodeLock}
                        </span>
                      </div>
                      <span className="text-xs text-slate-500">
                        {hasPasscode ? t.active : t.inactive}
                      </span>
                    </div>

                    {hasPasscode ? (
                      <>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onLockNow();
                            }}
                            className="flex-1 h-10 rounded-xl bg-[var(--tg-accent)] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>{t.lockNow}</span>
                          </button>
                          <button
                            type="button"
                            disabled={savingPin}
                            onClick={handleDisablePasscode}
                            className="px-4 h-10 rounded-xl border border-rose-300 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            <span>{t.removePasscode}</span>
                          </button>
                        </div>

                        <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800 flex items-center justify-between text-xs">
                          <span className="text-slate-600 dark:text-slate-300">
                            {t.autoLockLabel}
                          </span>
                          <select
                            value={settings.autoLockMinutes}
                            onChange={(e) =>
                              updateSetting('autoLockMinutes', Number(e.target.value))
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
                          >
                            <option value={0}>{t.autoLockOff}</option>
                            <option value={1}>{t.min1}</option>
                            <option value={5}>{t.min5}</option>
                            <option value={15}>{t.min15}</option>
                          </select>
                        </div>
                      </>
                    ) : (
                      <form onSubmit={handleSetPasscode} className="space-y-2.5">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          dir="ltr"
                          value={pin}
                          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                          placeholder={t.pinPlaceholder}
                          className="w-full h-10 px-3.5 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-sm font-mono-nums text-center text-slate-900 dark:text-white focus:outline-none"
                        />
                        {pinError && <div className="text-xs text-rose-500">{pinError}</div>}
                        <button
                          type="submit"
                          disabled={savingPin}
                          className="w-full h-10 rounded-xl bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] text-white text-xs font-medium cursor-pointer"
                        >
                          {t.enablePasscode}
                        </button>
                      </form>
                    )}
                  </div>

                  {/* Blocked Users */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                        <Ban className="w-4 h-4 text-rose-500" />
                        <span>{t.blockedUsers}</span>
                      </div>
                      <span className="text-xs font-mono-nums text-slate-500">
                        {settings.blockedUids.length}
                      </span>
                    </div>

                    <form onSubmit={handleBlockByUsername} className="space-y-1.5">
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-[#7F91A4]">
                        {t.blockByUsernameLabel}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          dir="ltr"
                          value={blockUsernameInput}
                          onChange={(e) => setBlockUsernameInput(e.target.value)}
                          placeholder={t.blockByUsernamePlaceholder}
                          className="flex-1 h-9 px-3 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs font-latin text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/30"
                        />
                        <button
                          type="submit"
                          disabled={blockingUser || !blockUsernameInput.trim()}
                          className="h-9 px-3 rounded-xl bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          {blockingUser ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                          <span>{t.blockUserBtn}</span>
                        </button>
                      </div>
                      {blockFeedback && (
                        <div
                          className={`text-[11px] ${
                            blockFeedback.type === 'ok'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-500'
                          }`}
                        >
                          {blockFeedback.text}
                        </div>
                      )}
                    </form>

                    {settings.blockedUids.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-[#7F91A4]">
                        {t.noBlockedUsers}
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-56 overflow-y-auto">
                        {settings.blockedUids.map((bUid) => {
                          const p = peerProfiles[bUid] || resolvedBlockedPeers[bUid];
                          return (
                            <div
                              key={bUid}
                              className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white dark:bg-[#17212B] text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Avatar
                                  src={p?.avatarUrl}
                                  name={p?.displayName || bUid}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <div className="text-slate-800 dark:text-slate-200 font-semibold truncate">
                                    {p ? p.displayName : t.userFallback}
                                  </div>
                                  <div className="text-[11px] text-slate-400 font-latin truncate" dir="ltr">
                                    {p ? `@${p.username}` : bUid.slice(0, 12)}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  updateSetting(
                                    'blockedUids',
                                    settings.blockedUids.filter((x) => x !== bUid)
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-medium cursor-pointer shrink-0"
                              >
                                {t.unblock}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Active Session & Self-Destruct */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 space-y-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                      <Laptop className="w-4 h-4 text-[var(--tg-accent)]" />
                      <span>{t.activeSession}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-white dark:bg-[#17212B] flex items-center justify-between text-xs">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          CoolGram Web ({sessionInfo.browser})
                        </div>
                        <div className="text-slate-500 dark:text-[#7F91A4] mt-0.5 font-latin">
                          {sessionInfo.os} • {auth.currentUser?.email}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[11px] font-medium">
                        {t.online}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800 flex items-center justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-300">
                        {t.autoDeleteAcc}
                      </span>
                      <select
                        value={settings.inactivityDeleteMonths}
                        onChange={(e) =>
                          updateSetting('inactivityDeleteMonths', Number(e.target.value))
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
                      >
                        <option value={1}>{t.month1}</option>
                        <option value={3}>{t.month3}</option>
                        <option value={6}>{t.month6}</option>
                        <option value={12}>{t.year1}</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {section === 'chat' && (
                <div className="space-y-4">
                  {/* Live Bubble Preview */}
                  <div
                    className={`p-4 rounded-2xl border border-slate-200/70 dark:border-slate-800 space-y-2 ${
                      settings.wallpaper === 'classic'
                        ? 'tg-wallpaper'
                        : `tg-wallpaper-${settings.wallpaper}`
                    }`}
                  >
                    <div className="flex justify-end">
                      <div
                        className="px-3.5 py-2 bg-white dark:bg-[#182533] text-slate-900 dark:text-white shadow-xs max-w-[80%]"
                        style={{
                          fontSize: `${settings.textSize}px`,
                          borderRadius: `${settings.bubbleRadius}px`,
                        }}
                      >
                        {t.previewInMsg}
                      </div>
                    </div>
                    <div className="flex justify-start">
                      <div
                        className="px-3.5 py-2 bg-[#EEFFDE] dark:bg-[#2B5278] text-slate-900 dark:text-white shadow-xs max-w-[80%]"
                        style={{
                          fontSize: `${settings.textSize}px`,
                          borderRadius: `${settings.bubbleRadius}px`,
                        }}
                      >
                        {t.previewOutMsg}
                      </div>
                    </div>
                  </div>

                  {/* Text Size & Bubble Radius Sliders */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 space-y-4">
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                          <Sliders className="w-3.5 h-3.5 text-[var(--tg-accent)]" />
                          <span>{t.msgTextSize}</span>
                        </span>
                        <span className="font-mono-nums text-[var(--tg-accent)] font-semibold">
                          {settings.textSize}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={12}
                        max={18}
                        step={1}
                        value={settings.textSize}
                        onChange={(e) =>
                          updateSetting('textSize', Number(e.target.value))
                        }
                        className="w-full accent-[var(--tg-accent)] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {t.bubbleRadius}
                        </span>
                        <span className="font-mono-nums text-[var(--tg-accent)] font-semibold">
                          {settings.bubbleRadius}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={8}
                        max={22}
                        step={1}
                        value={settings.bubbleRadius}
                        onChange={(e) =>
                          updateSetting('bubbleRadius', Number(e.target.value))
                        }
                        className="w-full accent-[var(--tg-accent)] cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Wallpapers (Static + Animated) */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <Sparkles className="w-4 h-4 text-[var(--tg-accent)]" />
                      <span>{t.animatedWallpapersLabel}</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {animatedWallpapers.map((wp) => {
                        const active = settings.wallpaper === wp.id;
                        return (
                          <button
                            key={wp.id}
                            type="button"
                            onClick={() => updateSetting('wallpaper', wp.id)}
                            className={`rounded-xl overflow-hidden border-2 text-center cursor-pointer transition ${
                              active
                                ? 'border-[var(--tg-accent)] ring-2 ring-[var(--tg-accent)]/25'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <div className={`h-12 w-full ${wp.previewClass} flex items-center justify-center`}>
                              {active && (
                                <span className="w-6 h-6 rounded-full bg-[var(--tg-accent)] text-white flex items-center justify-center shadow">
                                  <Check className="w-3.5 h-3.5" />
                                </span>
                              )}
                            </div>
                            <div className="py-1.5 px-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#17212B] truncate">
                              {wp.label}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 pt-1">
                      <Palette className="w-4 h-4 text-[var(--tg-accent)]" />
                      <span>{t.staticWallpapersLabel}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {staticWallpapers.map((wp) => {
                        const active = settings.wallpaper === wp.id;
                        return (
                          <button
                            key={wp.id}
                            type="button"
                            onClick={() => updateSetting('wallpaper', wp.id)}
                            className={`rounded-xl overflow-hidden border-2 text-center cursor-pointer transition ${
                              active
                                ? 'border-[var(--tg-accent)] ring-2 ring-[var(--tg-accent)]/25'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <div className={`h-12 w-full ${wp.previewClass} flex items-center justify-center`}>
                              {active && (
                                <span className="w-6 h-6 rounded-full bg-[var(--tg-accent)] text-white flex items-center justify-center shadow">
                                  <Check className="w-3.5 h-3.5" />
                                </span>
                              )}
                            </div>
                            <div className="py-1.5 px-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#17212B] truncate">
                              {wp.label}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Custom Accent Theme */}
                  <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#17212B] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-white">
                        <Palette className="w-4 h-4 text-[var(--tg-accent)]" />
                        <span>{t.customAccentTitle}</span>
                      </div>
                      {settings.customAccentHex && (
                        <button
                          type="button"
                          onClick={() => updateSetting('customAccentHex', '')}
                          className="text-[11px] font-medium text-[var(--tg-accent)] hover:underline cursor-pointer"
                        >
                          {t.customAccentReset}
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {[
                        '#3390ec',
                        '#8b5cf6',
                        '#10b981',
                        '#f59e0b',
                        '#f43f5e',
                        '#06b6d4',
                        '#6366f1',
                        '#ec4899',
                        '#14b8a6',
                      ].map((hex) => {
                        const active = settings.customAccentHex?.toLowerCase() === hex;
                        return (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => updateSetting('customAccentHex', hex)}
                            aria-label={hex}
                            title={hex}
                            className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95 ${
                              active ? 'ring-2 ring-offset-2 ring-slate-400 dark:ring-offset-[#17212B] scale-105' : 'hover:scale-105'
                            }`}
                            style={{ backgroundColor: hex }}
                          >
                            {active && <Check className="w-4 h-4 text-white drop-shadow" />}
                          </button>
                        );
                      })}
                      <label
                        title={t.customAccentPickerLabel}
                        className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1621] text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer hover:border-[var(--tg-accent)] transition-colors"
                      >
                        <input
                          type="color"
                          value={settings.customAccentHex || '#3390ec'}
                          onChange={(e) =>
                            updateSetting('customAccentHex', e.target.value.toLowerCase())
                          }
                          className="w-4 h-4 rounded-full border-0 p-0 bg-transparent cursor-pointer"
                        />
                        <span>{t.customAccentPickerLabel}</span>
                      </label>
                    </div>
                  </div>

                  {/* Behavior Toggles */}
                  <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                    <SettingsToggleRow
                      icon={
                        isDark ? (
                          <Moon className="w-4 h-4 text-indigo-400" />
                        ) : (
                          <Sun className="w-4 h-4 text-amber-500" />
                        )
                      }
                      title={t.darkMode}
                      checked={isDark}
                      onToggle={onToggleTheme}
                    />
                    <SettingsToggleRow
                      icon={<Clock className="w-4 h-4 text-[var(--tg-accent)]" />}
                      title={t.autoThemeTitle}
                      subtitle={t.autoThemeDesc}
                      checked={Boolean(settings.autoThemeEnabled)}
                      onToggle={() =>
                        updateSetting('autoThemeEnabled', !settings.autoThemeEnabled)
                      }
                    />
                    {settings.autoThemeEnabled && (
                      <div className="px-4 py-3 bg-slate-50/70 dark:bg-[#0E1621]/60 space-y-2.5">
                        <div className="grid grid-cols-2 gap-3">
                          <label className="space-y-1 text-[11px] text-slate-500 dark:text-[#7F91A4]">
                            <span className="block font-medium">{t.autoThemeStartLabel}</span>
                            <select
                              value={settings.autoThemeDarkStart ?? 20}
                              onChange={(e) =>
                                updateSetting('autoThemeDarkStart', Number(e.target.value))
                              }
                              className="w-full h-9 px-2.5 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs font-mono-nums text-slate-800 dark:text-white focus:outline-none focus:ring-1 focus:ring-[var(--tg-accent)]"
                            >
                              {Array.from({ length: 24 }, (_, h) => (
                                <option key={h} value={h}>
                                  {String(h).padStart(2, '0')}:00
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="space-y-1 text-[11px] text-slate-500 dark:text-[#7F91A4]">
                            <span className="block font-medium">{t.autoThemeEndLabel}</span>
                            <select
                              value={settings.autoThemeDarkEnd ?? 6}
                              onChange={(e) =>
                                updateSetting('autoThemeDarkEnd', Number(e.target.value))
                              }
                              className="w-full h-9 px-2.5 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs font-mono-nums text-slate-800 dark:text-white focus:outline-none focus:ring-1 focus:ring-[var(--tg-accent)]"
                            >
                              {Array.from({ length: 24 }, (_, h) => (
                                <option key={h} value={h}>
                                  {String(h).padStart(2, '0')}:00
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-[#7F91A4]">
                          <span>{t.autoThemeNowLabel}</span>
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {isDark
                              ? lang === 'en'
                                ? 'Dark'
                                : lang === 'ar'
                                ? 'ليلي'
                                : 'شب'
                              : lang === 'en'
                              ? 'Light'
                              : lang === 'ar'
                              ? 'نهاري'
                              : 'روز'}
                          </span>
                        </div>
                      </div>
                    )}
                    <SettingsToggleRow
                      title={t.sendWithEnter}
                      subtitle={t.sendWithEnterSub}
                      checked={settings.sendWithEnter}
                      onToggle={() =>
                        updateSetting('sendWithEnter', !settings.sendWithEnter)
                      }
                    />
                    <SettingsToggleRow
                      title={t.largeEmojis}
                      subtitle={t.largeEmojisSub}
                      checked={settings.largeEmojis}
                      onToggle={() =>
                        updateSetting('largeEmojis', !settings.largeEmojis)
                      }
                    />
                  </div>
                </div>
              )}

              {section === 'folders' && (
                <div className="space-y-4">
                  <p className="text-xs text-slate-500 dark:text-[#7F91A4] leading-relaxed">
                    {t.foldersHint}
                  </p>

                  {/* Create New Folder */}
                  <form
                    onSubmit={handleCreateFolder}
                    className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 space-y-3"
                  >
                    <div className="text-xs font-semibold text-slate-800 dark:text-white">
                      {t.createNewFolder}
                    </div>
                    <div className="flex gap-1.5 flex-wrap">
                      {FOLDER_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => setNewFolderEmoji(em)}
                          className={`w-8 h-8 rounded-lg text-base flex items-center justify-center cursor-pointer ${
                            newFolderEmoji === em
                              ? 'bg-[var(--tg-accent-soft)] ring-1 ring-[var(--tg-accent)]'
                              : 'bg-white dark:bg-[#17212B]'
                          }`}
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={20}
                        value={newFolderName}
                        onChange={(e) => setNewFolderName(e.target.value)}
                        placeholder={t.folderNamePlaceholder}
                        className="flex-1 h-10 px-3 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none"
                      />
                      <select
                        value={newFolderFilter}
                        onChange={(e) =>
                          setNewFolderFilter(e.target.value as ChatFolder['filter'])
                        }
                        className="h-10 px-2.5 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="unread">{t.filterUnread}</option>
                        <option value="direct">{t.filterDirect}</option>
                        <option value="groups">{t.filterGroups}</option>
                        <option value="channels">{t.filterChannels}</option>
                        <option value="all">{t.filterAll}</option>
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={!newFolderName.trim()}
                      className="w-full h-10 rounded-xl bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] disabled:opacity-50 text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{t.addFolderBtn}</span>
                    </button>
                  </form>

                  {/* Existing Folders */}
                  <div className="space-y-2">
                    {settings.folders.length === 0 ? (
                      <div className="p-4 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
                        {t.noFoldersYet}
                      </div>
                    ) : (
                      settings.folders.map((fld) => (
                        <div
                          key={fld.id}
                          className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="text-lg">{fld.emoji}</span>
                            <div>
                              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                                {fld.name}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {fld.filter === 'unread'
                                  ? t.folderFilterUnread
                                  : fld.filter === 'direct'
                                  ? t.folderFilterDirect
                                  : fld.filter === 'groups'
                                  ? t.folderFilterGroups
                                  : fld.filter === 'channels'
                                  ? t.folderFilterChannels
                                  : t.folderFilterAll}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              updateSetting(
                                'folders',
                                settings.folders.filter((f) => f.id !== fld.id)
                              )
                            }
                            className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {section === 'notifications' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                    <SettingsToggleRow
                      icon={<Volume2 className="w-4 h-4 text-[var(--tg-accent)]" />}
                      title={t.inAppSounds}
                      subtitle={t.inAppSoundsSub}
                      checked={settings.inAppSounds}
                      onToggle={() => {
                        const next = !settings.inAppSounds;
                        updateSetting('inAppSounds', next);
                        if (next) playTelegramSound('receive');
                      }}
                    />
                    <SettingsToggleRow
                      icon={<Bell className="w-4 h-4 text-emerald-500" />}
                      title={t.browserNotifs}
                      subtitle={
                        typeof Notification !== 'undefined' &&
                        Notification.permission === 'denied'
                          ? t.browserNotifsDenied
                          : t.browserNotifsSub
                      }
                      checked={settings.browserNotifications}
                      onToggle={handleToggleBrowserNotifications}
                    />
                    <SettingsToggleRow
                      title={t.showNotifPreview}
                      subtitle={t.showNotifPreviewSub}
                      checked={settings.showNotificationPreview}
                      onToggle={() =>
                        updateSetting(
                          'showNotificationPreview',
                          !settings.showNotificationPreview
                        )
                      }
                    />
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <BellOff className="w-4 h-4 text-slate-400" />
                        <span>{t.mutedChats}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {mutedCount > 0
                          ? `${mutedCount} ${t.mutedCountText}`
                          : t.allUnmutedText}
                      </div>
                    </div>
                    {mutedCount > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          setActionError('');
                          try {
                            await resetAllMuteNotifications(
                              currentUser.uid,
                              inboxChats.filter((c) => c.isMuted).map((c) => c.chatId)
                            );
                            setNotifResetDone(true);
                          } catch (err: unknown) {
                            setActionError(err instanceof Error ? err.message : t.saveChangesErr);
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl bg-rose-500/12 text-rose-600 dark:text-rose-400 text-xs font-medium cursor-pointer shrink-0"
                      >
                        {t.resetAll}
                      </button>
                    )}
                  </div>
                  {notifResetDone && (
                    <div className="text-xs text-emerald-600 dark:text-emerald-400 text-center">
                      {t.allUnmutedToast}
                    </div>
                  )}
                </div>
              )}

              {section === 'storage' && (
                <div className="space-y-4">
                  {/* Cache & Storage Meter */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200/70 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                        <HardDrive className="w-4 h-4 text-[var(--tg-accent)]" />
                        <span>{t.deviceStorage}</span>
                      </div>
                      <span className="text-xs font-mono-nums font-semibold text-[var(--tg-accent)]">
                        {storageInfo ? formatBytes(storageInfo.totalBytes) : '...'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2.5 rounded-xl bg-white dark:bg-[#17212B]">
                        <div className="text-slate-400 text-[11px]">{t.localSettingsData}</div>
                        <div className="font-mono-nums font-semibold text-slate-800 dark:text-white mt-0.5">
                          {storageInfo ? formatBytes(storageInfo.localStorageBytes) : '...'}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white dark:bg-[#17212B]">
                        <div className="text-slate-400 text-[11px]">{t.browserOfflineCache}</div>
                        <div className="font-mono-nums font-semibold text-slate-800 dark:text-white mt-0.5">
                          {storageInfo ? formatBytes(storageInfo.cacheBytes) : '...'}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={clearingCache}
                      onClick={async () => {
                        setClearingCache(true);
                        try {
                          await clearAppMediaCache(currentUser.uid);
                          const refreshed = await estimateStorageUsage();
                          setStorageInfo(refreshed);
                          setCacheClearedToast(true);
                        } finally {
                          setClearingCache(false);
                        }
                      }}
                      className="w-full h-10 rounded-xl bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] text-white text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {clearingCache ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <>
                          <Trash2 className="w-4 h-4" />
                          <span>{t.clearCache}</span>
                        </>
                      )}
                    </button>

                    {cacheClearedToast && (
                      <div className="text-xs text-emerald-600 dark:text-emerald-400 text-center">
                        {t.cacheCleared}
                      </div>
                    )}
                  </div>

                  {/* Auto-Download Media */}
                  <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                    <SettingsToggleRow
                      title={t.autoDownloadImages}
                      checked={settings.autoDownloadImages}
                      onToggle={() =>
                        updateSetting(
                          'autoDownloadImages',
                          !settings.autoDownloadImages
                        )
                      }
                    />
                    <SettingsToggleRow
                      title={t.autoDownloadVoice}
                      checked={settings.autoDownloadVoice}
                      onToggle={() =>
                        updateSetting(
                          'autoDownloadVoice',
                          !settings.autoDownloadVoice
                        )
                      }
                    />
                    <SettingsToggleRow
                      title={t.autoDownloadFiles}
                      checked={settings.autoDownloadFiles}
                      onToggle={() =>
                        updateSetting(
                          'autoDownloadFiles',
                          !settings.autoDownloadFiles
                        )
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function SettingsMenuRow({
  icon,
  title,
  subtitle,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 bg-white dark:bg-[#17212B] hover:bg-slate-50 dark:hover:bg-[#202B36] text-start transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="shrink-0">{icon}</span>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            {title}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] truncate">
            {subtitle}
          </div>
        </div>
      </div>
    </button>
  );
}

function SettingsToggleRow({
  icon,
  title,
  subtitle,
  checked,
  onToggle,
}: {
  icon?: React.ReactNode;
  title: string;
  subtitle?: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="w-full px-4 py-3 flex items-center justify-between gap-3 bg-white dark:bg-[#17212B] hover:bg-slate-50 dark:hover:bg-[#202B36] text-start transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {icon && <span className="shrink-0">{icon}</span>}
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">
            {title}
          </div>
          {subtitle && (
            <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] mt-0.5">
              {subtitle}
            </div>
          )}
        </div>
      </div>
      <span
        dir="ltr"
        className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
          checked ? 'bg-[var(--tg-accent)] justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
        }`}
      >
        <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
      </span>
    </button>
  );
}

function PrivacyRow({
  label,
  value,
  everybodyLabel,
  nobodyLabel,
  onChange,
}: {
  label: string;
  value: PrivacyOption;
  everybodyLabel: string;
  nobodyLabel: string;
  onChange: (val: PrivacyOption) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 border-t border-slate-200/60 dark:border-slate-800 first:border-t-0 text-xs">
      <span className="text-slate-700 dark:text-slate-200">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as PrivacyOption)}
        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-[var(--tg-accent)] font-medium text-xs"
      >
        <option value="everybody">{everybodyLabel}</option>
        <option value="nobody">{nobodyLabel}</option>
      </select>
    </div>
  );
}

export function UserIconBadge() {
  return <UserIcon className="w-4 h-4" />;
}

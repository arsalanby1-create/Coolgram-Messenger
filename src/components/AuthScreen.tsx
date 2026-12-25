import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  type User,
} from 'firebase/auth';
import {
  AtSign,
  Calendar,
  Camera,
  Check,
  Cloud,
  FileText,
  Globe,
  Loader2,
  Lock,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  User as UserIcon,
  X,
} from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import {
  createInitialUserProfile,
  isUsernameAvailable,
  secureSignOut,
} from '../lib/messengerService';
import { compressImageFile } from '../lib/media';
import { useTranslation } from '../lib/i18n';
import type { AppLanguage } from '../types/messenger';
import { Avatar } from './Badges';
import { CoolGramLogoMark } from './BrandMark';

interface AuthScreenProps {
  firebaseUser: User | null;
  needsOnboarding: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  onProfileCreated: () => void;
}

const QUICK_LANGS: Array<{ code: AppLanguage; label: string }> = [
  { code: 'fa', label: 'فارسی' },
  { code: 'en', label: 'EN' },
  { code: 'ar', label: 'العربية' },
];

export function AuthScreen({
  firebaseUser,
  needsOnboarding,
  isDark,
  onToggleTheme,
  onProfileCreated,
}: AuthScreenProps) {
  const { lang, setLanguage, t } = useTranslation();
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  // Onboarding state
  const [displayName, setDisplayName] = useState(firebaseUser?.displayName || '');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [birthday, setBirthday] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(firebaseUser?.photoURL || '');
  const [isPublicDirectory, setIsPublicDirectory] = useState(true);

  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid' | 'error'
  >('idle');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    getRedirectResult(auth).catch((err: unknown) => {
      const code = (err as { code?: string })?.code || '';
      if (code && !code.includes('no-auth-event')) {
        setAuthError(t.googleFailed);
      }
    });
  }, []);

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
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const ok = await isUsernameAvailable(clean);
        if (!cancelled) {
          setUsernameStatus(ok ? 'available' : 'taken');
        }
      } catch {
        if (!cancelled) {
          setUsernameStatus('error');
        }
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, needsOnboarding]);

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      const message = err instanceof Error ? err.message : '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch {
          setAuthError(t.googleFailed);
        }
      } else {
        setAuthError(
          message.includes('popup-closed') ? t.popupClosed : t.googleFailed
        );
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 360, 45000);
      setAvatarUrl(compressed.dataUrl);
      setFormError('');
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : t.errImageUpload);
    }
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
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
    if (submitting) return;
    setSubmitting(true);
    try {
      let available: boolean;
      try {
        available = await isUsernameAvailable(cleanUser);
      } catch {
        setUsernameStatus('error');
        setFormError(
          lang === 'en'
            ? 'Could not verify username availability. Please check your connection and try again.'
            : lang === 'ar'
            ? 'تعذر التحقق من توفر اسم المستخدم. تحقق من الاتصال وحاول مجدداً.'
            : 'بررسی در دسترس بودن نام کاربری ناموفق بود. لطفاً اتصال خود را بررسی کرده و دوباره تلاش کنید.'
        );
        return;
      }
      if (!available) {
        setUsernameStatus('taken');
        setFormError(t.errUsernameTaken);
        return;
      }
      setUsernameStatus('available');

      try {
        localStorage.setItem(`cg_needs_lang_${firebaseUser.uid}`, '1');
      } catch {
        // Ignore storage errors
      }
      await createInitialUserProfile({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        displayName: cleanName,
        username: cleanUser,
        bio: bio.trim(),
        birthday: birthday.trim(),
        avatarUrl,
        isPublicDirectory,
      });
      onProfileCreated();
    } catch (err: unknown) {
      try {
        localStorage.removeItem(`cg_needs_lang_${firebaseUser.uid}`);
      } catch {
        // Ignore
      }
      setFormError(err instanceof Error ? err.message : t.errProfileSave);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full flex flex-col cg-entry-backdrop relative overflow-x-hidden transition-colors">
      {/* Top Safe-Area Utility Header */}
      <header className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-[max(0.875rem,env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          <CoolGramLogoMark size="sm" />
          <div className="min-w-0">
            <span className="block text-sm font-bold text-slate-900 dark:text-white truncate">
              {t.appName}
            </span>
            <span className="block text-[10px] font-medium text-slate-500 dark:text-[#8BA0B4] font-latin">
              CoolGram
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label={t.secLanguage}
            className="flex items-center p-1 rounded-xl bg-white/85 dark:bg-[#17212B]/90 border border-slate-200/80 dark:border-white/10 shadow-xs backdrop-blur-md"
          >
            {QUICK_LANGS.map((opt) => {
              const active = lang === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLanguage(opt.code)}
                  className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-[#3390EC] text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={t.toggleTheme}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-white/85 dark:bg-[#17212B]/90 border border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-slate-200 flex items-center justify-center shadow-xs backdrop-blur-md hover:bg-white dark:hover:bg-[#1E2B38] active:scale-95 transition-all cursor-pointer"
          >
            {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] flex items-center justify-center">
        {!needsOnboarding ? (
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-12 items-center">
            {/* Desktop Feature Showcase */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="hidden lg:flex lg:col-span-6 flex-col items-start text-start"
            >
              <CoolGramLogoMark size="lg" className="mb-6" />
              <h1 className="text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                {t.appName}
              </h1>
              <p className="mt-3 text-[15px] text-slate-600 dark:text-[#8BA0B4] leading-relaxed max-w-md">
                {t.appSubtitle}
              </p>

              <div className="mt-8 space-y-4 w-full max-w-md">
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-[#3390EC]/12 text-[#3390EC] flex items-center justify-center shrink-0">
                    <Cloud className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {t.cloudSyncTitle}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-[#8BA0B4] mt-0.5">
                      {t.cloudSyncDesc}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-[#3390EC]/12 text-[#3390EC] flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {t.fastMediaTitle}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-[#8BA0B4] mt-0.5">
                      {t.fastMediaDesc}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-[#3390EC]/12 text-[#3390EC] flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {t.advSecurity}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-[#8BA0B4] mt-0.5">
                      {t.advSecurityDesc}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Primary Entry Card (Full Ergonomic Focus on Mobile, Right Column on Desktop) */}
            <motion.div
              initial={{ opacity: 0, y: 14, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 w-full max-w-md mx-auto"
            >
              {/* Mobile Hero Lockup */}
              <div className="lg:hidden flex flex-col items-center text-center mb-6">
                <CoolGramLogoMark size="lg" className="mb-4" />
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  {t.appName}
                </h1>
                <p className="mt-2 text-sm text-slate-600 dark:text-[#8BA0B4] leading-relaxed max-w-xs">
                  {t.appSubtitle}
                </p>
              </div>

              <div className="bg-white/95 dark:bg-[#17212B]/95 backdrop-blur-md rounded-3xl border border-slate-200/80 dark:border-white/10 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.12)] dark:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.45)] p-6 sm:p-8">
                <div className="hidden lg:block mb-6">
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    {t.googleSignIn}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-[#8BA0B4]">
                    {t.cloudSyncDesc}
                  </p>
                </div>

                {authError && (
                  <div className="mb-5 p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200/70 dark:border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs leading-relaxed text-center">
                    {authError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={signingIn}
                  className="w-full min-h-[52px] rounded-2xl bg-gradient-to-r from-[#1A84FF] via-[#0B6EEF] to-[#0052CC] hover:brightness-105 active:scale-[0.985] text-white font-semibold text-sm sm:text-[15px] flex items-center justify-center gap-3 transition-all shadow-lg shadow-[#0B6EEF]/30 cursor-pointer disabled:opacity-60"
                >
                  {signingIn ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <svg className="w-6 h-6 bg-white rounded-full p-1 shrink-0" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                  )}
                  <span>{signingIn ? t.googleConnecting : t.googleSignIn}</span>
                </button>

                <div className="mt-6 pt-5 border-t border-slate-100 dark:border-white/8 grid grid-cols-2 gap-3.5 text-start">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-[#3390EC] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {t.advSecurity}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#8BA0B4] mt-0.5 leading-snug">
                        {t.advSecurityDesc}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-[#3390EC] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {t.privacyKeep}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#8BA0B4] mt-0.5 leading-snug">
                        {t.privacyKeepDesc}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-lg mx-auto bg-white/95 dark:bg-[#17212B]/95 backdrop-blur-md rounded-3xl border border-slate-200/80 dark:border-white/10 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.12)] dark:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.45)] p-6 sm:p-8"
          >
            <form onSubmit={handleCompleteOnboarding} className="space-y-4">
              <div className="text-center mb-4">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  {t.completeProfileTitle}
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#8BA0B4] mt-1">
                  {t.completeProfileSub}
                </p>
              </div>

              {/* Avatar Upload */}
              <div className="flex justify-center">
                <label className="relative cursor-pointer group">
                  <Avatar src={avatarUrl} name={displayName || 'C'} size="xl" />
                  <span className="absolute -bottom-1 -end-1 w-10 h-10 rounded-full bg-[#3390EC] text-white flex items-center justify-center shadow-md ring-2 ring-white dark:ring-[#17212B] group-hover:scale-105 transition-transform">
                    <Camera className="w-4 h-4" />
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {formError && (
                <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200/70 dark:border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.fullName}
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute start-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    maxLength={64}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={t.fullNamePlaceholder}
                    className="w-full h-[46px] ps-10 pe-3 rounded-xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-slate-700/80 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#3390EC]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.usernameUnique}
                </label>
                <div className="relative">
                  <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    dir="ltr"
                    maxLength={32}
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase())}
                    placeholder="ali_rezaei"
                    className="w-full h-[46px] pl-10 pr-10 rounded-xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-slate-700/80 text-sm font-latin text-slate-900 dark:text-white focus:outline-none focus:border-[#3390EC]"
                  />
                  <span className="absolute right-3.5 top-3.5">
                    {usernameStatus === 'checking' && (
                      <Loader2 className="w-4 h-4 text-slate-400 animate-spin" />
                    )}
                    {usernameStatus === 'available' && (
                      <Check className="w-4 h-4 text-emerald-500" />
                    )}
                    {(usernameStatus === 'taken' ||
                      usernameStatus === 'invalid' ||
                      usernameStatus === 'error') && (
                      <X className="w-4 h-4 text-rose-500" />
                    )}
                  </span>
                </div>
                <p className="text-[11px] mt-1 text-slate-500 dark:text-[#8BA0B4]">
                  {usernameStatus === 'available' && (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {t.usernameValidAvail}
                    </span>
                  )}
                  {usernameStatus === 'taken' && (
                    <span className="text-rose-500">{t.usernameTaken}</span>
                  )}
                  {usernameStatus === 'invalid' && (
                    <span className="text-rose-500">{t.usernameInvalid}</span>
                  )}
                  {usernameStatus === 'error' && (
                    <span className="text-amber-600 dark:text-amber-400">
                      {lang === 'en'
                        ? 'Unable to check username right now — please retry.'
                        : lang === 'ar'
                        ? 'تعذر التحقق من اسم المستخدم حالياً — حاول مجدداً.'
                        : 'خطا در بررسی نام کاربری — لطفاً دوباره تلاش کنید.'}
                    </span>
                  )}
                  {usernameStatus === 'idle' && t.usernameRuleHint}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.birthdayOpt}
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute start-3 top-3.5" />
                    <input
                      type="text"
                      maxLength={20}
                      value={birthday}
                      onChange={(e) => setBirthday(e.target.value)}
                      placeholder="1999/08/05"
                      className="w-full h-[46px] ps-9 pe-3 rounded-xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-slate-700/80 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#3390EC]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.directoryVis}
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsPublicDirectory((v) => !v)}
                    className={`w-full h-[46px] px-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isPublicDirectory
                        ? 'bg-[#3390EC]/10 border-[#3390EC]/40 text-[#2B7CD3] dark:text-[#64B5F6]'
                        : 'bg-slate-50 dark:bg-[#0E1621] border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span className="truncate">
                      {isPublicDirectory ? t.directoryPublic : t.directoryPrivate}
                    </span>
                    {isPublicDirectory ? (
                      <Globe className="w-4 h-4 shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 shrink-0" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.bioOpt}
                </label>
                <div className="relative">
                  <FileText className="w-4 h-4 text-slate-400 absolute start-3.5 top-3" />
                  <textarea
                    rows={2}
                    maxLength={200}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder={t.bioPlaceholder}
                    className="w-full ps-10 pe-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-slate-700/80 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#3390EC] resize-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => void secureSignOut(firebaseUser?.uid)}
                  className="px-4 min-h-[48px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {t.signOut}
                </button>
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    usernameStatus === 'checking' ||
                    usernameStatus === 'taken' ||
                    usernameStatus === 'invalid'
                  }
                  className="flex-1 min-h-[48px] rounded-xl bg-gradient-to-r from-[#1A84FF] to-[#0052CC] hover:brightness-105 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-md shadow-[#0B6EEF]/25 cursor-pointer disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <span>{t.continueToLanguage}</span>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        )}
      </main>
    </div>
  );
}

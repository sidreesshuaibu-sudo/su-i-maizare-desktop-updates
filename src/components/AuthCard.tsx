import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  Store,
  Mail,
  Lock,
  User as UserIcon,
  LogIn,
  UserPlus,
  AlertCircle,
  ShieldCheck,
  Sparkles,
  Eye,
  EyeOff,
  KeyRound,
  ArrowLeft,
  CheckCircle2
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';

interface AuthCardProps {
  isModal?: boolean;
  onOpenPublicShop?: () => void;
}

export const AuthCard: React.FC<AuthCardProps> = ({ isModal = false, onOpenPublicShop }) => {
  const { loginWithEmail, registerWithEmail, resetPassword, loginWithGoogle, authError, clearError } = useAuth();
  const { t, fmt, isRtl } = useLanguage();
  const [activeMode, setActiveMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetSuccessMessage, setResetSuccessMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearError();
    setResetSuccessMessage(null);

    const cleanEmail = email.trim();

    if (!cleanEmail) {
      setLocalError(t.auth.enterEmailError);
      return;
    }

    if (activeMode === 'forgot') {
      setLoading(true);
      try {
        await resetPassword(cleanEmail);
        setResetSuccessMessage(fmt(t.auth.resetSuccessBody, { email: cleanEmail }));
      } catch {
        // Handled in context
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!password) {
      setLocalError(t.auth.enterPasswordError);
      return;
    }

    if (password.length < 6) {
      setLocalError(t.auth.weakPasswordError);
      return;
    }

    setLoading(true);
    try {
      if (activeMode === 'register') {
        await registerWithEmail(cleanEmail, password, displayName);
      } else {
        await loginWithEmail(cleanEmail, password);
      }
    } catch {
      // Caught and handled in AuthContext
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    clearError();
    setResetSuccessMessage(null);
    setLoading(true);
    try {
      await loginWithGoogle();
    } catch {
      // Handled in context
    } finally {
      setLoading(false);
    }
  };

  const displayedError = localError || authError;

  return (
    <div
      className={`${
        isModal ? 'py-2 px-1 rounded-3xl' : 'min-h-screen px-4 py-12'
      } relative overflow-hidden flex flex-col justify-center items-center selection:bg-amber-500 selection:text-slate-950 transition-colors duration-200`}
      style={{
        backgroundColor: isModal ? 'transparent' : 'var(--bg-app, #070B14)',
        color: 'var(--text-main, #F8FAFC)',
      }}
    >
      {/* Ambient luxury lighting */}
      <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[350px] bg-gradient-to-b from-amber-500/10 via-amber-500/5 to-transparent rounded-full blur-3xl opacity-70" />
      <div className="pointer-events-none absolute bottom-0 right-1/4 w-80 h-80 bg-blue-900/10 rounded-full blur-3xl" />

      <div className="w-full max-w-md relative z-10">
        {/* Centered SU & I MAIZARE Logo and Business Name */}
        <div className={`text-center ${isModal ? 'mb-5' : 'mb-8'} flex flex-col items-center`}>
          <div className={`relative ${isModal ? 'mb-3' : 'mb-4'} group`}>
            <div className="absolute -inset-1 bg-gradient-to-r from-amber-500 via-amber-300 to-amber-600 rounded-3xl blur-md opacity-40 group-hover:opacity-75 transition-opacity" />
            <div className={`relative ${isModal ? 'w-16 h-16' : 'w-20 h-20'} rounded-2xl bg-gradient-to-br from-[#0B132B] via-[#0F172A] to-[#070B14] border-2 border-amber-500/60 text-amber-400 flex items-center justify-center shadow-2xl shadow-amber-500/20`}>
              <Store className={`${isModal ? 'w-8 h-8' : 'w-10 h-10'} stroke-[2.2] text-amber-400`} />
            </div>
            <div className="absolute -bottom-1 -end-1 w-6 h-6 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center font-black text-[10px] shadow-sm">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
          </div>

          <h1
            className="text-2xl sm:text-3xl font-black tracking-tight flex items-center justify-center gap-2"
            style={{ color: 'var(--text-main, #FFFFFF)' }}
          >
            {t.common.appName}
          </h1>
          <p className="text-amber-600 dark:text-amber-400 font-bold text-xs tracking-widest uppercase mt-1.5 flex items-center justify-center gap-2">
            <span className="w-6 h-px bg-amber-500/50"></span>
            <span>{t.auth.portalTitle}</span>
            <span className="w-6 h-px bg-amber-500/50"></span>
          </p>
          <p className="text-slate-600 dark:text-slate-400 text-xs mt-2 max-w-xs text-center leading-relaxed">
            {t.auth.portalSubtitle}
          </p>
        </div>

        {/* Theme-Adaptive Auth Card with Gold Borders */}
        <div
          className="border border-amber-500/30 rounded-3xl shadow-2xl backdrop-blur-2xl p-7 sm:p-9 relative transition-colors duration-200"
          style={{
            backgroundColor: 'var(--bg-card, #0B132B)',
            color: 'var(--text-main, #F8FAFC)',
          }}
        >
          {/* Subtle gold top border highlight */}
          <div className="absolute top-0 inset-x-8 h-px bg-gradient-to-r from-transparent via-amber-400/60 to-transparent" />

          {/* Mode Switcher Tabs (Only shown when not in 'forgot' mode) */}
          {activeMode !== 'forgot' ? (
            <div
              className="flex p-1 rounded-2xl border mb-6"
              style={{
                backgroundColor: 'var(--bg-input, #070B14)',
                borderColor: 'var(--border-subtle, #1E293B)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setActiveMode('login');
                  clearError();
                  setLocalError(null);
                  setResetSuccessMessage(null);
                }}
                className={`flex-1 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 ${
                  activeMode === 'login'
                    ? 'bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 shadow-md shadow-amber-500/20'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/50'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                {t.auth.signInTab}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveMode('register');
                  clearError();
                  setLocalError(null);
                  setResetSuccessMessage(null);
                }}
                className={`flex-1 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 ${
                  activeMode === 'register'
                    ? 'bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 shadow-md shadow-amber-500/20'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/50'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                {t.auth.registerTab}
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between mb-6 pb-3 border-b border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setActiveMode('login');
                  clearError();
                  setLocalError(null);
                  setResetSuccessMessage(null);
                }}
                className="text-xs font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
                <span>{t.auth.backToSignIn}</span>
              </button>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                {t.auth.passwordReset}
              </span>
            </div>
          )}

          {/* Success Banner */}
          {resetSuccessMessage && (
            <div className="mb-5 p-3.5 rounded-2xl bg-emerald-950/60 border border-emerald-800/60 text-emerald-200 text-xs flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
              <div className="leading-relaxed">
                <span className="font-bold text-emerald-300 block mb-0.5">{t.auth.resetLinkDispatched}</span>
                {resetSuccessMessage}
              </div>
            </div>
          )}

          {/* Error Banner with helpful options */}
          {displayedError && (
            <div className="mb-5 p-3.5 rounded-2xl bg-red-950/60 border border-red-800/60 text-red-200 text-xs space-y-2">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                <div className="leading-relaxed flex-1">
                  <span className="font-bold text-red-300 block mb-0.5">{t.auth.authNotice}</span>
                  {displayedError}
                </div>
              </div>

              {/* Actionable shortcuts for credential issues */}
              {activeMode === 'login' && (
                <div className="pt-2 border-t border-red-900/50 flex flex-wrap gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveMode('forgot');
                      clearError();
                      setLocalError(null);
                    }}
                    className="text-amber-400 hover:underline font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <KeyRound className="w-3 h-3" />
                    <span>{t.auth.resetForgottenPassword}</span>
                  </button>
                  <span className="text-slate-500">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveMode('register');
                      clearError();
                      setLocalError(null);
                    }}
                    className="text-amber-400 hover:underline font-bold cursor-pointer"
                  >
                    {t.auth.createNewAccount}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {activeMode === 'register' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5 uppercase tracking-wider text-[11px]">
                  {t.auth.merchantNameLabel}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 start-0 ps-3.5 flex items-center pointer-events-none text-amber-500 dark:text-amber-400/80">
                    <UserIcon className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={t.auth.merchantNamePlaceholder}
                    autoCapitalize="words"
                    autoCorrect="off"
                    spellCheck="false"
                    className="w-full border border-slate-300 dark:border-slate-700/80 focus:border-amber-500 rounded-xl ps-10 pe-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500 transition-all"
                    style={{ backgroundColor: 'var(--bg-input, #070B14)', color: 'var(--text-main)' }}
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5 uppercase tracking-wider text-[11px]">
                {t.auth.emailLabel}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 start-0 ps-3.5 flex items-center pointer-events-none text-amber-500 dark:text-amber-400/80">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="email"
                  dir="ltr"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="merchant@su-maizare.com"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                  className="w-full border border-slate-300 dark:border-slate-700/80 focus:border-amber-500 rounded-xl ps-10 pe-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500 transition-all"
                  style={{ backgroundColor: 'var(--bg-input, #070B14)', color: 'var(--text-main)' }}
                />
              </div>
            </div>

            {activeMode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider text-[11px]">
                    {t.auth.passwordLabel}
                  </label>
                  {activeMode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveMode('forgot');
                        clearError();
                        setLocalError(null);
                        setResetSuccessMessage(null);
                      }}
                      className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      {t.auth.forgotPassword}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 start-0 ps-3.5 flex items-center pointer-events-none text-amber-500 dark:text-amber-400/80">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    dir="ltr"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck="false"
                    className="w-full border border-slate-300 dark:border-slate-700/80 focus:border-amber-500 rounded-xl ps-10 pe-10 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500 transition-all"
                    style={{ backgroundColor: 'var(--bg-input, #070B14)', color: 'var(--text-main)' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 end-0 pe-3.5 flex items-center text-slate-500 dark:text-slate-400 hover:text-amber-500 cursor-pointer transition-colors"
                    title={showPassword ? t.auth.hidePassword : t.auth.showPassword}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-3 bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 hover:from-amber-400 hover:to-amber-500 disabled:opacity-50 text-slate-950 font-black py-3 px-4 rounded-xl shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2 transition-all cursor-pointer text-sm"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-slate-950/20 border-t-slate-950 rounded-full animate-spin" />
              ) : activeMode === 'forgot' ? (
                <>
                  <KeyRound className="w-4 h-4 stroke-[2.5]" /> {t.auth.sendResetLink}
                </>
              ) : activeMode === 'register' ? (
                <>
                  <UserPlus className="w-4 h-4 stroke-[2.5]" /> {t.auth.createMerchantAccount}
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4 stroke-[2.5]" /> {t.auth.signInToDashboard}
                </>
              )}
            </button>
          </form>

          {activeMode !== 'forgot' && (
            <>
              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200 dark:border-slate-800"></div>
                </div>
                <div className="relative flex justify-center text-[10px] uppercase tracking-widest">
                  <span
                    className="px-3 text-slate-500 dark:text-slate-400 font-bold"
                    style={{ backgroundColor: 'var(--bg-card, #0B132B)' }}
                  >
                    {t.auth.orAuthenticateWith}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full border border-slate-300 dark:border-slate-700 hover:border-amber-500/40 py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2.5 transition-all cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-input, #070B14)',
                  color: 'var(--text-main, #E2E8F0)',
                }}
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path
                    fill="#EA4335"
                    d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.3l3.7 2.9C6.5 7.4 9 5 12 5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.8z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.6 14.8c-.2-.7-.4-1.5-.4-2.8s.2-2.1.4-2.8L1.9 6.3C.7 8.7 0 10.3 0 12s.7 3.3 1.9 5.7l3.7-2.9z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2-6.4-4.8L1.9 16.4C3.7 20.1 7.5 23 12 23z"
                  />
                </svg>
                {t.auth.signInWithGoogle}
              </button>
            </>
          )}

          {/* Quick link to public online shop */}
          <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800/80 text-center">
            {onOpenPublicShop ? (
              <button
                type="button"
                onClick={onOpenPublicShop}
                className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>{t.auth.browsePublicShop}</span>
                <span>{isRtl ? '←' : '→'}</span>
              </button>
            ) : (
              <a
                href="/shop"
                className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1.5"
              >
                <span>{t.auth.browsePublicShop}</span>
                <span>{isRtl ? '←' : '→'}</span>
              </a>
            )}
          </div>
        </div>

        {/* Security guarantee footer with confirmed project ID */}
        <div className="mt-6 flex flex-col items-center justify-center gap-1.5 text-center text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-2 text-amber-600 dark:text-amber-300/80">
            <ShieldCheck className="w-4 h-4 text-amber-500 dark:text-amber-400" />
            <span className="font-semibold">{t.auth.firestoreIsolation}</span>
          </div>
          <span className="text-[11px] text-slate-500 font-mono su-ltr">
            {fmt(t.auth.connectedProject, { projectId: firebaseConfig.projectId })}
          </span>
        </div>
      </div>
    </div>
  );
};

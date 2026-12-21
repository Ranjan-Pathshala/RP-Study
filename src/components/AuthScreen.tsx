import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  CheckSquare,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { authApi } from '../services/api';
import { UserProfile } from '../types/study';
import { RP_SKILL_URL } from '../utils/studyToolkit';

export type AccentTheme = 'indigo' | 'emerald' | 'cobalt' | 'amber' | 'rose' | 'violet';

export const RANJAN_LOGO_SRC = './assets/aistudio/Logo__2_-removebg-preview_ceeb27e9.png';

interface AuthScreenProps {
  darkMode: boolean;
  accentTheme: AccentTheme;
  onToggleTheme: () => void;
  onChangeAccent: (accent: AccentTheme) => void;
  onAuthenticated: (token: string, user: UserProfile) => void;
  sessionNotice?: string | null;
}

const DEFAULT_EXAM_PROFILE = 'SSC Steno / AHC PS / DHC SPA / Patna HC';

export const BrandLogo: React.FC<{ size?: 'sm' | 'md' | 'lg' }> = ({ size = 'md' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const dims =
    size === 'lg'
      ? 'w-14 h-14 p-1.5 rounded-2xl'
      : size === 'sm'
      ? 'w-9 h-9 p-0.5 rounded-xl'
      : 'w-10 h-10 p-1 rounded-xl';

  return (
    <div
      className={`${dims} bg-[#faf8f4] border border-slate-200/90 dark:border-slate-700/80 shadow-xs flex items-center justify-center shrink-0 overflow-hidden`}
    >
      {imgFailed ? (
        <CheckSquare className="w-5 h-5 accent-text" />
      ) : (
        <img
          src={RANJAN_LOGO_SRC}
          alt="Ranjan Pathshala logo"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
        />
      )}
    </div>
  );
};

export const AuthScreen: React.FC<AuthScreenProps> = ({
  darkMode,
  onToggleTheme,
  onAuthenticated,
  sessionNotice,
}) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const clearFeedback = () => {
    setError(null);
    setNotice(null);
  };

  const switchMode = (next: 'login' | 'signup' | 'forgot') => {
    setMode(next);
    setResetStep('request');
    setShowPassword(false);
    clearFeedback();
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setLoading(true);
    try {
      const res = await authApi.login({ email: email.trim(), password });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (name.trim().length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    setLoading(true);
    try {
      const res = await authApi.signup({
        name: name.trim(),
        email: email.trim(),
        password,
        targetExam: DEFAULT_EXAM_PROFILE,
      });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setLoading(true);
    try {
      const res = await authApi.forgotPassword(email.trim());
      setNotice(res.message);
      setResetStep('confirm');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not request reset code.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    setLoading(true);
    try {
      const res = await authApi.resetPassword({
        email: email.trim(),
        code: resetCode.trim(),
        newPassword,
      });
      setNotice(res.message);
      setResetCode('');
      setNewPassword('');
      setMode('login');
      setResetStep('request');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired reset code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen app-canvas text-slate-900 dark:text-slate-100 ambient-mesh flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-[#080c14]/85 backdrop-blur-md">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <BrandLogo size="sm" />
            <span
              className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Ranjan Pathshala
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md"
        >
          <div className="surface-card bg-white dark:bg-[#0f1623] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-6 sm:p-7 space-y-5">
            <div className="text-center space-y-1">
              <div className="flex justify-center mb-2">
                <BrandLogo size="lg" />
              </div>
              <h1
                className="text-xl font-bold text-slate-900 dark:text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {mode === 'login'
                  ? 'Sign In'
                  : mode === 'signup'
                  ? 'Quick Account Setup'
                  : 'Reset Password'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mode === 'signup'
                  ? 'Starts clean — add your own data or load a preset anytime.'
                  : 'Track daily study, mocks & group check-ins.'}
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Account access"
              className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl"
            >
              {(
                [
                  ['login', 'Sign In'],
                  ['signup', 'Sign Up'],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={mode === tab || (tab === 'login' && mode === 'forgot')}
                  onClick={() => switchMode(tab)}
                  className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                    mode === tab || (tab === 'login' && mode === 'forgot')
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {sessionNotice && !error && !notice && (
              <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                {sessionNotice}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-200 space-y-1.5"
              >
                <p>{error}</p>
                {mode === 'login' && /invalid email or password/i.test(error) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-normal text-rose-700/90 dark:text-rose-200/90">
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="underline underline-offset-2 font-semibold hover:text-rose-900 dark:hover:text-white cursor-pointer"
                    >
                      New here? Create an account
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="underline underline-offset-2 font-semibold hover:text-rose-900 dark:hover:text-white cursor-pointer"
                    >
                      Reset password
                    </button>
                  </div>
                )}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-700 dark:text-emerald-200 flex items-start gap-2"
              >
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            <AnimatePresence mode="wait">
              {mode === 'login' && (
                <motion.form
                  key="login"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.14 }}
                  onSubmit={handleLogin}
                  className="space-y-3.5"
                >
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email address"
                      aria-label="Email address"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Password"
                        aria-label="Password"
                        className="w-full pl-10 pr-10 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-xs font-medium accent-text hover:underline underline-offset-2 cursor-pointer"
                      >
                        Forgot / Reset password?
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-semibold rounded-xl btn-accent flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    <span>{loading ? 'Signing in...' : 'Sign In'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </motion.form>
              )}

              {mode === 'signup' && (
                <motion.form
                  key="signup"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.14 }}
                  onSubmit={handleSignup}
                  className="space-y-3.5"
                >
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="signup-name"
                      type="text"
                      autoComplete="name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name"
                      aria-label="Full name"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="signup-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email address"
                      aria-label="Email address"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="signup-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Password (8+ chars)"
                      aria-label="Password"
                      className="w-full pl-10 pr-10 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-semibold rounded-xl btn-accent flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    <span>{loading ? 'Setting up...' : 'Start Studying'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </motion.form>
              )}

              {mode === 'forgot' && (
                <motion.form
                  key="forgot"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.14 }}
                  onSubmit={resetStep === 'request' ? handleRequestReset : handleConfirmReset}
                  className="space-y-3.5"
                >
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="reset-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email address"
                      aria-label="Email address"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  {resetStep === 'confirm' && (
                    <>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="reset-code"
                          type="text"
                          inputMode="numeric"
                          pattern="\d{6}"
                          maxLength={6}
                          autoComplete="one-time-code"
                          required
                          value={resetCode}
                          onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="6-digit reset code"
                          aria-label="6-digit reset code"
                          className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>

                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="reset-new-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          required
                          minLength={8}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="New password (8+ chars)"
                          aria-label="New password"
                          className="w-full pl-10 pr-10 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-semibold rounded-xl btn-accent flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    <span>
                      {loading
                        ? 'Please wait...'
                        : resetStep === 'request'
                        ? 'Send Reset Code'
                        : 'Update Password'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back to Sign In</span>
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center">
              <a
                href={RP_SKILL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold accent-text hover:underline underline-offset-2"
              >
                <span>Open RP Skill Practice Website</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </motion.section>
      </main>
    </div>
  );
};

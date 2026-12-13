import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowRight,
  BookOpenCheck,
  CalendarClock,
  CheckSquare,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  User,
  Users,
} from 'lucide-react';
import { authApi } from '../services/api';
import { UserProfile } from '../types/study';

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

const ACCENTS: { id: AccentTheme; label: string; color: string }[] = [
  { id: 'indigo', label: 'Royal Indigo', color: '#4338ca' },
  { id: 'emerald', label: 'Forest Sage', color: '#047857' },
  { id: 'cobalt', label: 'Ocean Sapphire', color: '#1d4ed8' },
  { id: 'amber', label: 'Warm Ochre', color: '#b45309' },
  { id: 'rose', label: 'Crimson Rose', color: '#be123c' },
  { id: 'violet', label: 'Violet Dusk', color: '#6d28d9' },
];

const QUICK_EXAMS = [
  'SSC Steno / Court',
  'SSC CGL / CHSL',
  'Banking / IBPS',
  'UPSC / State PCS',
  'General Study',
];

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
  accentTheme,
  onToggleTheme,
  onChangeAccent,
  onAuthenticated,
  sessionNotice,
}) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [targetExam, setTargetExam] = useState('SSC Steno / Court');
  const [showCustomExam, setShowCustomExam] = useState(false);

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
      setError(err instanceof Error ? err.message : 'Unable to sign in. Please verify your email and password.');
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
        targetExam: targetExam.trim() || 'General Study',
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
      setError(err instanceof Error ? err.message : 'Unable to request password reset.');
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
      setPassword('');
      setNewPassword('');
      setResetCode('');
      setMode('login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen app-canvas text-slate-900 dark:text-slate-100 ambient-mesh flex flex-col">
      {/* Clean 3-Zone Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-[#080c14]/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 shrink-0">
            <BrandLogo size="md" />
            <span
              className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Ranjan Pathshala
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 pr-2 border-r border-slate-200 dark:border-slate-800">
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onChangeAccent(a.id)}
                  aria-label={`Select ${a.label} accent`}
                  className={`w-4 h-4 rounded-full transition-transform hover:scale-110 cursor-pointer ${
                    accentTheme === a.id
                      ? 'ring-2 ring-offset-2 ring-slate-400 dark:ring-offset-slate-950 scale-110'
                      : 'opacity-70'
                  }`}
                  style={{ backgroundColor: a.color }}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => switchMode(mode === 'signup' ? 'login' : 'signup')}
              disabled={loading}
              className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg btn-accent whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
            >
              {mode === 'signup' ? 'Sign In' : 'Create Account'}
            </button>
          </div>
        </div>
      </header>

      {/* Professional Split Showcase + Auth Card */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
        {/* Left Editorial Brand Column */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-7 space-y-8"
        >
          <div className="flex items-center gap-4">
            <BrandLogo size="lg" />
            <div>
              <p className="text-xs font-semibold accent-text tracking-wide">
                Ranjan Pathshala
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Daily study planner &amp; exam workspace
              </p>
            </div>
          </div>

          <div className="space-y-3 max-w-xl">
            <h1
              className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.12]"
              style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
            >
              Less planning overhead. More focused study every day.
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Split syllabus goals automatically across conflict-free slots, search all upcoming and completed tasks in one place, and study alongside your batch.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-slate-200/80 dark:border-slate-800/80">
            <div className="space-y-1.5">
              <CalendarClock className="w-5 h-5 accent-text" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Goal Auto-Fit
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Enter a range like 1–200 at 20/day and watch it fit cleanly into your free slots.
              </p>
            </div>
            <div className="space-y-1.5">
              <BookOpenCheck className="w-5 h-5 accent-text" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Structured Prep
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Routine cases, 30-day GK tracker, mock score audits, and revision decks in one place.
              </p>
            </div>
            <div className="space-y-1.5">
              <Users className="w-5 h-5 accent-text" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Study Groups
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Share full or partial routines, check in daily, and stay accountable with peers.
              </p>
            </div>
          </div>
        </motion.section>

        {/* Right Executive Auth Card */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-5"
        >
          <div className="surface-card bg-white dark:bg-[#0f1623] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2
                  className="text-xl font-bold text-slate-900 dark:text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {mode === 'login'
                    ? 'Sign in to your account'
                    : mode === 'signup'
                    ? 'Create your account'
                    : 'Reset your password'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {mode === 'login'
                    ? 'Welcome back to Ranjan Pathshala'
                    : mode === 'signup'
                    ? 'Takes less than 15 seconds to start'
                    : 'Recover access securely'}
                </p>
              </div>
            </div>

            <div
              role="tablist"
              aria-label="Account access"
              className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl"
            >
              {(
                [
                  ['login', 'Sign In'],
                  ['signup', 'Sign Up'],
                  ['forgot', 'Reset'],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={mode === tab}
                  onClick={() => switchMode(tab)}
                  className={`py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                    mode === tab
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {sessionNotice && !error && !notice && (
              <div
                role="status"
                className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300"
              >
                {sessionNotice}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300"
              >
                {notice}
              </div>
            )}

            <AnimatePresence mode="wait">
              {mode === 'login' && (
                <motion.form
                  key="login"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16 }}
                  onSubmit={handleLogin}
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-email"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Email address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="login-password"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-xs font-medium accent-text hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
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
                  transition={{ duration: 0.16 }}
                  onSubmit={handleSignup}
                  className="space-y-3.5"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-name"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Full name
                    </label>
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
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-email"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Email address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="signup-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-password"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Password
                    </label>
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
                        placeholder="Minimum 8 characters"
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
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Exam focus (optional)
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowCustomExam((v) => !v)}
                        className="text-[11px] font-medium accent-text hover:underline cursor-pointer"
                      >
                        {showCustomExam ? 'Pick preset' : 'Custom'}
                      </button>
                    </div>
                    {showCustomExam ? (
                      <input
                        id="signup-exam"
                        type="text"
                        value={targetExam}
                        onChange={(e) => setTargetExam(e.target.value)}
                        placeholder="e.g. Bihar Civil Court, RRB NTPC..."
                        className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      />
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_EXAMS.map((ex) => (
                          <button
                            key={ex}
                            type="button"
                            onClick={() => setTargetExam(ex)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                              targetExam === ex
                                ? 'accent-soft-bg accent-ring font-semibold'
                                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            {ex}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-semibold rounded-xl btn-accent flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer mt-1"
                  >
                    <span>{loading ? 'Creating account...' : 'Create Account'}</span>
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
                  transition={{ duration: 0.16 }}
                  onSubmit={resetStep === 'request' ? handleRequestReset : handleConfirmReset}
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="reset-email"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Registered email
                    </label>
                    <input
                      id="reset-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  {resetStep === 'confirm' && (
                    <>
                      <div className="space-y-1.5">
                        <label
                          htmlFor="reset-code"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          6-digit reset code
                        </label>
                        <input
                          id="reset-code"
                          type="text"
                          required
                          value={resetCode}
                          onChange={(e) => setResetCode(e.target.value)}
                          placeholder="Enter 6-digit code"
                          className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label
                          htmlFor="reset-new-pw"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          New password
                        </label>
                        <input
                          id="reset-new-pw"
                          type="password"
                          required
                          minLength={8}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Minimum 8 characters"
                          className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                        />
                      </div>
                    </>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-semibold rounded-xl btn-accent flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>
                      {loading
                        ? 'Processing...'
                        : resetStep === 'request'
                        ? 'Send Reset Code'
                        : 'Update Password'}
                    </span>
                  </button>
                </motion.form>
              )}
            </AnimatePresence>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 accent-text shrink-0" />
              <span>Cloud-synced workspace · Zero local browser storage</span>
            </div>
          </div>
        </motion.section>
      </main>
    </div>
  );
};

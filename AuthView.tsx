import { useState, type FormEvent } from 'react';
import {
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { ArrowLeft, Eye, EyeOff, Headphones, Loader2 } from 'lucide-react';
import { auth } from '../lib/firebase';
import { ensureUserProfile } from '../lib/shrutiData';

export type AuthScreenMode = 'welcome' | 'login' | 'signup' | 'forgot' | 'reset';

interface AuthViewProps {
  initialMode?: AuthScreenMode;
  oobCode?: string | null;
  onSuccess: () => void;
  onBrowseAsGuest: () => void;
}

function friendlyAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email or password. Please check your credentials and try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Please choose a stronger password with at least 6 characters.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not enabled yet in Firebase Authentication Console. Use Google Sign-In or enable Email/Password in Firebase Console -> Authentication -> Sign-in method.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in popup was closed before finishing.';
  }
  if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
    return 'This password reset link is invalid or expired. Request a new reset email.';
  }
  return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
}

export function AuthView({
  initialMode = 'welcome',
  oobCode = null,
  onSuccess,
  onBrowseAsGuest,
}: AuthViewProps) {
  const [mode, setMode] = useState<AuthScreenMode>(oobCode ? 'reset' : initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      await ensureUserProfile(
        cred.user.uid,
        cred.user.email || '',
        cred.user.displayName || 'Reader',
        cred.user.photoURL || undefined
      );
      onSuccess();
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!email.trim() || !password) {
      setError('Enter both your email address and password.');
      return;
    }
    setLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      await ensureUserProfile(
        cred.user.uid,
        cred.user.email || email.trim(),
        cred.user.displayName || email.trim().split('@')[0],
        cred.user.photoURL || undefined
      );
      onSuccess();
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: name.trim() });
      await ensureUserProfile(cred.user.uid, email.trim(), name.trim());
      try {
        await sendEmailVerification(cred.user);
      } catch {
        // Non-blocking verification email send
      }
      onSuccess();
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!email.trim() || !email.includes('@')) {
      setError('Enter the email address associated with your account.');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setInfo('Password reset email sent. Check your inbox and follow the link to choose a new password.');
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!oobCode) {
      setError('Missing password reset code.');
      return;
    }
    if (password.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await confirmPasswordReset(auth, oobCode, password);
      setInfo('Your password has been updated. You can now sign in.');
      setMode('login');
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#071426] flex flex-col lg:flex-row">
      {/* Editorial Brand Showcase */}
      <div className="relative flex flex-col justify-between bg-[#0D1D33] p-8 lg:w-1/2 lg:p-14 overflow-hidden border-b lg:border-b-0 lg:border-r border-white/10">
        <img
          src="/src/assets/images/shruti_hero_banner_1797150137536.jpg"
          alt="SHRUTI open book and acoustic soundwaves"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071426] via-[#071426]/70 to-[#0D1D33]/60" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#267BFF] text-white">
            <Headphones className="h-5 w-5" />
          </div>
          <span className="text-xl font-bold tracking-tight text-white">SHRUTI</span>
        </div>

        <div className="relative z-10 my-12 max-w-lg space-y-5">
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white [text-wrap:balance]">
            Every Story Has a Voice.
          </h1>
          <p className="text-base leading-relaxed text-[#A8B8CC]">
            Stream curated audiobooks and read digital books across separate, thoughtfully organised libraries in English, বাংলা, and हिन्दी.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-2 text-sm text-[#65B5FF]">
            <span>English Library</span>
            <span aria-hidden="true" className="text-[#A8B8CC]/40">·</span>
            <span>বাংলা লাইব্রেরি</span>
            <span aria-hidden="true" className="text-[#A8B8CC]/40">·</span>
            <span>हिन्दी लाइब्रेरी</span>
          </div>
        </div>

        <p className="relative z-10 text-xs text-[#A8B8CC]">
          Synchronise your listening and reading progress seamlessly across devices.
        </p>
      </div>

      {/* Interactive Authentication Panel */}
      <div className="flex flex-1 items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md space-y-6">
          {mode !== 'welcome' && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setInfo(null);
                setMode(mode === 'forgot' ? 'login' : 'welcome');
              }}
              className="inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-[#A8B8CC] hover:text-white transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>
          )}

          {mode === 'welcome' && (
            <div className="space-y-6">
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-white">Welcome to SHRUTI</h2>
                <p className="text-sm text-[#A8B8CC]">
                  Sign in to sync your personal library, bookmarks, and subscription across devices.
                </p>
              </div>

              {error && (
                <div role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-3.5 text-sm text-red-200">
                  {error}
                </div>
              )}

              <div className="space-y-3">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleSignIn}
                  className="flex w-full min-h-[48px] items-center justify-center gap-3 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-[#071426] hover:bg-[#E8F1FF] transition-colors disabled:opacity-60"
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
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
                  <span>Continue with Google</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="flex w-full min-h-[48px] items-center justify-center rounded-xl bg-[#267BFF] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1E68E0] transition-colors"
                >
                  Sign in with Email
                </button>

                <button
                  type="button"
                  onClick={() => setMode('signup')}
                  className="flex w-full min-h-[48px] items-center justify-center rounded-xl border border-white/15 bg-[#122943] px-5 py-3 text-sm font-semibold text-white hover:bg-[#183556] transition-colors"
                >
                  Create Free Account
                </button>
              </div>

              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={onBrowseAsGuest}
                  className="min-h-[40px] px-4 text-sm font-medium text-[#65B5FF] hover:text-white transition-colors"
                >
                  Browse Free Catalogue as Guest
                </button>
              </div>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleEmailLogin} className="space-y-4">
              <div>
                <h2 className="text-2xl font-bold text-white">Sign in to SHRUTI</h2>
                <p className="mt-1 text-sm text-[#A8B8CC]">Continue listening and reading where you left off.</p>
              </div>

              {error && (
                <div role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-3.5 text-sm text-red-200">
                  {error}
                </div>
              )}
              {info && (
                <div className="rounded-xl border border-[#65B5FF]/30 bg-[#267BFF]/15 p-3.5 text-sm text-[#E2EEFF]">
                  {info}
                </div>
              )}

              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-[#A8B8CC] mb-1.5">
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[46px] rounded-xl border border-white/15 bg-[#0D1D33] px-4 text-sm text-white placeholder:text-[#A8B8CC]/50 focus:border-[#267BFF] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="login-password" className="text-xs font-medium text-[#A8B8CC]">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setMode('forgot');
                    }}
                    className="text-xs font-medium text-[#65B5FF] hover:text-white"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full min-h-[46px] rounded-xl border border-white/15 bg-[#0D1D33] pl-4 pr-11 text-sm text-white placeholder:text-[#A8B8CC]/50 focus:border-[#267BFF] focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-[#A8B8CC] hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#267BFF] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1E68E0] transition-colors disabled:opacity-60"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Sign In</span>
              </button>

              <div className="relative py-2">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-white/10" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-[#071426] px-3 text-[#A8B8CC]">or</span>
                </div>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#122943] border border-white/15 px-4 text-sm font-medium text-white hover:bg-[#183556] transition-colors"
              >
                Continue with Google
              </button>
            </form>
          )}

          {mode === 'signup' && (
            <form onSubmit={handleSignup} className="space-y-4">
              <div>
                <h2 className="text-2xl font-bold text-white">Create your SHRUTI account</h2>
                <p className="mt-1 text-sm text-[#A8B8CC]">Access free stories immediately and upgrade anytime.</p>
              </div>

              {error && (
                <div role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-3.5 text-sm text-red-200">
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="signup-name" className="block text-xs font-medium text-[#A8B8CC] mb-1.5">
                  Full name
                </label>
                <input
                  id="signup-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Chatterjee"
                  className="w-full min-h-[46px] rounded-xl border border-white/15 bg-[#0D1D33] px-4 text-sm text-white placeholder:text-[#A8B8CC]/50 focus:border-[#267BFF] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="signup-email" className="block text-xs font-medium text-[#A8B8CC] mb-1.5">
                  Email address
                </label>
                <input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[46px] rounded-xl border border-white/15 bg-[#0D1D33] px-4 text-sm text-white placeholder:text-[#A8B8CC]/50 focus:border-[#267BFF] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="signup-password" className="block text-xs font-medium text-[#A8B8CC] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="signup-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full min-h-[46px] rounded-xl border border-white/15 bg-[#0D1D33] pl-4 pr-11 text-sm text-white placeholder:text-[#A8B8CC]/50 focus:border-[#267BFF] focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-[#A8B8CC] hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="signup-confirm" className="block text-xs font-medium text-[#A8B8CC] mb-1.5">
                  Confirm password
                </label>
                <input
                  id="signup-confirm"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full min-h-[46px] rounded-xl border border-white/15 bg-[#0D1D33] px-4 text-sm text-white placeholder:text-[#A8B8CC]/50 focus:border-[#267BFF] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#267BFF] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1E68E0] transition-colors disabled:opacity-60"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Create Account</span>
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div>
                <h2 className="text-2xl font-bold text-white">Reset your password</h2>
                <p className="mt-1 text-sm text-[#A8B8CC]">
                  Enter your email and we will send a secure reset link via Firebase Authentication.
                </p>
              </div>

              {error && (
                <div role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-3.5 text-sm text-red-200">
                  {error}
                </div>
              )}
              {info && (
                <div className="rounded-xl border border-[#65B5FF]/30 bg-[#267BFF]/15 p-3.5 text-sm text-[#E2EEFF]">
                  {info}
                </div>
              )}

              <div>
                <label htmlFor="forgot-email" className="block text-xs font-medium text-[#A8B8CC] mb-1.5">
                  Email address
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[46px] rounded-xl border border-white/15 bg-[#0D1D33] px-4 text-sm text-white placeholder:text-[#A8B8CC]/50 focus:border-[#267BFF] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#267BFF] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1E68E0] transition-colors disabled:opacity-60"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Send Reset Link</span>
              </button>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <h2 className="text-2xl font-bold text-white">Choose a new password</h2>
                <p className="mt-1 text-sm text-[#A8B8CC]">Set a strong password for your SHRUTI account.</p>
              </div>

              {error && (
                <div role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-3.5 text-sm text-red-200">
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="reset-password" className="block text-xs font-medium text-[#A8B8CC] mb-1.5">
                  New password
                </label>
                <input
                  id="reset-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full min-h-[46px] rounded-xl border border-white/15 bg-[#0D1D33] px-4 text-sm text-white focus:border-[#267BFF] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="reset-confirm" className="block text-xs font-medium text-[#A8B8CC] mb-1.5">
                  Confirm new password
                </label>
                <input
                  id="reset-confirm"
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full min-h-[46px] rounded-xl border border-white/15 bg-[#0D1D33] px-4 text-sm text-white focus:border-[#267BFF] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#267BFF] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1E68E0] transition-colors disabled:opacity-60"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Update Password</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

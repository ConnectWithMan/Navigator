import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Compass, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { usePageSeo } from '../lib/seo.ts';

export const AuthPage: React.FC<{ initialMode?: 'login' | 'signup' }> = ({
  initialMode = 'login',
}) => {
  const { user, signInWithGoogle, signInWithEmail, signUpWithEmail, sendPasswordReset } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/';

  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  usePageSeo({
    title: mode === 'signup' ? 'Create Account' : mode === 'reset' ? 'Reset Password' : 'Sign In',
    description: 'Sign in to Famral Navigator to save predictions, track counselling deadlines, and build choice lists.',
    noIndex: true,
  });

  if (user) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
        <div className="app-panel rounded-[8px] p-8 space-y-4">
          <span className="w-10 h-10 rounded-xl bg-slate-950 text-white flex items-center justify-center mx-auto shadow-sm">
            <Compass className="w-5 h-5" aria-hidden="true" />
          </span>
          <h1 className="text-xl font-display font-bold text-slate-950">You are signed in</h1>
          <p className="text-sm text-slate-500">{user.email}</p>
          <Link
            to="/"
            className="inline-flex h-9 items-center px-5 rounded-lg saas-btn-dark text-xs font-semibold transition-all"
          >
            Go to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (mode === 'signup' && !consentChecked) {
      setError('Please accept the Privacy Policy and data-use consent before creating an account.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        await signInWithEmail(email, password);
        navigate(redirectTo, { replace: true });
      } else if (mode === 'signup') {
        await signUpWithEmail(name, email, password);
        setInfo(
          'Account created. Please verify your email address via the link sent to your inbox, then sign in.'
        );
      } else {
        await sendPasswordReset(email);
        setInfo('Password reset link sent if an account exists for that email.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('operation-not-allowed')) {
        setError(
          'Email/Password sign-in is not yet enabled in this Firebase project. Use "Continue with Google" below (enabled now) or enable Email/Password in Firebase Console → Authentication → Sign-in method.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[440px] space-y-5">
        <div className="app-panel rounded-[10px] p-6 sm:p-8 space-y-6">
          <div className="space-y-2 text-center">
            <span className="w-11 h-11 rounded-[10px] bg-gradient-to-br from-[#0067C0] via-[#0284C7] to-[#4F46E5] text-white flex items-center justify-center mx-auto shadow-[0_4px_14px_rgba(0,103,192,0.28)]">
              <Compass className="w-5 h-5" aria-hidden="true" />
            </span>
            <h1 className="text-2xl font-display font-bold text-slate-950 tracking-tight">
              {mode === 'signup'
                ? 'Create your account'
                : mode === 'reset'
                  ? 'Reset your password'
                  : 'Sign in to Famral Navigator'}
            </h1>
            <p className="text-xs sm:text-[13px] text-slate-500 leading-relaxed">
              Sign in to access the College Predictor, historical JoSAA &amp; CSAB cutoffs, college comparison, and your Choice List Builder.
            </p>
          </div>

        {/* Primary Google Sign-In */}
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleGoogle()}
          className="w-full h-10.5 px-4 rounded-lg border border-slate-300/90 bg-white hover:bg-slate-50 hover:border-slate-400/80 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-all shadow-[0_1px_2px_rgba(15,23,42,0.05)] disabled:opacity-60"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          <span>Continue with Google</span>
        </button>

        <div className="relative flex items-center justify-center">
          <span className="w-full border-t border-slate-200/90" />
          <span className="px-3 text-[11px] font-medium text-slate-400 bg-white absolute">or with email</span>
        </div>

        {/* Mode Tabs */}
        <div className="app-segmented grid grid-cols-3 gap-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`py-1.5 rounded-[7px] font-semibold transition-all ${
              mode === 'login' ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`py-1.5 rounded-[7px] font-semibold transition-all ${
              mode === 'signup' ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign Up
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('reset');
              setError(null);
            }}
            className={`py-1.5 rounded-[7px] font-semibold transition-all ${
              mode === 'reset' ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Reset
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Sharma"
                className="w-full h-10 rounded-lg border border-slate-300/90 px-3 text-sm text-slate-900"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 mb-1.5">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@example.com"
              className="w-full h-10 rounded-lg border border-slate-300/90 px-3 text-sm text-slate-900"
            />
          </div>

          {mode !== 'reset' && (
            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-10 rounded-lg border border-slate-300/90 px-3 text-sm text-slate-900"
              />
            </div>
          )}

          {mode === 'signup' && (
            <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer leading-relaxed">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-[#0067C0]"
              />
              <span>
                I accept the{' '}
                <a
                  href="https://www.famral.com/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#0067C0] font-medium hover:underline"
                >
                  Privacy Policy
                </a>{' '}
                and{' '}
                <a
                  href="https://www.famral.com/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#0067C0] font-medium hover:underline"
                >
                  Terms of Use
                </a>
                . I understand Famral Navigator never sells student data and I can export or delete my account anytime.
              </span>
            </label>
          )}

          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200/80 px-3.5 py-2.5 text-xs text-rose-800 leading-relaxed">
              {error}
            </div>
          )}
          {info && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200/80 px-3.5 py-2.5 text-xs text-emerald-900 leading-relaxed">
              {info}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full h-10 rounded-lg saas-btn-dark text-sm font-semibold transition-all disabled:opacity-60"
          >
            {busy
              ? 'Please wait...'
              : mode === 'signup'
                ? 'Create Account'
                : mode === 'reset'
                  ? 'Send Password Reset Link'
                  : 'Sign In with Email'}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-200/75 flex items-start gap-2.5 text-[11.5px] text-slate-500 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Your rank, saved predictions, and preference lists are private to your account. We never sell or share student records with third-party advertisers.
          </span>
        </div>
        </div>

        <div className="flex items-center justify-center gap-3 text-[11.5px] text-slate-500 font-medium">
          <a
            href="https://www.famral.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-slate-900 transition-colors"
          >
            Privacy
          </a>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <a
            href="https://www.famral.com/terms"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-slate-900 transition-colors"
          >
            Terms
          </a>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <a
            href="https://www.famral.com/contact"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-slate-900 transition-colors"
          >
            Contact
          </a>
        </div>
      </div>
    </div>
  );
};

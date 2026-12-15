import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Mail, Moon, Sun, User as UserIcon, Building2 } from 'lucide-react';
import { ApiError, apiFetch, setAuthToken } from '../lib/api';
import type { PrivateUser, ThemeMode } from '../types';

interface AuthScreenProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onAuthenticated: (user: PrivateUser, token: string) => void;
}

export function AuthScreen({ theme, onToggleTheme, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('Product & Engineering');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError(null);
    setFieldErrors({});
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    if (mode === 'register') {
      const localErrors: Record<string, string> = {};
      if (fullName.trim().length < 2) localErrors['fullName'] = 'Full name is required.';
      const cleanUser = username.trim().replace(/^@+/, '');
      if (!/^[a-zA-Z0-9_]{3,30}$/.test(cleanUser)) {
        localErrors['username'] = 'Use 3–30 letters, numbers, or underscores.';
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
        localErrors['email'] = 'Enter a valid email address.';
      }
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        localErrors['password'] = 'At least 8 characters with letters and numbers.';
      }
      if (password !== confirmPassword) {
        localErrors['confirmPassword'] = 'Passwords do not match.';
      }
      if (Object.keys(localErrors).length > 0) {
        setFieldErrors(localErrors);
        setError(Object.values(localErrors)[0]);
        return;
      }
    } else {
      if (!identifier.trim() || !password) {
        setError('Enter your email or username and password.');
        return;
      }
    }

    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        mode === 'login'
          ? { identifier: identifier.trim(), password }
          : {
              fullName: fullName.trim(),
              username: username.trim().replace(/^@+/, ''),
              email: email.trim(),
              department: department.trim(),
              password,
              confirmPassword,
            };

      const data = await apiFetch<{ token: string; user: PrivateUser }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });

      setAuthToken(data.token);
      onAuthenticated(data.user, data.token);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      } else {
        setError('Unable to reach ConnectX authentication service.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[var(--cx-cream)] text-[var(--cx-text)]">
      {/* Left Brand Column */}
      <div className="relative lg:w-[48%] flex flex-col justify-between p-8 lg:p-12 border-b lg:border-b-0 lg:border-r border-[var(--cx-border)] bg-[var(--cx-cream-soft)]">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--cx-burgundy)] text-white flex items-center justify-center font-display font-bold text-lg tracking-tight">
              C
            </div>
            <span className="font-display font-bold text-xl tracking-tight whitespace-nowrap">
              ConnectX
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="cx-btn-secondary inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        </div>

        <div className="my-8 lg:my-10 space-y-6">
          <div className="space-y-3 max-w-xl">
            <p className="text-xs font-medium tracking-wide text-[var(--cx-sage-deep)]">
              Connect · Collaborate · Create
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight leading-[1.15] text-balance">
              Focused collaboration for teams that ship together.
            </h1>
            <p className="text-sm sm:text-base text-[var(--cx-muted)] leading-relaxed max-w-lg">
              Direct 1:1 messaging, live voice and video calls, people discovery by{' '}
              <span className="font-mono-tabular text-[var(--cx-text)]">@username</span>, and
              conversation intelligence powered by Gemini AI Studio.
            </p>
          </div>

          <div className="overflow-hidden rounded-xl border border-[var(--cx-border)] bg-[var(--cx-white)] aspect-[16/9]">
            <img
              src="/src/assets/images/workspace_hero_banner_1797342924935.jpg"
              alt="ConnectX collaborative studio workspace"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--cx-muted)]">
          <span>Real-time Socket.IO messaging</span>
          <span aria-hidden="true">·</span>
          <span>Encrypted WebRTC calls</span>
          <span aria-hidden="true">·</span>
          <span>MySQL relational workspace</span>
        </div>
      </div>

      {/* Right Auth Form Column */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md cx-card rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold tracking-tight">
              {mode === 'login' ? 'Sign in to your workspace' : 'Create your ConnectX account'}
            </h2>
            <p className="text-sm text-[var(--cx-muted)]">
              {mode === 'login'
                ? 'Use your email address or @username to continue.'
                : 'Choose a unique @username so colleagues can discover you.'}
            </p>
          </div>

          {/* Mode Tabs */}
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--cx-cream-soft)] border border-[var(--cx-border)]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => switchMode('login')}
              className={`py-2 px-4 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-[var(--cx-white)] text-[var(--cx-text)] shadow-sm border border-[var(--cx-border)]'
                  : 'text-[var(--cx-muted)] hover:text-[var(--cx-text)]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => switchMode('register')}
              className={`py-2 px-4 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-[var(--cx-white)] text-[var(--cx-text)] shadow-sm border border-[var(--cx-border)]'
                  : 'text-[var(--cx-muted)] hover:text-[var(--cx-text)]'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {mode === 'login' ? (
              <div className="space-y-1.5">
                <label htmlFor="auth-identifier" className="block text-xs font-medium text-[var(--cx-muted)]">
                  Email or Username
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[var(--cx-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-identifier"
                    type="text"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="you@company.com or @maya_lin"
                    className="cx-input w-full rounded-xl pl-10 pr-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="reg-fullname" className="block text-xs font-medium text-[var(--cx-muted)]">
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-[var(--cx-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="reg-fullname"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Jordan Rivera"
                      className="cx-input w-full rounded-xl pl-10 pr-3.5 py-2.5 text-sm"
                    />
                  </div>
                  {fieldErrors['fullName'] && (
                    <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors['fullName']}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="reg-username" className="block text-xs font-medium text-[var(--cx-muted)]">
                      Unique Username
                    </label>
                    <input
                      id="reg-username"
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="jordan_r"
                      className="cx-input w-full rounded-xl px-3.5 py-2.5 text-sm font-mono-tabular"
                    />
                    {fieldErrors['username'] && (
                      <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors['username']}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="reg-department" className="block text-xs font-medium text-[var(--cx-muted)]">
                      Department
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-[var(--cx-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-department"
                        type="text"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        placeholder="Engineering"
                        className="cx-input w-full rounded-xl pl-9 pr-3 py-2.5 text-sm"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-email" className="block text-xs font-medium text-[var(--cx-muted)]">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[var(--cx-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="reg-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="jordan@company.com"
                      className="cx-input w-full rounded-xl pl-10 pr-3.5 py-2.5 text-sm"
                    />
                  </div>
                  {fieldErrors['email'] && (
                    <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors['email']}</p>
                  )}
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-medium text-[var(--cx-muted)]">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--cx-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="cx-input w-full rounded-xl pl-10 pr-10 py-2.5 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--cx-muted)] hover:text-[var(--cx-text)] p-1"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {fieldErrors['password'] && (
                <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors['password']}</p>
              )}
            </div>

            {mode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="reg-confirm" className="block text-xs font-medium text-[var(--cx-muted)]">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[var(--cx-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="reg-confirm"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    className="cx-input w-full rounded-xl pl-10 pr-3.5 py-2.5 text-sm"
                  />
                </div>
                {fieldErrors['confirmPassword'] && (
                  <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors['confirmPassword']}</p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="cx-btn-primary w-full py-2.5 px-4 rounded-xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {loading
                ? mode === 'login'
                  ? 'Signing in...'
                  : 'Creating account...'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
            </button>
          </form>

          <div className="pt-3 border-t border-[var(--cx-border)] text-xs text-[var(--cx-muted)] space-y-1">
            <p className="font-medium text-[var(--cx-text)]">Colleague directory ready</p>
            <p>
              Create your account or sign in as a collaborator (e.g.{' '}
              <span className="font-mono-tabular">@maya_lin</span> /{' '}
              <span className="font-mono-tabular">ConnectX!2026</span>) to test requests, real-time
              messaging, and calls across sessions.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

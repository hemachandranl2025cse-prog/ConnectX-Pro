import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, LogOut, Moon, Save, Shield, Sun } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatFullDate } from '../lib/format';
import type { PrivateUser, ThemeMode } from '../types';
import { Avatar } from './Avatar';

interface SettingsViewProps {
  user: PrivateUser;
  theme: ThemeMode;
  onUserUpdated: (user: PrivateUser) => void;
  onThemeChange: (next: ThemeMode) => void;
  onLogout: () => void;
}

export function SettingsView({
  user,
  theme,
  onUserUpdated,
  onThemeChange,
  onLogout,
}: SettingsViewProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [department, setDepartment] = useState(user.department);
  const [bio, setBio] = useState(user.bio);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [notifyMessages, setNotifyMessages] = useState(user.notifyMessages);
  const [notifyRequests, setNotifyRequests] = useState(user.notifyRequests);
  const [notifyCalls, setNotifyCalls] = useState(user.notifyCalls);
  const [prefSaving, setPrefSaving] = useState(false);

  const handleAvatarUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 300_000) {
      setProfileMsg({ type: 'err', text: 'Please select an image smaller than 300 KB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    setProfileSaving(true);
    setProfileMsg(null);
    try {
      const res = await apiFetch<{ user: PrivateUser }>('/api/users/me', {
        method: 'PUT',
        body: JSON.stringify({ fullName, department, bio, avatarUrl }),
      });
      onUserUpdated(res.user);
      setProfileMsg({ type: 'ok', text: 'Profile updated successfully.' });
    } catch (err) {
      setProfileMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save profile.',
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const handlePasswordSave = async (e: FormEvent) => {
    e.preventDefault();
    setPwSaving(true);
    setPwMsg(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/users/me/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwMsg({ type: 'ok', text: res.message });
    } catch (err) {
      setPwMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to change password.',
      });
    } finally {
      setPwSaving(false);
    }
  };

  const handlePreferencesSave = async (
    nextTheme: ThemeMode,
    nextNotifyMsg: boolean,
    nextNotifyReq: boolean,
    nextNotifyCall: boolean,
  ) => {
    setPrefSaving(true);
    try {
      const res = await apiFetch<{ user: PrivateUser }>('/api/users/me/preferences', {
        method: 'PUT',
        body: JSON.stringify({
          themePreference: nextTheme,
          notifyMessages: nextNotifyMsg,
          notifyRequests: nextNotifyReq,
          notifyCalls: nextNotifyCall,
        }),
      });
      onUserUpdated(res.user);
    } finally {
      setPrefSaving(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <header className="space-y-1">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-[var(--cx-muted)]">
          Manage your profile, appearance, notification preferences, and account security.
        </p>
      </header>

      {/* Profile Section */}
      <section className="cx-card rounded-2xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--cx-border)]">
          <div className="flex items-center gap-4">
            <Avatar src={avatarUrl} name={fullName || user.fullName} size="xl" />
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold">{user.fullName}</h2>
              <p className="text-xs font-mono-tabular text-[var(--cx-muted)]">
                @{user.username} · {user.email}
              </p>
              <p className="text-xs text-[var(--cx-muted)]">
                Member since {formatFullDate(user.createdAt)} ·{' '}
                <span className="font-mono-tabular">
                  {user.connectionsCount}{' '}
                  {user.connectionsCount === 1 ? 'connection' : 'connections'}
                </span>
              </p>
            </div>
          </div>

          <label className="cx-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer self-start sm:self-center">
            <Camera className="w-4 h-4" />
            <span>Upload Photo</span>
            <input type="file" accept="image/*" onChange={handleAvatarUpload} className="sr-only" />
          </label>
        </div>

        {profileMsg && (
          <div
            role="status"
            className={`rounded-xl px-4 py-3 text-xs font-medium ${
              profileMsg.type === 'ok'
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                : 'bg-red-500/10 text-red-700 dark:text-red-300 border border-red-500/30'
            }`}
          >
            {profileMsg.text}
          </div>
        )}

        <form onSubmit={handleProfileSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="set-fullname" className="block text-xs font-medium text-[var(--cx-muted)]">
                Full Name
              </label>
              <input
                id="set-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="cx-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="set-department" className="block text-xs font-medium text-[var(--cx-muted)]">
                Department
              </label>
              <input
                id="set-department"
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="cx-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="set-avatar" className="block text-xs font-medium text-[var(--cx-muted)]">
              Profile Picture URL
            </label>
            <input
              id="set-avatar"
              type="text"
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://... or upload an image above"
              className="cx-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="set-bio" className="block text-xs font-medium text-[var(--cx-muted)]">
              Bio
            </label>
            <textarea
              id="set-bio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Share what you're collaborating on..."
              className="cx-input w-full rounded-xl px-3.5 py-2.5 text-sm resize-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={profileSaving}
              className="cx-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{profileSaving ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Theme & Notifications */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="cx-card rounded-2xl p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold">Theme Preference</h2>
            <p className="text-xs text-[var(--cx-muted)]">
              Switch between ConnectX Cream Light and Charcoal Dark mode.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={prefSaving}
              onClick={() => {
                onThemeChange('light');
                handlePreferencesSave('light', notifyMessages, notifyRequests, notifyCalls);
              }}
              className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-sm font-semibold cursor-pointer ${
                theme === 'light'
                  ? 'border-[var(--cx-burgundy)] bg-[var(--cx-burgundy-tint)] text-[var(--cx-burgundy-text)]'
                  : 'border-[var(--cx-border)] text-[var(--cx-muted)]'
              }`}
            >
              <Sun className="w-4 h-4" />
              <span>Light</span>
            </button>
            <button
              type="button"
              disabled={prefSaving}
              onClick={() => {
                onThemeChange('dark');
                handlePreferencesSave('dark', notifyMessages, notifyRequests, notifyCalls);
              }}
              className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-sm font-semibold cursor-pointer ${
                theme === 'dark'
                  ? 'border-[var(--cx-burgundy)] bg-[var(--cx-burgundy-tint)] text-[var(--cx-burgundy-text)]'
                  : 'border-[var(--cx-border)] text-[var(--cx-muted)]'
              }`}
            >
              <Moon className="w-4 h-4" />
              <span>Dark</span>
            </button>
          </div>
        </section>

        <section className="cx-card rounded-2xl p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold">Notification Preferences</h2>
            <p className="text-xs text-[var(--cx-muted)]">
              Choose which workspace events create activity alerts.
            </p>
          </div>
          <div className="space-y-3 text-sm">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span>New messages</span>
              <input
                type="checkbox"
                checked={notifyMessages}
                onChange={(e) => {
                  const v = e.target.checked;
                  setNotifyMessages(v);
                  handlePreferencesSave(theme, v, notifyRequests, notifyCalls);
                }}
                className="w-4 h-4 accent-[var(--cx-burgundy)]"
              />
            </label>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span>Connection requests & acceptances</span>
              <input
                type="checkbox"
                checked={notifyRequests}
                onChange={(e) => {
                  const v = e.target.checked;
                  setNotifyRequests(v);
                  handlePreferencesSave(theme, notifyMessages, v, notifyCalls);
                }}
                className="w-4 h-4 accent-[var(--cx-burgundy)]"
              />
            </label>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span>Incoming voice & video calls</span>
              <input
                type="checkbox"
                checked={notifyCalls}
                onChange={(e) => {
                  const v = e.target.checked;
                  setNotifyCalls(v);
                  handlePreferencesSave(theme, notifyMessages, notifyRequests, v);
                }}
                className="w-4 h-4 accent-[var(--cx-burgundy)]"
              />
            </label>
          </div>
        </section>
      </div>

      {/* Password & Session */}
      <section className="cx-card rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Shield className="w-5 h-5 text-[var(--cx-burgundy-text)]" />
          <div>
            <h2 className="font-display text-base font-bold">Change Password</h2>
            <p className="text-xs text-[var(--cx-muted)]">
              Update your account password using strong alphanumeric characters.
            </p>
          </div>
        </div>

        {pwMsg && (
          <div
            role="status"
            className={`rounded-xl px-4 py-3 text-xs font-medium ${
              pwMsg.type === 'ok'
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                : 'bg-red-500/10 text-red-700 dark:text-red-300 border border-red-500/30'
            }`}
          >
            {pwMsg.text}
          </div>
        )}

        <form onSubmit={handlePasswordSave} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="pw-current" className="block text-xs font-medium text-[var(--cx-muted)]">
              Current Password
            </label>
            <input
              id="pw-current"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="cx-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="pw-new" className="block text-xs font-medium text-[var(--cx-muted)]">
              New Password
            </label>
            <input
              id="pw-new"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="cx-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="pw-confirm" className="block text-xs font-medium text-[var(--cx-muted)]">
              Confirm New Password
            </label>
            <input
              id="pw-confirm"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="cx-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="sm:col-span-3 flex items-center justify-between pt-2 border-t border-[var(--cx-border)]">
            <button
              type="button"
              onClick={onLogout}
              className="cx-btn-secondary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out of ConnectX</span>
            </button>

            <button
              type="submit"
              disabled={pwSaving}
              className="cx-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {pwSaving ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

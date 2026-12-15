import { useEffect, useState } from 'react';
import { Calendar, MessageSquare, UserCheck, UserPlus, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatFullDate } from '../lib/format';
import type { PublicUser } from '../types';
import { Avatar } from './Avatar';

interface UserProfileModalProps {
  userId: number | null;
  onClose: () => void;
  onConnect: (userId: number) => Promise<void>;
  onAccept: (requestId: number) => Promise<void>;
  onMessageUser: (userId: number) => void;
}

export function UserProfileModal({
  userId,
  onClose,
  onConnect,
  onAccept,
  onMessageUser,
}: UserProfileModalProps) {
  const [profile, setProfile] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiFetch<{ user: PublicUser }>(`/api/users/${userId}`)
      .then((res) => {
        if (!cancelled) setProfile(res.user);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load profile.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!userId) return null;

  const handleAction = async () => {
    if (!profile) return;
    setBusy(true);
    try {
      if (profile.connectionStatus === 'none') {
        await onConnect(profile.id);
        setProfile((p) => (p ? { ...p, connectionStatus: 'request_sent' } : p));
      } else if (profile.connectionStatus === 'incoming_request' && profile.requestId) {
        await onAccept(profile.requestId);
        setProfile((p) => (p ? { ...p, connectionStatus: 'connected' } : p));
      } else if (profile.connectionStatus === 'connected') {
        onMessageUser(profile.id);
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="User profile details"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
    >
      <div className="cx-card w-full max-w-md rounded-2xl p-6 space-y-5 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close profile dialog"
          className="absolute right-4 top-4 p-2 rounded-lg text-[var(--cx-muted)] hover:text-[var(--cx-text)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {loading && (
          <div className="py-12 text-center text-sm text-[var(--cx-muted)]">
            Loading colleague profile...
          </div>
        )}

        {error && (
          <div className="py-6 text-center text-sm text-red-600 dark:text-red-400">{error}</div>
        )}

        {!loading && profile && (
          <>
            <div className="flex items-start gap-4 pr-8">
              <Avatar
                src={profile.avatarUrl}
                name={profile.fullName}
                size="xl"
                online={Boolean(profile.online)}
                showPresence
              />
              <div className="min-w-0 space-y-1 pt-1">
                <h3 className="font-display text-xl font-bold tracking-tight truncate">
                  {profile.fullName}
                </h3>
                <p className="text-sm font-mono-tabular text-[var(--cx-muted)]">
                  @{profile.username}
                </p>
                <p className="text-xs text-[var(--cx-sage-deep)] font-medium">
                  {profile.department}
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[var(--cx-border)]">
              <p className="text-xs font-medium text-[var(--cx-muted)]">About</p>
              <p className="text-sm leading-relaxed text-[var(--cx-text)]">
                {profile.bio || 'No bio added yet.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--cx-muted)] pt-2 border-t border-[var(--cx-border)]">
              <span className="font-mono-tabular">
                <strong className="text-[var(--cx-text)]">{profile.connectionsCount}</strong>{' '}
                {profile.connectionsCount === 1 ? 'connection' : 'connections'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                Joined {formatFullDate(profile.createdAt)}
              </span>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="cx-btn-secondary px-4 py-2 rounded-xl text-sm font-medium cursor-pointer"
              >
                Close
              </button>

              {profile.connectionStatus === 'none' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAction}
                  className="cx-btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{busy ? 'Sending...' : 'Connect'}</span>
                </button>
              )}

              {profile.connectionStatus === 'request_sent' && (
                <span className="px-4 py-2 rounded-xl text-sm font-medium bg-[var(--cx-sage-tint)] text-[var(--cx-sage-deep)]">
                  Request Sent
                </span>
              )}

              {profile.connectionStatus === 'incoming_request' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAction}
                  className="cx-btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>{busy ? 'Accepting...' : 'Accept Request'}</span>
                </button>
              )}

              {profile.connectionStatus === 'connected' && (
                <button
                  type="button"
                  onClick={handleAction}
                  className="cx-btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Message</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

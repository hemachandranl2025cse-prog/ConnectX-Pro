import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, FolderOpen, GitBranch, Link2Off, RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatFullDate } from '../lib/format';
import type { IntegrationsStatusResponse } from '../types';

interface GitHubRepo {
  id: number;
  name: string;
  url: string;
  isPrivate: boolean;
  language: string | null;
  updatedAt: string;
}

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  webViewLink?: string;
}

export function IntegrationsView() {
  const [status, setStatus] = useState<IntegrationsStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState<'github' | 'google_drive' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<IntegrationsStatusResponse>('/api/integrations/status');
      setStatus(data);

      if (data.github.connected) {
        apiFetch<{ repos: GitHubRepo[] }>('/api/integrations/github/repos')
          .then((r) => setRepos(r.repos))
          .catch(() => setRepos([]));
      } else {
        setRepos([]);
      }

      if (data.google_drive.connected) {
        apiFetch<{ files: DriveFile[] }>('/api/integrations/google/files')
          .then((f) => setDriveFiles(f.files))
          .catch(() => setDriveFiles([]));
      } else {
        setDriveFiles([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load integrations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(null);
        setError(null);
        loadStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(null);
        setError(event.data.error || 'OAuth authentication failed.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [loadStatus]);

  const startOAuth = async (provider: 'github' | 'google_drive') => {
    setError(null);
    setConnecting(provider);
    try {
      const endpoint =
        provider === 'github' ? '/api/integrations/github/url' : '/api/integrations/google/url';
      const { url } = await apiFetch<{ url: string }>(endpoint);

      const popup = window.open(url, `connectx_${provider}_oauth`, 'width=600,height=700');
      if (!popup) {
        setConnecting(null);
        setError('Popup was blocked. Please allow popups for ConnectX to connect your account.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(null);
        loadStatus();
      }, 500);
    } catch (err) {
      setConnecting(null);
      setError(err instanceof Error ? err.message : 'Could not initiate OAuth connection.');
    }
  };

  const disconnect = async (provider: 'github' | 'google_drive') => {
    setError(null);
    try {
      await apiFetch(`/api/integrations/${provider}`, { method: 'DELETE' });
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disconnect account.');
    }
  };

  return (
    <div className="space-y-8">
      <header className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            Integrations
          </h1>
          <p className="text-sm text-[var(--cx-muted)]">
            Connect GitHub and Google Drive securely via OAuth 2.0. Tokens are encrypted at rest on
            the server.
          </p>
        </div>
        <button
          type="button"
          onClick={loadStatus}
          className="cx-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </header>

      {error && (
        <div
          role="alert"
          className="cx-card rounded-2xl p-4 text-sm text-red-700 dark:text-red-300 bg-red-500/10 border-red-500/30"
        >
          {error}
        </div>
      )}

      {loading && !status ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="cx-card rounded-2xl p-6 h-60 animate-pulse" />
          <div className="cx-card rounded-2xl p-6 h-60 animate-pulse" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* GitHub Card */}
          <section className="cx-card rounded-2xl p-6 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[var(--cx-cream-soft)] border border-[var(--cx-border)] flex items-center justify-center">
                    <GitBranch className="w-5 h-5 text-[var(--cx-text)]" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold">GitHub</h2>
                    <p className="text-xs text-[var(--cx-muted)]">
                      Repositories & developer identity
                    </p>
                  </div>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    status?.github.connected
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-[var(--cx-muted)]'
                  }`}
                >
                  {status?.github.connected ? 'Connected' : 'Not connected'}
                </span>
              </div>

              {status?.github.connected ? (
                <div className="space-y-3 pt-2 border-t border-[var(--cx-border)]">
                  <div className="text-xs text-[var(--cx-muted)] space-y-1">
                    <p>
                      Account:{' '}
                      <span className="font-mono-tabular font-semibold text-[var(--cx-text)]">
                        @{status.github.username}
                      </span>
                    </p>
                    {status.github.connectedAt && (
                      <p>Connected {formatFullDate(status.github.connectedAt)}</p>
                    )}
                  </div>

                  {repos.length > 0 && (
                    <div className="space-y-1.5 pt-2">
                      <p className="text-xs font-medium text-[var(--cx-muted)]">
                        Recent Repositories
                      </p>
                      <div className="divide-y divide-[var(--cx-border)]">
                        {repos.slice(0, 4).map((repo) => (
                          <a
                            key={repo.id}
                            href={repo.url}
                            target="_blank"
                            rel="noreferrer"
                            className="py-2 flex items-center justify-between gap-2 text-xs hover:text-[var(--cx-burgundy-text)]"
                          >
                            <span className="font-mono-tabular truncate">{repo.name}</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2 text-xs text-[var(--cx-muted)] pt-2 border-t border-[var(--cx-border)]">
                  <p>
                    Connect your GitHub account via OAuth to verify identity and view repositories.
                  </p>
                  {!status?.github.configured && (
                    <p className="text-[var(--cx-burgundy-text)]">
                      Server requires <span className="font-mono-tabular">GITHUB_CLIENT_ID</span>{' '}
                      and <span className="font-mono-tabular">GITHUB_CLIENT_SECRET</span>. Callback
                      URL:{' '}
                      <span className="font-mono-tabular break-all">
                        {status?.github.callbackUrl}
                      </span>
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[var(--cx-border)]">
              {status?.github.connected ? (
                <button
                  type="button"
                  onClick={() => disconnect('github')}
                  className="cx-btn-secondary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 cursor-pointer"
                >
                  <Link2Off className="w-3.5 h-3.5" />
                  <span>Disconnect GitHub</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={connecting === 'github'}
                  onClick={() => startOAuth('github')}
                  className="cx-btn-primary px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {connecting === 'github' ? 'Authorizing...' : 'Connect GitHub'}
                </button>
              )}
            </div>
          </section>

          {/* Google Drive Card */}
          <section className="cx-card rounded-2xl p-6 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[var(--cx-cream-soft)] border border-[var(--cx-border)] flex items-center justify-center">
                    <FolderOpen className="w-5 h-5 text-[var(--cx-burgundy-text)]" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold">Google Drive</h2>
                    <p className="text-xs text-[var(--cx-muted)]">
                      Workspace documents & drive metadata
                    </p>
                  </div>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    status?.google_drive.connected
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-[var(--cx-muted)]'
                  }`}
                >
                  {status?.google_drive.connected ? 'Connected' : 'Not connected'}
                </span>
              </div>

              {status?.google_drive.connected ? (
                <div className="space-y-3 pt-2 border-t border-[var(--cx-border)]">
                  <div className="text-xs text-[var(--cx-muted)] space-y-1">
                    <p>
                      Account:{' '}
                      <span className="font-semibold text-[var(--cx-text)]">
                        {status.google_drive.email || status.google_drive.username}
                      </span>
                    </p>
                    {status.google_drive.connectedAt && (
                      <p>Connected {formatFullDate(status.google_drive.connectedAt)}</p>
                    )}
                  </div>

                  {driveFiles.length > 0 && (
                    <div className="space-y-1.5 pt-2">
                      <p className="text-xs font-medium text-[var(--cx-muted)]">Recent Files</p>
                      <div className="divide-y divide-[var(--cx-border)]">
                        {driveFiles.slice(0, 4).map((file) => (
                          <a
                            key={file.id}
                            href={file.webViewLink || '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="py-2 flex items-center justify-between gap-2 text-xs hover:text-[var(--cx-burgundy-text)]"
                          >
                            <span className="truncate">{file.name}</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2 text-xs text-[var(--cx-muted)] pt-2 border-t border-[var(--cx-border)]">
                  <p>
                    Connect Google Drive via Google OAuth to link workspace documents safely.
                  </p>
                  {!status?.google_drive.configured && (
                    <p className="text-[var(--cx-burgundy-text)]">
                      Server requires <span className="font-mono-tabular">GOOGLE_CLIENT_ID</span>{' '}
                      and <span className="font-mono-tabular">GOOGLE_CLIENT_SECRET</span>. Callback
                      URL:{' '}
                      <span className="font-mono-tabular break-all">
                        {status?.google_drive.callbackUrl}
                      </span>
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[var(--cx-border)]">
              {status?.google_drive.connected ? (
                <button
                  type="button"
                  onClick={() => disconnect('google_drive')}
                  className="cx-btn-secondary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 cursor-pointer"
                >
                  <Link2Off className="w-3.5 h-3.5" />
                  <span>Disconnect Google Drive</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={connecting === 'google_drive'}
                  onClick={() => startOAuth('google_drive')}
                  className="cx-btn-primary px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {connecting === 'google_drive' ? 'Authorizing...' : 'Connect Google Drive'}
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

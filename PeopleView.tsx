import { useCallback, useEffect, useState } from 'react';
import { Check, Clock, MessageSquare, Search, UserCheck, UserPlus, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { ConnectionRequestItem, PublicUser } from '../types';
import { Avatar } from './Avatar';

interface PeopleViewProps {
  onViewProfile: (userId: number) => void;
  onOpenChatWithUser: (userId: number) => void;
  onConnectionsChanged: () => void;
  refreshTrigger: number;
}

export function PeopleView({
  onViewProfile,
  onOpenChatWithUser,
  onConnectionsChanged,
  refreshTrigger,
}: PeopleViewProps) {
  const [query, setQuery] = useState('');
  const [directory, setDirectory] = useState<PublicUser[]>([]);
  const [incoming, setIncoming] = useState<ConnectionRequestItem[]>([]);
  const [outgoing, setOutgoing] = useState<ConnectionRequestItem[]>([]);
  const [connections, setConnections] = useState<ConnectionRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadAll = useCallback(async (searchTerm: string) => {
    setLoading(true);
    try {
      const [discoverRes, connRes] = await Promise.all([
        apiFetch<{ users: PublicUser[] }>(
          `/api/users/discover?q=${encodeURIComponent(searchTerm)}`,
        ),
        apiFetch<{
          incoming: ConnectionRequestItem[];
          outgoing: ConnectionRequestItem[];
          connections: ConnectionRequestItem[];
        }>('/api/connections'),
      ]);
      setDirectory(discoverRes.users);
      setIncoming(connRes.incoming);
      setOutgoing(connRes.outgoing);
      setConnections(connRes.connections);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to load directory.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadAll(query);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, refreshTrigger, loadAll]);

  const handleConnect = async (receiverId: number) => {
    setBusyId(`connect-${receiverId}`);
    setFeedback(null);
    try {
      await apiFetch('/api/connections/request', {
        method: 'POST',
        body: JSON.stringify({ receiverId }),
      });
      await loadAll(query);
      onConnectionsChanged();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not send request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAccept = async (requestId: number) => {
    setBusyId(`accept-${requestId}`);
    setFeedback(null);
    try {
      await apiFetch(`/api/connections/${requestId}/accept`, { method: 'POST' });
      await loadAll(query);
      onConnectionsChanged();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not accept request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (requestId: number) => {
    setBusyId(`reject-${requestId}`);
    setFeedback(null);
    try {
      await apiFetch(`/api/connections/${requestId}/reject`, { method: 'POST' });
      await loadAll(query);
      onConnectionsChanged();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not reject request.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">People</h1>
          <p className="text-sm text-[var(--cx-muted)]">
            Search colleagues by full name or <span className="font-mono-tabular">@username</span>{' '}
            and manage connection requests.
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-[var(--cx-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <label htmlFor="people-search" className="sr-only">
            Search people by @username or name
          </label>
          <input
            id="people-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search @username or name..."
            className="cx-input w-full rounded-xl pl-10 pr-4 py-2.5 text-sm"
          />
        </div>
      </header>

      {feedback && (
        <div
          role="alert"
          className="cx-card rounded-xl px-4 py-3 text-sm text-red-600 dark:text-red-400"
        >
          {feedback}
        </div>
      )}

      {/* Incoming & Outgoing Requests */}
      {(incoming.length > 0 || outgoing.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {incoming.length > 0 && (
            <section className="cx-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold">Incoming Requests</h2>
                <span className="font-mono-tabular text-xs font-semibold text-[var(--cx-burgundy-text)]">
                  {incoming.length} pending
                </span>
              </div>
              <div className="divide-y divide-[var(--cx-border)]">
                {incoming.map((item) => (
                  <div
                    key={item.requestId}
                    className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onViewProfile(item.user.id)}
                      className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
                    >
                      <Avatar
                        src={item.user.avatarUrl}
                        name={item.user.fullName}
                        size="md"
                        online={Boolean(item.user.online)}
                        showPresence
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{item.user.fullName}</p>
                        <p className="text-xs text-[var(--cx-muted)] font-mono-tabular truncate">
                          @{item.user.username} · {item.user.department}
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === `accept-${item.requestId}`}
                        onClick={() => handleAccept(item.requestId)}
                        className="cx-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Accept</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === `reject-${item.requestId}`}
                        onClick={() => handleReject(item.requestId)}
                        className="cx-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-60"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {outgoing.length > 0 && (
            <section className="cx-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold">Outgoing Requests</h2>
                <span className="font-mono-tabular text-xs text-[var(--cx-muted)]">
                  {outgoing.length} awaiting reply
                </span>
              </div>
              <div className="divide-y divide-[var(--cx-border)]">
                {outgoing.map((item) => (
                  <div
                    key={item.requestId}
                    className="py-3.5 flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onViewProfile(item.user.id)}
                      className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
                    >
                      <Avatar src={item.user.avatarUrl} name={item.user.fullName} size="md" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{item.user.fullName}</p>
                        <p className="text-xs text-[var(--cx-muted)] font-mono-tabular truncate">
                          @{item.user.username}
                        </p>
                      </div>
                    </button>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--cx-sage-deep)] shrink-0">
                      <Clock className="w-3.5 h-3.5" />
                      Pending
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* People Directory Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold tracking-tight">
            {query.trim() ? `Search results for "${query.trim()}"` : 'Discover Collaborators'}
          </h2>
          <span className="text-xs font-mono-tabular text-[var(--cx-muted)]">
            {connections.length} connected · {directory.length} shown
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="cx-card rounded-2xl p-5 h-44 animate-pulse" />
            ))}
          </div>
        ) : directory.length === 0 ? (
          <div className="cx-card rounded-2xl p-10 text-center space-y-2">
            <p className="font-display font-semibold text-base">No matching people found</p>
            <p className="text-sm text-[var(--cx-muted)]">
              Try searching a different full name or <span className="font-mono-tabular">@username</span>.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {directory.map((person) => (
              <article
                key={person.id}
                className="cx-card rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onViewProfile(person.id)}
                      className="flex items-center gap-3 text-left min-w-0 cursor-pointer group"
                    >
                      <Avatar
                        src={person.avatarUrl}
                        name={person.fullName}
                        size="lg"
                        online={Boolean(person.online)}
                        showPresence
                      />
                      <div className="min-w-0">
                        <h3 className="font-display font-bold text-base truncate group-hover:text-[var(--cx-burgundy-text)] transition-colors">
                          {person.fullName}
                        </h3>
                        <p className="text-xs font-mono-tabular text-[var(--cx-muted)] truncate">
                          @{person.username}
                        </p>
                        <p className="text-xs text-[var(--cx-sage-deep)] truncate">
                          {person.department}
                        </p>
                      </div>
                    </button>
                  </div>

                  <p className="text-xs text-[var(--cx-muted)] leading-relaxed line-clamp-2 min-h-[2.25rem]">
                    {person.bio || 'Collaborating on ConnectX.'}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--cx-border)]">
                  <button
                    type="button"
                    onClick={() => onViewProfile(person.id)}
                    className="text-xs font-medium text-[var(--cx-muted)] hover:text-[var(--cx-text)] cursor-pointer whitespace-nowrap"
                  >
                    View Profile
                  </button>

                  {person.connectionStatus === 'none' && (
                    <button
                      type="button"
                      disabled={busyId === `connect-${person.id}`}
                      onClick={() => handleConnect(person.id)}
                      className="cx-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{busyId === `connect-${person.id}` ? 'Sending...' : 'Connect'}</span>
                    </button>
                  )}

                  {person.connectionStatus === 'request_sent' && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--cx-sage-tint)] text-[var(--cx-sage-deep)] whitespace-nowrap">
                      <Clock className="w-3.5 h-3.5" />
                      Request Sent
                    </span>
                  )}

                  {person.connectionStatus === 'incoming_request' && person.requestId && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === `accept-${person.requestId}`}
                        onClick={() => handleAccept(person.requestId!)}
                        className="cx-btn-primary inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={busyId === `reject-${person.requestId}`}
                        onClick={() => handleReject(person.requestId!)}
                        className="cx-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap"
                      >
                        Reject
                      </button>
                    </div>
                  )}

                  {person.connectionStatus === 'connected' && (
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--cx-sage-deep)] whitespace-nowrap">
                        <UserCheck className="w-3.5 h-3.5" />
                        Connected
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenChatWithUser(person.id)}
                        aria-label={`Message ${person.fullName}`}
                        className="cx-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Chat</span>
                      </button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

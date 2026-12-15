import {
  Activity,
  ArrowRight,
  MessageSquare,
  Plug,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { formatRelativeDate } from '../lib/format';
import type { ActiveTab, DashboardSummary, PrivateUser } from '../types';
import { Avatar } from './Avatar';

interface WorkspaceViewProps {
  user: PrivateUser;
  dashboard: DashboardSummary | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onNavigate: (tab: ActiveTab) => void;
  onOpenChat: (chatId: number) => void;
}

export function WorkspaceView({
  user,
  dashboard,
  loading,
  error,
  onRetry,
  onNavigate,
  onOpenChat,
}: WorkspaceViewProps) {
  const stats = dashboard?.stats ?? {
    totalConnections: user.connectionsCount,
    pendingIncoming: 0,
    pendingOutgoing: 0,
    unreadMessages: 0,
    unreadNotifications: 0,
  };

  return (
    <div className="space-y-8">
      {/* Welcome Banner + User Profile Summary */}
      <section className="cx-card rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-start sm:items-center gap-4">
          <Avatar src={user.avatarUrl} name={user.fullName} size="xl" online showPresence />
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-medium text-[var(--cx-sage-deep)]">
              Connect. Collaborate. Create.
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Welcome back, {user.fullName.split(' ')[0]}
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--cx-muted)]">
              <span className="font-mono-tabular text-[var(--cx-text)]">@{user.username}</span>
              <span aria-hidden="true">·</span>
              <span>{user.department}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {stats.totalConnections}{' '}
                {stats.totalConnections === 1 ? 'connection' : 'connections'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('people')}
            className="cx-btn-secondary inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Discover People</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('messages')}
            className="cx-btn-primary inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Open Messages</span>
          </button>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="cx-card rounded-2xl p-4 flex items-center justify-between gap-4 border-red-500/30"
        >
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="cx-btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Metrics Row */}
      <section aria-label="Workspace metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('people')}
          className="cx-card rounded-2xl p-5 text-left hover:border-[var(--cx-sage)] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[var(--cx-muted)] mb-3">
            <span className="text-xs font-medium">Total Connections</span>
            <Users className="w-4 h-4 text-[var(--cx-sage)]" />
          </div>
          <p className="font-display font-mono-tabular text-3xl font-bold">
            {loading ? '—' : stats.totalConnections}
          </p>
          <p className="text-xs text-[var(--cx-muted)] mt-1">Active collaborators</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('people')}
          className="cx-card rounded-2xl p-5 text-left hover:border-[var(--cx-sage)] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[var(--cx-muted)] mb-3">
            <span className="text-xs font-medium">Pending Requests</span>
            <UserPlus className="w-4 h-4 text-[var(--cx-burgundy-text)]" />
          </div>
          <p className="font-display font-mono-tabular text-3xl font-bold">
            {loading ? '—' : stats.pendingIncoming}
          </p>
          <p className="text-xs text-[var(--cx-muted)] mt-1 font-mono-tabular">
            {stats.pendingOutgoing} outgoing sent
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('messages')}
          className="cx-card rounded-2xl p-5 text-left hover:border-[var(--cx-sage)] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[var(--cx-muted)] mb-3">
            <span className="text-xs font-medium">Unread Messages</span>
            <MessageSquare className="w-4 h-4 text-[var(--cx-sage)]" />
          </div>
          <p className="font-display font-mono-tabular text-3xl font-bold">
            {loading ? '—' : stats.unreadMessages}
          </p>
          <p className="text-xs text-[var(--cx-muted)] mt-1">Waiting in inbox</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('activity')}
          className="cx-card rounded-2xl p-5 text-left hover:border-[var(--cx-sage)] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[var(--cx-muted)] mb-3">
            <span className="text-xs font-medium">Unread Activity</span>
            <Activity className="w-4 h-4 text-[var(--cx-burgundy-text)]" />
          </div>
          <p className="font-display font-mono-tabular text-3xl font-bold">
            {loading ? '—' : stats.unreadNotifications}
          </p>
          <p className="text-xs text-[var(--cx-muted)] mt-1">Workspace alerts</p>
        </button>
      </section>

      {/* Main Split: Recent Conversations & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="cx-card rounded-2xl p-6 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight">
                Recent Conversations
              </h2>
              <p className="text-xs text-[var(--cx-muted)]">
                Jump right back into active 1:1 threads
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('messages')}
              className="text-xs font-semibold text-[var(--cx-burgundy-text)] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-[var(--cx-border)]">
            {loading ? (
              <div className="py-8 text-sm text-[var(--cx-muted)]">Loading conversations...</div>
            ) : !dashboard || dashboard.recentConversations.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm text-[var(--cx-muted)]">
                  No conversations yet. Connect with colleagues in People to unlock private chats.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('people')}
                  className="cx-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Find Collaborators
                </button>
              </div>
            ) : (
              dashboard.recentConversations.map((conv) => (
                <button
                  key={conv.chatId}
                  type="button"
                  onClick={() => onOpenChat(conv.chatId)}
                  className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--cx-cream-soft)] px-2 -mx-2 rounded-xl transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={conv.peer.avatarUrl}
                      name={conv.peer.fullName}
                      size="md"
                      online={Boolean(conv.peer.online)}
                      showPresence
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold truncate">
                          {conv.peer.fullName}
                        </span>
                        <span className="text-xs font-mono-tabular text-[var(--cx-muted)] truncate">
                          @{conv.peer.username}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--cx-muted)] truncate">
                        {conv.lastMessage || 'Private chat ready — send the first message'}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono-tabular text-[var(--cx-muted)] shrink-0">
                    {formatRelativeDate(conv.lastMessageAt)}
                  </span>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="cx-card rounded-2xl p-6 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight">Recent Activity</h2>
              <p className="text-xs text-[var(--cx-muted)]">
                Real-time connection and messaging events
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('activity')}
              className="text-xs font-semibold text-[var(--cx-burgundy-text)] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>Activity Center</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-[var(--cx-border)]">
            {loading ? (
              <div className="py-8 text-sm text-[var(--cx-muted)]">Loading activity...</div>
            ) : !dashboard || dashboard.recentActivity.length === 0 ? (
              <div className="py-10 text-center text-sm text-[var(--cx-muted)]">
                Your activity timeline is clear. Requests and messages will appear here.
              </div>
            ) : (
              dashboard.recentActivity.map((item) => (
                <div key={item.id} className="py-3.5 flex items-start justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-sm font-medium truncate">{item.title}</p>
                    <p className="text-xs text-[var(--cx-muted)] line-clamp-2">{item.body}</p>
                  </div>
                  <span className="text-xs font-mono-tabular text-[var(--cx-muted)] shrink-0">
                    {formatRelativeDate(item.createdAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Quick Navigation Strip */}
      <section aria-label="Quick navigation" className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('ai-studio')}
          className="cx-card rounded-2xl p-5 text-left hover:border-[var(--cx-burgundy)] transition-colors flex items-start gap-4 cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-[var(--cx-burgundy-tint)] text-[var(--cx-burgundy-text)] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-sm font-bold">Gemini AI Studio</h3>
            <p className="text-xs text-[var(--cx-muted)] leading-relaxed">
              Summarize real conversations, extract action items, and capture decisions.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('integrations')}
          className="cx-card rounded-2xl p-5 text-left hover:border-[var(--cx-sage)] transition-colors flex items-start gap-4 cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-[var(--cx-sage-tint)] text-[var(--cx-sage-deep)] flex items-center justify-center shrink-0">
            <Plug className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-sm font-bold">Connected Apps</h3>
            <p className="text-xs text-[var(--cx-muted)] leading-relaxed">
              Authorize GitHub repositories and Google Drive files via OAuth.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="cx-card rounded-2xl p-5 text-left hover:border-[var(--cx-sage)] transition-colors flex items-start gap-4 cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-[var(--cx-sage-tint)] text-[var(--cx-sage-deep)] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-sm font-bold">Profile & Security</h3>
            <p className="text-xs text-[var(--cx-muted)] leading-relaxed">
              Update your bio, department, avatar, notification rules, and password.
            </p>
          </div>
        </button>
      </section>
    </div>
  );
}

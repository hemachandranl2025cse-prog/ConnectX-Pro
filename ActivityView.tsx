import { useState } from 'react';
import { Bell, CheckCheck, MessageSquare, UserCheck, UserPlus } from 'lucide-react';
import { formatRelativeDate } from '../lib/format';
import type { ActiveTab, NotificationItem } from '../types';
import { Avatar } from './Avatar';

interface ActivityViewProps {
  notifications: NotificationItem[];
  loading: boolean;
  onMarkRead: (id: number) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onNavigate: (tab: ActiveTab) => void;
}

export function ActivityView({
  notifications,
  loading,
  onMarkRead,
  onMarkAllRead,
  onNavigate,
}: ActivityViewProps) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const visible = filter === 'unread' ? notifications.filter((n) => !n.isRead) : notifications;

  const getIcon = (type: string) => {
    if (type === 'friend_request') return UserPlus;
    if (type === 'request_accepted') return UserCheck;
    if (type === 'new_message') return MessageSquare;
    return Bell;
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">Activity</h1>
          <p className="text-sm text-[var(--cx-muted)]">
            Real-time notifications for connection requests, acceptances, and messages.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--cx-cream-soft)] border border-[var(--cx-border)]">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                filter === 'all'
                  ? 'bg-[var(--cx-white)] text-[var(--cx-text)] shadow-sm'
                  : 'text-[var(--cx-muted)]'
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                filter === 'unread'
                  ? 'bg-[var(--cx-white)] text-[var(--cx-text)] shadow-sm'
                  : 'text-[var(--cx-muted)]'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="cx-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all read</span>
            </button>
          )}
        </div>
      </header>

      <section className="cx-card rounded-2xl divide-y divide-[var(--cx-border)]">
        {loading ? (
          <div className="p-8 text-sm text-[var(--cx-muted)]">Loading activity feed...</div>
        ) : visible.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Bell className="w-8 h-8 text-[var(--cx-sage)] mx-auto" />
            <p className="font-display font-semibold text-base">
              {filter === 'unread' ? 'All caught up' : 'No activity yet'}
            </p>
            <p className="text-sm text-[var(--cx-muted)]">
              {filter === 'unread'
                ? 'You have no unread notifications.'
                : 'Connection requests and incoming messages will appear here.'}
            </p>
          </div>
        ) : (
          visible.map((item) => {
            const Icon = getIcon(item.type);
            return (
              <div
                key={item.id}
                className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                  item.isRead ? '' : 'bg-[var(--cx-burgundy-tint)]/40'
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {item.actor ? (
                    <Avatar src={item.actor.avatarUrl} name={item.actor.fullName} size="md" />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-[var(--cx-sage-tint)] text-[var(--cx-sage-deep)] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                  )}
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold">{item.title}</p>
                      {!item.isRead && (
                        <span className="text-[11px] font-semibold text-[var(--cx-burgundy-text)]">
                          Unread
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--cx-muted)] leading-relaxed">{item.body}</p>
                    <p className="text-[11px] font-mono-tabular text-[var(--cx-muted)]">
                      {formatRelativeDate(item.createdAt)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.linkTab && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!item.isRead) onMarkRead(item.id);
                        onNavigate(item.linkTab!);
                      }}
                      className="cx-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Open
                    </button>
                  )}
                  {!item.isRead && (
                    <button
                      type="button"
                      onClick={() => onMarkRead(item.id)}
                      className="text-xs font-medium text-[var(--cx-burgundy-text)] hover:underline px-2 py-1 cursor-pointer whitespace-nowrap"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}

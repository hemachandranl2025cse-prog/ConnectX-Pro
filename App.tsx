import { useCallback, useEffect, useRef, useState } from 'react';
import { Menu } from 'lucide-react';
import { io, type Socket } from 'socket.io-client';
import { ActivityView } from './components/ActivityView';
import { AiStudioView } from './components/AiStudioView';
import { AuthScreen } from './components/AuthScreen';
import { CallModal } from './components/CallModal';
import { IntegrationsView } from './components/IntegrationsView';
import { MessagesView } from './components/MessagesView';
import { PeopleView } from './components/PeopleView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { UserProfileModal } from './components/UserProfileModal';
import { WorkspaceView } from './components/WorkspaceView';
import { apiFetch, setAuthToken } from './lib/api';
import type {
  ActiveCallSession,
  ActiveTab,
  ChatSummary,
  DashboardSummary,
  NotificationItem,
  PrivateUser,
  ThemeMode,
} from './types';

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('connectx_theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage restriction
  }
  return 'light';
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [user, setUser] = useState<PrivateUser | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('workspace');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [loadingChats, setLoadingChats] = useState(false);
  const [selectedChatId, setSelectedChatId] = useState<number | null>(null);
  const [aiChatId, setAiChatId] = useState<number | null>(null);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [peopleRefreshCounter, setPeopleRefreshCounter] = useState(0);

  const [inspectingUserId, setInspectingUserId] = useState<number | null>(null);
  const [callSession, setCallSession] = useState<ActiveCallSession | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const [socketState, setSocketState] = useState<Socket | null>(null);

  // Sync light/dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('connectx_theme', theme);
    } catch {
      // Ignore storage error
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      if (user) {
        apiFetch('/api/users/me/preferences', {
          method: 'PUT',
          body: JSON.stringify({ themePreference: next }),
        }).catch(() => {});
      }
      return next;
    });
  }, [user]);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingDashboard(true);
    setLoadingChats(true);
    setLoadingNotifications(true);
    setDashboardError(null);

    try {
      const [dashRes, chatsRes, notifRes] = await Promise.all([
        apiFetch<DashboardSummary>('/api/dashboard'),
        apiFetch<{ chats: ChatSummary[] }>('/api/chats'),
        apiFetch<{ notifications: NotificationItem[] }>('/api/notifications'),
      ]);
      setDashboard(dashRes);
      setChats(chatsRes.chats);
      setNotifications(notifRes.notifications);
    } catch (err) {
      setDashboardError(err instanceof Error ? err.message : 'Unable to refresh workspace.');
    } finally {
      setLoadingDashboard(false);
      setLoadingChats(false);
      setLoadingNotifications(false);
    }
  }, []);

  const refreshChats = useCallback(async () => {
    try {
      const [chatsRes, dashRes] = await Promise.all([
        apiFetch<{ chats: ChatSummary[] }>('/api/chats'),
        apiFetch<DashboardSummary>('/api/dashboard'),
      ]);
      setChats(chatsRes.chats);
      setDashboard(dashRes);
    } catch {
      // Ignore background refresh error
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const notifRes = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(notifRes.notifications);
    } catch {
      // Ignore background refresh error
    }
  }, []);

  const connectSocket = useCallback(
    (token: string) => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
      const sock = io({
        auth: { token },
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
      });

      sock.on('presence:init', (payload: { onlineUserIds: number[] }) => {
        const onlineSet = new Set(payload.onlineUserIds);
        setChats((prev) =>
          prev.map((c) => ({ ...c, peer: { ...c.peer, online: onlineSet.has(c.peer.id) } })),
        );
      });

      sock.on('presence:update', (payload: { userId: number; online: boolean }) => {
        setChats((prev) =>
          prev.map((c) =>
            c.peer.id === payload.userId
              ? { ...c, peer: { ...c.peer, online: payload.online } }
              : c,
          ),
        );
      });

      sock.on('chat:created', () => {
        refreshChats();
        setPeopleRefreshCounter((n) => n + 1);
      });

      sock.on('chat:updated', () => {
        refreshChats();
      });

      sock.on('connection:accepted', () => {
        refreshChats();
        setPeopleRefreshCounter((n) => n + 1);
      });

      sock.on('connection:updated', () => {
        refreshChats();
        setPeopleRefreshCounter((n) => n + 1);
      });

      sock.on('notification:new', () => {
        refreshNotifications();
        refreshChats();
      });

      sock.on(
        'call:incoming',
        (payload: {
          caller: { id: number; fullName: string; username: string; avatarUrl: string };
          chatId: number;
          callType: 'audio' | 'video';
          offer: RTCSessionDescriptionInit;
        }) => {
          setCallSession((current) => {
            if (current && current.phase !== 'idle' && current.phase !== 'ended') {
              sock.emit('call:reject', {
                callerId: payload.caller.id,
                reason: 'User is busy on another call.',
              });
              return current;
            }
            return {
              phase: 'incoming',
              callType: payload.callType,
              peer: payload.caller,
              chatId: payload.chatId,
              isIncoming: true,
              offer: payload.offer,
            };
          });
        },
      );

      socketRef.current = sock;
      setSocketState(sock);
    },
    [refreshChats, refreshNotifications],
  );

  // Restore session via HttpOnly cookie on initial load
  useEffect(() => {
    let cancelled = false;
    apiFetch<{ authenticated: boolean; token?: string; user: PrivateUser | null }>(
      '/api/auth/session',
    )
      .then((res) => {
        if (cancelled) return;
        if (res.authenticated && res.token && res.user) {
          setAuthToken(res.token);
          setUser(res.user);
          setTheme(res.user.themePreference);
          connectSocket(res.token);
          loadWorkspaceData();
        } else {
          setAuthToken(null);
          setUser(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAuthToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setBootstrapping(false);
      });

    return () => {
      cancelled = true;
    };
  }, [connectSocket, loadWorkspaceData]);

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, []);

  const handleAuthenticated = (authedUser: PrivateUser, token: string) => {
    setAuthToken(token);
    setUser(authedUser);
    setTheme(authedUser.themePreference);
    setActiveTab('workspace');
    connectSocket(token);
    loadWorkspaceData();
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    }
    socketRef.current?.disconnect();
    socketRef.current = null;
    setSocketState(null);
    setAuthToken(null);
    setUser(null);
    setDashboard(null);
    setChats([]);
    setNotifications([]);
    setSelectedChatId(null);
    setCallSession(null);
  };

  const handleOpenChatWithUser = (targetUserId: number) => {
    const match = chats.find((c) => c.peer.id === targetUserId);
    if (match) {
      setSelectedChatId(match.id);
    }
    setActiveTab('messages');
  };

  const handleMarkNotificationRead = async (id: number) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    refreshChats();
  };

  const handleMarkAllNotificationsRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    refreshChats();
  };

  if (bootstrapping) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--cx-cream)] text-[var(--cx-text)]">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--cx-burgundy)] text-white flex items-center justify-center font-display font-bold text-lg mx-auto">
            C
          </div>
          <p className="text-sm text-[var(--cx-muted)]">Loading ConnectX workspace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        theme={theme}
        onToggleTheme={toggleTheme}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const unreadMessagesCount = chats.reduce((acc, c) => acc + (c.unreadCount || 0), 0);
  const unreadNotificationsCount = notifications.filter((n) => !n.isRead).length;
  const pendingRequestsCount = dashboard?.stats.pendingIncoming ?? 0;

  return (
    <div className="min-h-screen flex bg-[var(--cx-cream)] text-[var(--cx-text)]">
      <Sidebar
        user={user}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        unreadMessages={unreadMessagesCount}
        unreadNotifications={unreadNotificationsCount}
        pendingRequests={pendingRequestsCount}
        theme={theme}
        onToggleTheme={toggleTheme}
        onLogout={handleLogout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Header */}
        <header className="lg:hidden sticky top-0 z-30 cx-glass px-4 py-3 flex items-center justify-between border-b border-[var(--cx-border)]">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="p-2 -ml-2 rounded-lg text-[var(--cx-text)] cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display font-bold text-base tracking-tight">ConnectX</span>
          <span className="text-xs font-mono-tabular text-[var(--cx-muted)]">
            @{user.username}
          </span>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {activeTab === 'workspace' && (
            <WorkspaceView
              user={user}
              dashboard={dashboard}
              loading={loadingDashboard}
              error={dashboardError}
              onRetry={loadWorkspaceData}
              onNavigate={setActiveTab}
              onOpenChat={(chatId) => {
                setSelectedChatId(chatId);
                setActiveTab('messages');
              }}
            />
          )}

          {activeTab === 'messages' && (
            <MessagesView
              currentUser={user}
              socket={socketState}
              chats={chats}
              loadingChats={loadingChats}
              selectedChatId={selectedChatId}
              onSelectChat={setSelectedChatId}
              onChatsRefresh={refreshChats}
              onStartCall={(peer, chatId, callType) =>
                setCallSession({
                  phase: 'calling',
                  callType,
                  peer: {
                    id: peer.id,
                    fullName: peer.fullName,
                    username: peer.username,
                    avatarUrl: peer.avatarUrl,
                  },
                  chatId,
                  isIncoming: false,
                })
              }
              onOpenAiForChat={(chatId) => {
                setAiChatId(chatId);
                setActiveTab('ai-studio');
              }}
              onViewProfile={setInspectingUserId}
              theme={theme}
            />
          )}

          {activeTab === 'people' && (
            <PeopleView
              onViewProfile={setInspectingUserId}
              onOpenChatWithUser={handleOpenChatWithUser}
              onConnectionsChanged={loadWorkspaceData}
              refreshTrigger={peopleRefreshCounter}
            />
          )}

          {activeTab === 'ai-studio' && (
            <AiStudioView
              chats={chats}
              initialChatId={aiChatId}
              onGoToMessages={() => setActiveTab('messages')}
            />
          )}

          {activeTab === 'integrations' && <IntegrationsView />}

          {activeTab === 'activity' && (
            <ActivityView
              notifications={notifications}
              loading={loadingNotifications}
              onMarkRead={handleMarkNotificationRead}
              onMarkAllRead={handleMarkAllNotificationsRead}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              user={user}
              theme={theme}
              onUserUpdated={setUser}
              onThemeChange={setTheme}
              onLogout={handleLogout}
            />
          )}
        </main>
      </div>

      <UserProfileModal
        userId={inspectingUserId}
        onClose={() => setInspectingUserId(null)}
        onConnect={async (receiverId) => {
          await apiFetch('/api/connections/request', {
            method: 'POST',
            body: JSON.stringify({ receiverId }),
          });
          setPeopleRefreshCounter((n) => n + 1);
          loadWorkspaceData();
        }}
        onAccept={async (requestId) => {
          await apiFetch(`/api/connections/${requestId}/accept`, { method: 'POST' });
          setPeopleRefreshCounter((n) => n + 1);
          loadWorkspaceData();
        }}
        onMessageUser={handleOpenChatWithUser}
      />

      <CallModal
        session={callSession}
        socket={socketState}
        onUpdateSession={setCallSession}
        onClose={() => setCallSession(null)}
      />
    </div>
  );
}

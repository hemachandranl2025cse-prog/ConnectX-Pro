import {
  Activity,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Moon,
  Plug,
  Settings,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type { ActiveTab, PrivateUser, ThemeMode } from '../types';
import { Avatar } from './Avatar';

interface SidebarProps {
  user: PrivateUser;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  unreadMessages: number;
  unreadNotifications: number;
  pendingRequests: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'workspace', label: 'Workspace', icon: LayoutDashboard },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'people', label: 'People', icon: Users },
  { id: 'ai-studio', label: 'AI Studio', icon: Sparkles },
  { id: 'integrations', label: 'Integrations', icon: Plug },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  user,
  activeTab,
  onSelectTab,
  unreadMessages,
  unreadNotifications,
  pendingRequests,
  theme,
  onToggleTheme,
  onLogout,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const getBadgeCount = (id: ActiveTab): number => {
    if (id === 'messages') return unreadMessages;
    if (id === 'activity') return unreadNotifications;
    if (id === 'people') return pendingRequests;
    return 0;
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between p-4 bg-[var(--cx-cream-soft)] border-r border-[var(--cx-border)]">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-2 pt-1">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--cx-burgundy)] text-white flex items-center justify-center font-display font-bold text-base shrink-0">
              C
            </div>
            <span className="font-display font-bold text-lg tracking-tight whitespace-nowrap">
              ConnectX
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-lg text-[var(--cx-muted)] hover:text-[var(--cx-text)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav aria-label="Primary navigation" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const badge = getBadgeCount(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[var(--cx-burgundy)] text-white'
                    : 'text-[var(--cx-text)] hover:bg-[var(--cx-sage-tint)]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {badge > 0 && (
                  <span
                    className={`font-mono-tabular text-xs font-semibold px-1.5 py-0.5 rounded-md ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-[var(--cx-burgundy-tint)] text-[var(--cx-burgundy-text)]'
                    }`}
                  >
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 pt-4 border-t border-[var(--cx-border)]">
        <div className="flex items-center gap-3 px-2 py-1.5">
          <Avatar src={user.avatarUrl} name={user.fullName} size="md" online showPresence />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate">{user.fullName}</p>
            <p className="text-xs text-[var(--cx-muted)] font-mono-tabular truncate">
              @{user.username}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="cx-btn-secondary flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="cx-btn-secondary flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap cursor-pointer hover:text-red-600"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">{navContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[82vw] h-full z-10">{navContent}</aside>
        </div>
      )}
    </>
  );
}

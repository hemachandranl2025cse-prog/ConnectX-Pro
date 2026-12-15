export type ActiveTab =
  | 'workspace'
  | 'messages'
  | 'people'
  | 'ai-studio'
  | 'integrations'
  | 'activity'
  | 'settings';

export type ThemeMode = 'light' | 'dark';

export interface PrivateUser {
  id: number;
  fullName: string;
  username: string;
  email: string;
  department: string;
  bio: string;
  avatarUrl: string;
  themePreference: ThemeMode;
  notifyMessages: boolean;
  notifyRequests: boolean;
  notifyCalls: boolean;
  connectionsCount: number;
  createdAt: string;
}

export type ConnectionRelation =
  | 'self'
  | 'none'
  | 'request_sent'
  | 'incoming_request'
  | 'connected';

export interface PublicUser {
  id: number;
  fullName: string;
  username: string;
  department: string;
  bio: string;
  avatarUrl: string;
  connectionsCount: number;
  createdAt: string;
  connectionStatus?: ConnectionRelation;
  requestId?: number | null;
  online?: boolean;
}

export interface ConnectionRequestItem {
  requestId: number;
  status?: string;
  createdAt?: string;
  connectedAt?: string;
  user: PublicUser;
}

export interface ChatMessage {
  id: number;
  chatId: number;
  senderId: number;
  senderName: string;
  senderUsername: string;
  senderAvatar: string;
  content: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface ChatSummary {
  id: number;
  createdAt: string;
  peer: PublicUser;
  lastMessage: {
    id: number;
    senderId: number;
    content: string;
    isRead: boolean;
    createdAt: string;
  } | null;
  unreadCount: number;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  body: string;
  linkTab: ActiveTab | null;
  referenceId: number | null;
  isRead: boolean;
  createdAt: string;
  actor: {
    id: number;
    fullName: string;
    username: string;
    avatarUrl: string;
  } | null;
}

export interface DashboardSummary {
  stats: {
    totalConnections: number;
    pendingIncoming: number;
    pendingOutgoing: number;
    unreadMessages: number;
    unreadNotifications: number;
  };
  recentConversations: Array<{
    chatId: number;
    peer: PublicUser;
    lastMessage: string | null;
    lastMessageAt: string | null;
  }>;
  recentActivity: Array<{
    id: number;
    type: string;
    title: string;
    body: string;
    isRead: boolean;
    createdAt: string;
  }>;
}

export interface IntegrationProviderStatus {
  configured: boolean;
  connected: boolean;
  username: string | null;
  email: string | null;
  connectedAt: string | null;
  callbackUrl: string;
}

export interface IntegrationsStatusResponse {
  github: IntegrationProviderStatus;
  google_drive: IntegrationProviderStatus;
}

export interface AiAnalysisResult {
  headline: string;
  summary: string;
  keyPoints: string[];
  actionItems: Array<{ task: string; owner: string }>;
  decisions: string[];
  workspaceInsights: string[];
}

export type CallPhase =
  | 'idle'
  | 'calling'
  | 'incoming'
  | 'connecting'
  | 'connected'
  | 'ended'
  | 'error';

export interface ActiveCallSession {
  phase: CallPhase;
  callType: 'audio' | 'video';
  peer: {
    id: number;
    fullName: string;
    username: string;
    avatarUrl: string;
  };
  chatId: number;
  isIncoming: boolean;
  offer?: RTCSessionDescriptionInit;
  errorMessage?: string;
}

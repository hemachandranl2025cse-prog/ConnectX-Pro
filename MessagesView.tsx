import { useEffect, useRef, useState, type FormEvent } from 'react';
import EmojiPicker, { Theme as EmojiTheme, type EmojiClickData } from 'emoji-picker-react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Phone,
  Send,
  Smile,
  Sparkles,
  Video,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { apiFetch } from '../lib/api';
import { formatRelativeDate, formatShortTime } from '../lib/format';
import type { ChatMessage, ChatSummary, PrivateUser, ThemeMode } from '../types';
import { Avatar } from './Avatar';

interface MessagesViewProps {
  currentUser: PrivateUser;
  socket: Socket | null;
  chats: ChatSummary[];
  loadingChats: boolean;
  selectedChatId: number | null;
  onSelectChat: (chatId: number | null) => void;
  onChatsRefresh: () => void;
  onStartCall: (peer: ChatSummary['peer'], chatId: number, callType: 'audio' | 'video') => void;
  onOpenAiForChat: (chatId: number) => void;
  onViewProfile: (userId: number) => void;
  theme: ThemeMode;
}

export function MessagesView({
  currentUser,
  socket,
  chats,
  loadingChats,
  selectedChatId,
  onSelectChat,
  onChatsRefresh,
  onStartCall,
  onOpenAiForChat,
  onViewProfile,
  theme,
}: MessagesViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const activeChat = chats.find((c) => c.id === selectedChatId) ?? null;

  useEffect(() => {
    if (!selectedChatId) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    setLoadingMessages(true);
    setError(null);
    setPeerTyping(false);

    apiFetch<{ messages: ChatMessage[]; hasMore: boolean }>(
      `/api/chats/${selectedChatId}/messages?limit=50`,
    )
      .then((res) => {
        if (cancelled) return;
        setMessages(res.messages);
        setHasMore(res.hasMore);
        // Mark unread messages as read
        apiFetch(`/api/chats/${selectedChatId}/read`, { method: 'POST' })
          .then(() => onChatsRefresh())
          .catch(() => {});
        socket?.emit('chat:join', { chatId: selectedChatId });
        socket?.emit('message:read', { chatId: selectedChatId });
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load conversation.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedChatId, socket, onChatsRefresh]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, peerTyping]);

  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (msg: ChatMessage) => {
      if (msg.chatId === selectedChatId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        if (msg.senderId !== currentUser.id) {
          socket.emit('message:read', { chatId: msg.chatId });
          apiFetch(`/api/chats/${msg.chatId}/read`, { method: 'POST' }).catch(() => {});
        }
      }
      onChatsRefresh();
    };

    const handleTyping = (payload: { chatId: number; userId: number; isTyping: boolean }) => {
      if (payload.chatId === selectedChatId && payload.userId !== currentUser.id) {
        setPeerTyping(payload.isTyping);
      }
    };

    const handleRead = (payload: { chatId: number; readerId: number; readAt: string }) => {
      if (payload.chatId === selectedChatId && payload.readerId !== currentUser.id) {
        setMessages((prev) =>
          prev.map((m) =>
            m.senderId === currentUser.id ? { ...m, isRead: true, readAt: payload.readAt } : m,
          ),
        );
      }
    };

    socket.on('message:new', handleNewMessage);
    socket.on('typing:update', handleTyping);
    socket.on('message:read', handleRead);
    return () => {
      socket.off('message:new', handleNewMessage);
      socket.off('typing:update', handleTyping);
      socket.off('message:read', handleRead);
    };
  }, [socket, selectedChatId, currentUser.id, onChatsRefresh]);

  const handleLoadEarlier = async () => {
    if (!selectedChatId || messages.length === 0) return;
    const oldestId = messages[0].id;
    try {
      const res = await apiFetch<{ messages: ChatMessage[]; hasMore: boolean }>(
        `/api/chats/${selectedChatId}/messages?limit=50&beforeId=${oldestId}`,
      );
      setMessages((prev) => [...res.messages, ...prev]);
      setHasMore(res.hasMore);
    } catch {
      // Keep current messages
    }
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!socket || !selectedChatId) return;
    socket.emit('typing:start', { chatId: selectedChatId });
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    typingTimeoutRef.current = window.setTimeout(() => {
      socket.emit('typing:stop', { chatId: selectedChatId });
    }, 1400);
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedChatId) return;
    const content = draft.trim();
    if (!content || sending) return;

    setSending(true);
    setError(null);
    setShowEmoji(false);
    try {
      const res = await apiFetch<{ message: ChatMessage }>(
        `/api/chats/${selectedChatId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ content }),
        },
      );
      setDraft('');
      socket?.emit('typing:stop', { chatId: selectedChatId });
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
      );
      onChatsRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message could not be sent.');
    } finally {
      setSending(false);
    }
  };

  const handleEmojiClick = (emojiData: EmojiClickData) => {
    setDraft((prev) => `${prev}${emojiData.emoji}`);
  };

  return (
    <div className="cx-card rounded-2xl overflow-hidden flex h-[calc(100vh-8.5rem)] lg:h-[calc(100vh-4rem)] min-h-[520px]">
      {/* Conversation List Pane */}
      <div
        className={`w-full md:w-80 lg:w-88 border-r border-[var(--cx-border)] flex flex-col bg-[var(--cx-cream-soft)] ${
          selectedChatId ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="p-4 border-b border-[var(--cx-border)] flex items-center justify-between">
          <div>
            <h1 className="font-display text-lg font-bold tracking-tight">Messages</h1>
            <p className="text-xs text-[var(--cx-muted)] font-mono-tabular">
              {chats.length} private {chats.length === 1 ? 'thread' : 'threads'}
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[var(--cx-border)]">
          {loadingChats ? (
            <div className="p-6 text-sm text-[var(--cx-muted)]">Loading conversations...</div>
          ) : chats.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <p className="font-display font-semibold text-sm">No conversations yet</p>
              <p className="text-xs text-[var(--cx-muted)] leading-relaxed">
                Accept or send a connection request in People to automatically open a private chat.
              </p>
            </div>
          ) : (
            chats.map((chat) => {
              const isSelected = chat.id === selectedChatId;
              return (
                <button
                  key={chat.id}
                  type="button"
                  onClick={() => onSelectChat(chat.id)}
                  className={`w-full p-4 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--cx-white)]'
                      : 'hover:bg-[var(--cx-sage-tint)]'
                  }`}
                >
                  <Avatar
                    src={chat.peer.avatarUrl}
                    name={chat.peer.fullName}
                    size="md"
                    online={Boolean(chat.peer.online)}
                    showPresence
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold truncate">{chat.peer.fullName}</span>
                      <span className="text-[11px] font-mono-tabular text-[var(--cx-muted)] shrink-0">
                        {formatRelativeDate(chat.lastMessage?.createdAt ?? chat.createdAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-xs text-[var(--cx-muted)] truncate">
                        {chat.lastMessage
                          ? `${chat.lastMessage.senderId === currentUser.id ? 'You: ' : ''}${
                              chat.lastMessage.content
                            }`
                          : 'Connected — start the conversation'}
                      </p>
                      {chat.unreadCount > 0 && (
                        <span className="font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-[var(--cx-burgundy)] text-white shrink-0">
                          {chat.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Active Chat Thread */}
      <div className={`flex-1 flex flex-col min-w-0 ${selectedChatId ? 'flex' : 'hidden md:flex'}`}>
        {!activeChat ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
            <h2 className="font-display text-xl font-bold tracking-tight">
              Select a conversation
            </h2>
            <p className="text-sm text-[var(--cx-muted)] max-w-sm">
              Choose a colleague on the left to exchange real-time messages, start a voice or video
              call, or summarize with Gemini AI Studio.
            </p>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <div className="px-4 sm:px-6 py-3.5 border-b border-[var(--cx-border)] flex items-center justify-between gap-3 bg-[var(--cx-white)]">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectChat(null)}
                  aria-label="Back to conversations"
                  className="md:hidden p-1.5 -ml-1 rounded-lg text-[var(--cx-muted)] hover:text-[var(--cx-text)] cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => onViewProfile(activeChat.peer.id)}
                  className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                >
                  <Avatar
                    src={activeChat.peer.avatarUrl}
                    name={activeChat.peer.fullName}
                    size="md"
                    online={Boolean(activeChat.peer.online)}
                    showPresence
                  />
                  <div className="min-w-0">
                    <h2 className="font-display font-bold text-sm sm:text-base truncate">
                      {activeChat.peer.fullName}
                    </h2>
                    <p className="text-xs text-[var(--cx-muted)] truncate">
                      <span className="font-mono-tabular">@{activeChat.peer.username}</span>
                      {' · '}
                      <span>
                        {peerTyping
                          ? 'Typing...'
                          : activeChat.peer.online
                            ? 'Online'
                            : 'Offline'}
                      </span>
                    </p>
                  </div>
                </button>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onStartCall(activeChat.peer, activeChat.id, 'audio')}
                  aria-label={`Start voice call with ${activeChat.peer.fullName}`}
                  title="Voice call"
                  className="cx-btn-secondary p-2.5 rounded-xl cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(activeChat.peer, activeChat.id, 'video')}
                  aria-label={`Start video call with ${activeChat.peer.fullName}`}
                  title="Video call"
                  className="cx-btn-secondary p-2.5 rounded-xl cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAiForChat(activeChat.id)}
                  aria-label="Analyze conversation in AI Studio"
                  title="Analyze in AI Studio"
                  className="cx-btn-secondary hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--cx-burgundy-text)]" />
                  <span>AI Summary</span>
                </button>
              </div>
            </div>

            {/* Messages Timeline */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 bg-[var(--cx-cream)]/40">
              {hasMore && (
                <div className="text-center pb-2">
                  <button
                    type="button"
                    onClick={handleLoadEarlier}
                    className="cx-btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                  >
                    Load earlier messages
                  </button>
                </div>
              )}

              {loadingMessages ? (
                <div className="py-12 text-center text-sm text-[var(--cx-muted)]">
                  Loading message history...
                </div>
              ) : messages.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <p className="font-display font-semibold text-base">
                    Start collaborating with {activeChat.peer.fullName}
                  </p>
                  <p className="text-xs text-[var(--cx-muted)]">
                    Messages are stored securely in ConnectX and delivered in real time.
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.senderId === currentUser.id;
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[78%] sm:max-w-[68%] rounded-2xl px-4 py-2.5 space-y-1 ${
                          isMine
                            ? 'bg-[var(--cx-burgundy)] text-white rounded-br-sm'
                            : 'bg-[var(--cx-white)] text-[var(--cx-text)] border border-[var(--cx-border)] rounded-bl-sm'
                        }`}
                      >
                        <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                          {msg.content}
                        </p>
                        <div
                          className={`flex items-center justify-end gap-1.5 text-[11px] font-mono-tabular ${
                            isMine ? 'text-white/75' : 'text-[var(--cx-muted)]'
                          }`}
                        >
                          <span>{formatShortTime(msg.createdAt)}</span>
                          {isMine && (
                            <span title={msg.isRead ? 'Read' : 'Sent'}>
                              {msg.isRead ? (
                                <CheckCheck className="w-3.5 h-3.5" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}

              {peerTyping && (
                <div className="flex justify-start">
                  <div className="bg-[var(--cx-white)] border border-[var(--cx-border)] rounded-2xl px-4 py-2 text-xs text-[var(--cx-muted)]">
                    {activeChat.peer.fullName} is typing...
                  </div>
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            {error && (
              <div className="px-4 py-2 text-xs text-red-600 dark:text-red-400 bg-red-500/10 border-t border-red-500/20">
                {error}
              </div>
            )}

            {/* Composer */}
            <div className="relative p-3 sm:p-4 border-t border-[var(--cx-border)] bg-[var(--cx-white)]">
              {showEmoji && (
                <div className="absolute bottom-20 left-4 z-30 shadow-xl rounded-2xl overflow-hidden border border-[var(--cx-border)]">
                  <EmojiPicker
                    theme={theme === 'dark' ? EmojiTheme.DARK : EmojiTheme.LIGHT}
                    onEmojiClick={handleEmojiClick}
                    height={360}
                    width={310}
                  />
                </div>
              )}

              <form onSubmit={handleSend} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowEmoji((v) => !v)}
                  aria-label="Toggle emoji picker"
                  className="cx-btn-secondary p-2.5 rounded-xl shrink-0 cursor-pointer"
                >
                  <Smile className="w-4 h-4" />
                </button>

                <label htmlFor="chat-message-input" className="sr-only">
                  Write a message
                </label>
                <input
                  id="chat-message-input"
                  type="text"
                  value={draft}
                  onChange={(e) => handleDraftChange(e.target.value)}
                  placeholder={`Message @${activeChat.peer.username}...`}
                  className="cx-input flex-1 rounded-xl px-4 py-2.5 text-sm"
                />

                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  aria-label="Send message"
                  className="cx-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

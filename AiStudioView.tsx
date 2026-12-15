import { useEffect, useState } from 'react';
import { CheckSquare, FileText, Lightbulb, ListChecks, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AiAnalysisResult, ChatSummary } from '../types';
import { Avatar } from './Avatar';

type AnalysisMode = 'summary' | 'key_points' | 'action_items' | 'decisions' | 'insights';

interface AiStudioViewProps {
  chats: ChatSummary[];
  initialChatId: number | null;
  onGoToMessages: () => void;
}

const MODES: Array<{ id: AnalysisMode; label: string; description: string }> = [
  {
    id: 'summary',
    label: 'Conversation Summary',
    description: 'Concise overview of what was discussed and agreed.',
  },
  {
    id: 'key_points',
    label: 'Important Points',
    description: 'Key facts, updates, and questions from the thread.',
  },
  {
    id: 'action_items',
    label: 'Action Items',
    description: 'Explicit follow-up tasks and owners mentioned.',
  },
  {
    id: 'decisions',
    label: 'Decision Summary',
    description: 'Resolved decisions and open questions.',
  },
  {
    id: 'insights',
    label: 'Workspace Insights',
    description: 'Collaboration patterns and next-step recommendations.',
  },
];

export function AiStudioView({ chats, initialChatId, onGoToMessages }: AiStudioViewProps) {
  const [selectedChatId, setSelectedChatId] = useState<number | null>(
    initialChatId ?? chats[0]?.id ?? null,
  );
  const [mode, setMode] = useState<AnalysisMode>('summary');
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    mode: AnalysisMode;
    messageCount: number;
    analysis: AiAnalysisResult;
  } | null>(null);

  useEffect(() => {
    if (initialChatId) {
      setSelectedChatId(initialChatId);
    } else if (!selectedChatId && chats[0]) {
      setSelectedChatId(chats[0].id);
    }
  }, [initialChatId, chats, selectedChatId]);

  useEffect(() => {
    apiFetch<{ configured: boolean }>('/api/ai/status')
      .then((res) => setGeminiConfigured(res.configured))
      .catch(() => setGeminiConfigured(false));
  }, []);

  const handleAnalyze = async () => {
    if (!selectedChatId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        mode: AnalysisMode;
        messageCount: number;
        analysis: AiAnalysisResult;
      }>('/api/ai/analyze', {
        method: 'POST',
        body: JSON.stringify({ chatId: selectedChatId, mode }),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze conversation.');
    } finally {
      setLoading(false);
    }
  };

  const selectedChat = chats.find((c) => c.id === selectedChatId) ?? null;

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">AI Studio</h1>
        <p className="text-sm text-[var(--cx-muted)]">
          Generate grounded summaries, action items, and decision logs directly from your real
          ConnectX conversations.
        </p>
      </header>

      {geminiConfigured === false && (
        <div
          role="status"
          className="cx-card rounded-2xl p-4 text-sm text-[var(--cx-text)] bg-[var(--cx-sage-tint)] border-[var(--cx-sage)]"
        >
          Server Gemini configuration (<span className="font-mono-tabular">GEMINI_API_KEY</span>) is
          currently not set. Add the key to your server environment to run live analyses.
        </div>
      )}

      {chats.length === 0 ? (
        <div className="cx-card rounded-2xl p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[var(--cx-burgundy-tint)] text-[var(--cx-burgundy-text)] flex items-center justify-center mx-auto">
            <Sparkles className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold">No conversations available</h2>
            <p className="text-sm text-[var(--cx-muted)] max-w-md mx-auto">
              AI Studio analyzes real messages from your private chats. Connect with a colleague and
              send messages first.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToMessages}
            className="cx-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold cursor-pointer"
          >
            Go to Messages
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Controls Panel */}
          <div className="lg:col-span-5 cx-card rounded-2xl p-6 space-y-6 h-fit">
            <div className="space-y-2">
              <label htmlFor="ai-chat-select" className="block text-xs font-medium text-[var(--cx-muted)]">
                Select Conversation
              </label>
              <select
                id="ai-chat-select"
                value={selectedChatId ?? ''}
                onChange={(e) => {
                  setSelectedChatId(Number(e.target.value));
                  setResult(null);
                  setError(null);
                }}
                className="cx-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              >
                {chats.map((chat) => (
                  <option key={chat.id} value={chat.id}>
                    {chat.peer.fullName} (@{chat.peer.username})
                  </option>
                ))}
              </select>

              {selectedChat && (
                <div className="flex items-center gap-3 pt-2">
                  <Avatar
                    src={selectedChat.peer.avatarUrl}
                    name={selectedChat.peer.fullName}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">
                      {selectedChat.peer.department}
                    </p>
                    <p className="text-xs text-[var(--cx-muted)] truncate">
                      {selectedChat.lastMessage
                        ? `Latest: ${selectedChat.lastMessage.content}`
                        : 'No messages exchanged yet'}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-[var(--cx-muted)]">
                Analysis Focus
              </span>
              <div className="space-y-2">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                      mode === m.id
                        ? 'border-[var(--cx-burgundy)] bg-[var(--cx-burgundy-tint)]'
                        : 'border-[var(--cx-border)] hover:bg-[var(--cx-cream-soft)]'
                    }`}
                  >
                    <p className="text-sm font-semibold">{m.label}</p>
                    <p className="text-xs text-[var(--cx-muted)]">{m.description}</p>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={loading || !selectedChatId}
              onClick={handleAnalyze}
              className="cx-btn-primary w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{loading ? 'Analyzing Conversation...' : 'Run AI Analysis'}</span>
            </button>
          </div>

          {/* Results Panel */}
          <div className="lg:col-span-7 cx-card rounded-2xl p-6 space-y-6">
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            {loading ? (
              <div className="py-16 text-center space-y-3">
                <div className="w-10 h-10 rounded-full border-2 border-[var(--cx-burgundy)] border-t-transparent animate-spin mx-auto" />
                <p className="text-sm font-medium">Reading conversation transcript...</p>
                <p className="text-xs text-[var(--cx-muted)]">
                  Synthesizing grounded takeaways without inventing details.
                </p>
              </div>
            ) : !result ? (
              <div className="py-16 text-center space-y-2">
                <FileText className="w-8 h-8 text-[var(--cx-sage)] mx-auto" />
                <h2 className="font-display text-lg font-bold">Ready to analyze</h2>
                <p className="text-sm text-[var(--cx-muted)] max-w-md mx-auto">
                  Choose a conversation and analysis focus on the left, then run AI analysis to
                  extract real summaries, action items, and decisions.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="space-y-1 pb-4 border-b border-[var(--cx-border)]">
                  <p className="text-xs font-mono-tabular text-[var(--cx-sage-deep)]">
                    Analyzed {result.messageCount} real messages
                  </p>
                  <h2 className="font-display text-xl font-bold tracking-tight">
                    {result.analysis.headline}
                  </h2>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--cx-muted)]">
                    Summary
                  </h3>
                  <p className="text-sm leading-relaxed">{result.analysis.summary}</p>
                </div>

                <div className="space-y-2 pt-2 border-t border-[var(--cx-border)]">
                  <h3 className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--cx-muted)]">
                    <ListChecks className="w-3.5 h-3.5 text-[var(--cx-sage)]" />
                    Important Points
                  </h3>
                  {result.analysis.keyPoints.length === 0 ? (
                    <p className="text-xs text-[var(--cx-muted)]">None noted in this thread.</p>
                  ) : (
                    <ul className="space-y-1.5 text-sm list-disc pl-5">
                      {result.analysis.keyPoints.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-[var(--cx-border)]">
                  <h3 className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--cx-muted)]">
                    <CheckSquare className="w-3.5 h-3.5 text-[var(--cx-burgundy-text)]" />
                    Action Items
                  </h3>
                  {result.analysis.actionItems.length === 0 ? (
                    <p className="text-xs text-[var(--cx-muted)]">
                      No explicit action items were mentioned.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {result.analysis.actionItems.map((item, i) => (
                        <li
                          key={i}
                          className="flex items-start justify-between gap-3 text-sm py-1.5"
                        >
                          <span>{item.task}</span>
                          <span className="font-mono-tabular text-xs text-[var(--cx-muted)] shrink-0">
                            {item.owner}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-[var(--cx-border)]">
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--cx-muted)]">
                      Decisions
                    </h3>
                    {result.analysis.decisions.length === 0 ? (
                      <p className="text-xs text-[var(--cx-muted)]">
                        No formal decisions recorded.
                      </p>
                    ) : (
                      <ul className="space-y-1.5 text-sm list-disc pl-5">
                        {result.analysis.decisions.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--cx-muted)]">
                      <Lightbulb className="w-3.5 h-3.5 text-[var(--cx-sage)]" />
                      Workspace Insights
                    </h3>
                    {result.analysis.workspaceInsights.length === 0 ? (
                      <p className="text-xs text-[var(--cx-muted)]">No additional insights.</p>
                    ) : (
                      <ul className="space-y-1.5 text-sm list-disc pl-5">
                        {result.analysis.workspaceInsights.map((ins, i) => (
                          <li key={i}>{ins}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

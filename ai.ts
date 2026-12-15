import { Router } from 'express';
import { GoogleGenAI } from '@google/genai';
import { getDb } from '../db.ts';
import { buildConversationTranscript, type AiAnalysisMode } from '../logic.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';

const router = Router();
router.use(requireAuth);

const VALID_MODES = new Set<AiAnalysisMode>([
  'summary',
  'key_points',
  'action_items',
  'decisions',
  'insights',
]);

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env['GEMINI_API_KEY']?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

router.get('/status', (_req, res) => {
  const configured = Boolean(
    process.env['GEMINI_API_KEY']?.trim() &&
      process.env['GEMINI_API_KEY']?.trim() !== 'MY_GEMINI_API_KEY',
  );
  res.json({ configured });
});

router.post('/analyze', async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const chatId = Number(req.body?.chatId);
    const mode = String(req.body?.mode ?? 'summary') as AiAnalysisMode;

    if (!Number.isInteger(chatId) || chatId <= 0) {
      res.status(400).json({ error: 'Please select a valid conversation to analyze.' });
      return;
    }
    if (!VALID_MODES.has(mode)) {
      res.status(400).json({ error: 'Unsupported AI analysis mode.' });
      return;
    }

    const db = await getDb();
    const member = await db.query<{ id: number }>(
      'SELECT id FROM chat_members WHERE chat_id = ? AND user_id = ? LIMIT 1',
      [chatId, userId],
    );
    if (!member[0]) {
      res.status(403).json({ error: 'You do not have access to this conversation.' });
      return;
    }

    const messageRows = await db.query<{
      content: string;
      created_at: string;
      sender_name: string;
      sender_username: string;
    }>(
      `SELECT m.content, m.created_at, u.full_name AS sender_name, u.username AS sender_username
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.chat_id = ?
       ORDER BY m.id DESC
       LIMIT 80`,
      [chatId],
    );

    if (messageRows.length === 0) {
      res.status(422).json({
        error:
          'This conversation has no messages yet. Exchange at least one message before running AI Studio analysis.',
      });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini AI Studio is not configured yet because GEMINI_API_KEY is missing on the server.',
      });
      return;
    }

    const chronological = messageRows.reverse().map((m) => ({
      senderName: m.sender_name,
      senderUsername: m.sender_username,
      content: m.content,
      createdAt: m.created_at,
    }));

    const transcript = buildConversationTranscript(chronological);

    const modeInstructions: Record<AiAnalysisMode, string> = {
      summary:
        'Provide a concise, grounded executive summary of the conversation, plus key highlights and suggested next steps.',
      key_points:
        'Extract the most important factual points, questions raised, and shared updates directly stated in the messages.',
      action_items:
        'Extract concrete action items, owners (if explicitly named or @username), and deadlines only if mentioned in the transcript.',
      decisions:
        'Identify explicit decisions agreed upon in the transcript, plus any open questions that still need a decision.',
      insights:
        'Provide helpful workspace collaboration insights grounded strictly in the conversation topics, blockers, and follow-up opportunities.',
    };

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      system_instruction:
        'You are ConnectX AI Studio, a precise workplace collaboration analyst. Rely strictly and exclusively on the provided conversation transcript. Never invent facts, owners, deadlines, or decisions that do not appear in the messages. If a category has nothing explicitly stated in the transcript, return an empty array or clearly state that none were mentioned.',
      input: `Analysis focus: ${mode}\nGoal: ${modeInstructions[mode]}\n\nConversation Transcript (${chronological.length} messages):\n${transcript}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            headline: {
              type: 'string',
              description: 'A short, plain-English title summarizing the conversation focus.',
            },
            summary: {
              type: 'string',
              description: 'Grounded paragraph answering the requested analysis focus.',
            },
            keyPoints: {
              type: 'array',
              items: { type: 'string' },
              description: 'Important factual points directly supported by the transcript.',
            },
            actionItems: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  task: { type: 'string' },
                  owner: { type: 'string' },
                },
                required: ['task', 'owner'],
              },
              description: 'Concrete follow-up tasks explicitly mentioned in the messages.',
            },
            decisions: {
              type: 'array',
              items: { type: 'string' },
              description: 'Decisions explicitly reached in the conversation.',
            },
            workspaceInsights: {
              type: 'array',
              items: { type: 'string' },
              description: 'Practical collaboration insights grounded in the transcript.',
            },
          },
          required: [
            'headline',
            'summary',
            'keyPoints',
            'actionItems',
            'decisions',
            'workspaceInsights',
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Gemini returned an empty response.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json({
      mode,
      messageCount: chronological.length,
      analysis: parsed,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI analysis failed';
    console.error('[AI Studio] Error:', err);
    res.status(500).json({
      error: `AI analysis could not be completed: ${message}`,
    });
  }
});

export default router;

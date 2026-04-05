import Anthropic from '@anthropic-ai/sdk';
import { LcmConfig } from './config.js';
import { estimateTokens } from './tokens.js';
import { readEnvFile } from '../env.js';

let _client: Anthropic | null = null;

function getClient(): Anthropic {
  if (_client) return _client;
  // Read API key from env or .env file (host process keeps secrets out of process.env)
  const apiKey =
    process.env.ANTHROPIC_API_KEY ||
    readEnvFile(['ANTHROPIC_API_KEY']).ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error(
      'ANTHROPIC_API_KEY not found in environment or .env file. LCM summarization requires it.',
    );
  }
  _client = new Anthropic({ apiKey });
  return _client;
}

function buildDetailPrompt(source: string, targetTokens: number): string {
  return `Summarize this conversation segment for long-term memory retention.

Preserve: decisions and rationale, action items, key facts/names/dates/numbers, emotional tone, user instructions to assistant, who said what.

Do NOT preserve: greetings, filler, repeated information, acknowledgements.

Target length: ~${targetTokens} tokens (be concise).

<conversation>
${source}
</conversation>

Write a dense, structured summary:`;
}

function buildBulletPrompt(source: string, targetTokens: number): string {
  return `Aggressively compress this conversation into bullet points. Maximum ${targetTokens} tokens.

Keep only: decisions, facts, action items, commitments. Drop everything else.

<conversation>
${source}
</conversation>

Bullet points:`;
}

async function callSummaryLLM(
  sourceText: string,
  opts: {
    mode: 'preserve_details' | 'bullet_points';
    targetTokens: number;
    model: string;
  },
): Promise<string> {
  const prompt =
    opts.mode === 'preserve_details'
      ? buildDetailPrompt(sourceText, opts.targetTokens)
      : buildBulletPrompt(sourceText, opts.targetTokens);

  const client = getClient();
  const response = await client.messages.create({
    model: opts.model,
    max_tokens: opts.targetTokens + 200,
    messages: [{ role: 'user', content: prompt }],
  });

  return response.content[0].type === 'text' ? response.content[0].text : '';
}

export async function summarizeWithEscalation(
  items: Array<{ content: string }>,
  config: LcmConfig,
  meta: { kind: 'leaf' | 'condensed' },
): Promise<{ text: string; level: number }> {
  const sourceText = items.map((i) => i.content).join('\n\n');
  const sourceTokens = estimateTokens(sourceText);
  const targetTokens =
    meta.kind === 'leaf'
      ? config.leafTargetTokens
      : config.condensedTargetTokens;

  // Level 1: Normal — preserve details
  try {
    const level1 = await callSummaryLLM(sourceText, {
      mode: 'preserve_details',
      targetTokens,
      model: config.summaryModel,
    });

    if (estimateTokens(level1) < sourceTokens) {
      return { text: level1, level: 1 };
    }
  } catch {
    // Fall through to level 2
  }

  // Level 2: Aggressive — bullet points, half target
  const targetL2 = Math.floor(targetTokens / 2);
  try {
    const level2 = await callSummaryLLM(sourceText, {
      mode: 'bullet_points',
      targetTokens: targetL2,
      model: config.summaryModel,
    });

    if (estimateTokens(level2) < sourceTokens) {
      return { text: level2, level: 2 };
    }
  } catch {
    // Fall through to level 3
  }

  // Level 3: Deterministic truncation — no LLM
  const truncated = sourceText.slice(0, config.hardTruncateTokens * 4);
  return { text: `[TRUNCATED] ${truncated}`, level: 3 };
}

export async function expandQueryWithLLM(
  sourceText: string,
  question: string,
  config: LcmConfig,
): Promise<string> {
  const client = getClient();
  const response = await client.messages.create({
    model: config.summaryModel,
    max_tokens: 2000,
    messages: [
      {
        role: 'user',
        content: `Given this conversation history, answer the question precisely.

<conversation>
${sourceText}
</conversation>

Question: ${question}

Answer concisely based only on the conversation above:`,
      },
    ],
  });

  return response.content[0].type === 'text'
    ? response.content[0].text
    : 'No answer generated.';
}

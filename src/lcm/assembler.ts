import { LcmConfig } from './config.js';
import type { LcmStore, LcmMessage, LcmSummary } from './store.js';
import { estimateTokens } from './tokens.js';

export interface AssembledContext {
  historyContext: string; // inject into system prompt
  freshMessages: LcmMessage[]; // recent messages not yet compacted
  totalTokens: number;
  needsCompaction: boolean;
}

function formatSummaryBlock(summary: LcmSummary): string {
  return `<summary id="${summary.id}" depth="${summary.depth}" time="${summary.time_start ?? ''} to ${summary.time_end ?? ''}">
${summary.summary_text}
</summary>`;
}

export function assembleContext(
  groupId: string,
  config: LcmConfig,
  store: LcmStore,
): AssembledContext {
  // 1. Get context items (summaries placed by compaction)
  const items = store.getContextItems(groupId);

  // 2. Build summary section (all context items are summaries)
  const summaryBlocks: string[] = [];
  for (const item of items) {
    const summary = store.getSummary(item.item_id);
    if (summary) {
      summaryBlocks.push(formatSummaryBlock(summary));
    }
  }

  // 3. Get fresh tail (last N messages not yet compacted)
  const lastCompactedId = store.getLastCompactedMessageId(groupId);
  const freshMessages = store.getMessages(groupId, {
    afterId: lastCompactedId > 0 ? lastCompactedId : undefined,
    limit: config.freshTailCount,
  });

  // 4. Assemble history context (goes into system prompt)
  const parts: string[] = [];
  if (summaryBlocks.length > 0) {
    parts.push('<conversation_history_summaries>');
    parts.push(summaryBlocks.join('\n\n'));
    parts.push('</conversation_history_summaries>');
  }

  const historyContext = parts.join('\n');

  // 5. Calculate total tokens
  const totalTokens =
    (historyContext ? estimateTokens(historyContext) : 0) +
    freshMessages.reduce((sum, m) => sum + m.token_count, 0);

  return {
    historyContext,
    freshMessages,
    totalTokens,
    needsCompaction:
      totalTokens > config.maxContextTokens * config.contextThreshold,
  };
}

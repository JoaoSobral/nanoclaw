import { LcmConfig } from './config.js';
import type { LcmStore, LcmMessage } from './store.js';
import { estimateTokens } from './tokens.js';
import { summarizeWithEscalation } from './summarize.js';
import { logger } from '../logger.js';

function chunkByTokens(
  messages: LcmMessage[],
  maxTokens: number,
): LcmMessage[][] {
  const chunks: LcmMessage[][] = [];
  let current: LcmMessage[] = [];
  let currentTokens = 0;

  for (const msg of messages) {
    const msgTokens = estimateTokens(msg.content);
    if (current.length > 0 && currentTokens + msgTokens > maxTokens) {
      chunks.push(current);
      current = [];
      currentTokens = 0;
    }
    current.push(msg);
    currentTokens += msgTokens;
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}

async function condenseIfNeeded(
  groupId: string,
  config: LcmConfig,
  store: LcmStore,
): Promise<void> {
  // IMPORTANT: Only condense summaries at the SAME depth.
  // This prevents the DAG from degenerating into a linked list.
  const depths = store.getActiveDepths(groupId);

  for (const depth of depths) {
    const summaries = store.getSummariesAtDepthInContext(groupId, depth);
    if (summaries.length < config.condensedMinFanout) continue;

    const condensed = await summarizeWithEscalation(
      summaries.map((s) => ({ content: s.summary_text })),
      config,
      { kind: 'condensed' },
    );

    const condensedId = store.createSummary(
      groupId,
      'condensed',
      depth + 1,
      condensed.text,
      null,
      summaries.map((s) => s.id),
      summaries[0].time_start ?? null,
      summaries[summaries.length - 1].time_end ?? null,
    );

    store.replaceSummaryItemsWithCondensed(
      groupId,
      summaries.map((s) => s.id),
      condensedId,
    );

    logger.debug(
      { groupId, depth, condensedId, level: condensed.level },
      'LCM condensed summaries',
    );
  }
}

export async function runCompaction(
  groupId: string,
  config: LcmConfig,
  store: LcmStore,
): Promise<void> {
  // Phase A: Leaf compaction
  // freshTailStartId is the ID of the message at the start of the fresh tail
  // (i.e., the oldest message that should NOT be compacted)
  const freshTailStartId = store.getLastNMessageId(
    groupId,
    config.freshTailCount,
  );
  const compactableMessages = store.getCompactableMessages(
    groupId,
    freshTailStartId,
  );

  if (compactableMessages.length === 0) {
    logger.debug({ groupId }, 'LCM: nothing to compact');
    return;
  }

  logger.debug(
    { groupId, count: compactableMessages.length },
    'LCM: starting leaf compaction',
  );

  const chunks = chunkByTokens(compactableMessages, config.leafChunkTokens);

  for (const chunk of chunks) {
    const summary = await summarizeWithEscalation(
      chunk.map((m) => ({
        content: `[${m.created_at}] ${m.sender_name ?? m.role}: ${m.content}`,
      })),
      config,
      { kind: 'leaf' },
    );

    const summaryId = store.createSummary(
      groupId,
      'leaf',
      0,
      summary.text,
      chunk.map((m) => m.id),
      null,
      chunk[0].created_at,
      chunk[chunk.length - 1].created_at,
    );

    // Add the new summary to context (chronologically ordered)
    store.addSummaryToContext(groupId, summaryId);

    logger.debug(
      { groupId, summaryId, chunkSize: chunk.length, level: summary.level },
      'LCM leaf summary created',
    );
  }

  // Phase B: Condensation
  await condenseIfNeeded(groupId, config, store);

  logger.debug({ groupId }, 'LCM compaction complete');
}

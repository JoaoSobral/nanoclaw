import { LcmConfig } from './config.js';
import type { LcmStore, LcmMessage } from './store.js';
import { expandQueryWithLLM } from './summarize.js';

export interface LcmToolRequest {
  requestId: string;
  tool: 'lcm_grep' | 'lcm_describe' | 'lcm_expand_query';
  groupId: string;
  args: Record<string, unknown>;
}

export interface LcmToolResponse {
  requestId: string;
  result?: string;
  error?: string;
}

function formatGrepResults(matches: LcmMessage[], store: LcmStore): string {
  if (matches.length === 0) return 'No matches found in conversation history.';

  const lines: string[] = [`Found ${matches.length} match(es):\n`];
  for (const msg of matches) {
    const sender = msg.sender_name ?? msg.role;
    const preview =
      msg.content.length > 200
        ? msg.content.slice(0, 200) + '...'
        : msg.content;
    lines.push(`[${msg.created_at}] ${sender}: ${preview}`);

    // Note which summary covers this message
    const items = store.getContextItems(msg.group_id);
    for (const item of items) {
      const summary = store.getSummary(item.item_id);
      if (!summary?.source_message_ids) continue;
      const ids: number[] = JSON.parse(summary.source_message_ids);
      if (ids.includes(msg.id)) {
        lines.push(
          `  → covered by summary #${summary.id} (depth ${summary.depth})`,
        );
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}

export async function handleLcmToolRequest(
  request: LcmToolRequest,
  store: LcmStore,
  config: LcmConfig,
): Promise<LcmToolResponse> {
  const { requestId, tool, groupId, args } = request;

  try {
    switch (tool) {
      case 'lcm_grep': {
        const query = args.query as string;
        if (!query) {
          return { requestId, error: 'Missing query argument' };
        }
        const matches = store.searchMessages(groupId, query, 20);
        const result = formatGrepResults(matches, store);
        return { requestId, result };
      }

      case 'lcm_describe': {
        const summaryId = args.summary_id as number;
        if (summaryId == null) {
          return { requestId, error: 'Missing summary_id argument' };
        }
        const summary = store.getSummary(summaryId);
        if (!summary) {
          return { requestId, result: 'Summary not found.' };
        }
        return {
          requestId,
          result: JSON.stringify(
            {
              id: summary.id,
              kind: summary.kind,
              depth: summary.depth,
              tokens: summary.token_count,
              time_range: `${summary.time_start} to ${summary.time_end}`,
              text: summary.summary_text,
            },
            null,
            2,
          ),
        };
      }

      case 'lcm_expand_query': {
        const summaryId = args.summary_id as number;
        const question = args.question as string;
        if (summaryId == null || !question) {
          return {
            requestId,
            error: 'Missing summary_id or question argument',
          };
        }
        const summary = store.getSummary(summaryId);
        if (!summary) {
          return { requestId, result: 'Summary not found.' };
        }
        const sourceMessages = store.getSourceMessagesRecursive(summaryId);
        const sourceText = sourceMessages
          .map(
            (m) => `[${m.created_at}] ${m.sender_name ?? m.role}: ${m.content}`,
          )
          .join('\n');

        const answer = await expandQueryWithLLM(sourceText, question, config);
        return { requestId, result: answer };
      }

      default:
        return { requestId, error: `Unknown LCM tool: ${tool}` };
    }
  } catch (err) {
    return {
      requestId,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

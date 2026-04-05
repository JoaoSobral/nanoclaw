import type Database from 'better-sqlite3';
import { estimateTokens } from './tokens.js';

export interface LcmMessage {
  id: number;
  group_id: string;
  channel: string;
  sender_name: string | null;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  token_count: number;
  created_at: string;
}

export interface LcmSummary {
  id: number;
  group_id: string;
  kind: 'leaf' | 'condensed';
  depth: number;
  summary_text: string;
  token_count: number;
  source_message_ids: string | null;
  source_summary_ids: string | null;
  time_start: string | null;
  time_end: string | null;
  created_at: string;
}

export interface LcmContextItem {
  id: number;
  group_id: string;
  item_type: 'summary';
  item_id: number;
  position: number;
}

export function createStore(db: Database.Database) {
  function persistMessage(
    groupId: string,
    channel: string,
    senderName: string | null,
    role: LcmMessage['role'],
    content: string,
  ): number {
    const tokenCount = estimateTokens(content);
    const result = db
      .prepare(
        `INSERT INTO lcm_messages (group_id, channel, sender_name, role, content, token_count)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(groupId, channel, senderName, role, content, tokenCount);
    return result.lastInsertRowid as number;
  }

  function getMessages(
    groupId: string,
    opts: { afterId?: number; limit?: number } = {},
  ): LcmMessage[] {
    const limit = opts.limit ?? 200;
    if (opts.afterId != null && opts.afterId > 0) {
      return db
        .prepare(
          `SELECT * FROM lcm_messages WHERE group_id = ? AND id > ?
           ORDER BY id LIMIT ?`,
        )
        .all(groupId, opts.afterId, limit) as LcmMessage[];
    }
    return db
      .prepare(
        `SELECT * FROM lcm_messages WHERE group_id = ? ORDER BY id LIMIT ?`,
      )
      .all(groupId, limit) as LcmMessage[];
  }

  function getMessagesByIds(ids: number[]): LcmMessage[] {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(',');
    return db
      .prepare(
        `SELECT * FROM lcm_messages WHERE id IN (${placeholders}) ORDER BY id`,
      )
      .all(...ids) as LcmMessage[];
  }

  function searchMessages(
    groupId: string,
    pattern: string,
    limit = 20,
  ): LcmMessage[] {
    try {
      return db
        .prepare(
          `SELECT m.* FROM lcm_messages m
           JOIN lcm_messages_fts fts ON fts.rowid = m.id
           WHERE m.group_id = ? AND lcm_messages_fts MATCH ?
           ORDER BY m.id DESC LIMIT ?`,
        )
        .all(groupId, pattern, limit) as LcmMessage[];
    } catch {
      // FTS may not be available in all SQLite builds; fall back to LIKE
      return db
        .prepare(
          `SELECT * FROM lcm_messages WHERE group_id = ? AND content LIKE ?
           ORDER BY id DESC LIMIT ?`,
        )
        .all(groupId, `%${pattern}%`, limit) as LcmMessage[];
    }
  }

  function createSummary(
    groupId: string,
    kind: 'leaf' | 'condensed',
    depth: number,
    summaryText: string,
    sourceMessageIds: number[] | null,
    sourceSummaryIds: number[] | null,
    timeStart: string | null,
    timeEnd: string | null,
  ): number {
    const tokenCount = estimateTokens(summaryText);
    const result = db
      .prepare(
        `INSERT INTO lcm_summaries
           (group_id, kind, depth, summary_text, token_count,
            source_message_ids, source_summary_ids, time_start, time_end)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        groupId,
        kind,
        depth,
        summaryText,
        tokenCount,
        sourceMessageIds ? JSON.stringify(sourceMessageIds) : null,
        sourceSummaryIds ? JSON.stringify(sourceSummaryIds) : null,
        timeStart,
        timeEnd,
      );
    return result.lastInsertRowid as number;
  }

  function getSummary(id: number): LcmSummary | null {
    return (
      (db.prepare('SELECT * FROM lcm_summaries WHERE id = ?').get(id) as
        | LcmSummary
        | undefined) ?? null
    );
  }

  function getSummariesByDepth(groupId: string, depth: number): LcmSummary[] {
    return db
      .prepare(
        'SELECT * FROM lcm_summaries WHERE group_id = ? AND depth = ? ORDER BY id',
      )
      .all(groupId, depth) as LcmSummary[];
  }

  function getSourceMessagesRecursive(summaryId: number): LcmMessage[] {
    const summary = getSummary(summaryId);
    if (!summary) return [];

    if (summary.source_message_ids) {
      const ids: number[] = JSON.parse(summary.source_message_ids);
      return getMessagesByIds(ids);
    }

    if (summary.source_summary_ids) {
      const ids: number[] = JSON.parse(summary.source_summary_ids);
      const messages: LcmMessage[] = [];
      for (const id of ids) {
        messages.push(...getSourceMessagesRecursive(id));
      }
      // Deduplicate by id, preserve order
      const seen = new Set<number>();
      return messages.filter((m) => {
        if (seen.has(m.id)) return false;
        seen.add(m.id);
        return true;
      });
    }

    return [];
  }

  function getContextItems(groupId: string): LcmContextItem[] {
    return db
      .prepare(
        'SELECT * FROM lcm_context_items WHERE group_id = ? ORDER BY position',
      )
      .all(groupId) as LcmContextItem[];
  }

  function addSummaryToContext(groupId: string, summaryId: number): void {
    const existing = getContextItems(groupId);
    const maxPos =
      existing.length > 0 ? existing[existing.length - 1].position : -1;
    db.prepare(
      `INSERT INTO lcm_context_items (group_id, item_type, item_id, position)
       VALUES (?, 'summary', ?, ?)`,
    ).run(groupId, summaryId, maxPos + 1);
  }

  function replaceSummaryItemsWithCondensed(
    groupId: string,
    oldSummaryIds: number[],
    newSummaryId: number,
  ): void {
    const oldSet = new Set(oldSummaryIds);
    const items = getContextItems(groupId);

    db.transaction(() => {
      db.prepare('DELETE FROM lcm_context_items WHERE group_id = ?').run(
        groupId,
      );
      const stmt = db.prepare(
        `INSERT INTO lcm_context_items (group_id, item_type, item_id, position)
         VALUES (?, 'summary', ?, ?)`,
      );
      let pos = 0;
      let inserted = false;
      for (const item of items) {
        if (oldSet.has(item.item_id)) {
          if (!inserted) {
            stmt.run(groupId, newSummaryId, pos++);
            inserted = true;
          }
        } else {
          stmt.run(groupId, item.item_id, pos++);
        }
      }
    })();
  }

  // Returns the highest message ID covered by any leaf summary in context.
  // Returns 0 if nothing has been compacted yet.
  function getLastCompactedMessageId(groupId: string): number {
    const items = getContextItems(groupId);
    let maxMsgId = 0;
    for (const item of items) {
      const summary = getSummary(item.item_id);
      if (summary?.source_message_ids) {
        const ids: number[] = JSON.parse(summary.source_message_ids);
        for (const id of ids) {
          if (id > maxMsgId) maxMsgId = id;
        }
      } else if (summary?.source_summary_ids) {
        // Condensed summary: recurse to find leaf message IDs
        const msgs = getSourceMessagesRecursive(item.item_id);
        for (const m of msgs) {
          if (m.id > maxMsgId) maxMsgId = m.id;
        }
      }
    }
    return maxMsgId;
  }

  // Returns the ID at position (totalCount - n) from the beginning, i.e., the
  // message at index totalCount-n (0-based). This is the start of the fresh tail.
  // Returns 0 if there are fewer than n messages.
  function getLastNMessageId(groupId: string, n: number): number {
    const row = db
      .prepare(
        `SELECT id FROM lcm_messages WHERE group_id = ?
         ORDER BY id DESC LIMIT 1 OFFSET ?`,
      )
      .get(groupId, n - 1) as { id: number } | undefined;
    return row?.id ?? 0;
  }

  // Get messages between lastCompacted and freshTailStart (i.e., ready to be compacted)
  function getCompactableMessages(
    groupId: string,
    freshTailStartId: number,
  ): LcmMessage[] {
    const lastCompactedId = getLastCompactedMessageId(groupId);
    if (freshTailStartId === 0 || freshTailStartId <= lastCompactedId)
      return [];
    return db
      .prepare(
        `SELECT * FROM lcm_messages
         WHERE group_id = ? AND id > ? AND id < ?
         ORDER BY id`,
      )
      .all(groupId, lastCompactedId, freshTailStartId) as LcmMessage[];
  }

  // Get active depths from summaries in context
  function getActiveDepths(groupId: string): number[] {
    const items = getContextItems(groupId);
    const depths = new Set<number>();
    for (const item of items) {
      const summary = getSummary(item.item_id);
      if (summary) depths.add(summary.depth);
    }
    return [...depths].sort((a, b) => a - b);
  }

  // Get summaries at a specific depth that are in current context
  function getSummariesAtDepthInContext(
    groupId: string,
    depth: number,
  ): LcmSummary[] {
    const items = getContextItems(groupId);
    const summaries: LcmSummary[] = [];
    for (const item of items) {
      const summary = getSummary(item.item_id);
      if (summary && summary.depth === depth) {
        summaries.push(summary);
      }
    }
    return summaries;
  }

  return {
    persistMessage,
    getMessages,
    getMessagesByIds,
    searchMessages,
    createSummary,
    getSummary,
    getSummariesByDepth,
    getSourceMessagesRecursive,
    getContextItems,
    addSummaryToContext,
    replaceSummaryItemsWithCondensed,
    getLastCompactedMessageId,
    getLastNMessageId,
    getCompactableMessages,
    getActiveDepths,
    getSummariesAtDepthInContext,
  };
}

export type LcmStore = ReturnType<typeof createStore>;

import type Database from 'better-sqlite3';

export function runLcmMigrations(db: Database.Database): void {
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS lcm_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id TEXT NOT NULL,
      channel TEXT NOT NULL,
      sender_name TEXT,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
      content TEXT NOT NULL,
      token_count INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_lcm_messages_group
      ON lcm_messages(group_id, created_at);

    CREATE VIRTUAL TABLE IF NOT EXISTS lcm_messages_fts
      USING fts5(content, content='lcm_messages', content_rowid='id');

    CREATE TRIGGER IF NOT EXISTS lcm_messages_ai AFTER INSERT ON lcm_messages BEGIN
      INSERT INTO lcm_messages_fts(rowid, content) VALUES (new.id, new.content);
    END;

    CREATE TABLE IF NOT EXISTS lcm_summaries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('leaf', 'condensed')),
      depth INTEGER NOT NULL DEFAULT 0,
      summary_text TEXT NOT NULL,
      token_count INTEGER NOT NULL,
      source_message_ids TEXT,
      source_summary_ids TEXT,
      time_start TEXT,
      time_end TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_lcm_summaries_group
      ON lcm_summaries(group_id, depth);

    CREATE TABLE IF NOT EXISTS lcm_context_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id TEXT NOT NULL,
      item_type TEXT NOT NULL DEFAULT 'summary',
      item_id INTEGER NOT NULL,
      position INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_lcm_context_group
      ON lcm_context_items(group_id, position);
  `);
}

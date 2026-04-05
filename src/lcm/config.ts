function env(key: string, defaultValue: string): string {
  return process.env[key] ?? defaultValue;
}

function int(val: string): number {
  return parseInt(val, 10);
}

function float(val: string): number {
  return parseFloat(val);
}

export interface LcmConfig {
  enabled: boolean;
  freshTailCount: number; // messages protected from compaction
  contextThreshold: number; // fraction of window triggering compaction (0-1)
  leafChunkTokens: number; // max source tokens per leaf compaction
  leafTargetTokens: number; // target summary size for leaves
  condensedTargetTokens: number; // target summary size for condensed nodes
  condensedMinFanout: number; // min summaries before condensing
  maxContextTokens: number; // model's context window size
  summaryModel: string; // model for summarization calls
  hardTruncateTokens: number; // Level 3 fallback cap
}

export function loadLcmConfig(): LcmConfig {
  return {
    enabled: env('LCM_ENABLED', 'true') === 'true',
    freshTailCount: int(env('LCM_FRESH_TAIL_COUNT', '32')),
    contextThreshold: float(env('LCM_CONTEXT_THRESHOLD', '0.75')),
    leafChunkTokens: int(env('LCM_LEAF_CHUNK_TOKENS', '15000')),
    leafTargetTokens: int(env('LCM_LEAF_TARGET_TOKENS', '1200')),
    condensedTargetTokens: int(env('LCM_CONDENSED_TARGET_TOKENS', '2000')),
    condensedMinFanout: int(env('LCM_CONDENSED_MIN_FANOUT', '4')),
    maxContextTokens: int(env('LCM_MAX_CONTEXT_TOKENS', '200000')),
    summaryModel: env('LCM_SUMMARY_MODEL', 'claude-haiku-4-5-20251001'),
    hardTruncateTokens: int(env('LCM_HARD_TRUNCATE_TOKENS', '512')),
  };
}

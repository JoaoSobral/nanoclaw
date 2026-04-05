export function estimateTokens(text: string): number {
  // ~4 chars per token is the standard rough estimate
  return Math.ceil(text.length / 4);
}

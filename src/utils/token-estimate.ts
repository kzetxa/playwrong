/**
 * Estimate the number of LLM tokens in a text string.
 *
 * Uses the standard heuristic of ~4 characters per token for English text / JSON.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

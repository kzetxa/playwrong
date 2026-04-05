/**
 * Safe default values for form inputs and interaction priority heuristics.
 */

/** Default regex patterns for buttons to skip (destructive/session-ending). */
export const DEFAULT_SKIP_PATTERNS: RegExp[] = [
  /logout|sign.?out|delete|remove|cancel|close|dismiss/i,
];

/** Default regex patterns for high-priority buttons (likely state transitions). */
export const DEFAULT_PRIORITY_PATTERNS: RegExp[] = [
  /submit|save|next|continue|open|create|add|search|apply|confirm/i,
];

/** Classify a button label into a priority tier. */
export function buttonPriority(
  label: string,
  skipPatterns: RegExp[] = DEFAULT_SKIP_PATTERNS,
  priorityPatterns: RegExp[] = DEFAULT_PRIORITY_PATTERNS,
): "high" | "normal" | "skip" {
  for (const pattern of skipPatterns) {
    if (pattern.test(label)) return "skip";
  }
  for (const pattern of priorityPatterns) {
    if (pattern.test(label)) return "high";
  }
  return "normal";
}

/** Sort button labels by priority: high first, normal second, skip excluded. */
export function sortButtonsByPriority(
  labels: string[],
  skipPatterns?: RegExp[],
  priorityPatterns?: RegExp[],
): string[] {
  const high: string[] = [];
  const normal: string[] = [];

  for (const label of labels) {
    const priority = buttonPriority(label, skipPatterns, priorityPatterns);
    if (priority === "high") high.push(label);
    else if (priority === "normal") normal.push(label);
    // skip: excluded
  }

  return [...high, ...normal];
}

/** Label-to-value mapping for common input types. */
const LABEL_DEFAULTS: Array<[RegExp, string]> = [
  [/email/i, "test@example.com"],
  [/password|passwd/i, "Test1234!"],
  [/phone|tel/i, "555-0100"],
  [/name|username|user/i, "Test User"],
  [/search|query|q\b/i, "test"],
  [/url|website|link/i, "https://example.com"],
  [/number|amount|quantity|count|age/i, "42"],
  [/date/i, "2026-01-01"],
];

/** Return a safe default value for an input based on its label. */
export function safeDefaultForInput(label: string): string {
  for (const [pattern, value] of LABEL_DEFAULTS) {
    if (pattern.test(label)) return value;
  }
  return "test";
}

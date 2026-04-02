import type { AuditReport } from "../types.ts";

/**
 * Compress an AuditReport into a compact JSON string that fits under 500 tokens.
 *
 * Strategy:
 * - Abbreviate all keys (e.g. endpoint -> e, statusCode -> s, responseTimeMs -> t)
 * - Remove empty arrays and null values
 * - Strip the base URL prefix from page paths (redundant with top-level baseUrl)
 * - Omit responseShape (not essential for the token-budgeted summary)
 */
export function compressReport(report: AuditReport): string {
  const compressed: Record<string, unknown> = {
    ts: report.timestamp,
    u: report.baseUrl,
  };

  // Layer 1: API health — abbreviate keys, omit nulls
  compressed.api = report.apiHealth.map((entry) => {
    const c: Record<string, unknown> = {
      e: entry.endpoint,
      s: entry.statusCode,
      t: entry.responseTimeMs,
    };
    if (entry.error) c.err = entry.error;
    return c;
  });

  // Layer 2: Console errors — only include pages that have errors or failed requests
  const consoleWithIssues = report.consoleErrors.filter(
    (p) => p.consoleErrors.length > 0 || p.failedRequests.length > 0,
  );
  if (consoleWithIssues.length > 0) {
    compressed.console = consoleWithIssues.map((p) => {
      const c: Record<string, unknown> = {
        p: stripBase(p.page, report.baseUrl),
      };
      if (p.consoleErrors.length > 0) c.errs = p.consoleErrors;
      if (p.failedRequests.length > 0)
        c.fails = p.failedRequests.map((url) => stripBase(url, report.baseUrl));
      return c;
    });
  }

  // Layer 3: A11y — abbreviate keys, omit empty arrays
  compressed.a11y = report.accessibility.map((p) => {
    const c: Record<string, unknown> = {
      p: stripBase(p.page, report.baseUrl),
    };
    if (p.headings.length > 0) c.h = p.headings;
    if (p.buttons.length > 0) c.b = p.buttons;
    if (p.inputs.length > 0) c.i = p.inputs;
    if (p.links.length > 0) c.l = p.links.map((lk) => lk.text);
    if (p.errors.length > 0) c.e = p.errors;
    if (p.emptyStates.length > 0) c.empty = p.emptyStates;
    return c;
  });

  return JSON.stringify(compressed);
}

/** Strip a base URL prefix from a URL, returning just the path. */
function stripBase(url: string, baseUrl: string): string {
  return url.startsWith(baseUrl) ? url.slice(baseUrl.length) : url;
}

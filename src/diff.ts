import type { AppModel, DiffEntry, DiffReport } from "./model.ts";

/**
 * Compare two AppModels and report regressions and additions.
 *
 * Regressions (things that got worse):
 * - page_removed: page in baseline but not current (error)
 * - endpoint_removed: endpoint in baseline but not current (error)
 * - endpoint_shape_changed: same endpoint, different responseShape (warning)
 * - new_5xx: page now has 5xx API calls that weren't in baseline (error)
 * - new_console_errors: page now has console errors that weren't there (warning)
 *
 * Additions (things that appeared):
 * - page_added: page in current but not baseline (info)
 * - endpoint_added: endpoint in current but not baseline (info)
 */
export function diffModels(baseline: AppModel, current: AppModel): DiffReport {
  const regressions: DiffEntry[] = [];
  const additions: DiffEntry[] = [];

  // --- Pages ---
  const baselinePages = new Map(baseline.pages.map((p) => [p.path, p]));
  const currentPages = new Map(current.pages.map((p) => [p.path, p]));

  for (const [path, basePage] of baselinePages) {
    const curPage = currentPages.get(path);
    if (!curPage) {
      regressions.push({ type: "page_removed", severity: "error", path });
      continue;
    }

    // Check for new console errors
    const baseErrors = new Set(basePage.consoleErrors);
    const newErrors = curPage.consoleErrors.filter((e) => !baseErrors.has(e));
    if (newErrors.length > 0) {
      regressions.push({
        type: "new_console_errors",
        severity: "warning",
        path,
        errors: newErrors,
      });
    }

    // Check for new 5xx API calls
    const base5xx = new Set(
      basePage.apiCalls.filter((c) => c.statusCode >= 500).map((c) => c.url),
    );
    const new5xx = curPage.apiCalls
      .filter((c) => c.statusCode >= 500 && !base5xx.has(c.url));
    if (new5xx.length > 0) {
      regressions.push({
        type: "new_5xx",
        severity: "error",
        path,
        endpoints: new5xx.map((c) => `${c.method} ${c.url}`),
      });
    }
  }

  for (const path of currentPages.keys()) {
    if (!baselinePages.has(path)) {
      additions.push({ type: "page_added", severity: "info", path });
    }
  }

  // --- Endpoints ---
  const baselineEndpoints = new Map(
    baseline.endpoints.map((e) => [endpointKey(e), e]),
  );
  const currentEndpoints = new Map(
    current.endpoints.map((e) => [endpointKey(e), e]),
  );

  for (const [key, baseEndpoint] of baselineEndpoints) {
    const curEndpoint = currentEndpoints.get(key);
    if (!curEndpoint) {
      regressions.push({ type: "endpoint_removed", severity: "error", endpoint: key });
      continue;
    }

    // Check shape change
    if (!shapesEqual(baseEndpoint.responseShape, curEndpoint.responseShape)) {
      regressions.push({
        type: "endpoint_shape_changed",
        severity: "warning",
        endpoint: key,
        baseline: baseEndpoint.responseShape,
        current: curEndpoint.responseShape,
      });
    }
  }

  for (const key of currentEndpoints.keys()) {
    if (!baselineEndpoints.has(key)) {
      additions.push({ type: "endpoint_added", severity: "info", endpoint: key });
    }
  }

  // --- Summary ---
  const all = [...regressions, ...additions];
  const summary = {
    errors: all.filter((e) => e.severity === "error").length,
    warnings: all.filter((e) => e.severity === "warning").length,
    info: all.filter((e) => e.severity === "info").length,
  };

  return { regressions, additions, summary };
}

/** Check if the diff report should cause a CI failure. */
export function shouldFail(report: DiffReport, failOn: "error" | "warning"): boolean {
  if (failOn === "warning") {
    return report.summary.errors > 0 || report.summary.warnings > 0;
  }
  return report.summary.errors > 0;
}

function endpointKey(e: { method: string; url: string }): string {
  try {
    return `${e.method} ${new URL(e.url).pathname}`;
  } catch {
    return `${e.method} ${e.url}`;
  }
}

function shapesEqual(
  a: Record<string, string> | null,
  b: Record<string, string> | null,
): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k, i) => k === keysB[i] && a[k] === b[keysB[i]!]);
}

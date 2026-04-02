import type { AuditConfig, AuditReport, PipelineLayers } from "./types.ts";
import { DEFAULT_ENDPOINTS, DEFAULT_PAGES } from "./types.ts";
import { auditApiEndpoints } from "./layers/api-audit.ts";
import { captureConsoleErrors } from "./layers/console-capture.ts";
import { extractA11yTree } from "./layers/a11y-extract.ts";

/** Default layer implementations using the real modules. */
const defaultLayers: PipelineLayers = {
  auditApi: auditApiEndpoints,
  captureConsole: captureConsoleErrors,
  extractA11y: extractA11yTree,
};

/**
 * Run the full three-layer audit pipeline and produce a single combined report.
 *
 * Accepts optional layer overrides for testing without Playwright.
 */
export async function runPipeline(
  config: AuditConfig,
  layers: PipelineLayers = defaultLayers,
): Promise<AuditReport> {
  const start = performance.now();

  const endpoints = config.endpoints ?? [...DEFAULT_ENDPOINTS];
  const pages = config.pages ?? [...DEFAULT_PAGES];

  const apiHealth = await layers.auditApi({
    baseUrl: config.baseUrl,
    endpoints,
    cookie: config.cookie,
  });

  const consoleErrors = await layers.captureConsole({
    baseUrl: config.baseUrl,
    pages,
    cookie: config.cookie,
  });

  const accessibility = await layers.extractA11y({
    baseUrl: config.baseUrl,
    pages,
    cookie: config.cookie,
  });

  const durationMs = Math.round(performance.now() - start);

  return {
    timestamp: new Date().toISOString(),
    baseUrl: config.baseUrl,
    durationMs,
    apiHealth,
    consoleErrors,
    accessibility,
  };
}

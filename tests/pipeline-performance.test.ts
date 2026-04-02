import { describe, it, expect } from "bun:test";
import type {
  PipelineLayers,
  ApiAuditEntry,
  PageConsoleReport,
  A11yPageReport,
} from "../src/types.ts";
import { DEFAULT_ENDPOINTS, DEFAULT_PAGES } from "../src/types.ts";
import { runPipeline } from "../src/pipeline.ts";

/**
 * SC-7: pipeline-performance [REQ-7]
 *
 * Given the full pipeline is configured for all default pages and endpoints
 * When the pipeline runs end-to-end
 * Then it completes in under 30 seconds
 *
 * Mock layers simulate realistic timing:
 * - Layer 1 (API audit): ~100ms per endpoint (6 endpoints = ~600ms)
 * - Layer 2 (console capture): ~500ms per page (6 pages = ~3000ms)
 * - Layer 3 (a11y extract): ~500ms per page (6 pages = ~3000ms)
 * Total expected: ~6.6 seconds sequential
 */

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const perfLayers: PipelineLayers = {
  auditApi: async (config) => {
    const endpoints = config.endpoints ?? [...DEFAULT_ENDPOINTS];
    const results: ApiAuditEntry[] = [];
    for (const ep of endpoints) {
      await delay(100); // ~100ms per endpoint
      results.push({
        endpoint: ep,
        statusCode: 200,
        responseTimeMs: 100,
        responseShape: { status: "string" },
        error: null,
      });
    }
    return results;
  },

  captureConsole: async (config) => {
    const results: PageConsoleReport[] = [];
    for (const page of config.pages) {
      await delay(500); // ~500ms per page
      results.push({
        page: `${config.baseUrl}${page}`,
        consoleErrors: [],
        failedRequests: [],
      });
    }
    return results;
  },

  extractA11y: async (config) => {
    const results: A11yPageReport[] = [];
    for (const page of config.pages) {
      await delay(500); // ~500ms per page
      results.push({
        page: `${config.baseUrl}${page}`,
        headings: ["Heading"],
        buttons: ["Button"],
        inputs: [],
        links: [{ text: "Link" }],
        errors: [],
        emptyStates: [],
      });
    }
    return results;
  },
};

describe("SC-7: pipeline-performance", () => {
  it("completes the full pipeline in under 30 seconds and reports duration", async () => {
    const start = performance.now();

    const report = await runPipeline(
      { baseUrl: "http://localhost:9999" },
      perfLayers,
    );

    const elapsed = performance.now() - start;

    // Pipeline must complete under 30 seconds (wall-clock)
    expect(elapsed).toBeLessThan(30_000);

    // Pipeline must self-report its execution duration
    expect(report.durationMs).toBeNumber();
    expect(report.durationMs).toBeGreaterThan(0);
    expect(report.durationMs).toBeLessThan(30_000);

    // Sanity: report was actually produced with all default pages/endpoints
    expect(report.apiHealth.length).toBe(DEFAULT_ENDPOINTS.length);
    expect(report.consoleErrors.length).toBe(DEFAULT_PAGES.length);
    expect(report.accessibility.length).toBe(DEFAULT_PAGES.length);
  }, 35_000); // test timeout slightly above 30s to allow measurement
});

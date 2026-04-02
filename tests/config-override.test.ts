import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import type { Server } from "bun";
import type { PageConsoleReport, A11yPageReport, PipelineLayers } from "../src/types.ts";
import { DEFAULT_ENDPOINTS, DEFAULT_PAGES } from "../src/types.ts";
import { auditApiEndpoints } from "../src/layers/api-audit.ts";
import { runPipeline } from "../src/pipeline.ts";

let mockServer: Server;
let baseUrl: string;

/** Track which endpoints were actually hit by the mock server. */
let requestedPaths: string[] = [];

beforeAll(() => {
  mockServer = Bun.serve({
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      requestedPaths.push(url.pathname);

      // Respond 200 to any /api/* request
      if (url.pathname.startsWith("/api/")) {
        return Response.json({ status: "ok" });
      }
      return new Response("Not Found", { status: 404 });
    },
  });
  baseUrl = `http://localhost:${mockServer.port}`;
});

afterAll(() => {
  mockServer.stop();
});

/** Stubbed Playwright layers — only API audit uses real fetch. */
const testLayers: PipelineLayers = {
  auditApi: auditApiEndpoints,
  captureConsole: async (config) =>
    config.pages.map((p) => ({
      page: `${config.baseUrl}${p}`,
      consoleErrors: [],
      failedRequests: [],
    })) satisfies PageConsoleReport[],
  extractA11y: async (config) =>
    config.pages.map((p) => ({
      page: `${config.baseUrl}${p}`,
      headings: [],
      buttons: [],
      inputs: [],
      links: [],
      errors: [],
      emptyStates: [],
    })) satisfies A11yPageReport[],
};

describe("SC-8: endpoint-config-override", () => {
  it("audits only custom endpoints when provided, not the defaults", async () => {
    requestedPaths = [];

    const customEndpoints = ["custom-health"];
    const report = await runPipeline(
      {
        baseUrl,
        endpoints: customEndpoints,
        pages: ["/test-page"],
      },
      testLayers,
    );

    // Only the custom endpoint should appear in apiHealth
    expect(report.apiHealth).toHaveLength(1);
    expect(report.apiHealth[0]!.endpoint).toBe("custom-health");

    // None of the default endpoints should have been audited
    const auditedEndpoints = report.apiHealth.map((e) => e.endpoint);
    for (const defaultEp of DEFAULT_ENDPOINTS) {
      expect(auditedEndpoints).not.toContain(defaultEp);
    }

    // Verify the server only received the custom endpoint request (plus page requests)
    const apiPaths = requestedPaths.filter((p) => p.startsWith("/api/"));
    expect(apiPaths).toEqual(["/api/custom-health"]);
  });

  it("uses default endpoints when none are provided in config", async () => {
    requestedPaths = [];

    const report = await runPipeline(
      {
        baseUrl,
        pages: ["/test-page"],
      },
      testLayers,
    );

    // All default endpoints should appear in apiHealth
    expect(report.apiHealth).toHaveLength(DEFAULT_ENDPOINTS.length);
    const auditedEndpoints = report.apiHealth.map((e) => e.endpoint);
    for (const defaultEp of DEFAULT_ENDPOINTS) {
      expect(auditedEndpoints).toContain(defaultEp);
    }
  });

  it("uses default pages when none are provided in config", async () => {
    const report = await runPipeline(
      {
        baseUrl,
        endpoints: ["custom-health"],
      },
      testLayers,
    );

    // Console errors and accessibility should cover all default pages
    expect(report.consoleErrors).toHaveLength(DEFAULT_PAGES.length);
    expect(report.accessibility).toHaveLength(DEFAULT_PAGES.length);

    const consolePaths = report.consoleErrors.map((c) => c.page);
    for (const defaultPage of DEFAULT_PAGES) {
      expect(consolePaths).toContain(`${baseUrl}${defaultPage}`);
    }
  });

  it("endpoints and pages are optional in AuditConfig", async () => {
    // This verifies the type contract: config with only baseUrl compiles and runs
    const report = await runPipeline(
      { baseUrl },
      testLayers,
    );

    // Should use all defaults
    expect(report.apiHealth).toHaveLength(DEFAULT_ENDPOINTS.length);
    expect(report.consoleErrors).toHaveLength(DEFAULT_PAGES.length);
    expect(report.accessibility).toHaveLength(DEFAULT_PAGES.length);
  });
});

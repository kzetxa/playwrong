import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import type { Server } from "bun";
import type { PageConsoleReport, A11yPageReport, PipelineLayers } from "../src/types.ts";
import { auditApiEndpoints } from "../src/layers/api-audit.ts";
import { runPipeline } from "../src/pipeline.ts";

let mockServer: Server;
let baseUrl: string;

beforeAll(() => {
  mockServer = Bun.serve({
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/api/health") {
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

/**
 * Layers with real API audit (plain fetch) and stubbed Playwright layers.
 * Individual Playwright layers are already tested in SC-3 and SC-4.
 */
const testLayers: PipelineLayers = {
  auditApi: auditApiEndpoints,
  captureConsole: async (config) =>
    config.pages.map((p) => ({
      page: `${config.baseUrl}${p}`,
      consoleErrors: ["mock console error"],
      failedRequests: [],
    })) satisfies PageConsoleReport[],
  extractA11y: async (config) =>
    config.pages.map((p) => ({
      page: `${config.baseUrl}${p}`,
      headings: ["Dashboard"],
      buttons: ["Submit"],
      inputs: [],
      links: [{ text: "Link" }],
      errors: [],
      emptyStates: [],
    })) satisfies A11yPageReport[],
};

describe("SC-5: pipeline-produces-single-report", () => {
  it("produces a single JSON report combining all layers with no screenshot or raw HTML data", async () => {
    const report = await runPipeline(
      {
        baseUrl,
        endpoints: ["health"],
        pages: ["/dashboard"],
      },
      testLayers,
    );

    // Report must have the expected top-level shape
    expect(report.timestamp).toBeString();
    expect(report.baseUrl).toBe(baseUrl);

    // Layer 1: API health
    expect(report.apiHealth).toBeArray();
    expect(report.apiHealth.length).toBeGreaterThan(0);
    expect(report.apiHealth[0]!.endpoint).toBe("health");
    expect(report.apiHealth[0]!.statusCode).toBe(200);

    // Layer 2: Console errors
    expect(report.consoleErrors).toBeArray();
    expect(report.consoleErrors.length).toBeGreaterThan(0);
    expect(report.consoleErrors[0]!.page).toContain("/dashboard");

    // Layer 3: Accessibility
    expect(report.accessibility).toBeArray();
    expect(report.accessibility.length).toBeGreaterThan(0);
    expect(report.accessibility[0]!.page).toContain("/dashboard");
    expect(report.accessibility[0]!.headings.length).toBeGreaterThan(0);

    // REQ-8: No screenshots, base64 image data, DOM dumps, or raw HTML
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain("data:image");
    expect(serialized).not.toContain("<html");
    expect(serialized).not.toContain("<!DOCTYPE");
    expect(serialized).not.toContain("screenshot");
    expect(serialized).not.toContain("base64");
  }, 30_000);
});

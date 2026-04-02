import { describe, it, expect } from "bun:test";
import type { AuditReport } from "../src/types.ts";
import { estimateTokens } from "../src/utils/token-estimate.ts";
import { compressReport } from "../src/utils/compress.ts";

/** Build a realistic mock report with 6 endpoints and 6 pages. */
function buildRealisticReport(): AuditReport {
  const pages = [
    "/dashboard",
    "/council",
    "/explore",
    "/execute",
    "/feedback",
    "/settings",
  ];
  const endpoints = ["health", "council", "execute", "feedback", "broker", "explore"];

  return {
    timestamp: "2026-04-02T00:00:00.000Z",
    baseUrl: "https://g0vs1g.ai",
    apiHealth: endpoints.map((ep) => ({
      endpoint: ep,
      statusCode: ep === "broker" ? 502 : 200,
      responseTimeMs: Math.floor(Math.random() * 200) + 50,
      responseShape: ep === "broker" ? null : { status: "string", data: "object" },
      error: ep === "broker" ? "Bad Gateway" : null,
    })),
    consoleErrors: pages.map((p) => ({
      page: `https://g0vs1g.ai${p}`,
      consoleErrors: p === "/execute" ? ["Uncaught TypeError: Cannot read property 'id'"] : [],
      failedRequests: p === "/execute" ? ["https://g0vs1g.ai/api/execute"] : [],
    })),
    accessibility: pages.map((p) => ({
      page: `https://g0vs1g.ai${p}`,
      headings: [`${p.slice(1).charAt(0).toUpperCase()}${p.slice(2)} Page`],
      buttons: ["Submit", "Cancel"],
      inputs: p === "/settings" ? ["Email", "Password"] : [],
      links: [{ text: "Home", href: "/" }, { text: "Help", href: "/help" }],
      errors: [],
      emptyStates: p === "/explore" ? ["No results found"] : [],
    })),
  };
}

describe("SC-6: report-token-budget", () => {
  it("serialized report tokenizes to under 500 tokens", () => {
    const report = buildRealisticReport();
    const compressed = compressReport(report);
    const tokens = estimateTokens(compressed);

    expect(tokens).toBeLessThan(500);
  });

  it("estimateTokens returns roughly text.length / 4", () => {
    // 100 chars should be ~25 tokens
    const text = "a".repeat(100);
    expect(estimateTokens(text)).toBe(25);
  });
});

import { describe, test, expect } from "bun:test";
import { diffModels, shouldFail } from "../src/diff.ts";
import type { AppModel } from "../src/model.ts";

function makeModel(overrides: Partial<AppModel> = {}): AppModel {
  return {
    timestamp: "2026-04-04T00:00:00.000Z",
    baseUrl: "http://localhost:3000",
    durationMs: 1000,
    pages: [
      {
        path: "/dashboard",
        depth: 0,
        statusCode: 200,
        consoleErrors: [],
        failedRequests: [],
        a11y: { headings: [], buttons: [], inputs: [], links: [], errors: [], emptyStates: [] },
        apiCalls: [
          { method: "GET", url: "http://localhost:3000/api/health", statusCode: 200, responseShape: { status: "string" } },
        ],
        linksFound: [],
        interactions: [],
      },
      {
        path: "/settings",
        depth: 1,
        statusCode: 200,
        consoleErrors: [],
        failedRequests: [],
        a11y: { headings: [], buttons: [], inputs: [], links: [], errors: [], emptyStates: [] },
        apiCalls: [],
        linksFound: [],
        interactions: [],
      },
    ],
    endpoints: [
      { method: "GET", url: "http://localhost:3000/api/health", statusCode: 200, responseShape: { status: "string" } },
    ],
    ...overrides,
  };
}

describe("diffModels", () => {
  test("identical models produce no regressions", () => {
    const model = makeModel();
    const report = diffModels(model, model);
    expect(report.regressions).toEqual([]);
    expect(report.additions).toEqual([]);
    expect(report.summary).toEqual({ errors: 0, warnings: 0, info: 0 });
  });

  test("detects removed page", () => {
    const baseline = makeModel();
    const current = makeModel({ pages: [baseline.pages[0]!] }); // only /dashboard
    const report = diffModels(baseline, current);
    expect(report.regressions).toContainEqual(
      expect.objectContaining({ type: "page_removed", path: "/settings", severity: "error" }),
    );
  });

  test("detects removed endpoint", () => {
    const baseline = makeModel();
    const current = makeModel({ endpoints: [] });
    const report = diffModels(baseline, current);
    expect(report.regressions).toContainEqual(
      expect.objectContaining({ type: "endpoint_removed", severity: "error" }),
    );
  });

  test("detects endpoint shape change", () => {
    const baseline = makeModel();
    const current = makeModel({
      endpoints: [
        { method: "GET", url: "http://localhost:3000/api/health", statusCode: 200, responseShape: { ok: "boolean" } },
      ],
    });
    const report = diffModels(baseline, current);
    expect(report.regressions).toContainEqual(
      expect.objectContaining({ type: "endpoint_shape_changed", severity: "warning" }),
    );
  });

  test("detects new 5xx errors", () => {
    const baseline = makeModel();
    const current = makeModel();
    current.pages[0]!.apiCalls.push(
      { method: "GET", url: "http://localhost:3000/api/broken", statusCode: 500, responseShape: null },
    );
    const report = diffModels(baseline, current);
    expect(report.regressions).toContainEqual(
      expect.objectContaining({ type: "new_5xx", severity: "error" }),
    );
  });

  test("detects new console errors", () => {
    const baseline = makeModel();
    const current = makeModel();
    current.pages[0]!.consoleErrors = ["TypeError: x is undefined"];
    const report = diffModels(baseline, current);
    expect(report.regressions).toContainEqual(
      expect.objectContaining({ type: "new_console_errors", severity: "warning" }),
    );
  });

  test("reports new pages as info", () => {
    const baseline = makeModel();
    const current = makeModel();
    current.pages.push({
      path: "/onboarding",
      depth: 1,
      statusCode: 200,
      consoleErrors: [],
      failedRequests: [],
      a11y: { headings: [], buttons: [], inputs: [], links: [], errors: [], emptyStates: [] },
      apiCalls: [],
      linksFound: [],
      interactions: [],
    });
    const report = diffModels(baseline, current);
    expect(report.additions).toContainEqual(
      expect.objectContaining({ type: "page_added", path: "/onboarding" }),
    );
  });

  test("reports new endpoints as info", () => {
    const baseline = makeModel();
    const current = makeModel();
    current.endpoints.push(
      { method: "POST", url: "http://localhost:3000/api/feedback", statusCode: 201, responseShape: null },
    );
    const report = diffModels(baseline, current);
    expect(report.additions).toContainEqual(
      expect.objectContaining({ type: "endpoint_added" }),
    );
  });
});

describe("shouldFail", () => {
  test("fails on errors when fail-on is error", () => {
    const report = { regressions: [], additions: [], summary: { errors: 1, warnings: 0, info: 0 } };
    expect(shouldFail(report, "error")).toBe(true);
  });

  test("does not fail on warnings when fail-on is error", () => {
    const report = { regressions: [], additions: [], summary: { errors: 0, warnings: 1, info: 0 } };
    expect(shouldFail(report, "error")).toBe(false);
  });

  test("fails on warnings when fail-on is warning", () => {
    const report = { regressions: [], additions: [], summary: { errors: 0, warnings: 1, info: 0 } };
    expect(shouldFail(report, "warning")).toBe(true);
  });

  test("does not fail on info", () => {
    const report = { regressions: [], additions: [], summary: { errors: 0, warnings: 0, info: 5 } };
    expect(shouldFail(report, "warning")).toBe(false);
  });
});

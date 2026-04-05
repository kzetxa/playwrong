import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import type { Server } from "bun";
import { crawl } from "../src/crawler.ts";
import { generate } from "../src/generate.ts";
import { diffModels, shouldFail } from "../src/diff.ts";
import type { AppModel } from "../src/model.ts";

let server: Server;
let baseUrl: string;

// A minimal multi-page app for integration testing
beforeAll(() => {
  server = Bun.serve({
    port: 0, // random port
    fetch(req) {
      const url = new URL(req.url);

      // --- API endpoints ---
      if (url.pathname === "/api/health") {
        return Response.json({ status: "ok", uptime: 42 });
      }
      if (url.pathname === "/api/data") {
        return Response.json({ items: [1, 2, 3], count: 3 });
      }
      if (url.pathname === "/api/submit" && req.method === "POST") {
        return Response.json({ success: true }, { status: 201 });
      }
      if (url.pathname === "/api/broken") {
        return Response.json({ error: "Internal Server Error" }, { status: 500 });
      }

      // --- HTML pages ---
      if (url.pathname === "/") {
        return new Response(`<!DOCTYPE html>
<html><head><title>Home</title></head><body>
  <h1>Home Page</h1>
  <a href="/about">About</a>
  <a href="/form">Form</a>
  <a href="https://external.com">External</a>
  <script>fetch('/api/health')</script>
</body></html>`, { headers: { "content-type": "text/html" } });
      }

      if (url.pathname === "/about") {
        return new Response(`<!DOCTYPE html>
<html><head><title>About</title></head><body>
  <h1>About Page</h1>
  <a href="/">Home</a>
  <button>Learn More</button>
  <script>fetch('/api/data')</script>
</body></html>`, { headers: { "content-type": "text/html" } });
      }

      if (url.pathname === "/form") {
        return new Response(`<!DOCTYPE html>
<html><head><title>Form</title></head><body>
  <h1>Contact Form</h1>
  <form action="/api/submit" method="POST">
    <label for="email">Email</label>
    <input id="email" name="email" type="email" aria-label="Email" />
    <label for="name">Name</label>
    <input id="name" name="name" type="text" aria-label="Name" />
    <button type="submit">Submit</button>
  </form>
  <button>Cancel</button>
  <button>Delete</button>
</body></html>`, { headers: { "content-type": "text/html" } });
      }

      if (url.pathname === "/error-page") {
        return new Response(`<!DOCTYPE html>
<html><head><title>Error</title></head><body>
  <h1>Error Page</h1>
  <script>console.error("Uncaught TypeError: x is undefined")</script>
  <script>fetch('/api/broken')</script>
</body></html>`, { headers: { "content-type": "text/html" } });
      }

      return new Response("Not Found", { status: 404 });
    },
  });
  baseUrl = `http://localhost:${server.port}`;
});

afterAll(() => {
  server.stop();
});

describe("7.1 — Full pipeline: crawl → generate", () => {
  let model: AppModel;

  test("crawl discovers pages by following links", async () => {
    model = await crawl({
      baseUrl,
      seeds: ["/"],
      maxPages: 10,
      maxDepth: 3,
      interact: false, // structural only for speed
    });

    const paths = model.pages.map((p) => p.path).sort();
    expect(paths).toContain("/");
    expect(paths).toContain("/about");
    expect(paths).toContain("/form");
    // /error-page is not linked from any page, so should NOT be discovered
    expect(paths).not.toContain("/error-page");
  }, 30000);

  test("crawl discovers API endpoints via network interception", () => {
    const methods = model.endpoints.map((e) => `${e.method} ${new URL(e.url).pathname}`);
    expect(methods).toContain("GET /api/health");
    expect(methods).toContain("GET /api/data");
  });

  test("crawl captures a11y tree", () => {
    const home = model.pages.find((p) => p.path === "/")!;
    expect(home.a11y.headings).toContain("Home Page");
    expect(home.a11y.links.length).toBeGreaterThan(0);
  });

  test("crawl records page depth", () => {
    const home = model.pages.find((p) => p.path === "/")!;
    expect(home.depth).toBe(0);
    const about = model.pages.find((p) => p.path === "/about")!;
    expect(about.depth).toBe(1);
  });

  test("crawl filters external links", () => {
    const home = model.pages.find((p) => p.path === "/")!;
    // external.com should appear in linksFound? No — our code filters same-origin
    const paths = model.pages.map((p) => p.path);
    expect(paths).not.toContain("https://external.com");
  });

  test("generate produces health tests from the model", () => {
    const files = generate({
      model,
      outputDir: "tests/generated",
      tiers: ["health"],
    });
    const health = files.get("health.spec.ts")!;
    expect(health).toBeDefined();
    expect(health).toContain("GET / returns 2xx");
    expect(health).toContain("GET /about returns 2xx");
    expect(health).toContain("GET /form returns 2xx");
  });

  test("generate produces API contract tests", () => {
    const files = generate({
      model,
      outputDir: "tests/generated",
      tiers: ["api"],
    });
    const api = files.get("api-contracts.spec.ts")!;
    expect(api).toBeDefined();
    expect(api).toContain("/api/health");
    expect(api).toContain("typeof body.status");
  });

  test("generate spec mode produces markdown", () => {
    const files = generate({
      model,
      outputDir: "specs/generated",
      format: "specs",
    });
    expect(files.size).toBeGreaterThan(0);
    // Should have one file per page + api-contracts
    expect(files.has("api-contracts.md")).toBe(true);
  });
});

describe("7.2 — Structural-only mode (--no-interact)", () => {
  test("produces valid model with empty interactions", async () => {
    const model = await crawl({
      baseUrl,
      seeds: ["/"],
      maxPages: 5,
      interact: false,
    });

    expect(model.pages.length).toBeGreaterThan(0);
    for (const page of model.pages) {
      expect(page.interactions).toEqual([]);
    }
    // Model still has pages and endpoints
    expect(model.endpoints.length).toBeGreaterThan(0);
  }, 30000);
});

describe("7.4 — Model diff catches regressions", () => {
  test("detects removed page as error", () => {
    const baseline: AppModel = {
      timestamp: "2026-01-01T00:00:00Z",
      baseUrl: "http://localhost:3000",
      durationMs: 1000,
      pages: [
        { path: "/", depth: 0, statusCode: 200, consoleErrors: [], failedRequests: [], a11y: { headings: [], buttons: [], inputs: [], links: [], errors: [], emptyStates: [] }, apiCalls: [], linksFound: [], interactions: [] },
        { path: "/removed", depth: 1, statusCode: 200, consoleErrors: [], failedRequests: [], a11y: { headings: [], buttons: [], inputs: [], links: [], errors: [], emptyStates: [] }, apiCalls: [], linksFound: [], interactions: [] },
      ],
      endpoints: [
        { method: "GET", url: "http://localhost:3000/api/health", statusCode: 200, responseShape: { status: "string" } },
      ],
    };

    const current: AppModel = {
      ...baseline,
      timestamp: "2026-01-02T00:00:00Z",
      pages: [baseline.pages[0]!], // /removed is gone
    };

    const report = diffModels(baseline, current);
    expect(report.summary.errors).toBeGreaterThan(0);
    expect(report.regressions).toContainEqual(
      expect.objectContaining({ type: "page_removed", path: "/removed" }),
    );
    expect(shouldFail(report, "error")).toBe(true);
  });

  test("detects new endpoint as info (not error)", () => {
    const baseline: AppModel = {
      timestamp: "2026-01-01T00:00:00Z",
      baseUrl: "http://localhost:3000",
      durationMs: 1000,
      pages: [],
      endpoints: [],
    };

    const current: AppModel = {
      ...baseline,
      endpoints: [
        { method: "POST", url: "http://localhost:3000/api/new", statusCode: 201, responseShape: null },
      ],
    };

    const report = diffModels(baseline, current);
    expect(report.additions).toContainEqual(
      expect.objectContaining({ type: "endpoint_added" }),
    );
    expect(shouldFail(report, "error")).toBe(false);
  });
});

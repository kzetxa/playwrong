import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import type { Server } from "bun";
import { extractA11yTree } from "../src/layers/a11y-extract.ts";

let mockServer: Server;
let baseUrl: string;

const TEST_PAGE_HTML = `<!DOCTYPE html>
<html lang="en">
<head><title>Test A11y Page</title></head>
<body>
  <h1>Dashboard</h1>
  <h2>Stats</h2>
  <button>Submit</button>
  <button>Cancel</button>
  <a href="/page1">Page 1</a>
  <a href="/page2">Page 2</a>
</body>
</html>`;

beforeAll(() => {
  mockServer = Bun.serve({
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/dashboard") {
        return new Response(TEST_PAGE_HTML, {
          headers: { "Content-Type": "text/html" },
        });
      }
      return new Response("Not Found", { status: 404 });
    },
  });
  baseUrl = `http://localhost:${mockServer.port}`;
});

afterAll(() => {
  mockServer.stop();
});

describe("SC-4: a11y-tree-compression", () => {
  it("extracts non-empty headings, buttons, and links arrays matching the page content", async () => {
    const results = await extractA11yTree({
      baseUrl,
      pages: ["/dashboard"],
    });

    expect(results).toBeArray();
    expect(results).toHaveLength(1);

    const report = results[0]!;

    // Must have the page URL
    expect(report.page).toBe(`${baseUrl}/dashboard`);

    // Must have the required keys
    expect(report).toHaveProperty("headings");
    expect(report).toHaveProperty("buttons");
    expect(report).toHaveProperty("inputs");
    expect(report).toHaveProperty("links");
    expect(report).toHaveProperty("errors");
    expect(report).toHaveProperty("emptyStates");

    // Headings must be non-empty and match page content
    expect(report.headings.length).toBeGreaterThan(0);
    expect(report.headings).toContain("Dashboard");
    expect(report.headings).toContain("Stats");

    // Buttons must be non-empty and match page content
    expect(report.buttons.length).toBeGreaterThan(0);
    expect(report.buttons).toContain("Submit");
    expect(report.buttons).toContain("Cancel");

    // Links must be non-empty and match page content
    expect(report.links.length).toBeGreaterThan(0);
    const linkTexts = report.links.map((l) => l.text);
    expect(linkTexts).toContain("Page 1");
    expect(linkTexts).toContain("Page 2");
  }, 30_000);
});

import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import type { Server } from "bun";
import { captureConsoleErrors } from "../src/layers/console-capture.ts";

let mockServer: Server;
let baseUrl: string;

const ERROR_PAGE_HTML = `<!DOCTYPE html>
<html>
<head><title>Error Page</title></head>
<body>
  <h1>Test Page</h1>
  <script>
    console.error("test error message");
    fetch("http://localhost:19999/nonexistent-endpoint").catch(() => {});
  </script>
</body>
</html>`;

beforeAll(() => {
  mockServer = Bun.serve({
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/error-page") {
        return new Response(ERROR_PAGE_HTML, {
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

describe("SC-3: console-error-capture", () => {
  it("captures console error text and failed request URL with no screenshot data", async () => {
    const reports = await captureConsoleErrors({
      baseUrl,
      pages: ["/error-page"],
    });

    expect(reports).toBeArray();
    expect(reports).toHaveLength(1);

    const report = reports[0]!;

    // Must contain the console error text
    expect(report.consoleErrors.length).toBeGreaterThan(0);
    const hasTestError = report.consoleErrors.some((e) =>
      e.includes("test error message")
    );
    expect(hasTestError).toBe(true);

    // Must contain the failed request URL
    expect(report.failedRequests.length).toBeGreaterThan(0);
    const hasFailedRequest = report.failedRequests.some(
      (r) => r.includes("19999") && r.includes("nonexistent-endpoint")
    );
    expect(hasFailedRequest).toBe(true);

    // REQ-8: No screenshot, base64, DOM dump, or raw HTML data
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain("screenshot");
    expect(serialized).not.toContain("base64");
    expect(serialized).not.toContain("data:image");
    expect(serialized).not.toContain("<!DOCTYPE");
    expect(serialized).not.toContain("<html");
  }, 30_000);
});

import { chromium, type Page } from "playwright";
import type { ConsoleCaptureConfig, PageConsoleReport } from "../types.ts";

/**
 * Attach console error and failed request listeners to a Playwright page.
 * Returns mutable arrays that accumulate errors as the page runs.
 * Call this before navigation to capture all events.
 */
export function attachErrorListeners(page: Page): {
  consoleErrors: string[];
  failedRequests: string[];
} {
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });

  page.on("requestfailed", (request) => {
    failedRequests.push(request.url());
  });

  return { consoleErrors, failedRequests };
}

/**
 * Layer 2: Navigate each page with Playwright listeners active,
 * capturing console errors and failed network requests.
 * No screenshots are taken.
 */
export async function captureConsoleErrors(
  config: ConsoleCaptureConfig
): Promise<PageConsoleReport[]> {
  const browser = await chromium.launch({ headless: true });
  const results: PageConsoleReport[] = [];

  try {
    for (const pagePath of config.pages) {
      const baseHost = new URL(config.baseUrl).hostname;
      const context = await browser.newContext();
      if (config.cookie) {
        const cookies = config.cookie.split(";").map((c) => {
          const [name, ...rest] = c.trim().split("=");
          return { name: name!, value: rest.join("="), domain: baseHost, path: "/" };
        });
        await context.addCookies(cookies);
      }
      const page = await context.newPage();

      const consoleErrors: string[] = [];
      const failedRequests: string[] = [];

      // Capture console errors (filter for type 'error')
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });

      // Capture failed network requests
      page.on("requestfailed", (request) => {
        failedRequests.push(request.url());
      });

      const url = `${config.baseUrl}${pagePath}`;
      await page.goto(url, { waitUntil: "networkidle" });

      results.push({
        page: url,
        consoleErrors,
        failedRequests,
      });

      await context.close();
    }
  } finally {
    await browser.close();
  }

  return results;
}

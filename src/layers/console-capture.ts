import { chromium } from "playwright";
import type { ConsoleCaptureConfig, PageConsoleReport } from "../types.ts";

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
      const context = await browser.newContext();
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

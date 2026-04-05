import type { Page } from "playwright";
import type { A11yData, ApiCall, PageEntry } from "./model.ts";
import { summarizeShape } from "./layers/api-audit.ts";
import { attachErrorListeners } from "./layers/console-capture.ts";
import { parseAriaSnapshot } from "./layers/a11y-extract.ts";

/**
 * Structural pass: visit a single page, observe everything, return a PageEntry.
 *
 * Sets up response/console/requestfailed listeners, navigates, extracts
 * the a11y tree, and collects all <a> hrefs for link discovery.
 * Does NOT run the interaction pass — that's handled by interact.ts.
 */
export async function visitPage(
  page: Page,
  baseUrl: string,
  path: string,
  depth: number,
): Promise<PageEntry> {
  const url = `${baseUrl}${path}`;
  const origin = new URL(baseUrl).origin;
  const apiCalls: ApiCall[] = [];

  // Intercept JSON API responses (same-origin only)
  page.on("response", async (response) => {
    try {
      const responseUrl = response.url();
      if (!responseUrl.startsWith(origin)) return;

      const contentType = response.headers()["content-type"] ?? "";
      if (!contentType.includes("application/json")) return;

      const request = response.request();
      let responseShape: Record<string, string> | null = null;
      try {
        const body = await response.json();
        responseShape = summarizeShape(body);
      } catch {
        // Response body not parseable as JSON despite content-type
      }

      apiCalls.push({
        method: request.method(),
        url: responseUrl,
        statusCode: response.status(),
        responseShape,
      });
    } catch {
      // Response may have been disposed
    }
  });

  // Attach console error and failed request listeners
  const { consoleErrors, failedRequests } = attachErrorListeners(page);

  // Navigate
  const response = await page.goto(url, { waitUntil: "networkidle" });
  const statusCode = response?.status() ?? 0;

  // Extract a11y tree
  let a11y: A11yData = {
    headings: [],
    buttons: [],
    inputs: [],
    links: [],
    errors: [],
    emptyStates: [],
  };
  try {
    const snapshot = await page.locator(":root").ariaSnapshot();
    const parsed = parseAriaSnapshot(snapshot);
    a11y = {
      headings: parsed.headings,
      buttons: parsed.buttons,
      inputs: parsed.inputs,
      links: parsed.links.map((l) => ({ text: l.text, href: l.href })),
      errors: parsed.errors,
      emptyStates: parsed.emptyStates,
    };
  } catch {
    // Page may have crashed or navigated away
  }

  // Extract all <a> hrefs for link discovery
  const linksFound: string[] = [];
  try {
    const hrefs = await page.$$eval("a[href]", (anchors) =>
      anchors.map((a) => a.getAttribute("href")).filter(Boolean),
    );
    for (const href of hrefs) {
      if (!href) continue;
      try {
        const resolved = new URL(href, url);
        // Same-origin only, no fragments, no static assets
        if (resolved.origin !== origin) continue;
        if (isStaticAsset(resolved.pathname)) continue;
        linksFound.push(resolved.pathname);
      } catch {
        // Malformed URL, skip
      }
    }
  } catch {
    // Page may have crashed
  }

  return {
    path,
    depth,
    statusCode,
    consoleErrors: [...consoleErrors],
    failedRequests: [...failedRequests],
    a11y,
    apiCalls,
    linksFound: [...new Set(linksFound)],
    interactions: [],
  };
}

const STATIC_EXTENSIONS = new Set([
  ".js", ".mjs", ".cjs",
  ".css", ".scss", ".less",
  ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico", ".webp", ".avif",
  ".woff", ".woff2", ".ttf", ".eot", ".otf",
  ".map", ".json",
  ".mp4", ".webm", ".mp3", ".wav",
  ".pdf", ".zip", ".tar", ".gz",
]);

function isStaticAsset(pathname: string): boolean {
  const ext = pathname.slice(pathname.lastIndexOf(".")).toLowerCase();
  return STATIC_EXTENSIONS.has(ext);
}

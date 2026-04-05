import { chromium } from "playwright";
import type { AppModel, ApiCall, CrawlConfig, PageEntry } from "./model.ts";
import { visitPage } from "./visit-page.ts";
import { runInteractionPass } from "./interact.ts";

const DEFAULTS = {
  seeds: ["/"],
  maxPages: 100,
  maxDepth: 10,
  maxInteractions: 50,
  interact: true,
} as const;

/**
 * Crawl a web application starting from seed URLs.
 *
 * Pass 1 (structural): follow links, intercept network requests, extract a11y trees.
 * Pass 2 (interaction): click buttons, fill inputs, submit forms — if enabled.
 *
 * Returns a complete AppModel.
 */
export async function crawl(config: CrawlConfig): Promise<AppModel> {
  const seeds = config.seeds ?? [...DEFAULTS.seeds];
  const maxPages = config.maxPages ?? DEFAULTS.maxPages;
  const maxDepth = config.maxDepth ?? DEFAULTS.maxDepth;
  const maxInteractions = config.maxInteractions ?? DEFAULTS.maxInteractions;
  const interact = config.interact ?? DEFAULTS.interact;

  const visited = new Set<string>();
  const queue: Array<{ path: string; depth: number }> = seeds.map((s) => ({
    path: s,
    depth: 0,
  }));
  const pages: PageEntry[] = [];

  const start = performance.now();
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();

  // Inject cookies if provided
  if (config.cookie) {
    const baseHost = new URL(config.baseUrl).hostname;
    const cookies = config.cookie.split(";").map((c) => {
      const [name, ...rest] = c.trim().split("=");
      return { name: name!, value: rest.join("="), domain: baseHost, path: "/" };
    });
    await context.addCookies(cookies);
  }

  // Run beforeCrawl hook
  if (config.beforeCrawl) {
    await config.beforeCrawl(context);
  }

  while (queue.length > 0 && pages.length < maxPages) {
    const { path, depth } = queue.shift()!;

    if (visited.has(path)) continue;
    if (depth > maxDepth) continue;
    visited.add(path);

    const page = await context.newPage();
    try {
      // Pass 1: Structural
      const entry = await visitPage(page, config.baseUrl, path, depth);

      // Pass 2: Interaction (if enabled)
      if (interact) {
        const interactions = await runInteractionPass(page, config.baseUrl, path, entry.a11y, {
          maxInteractions,
          skipPatterns: config.skipPatterns,
          priorityPatterns: config.priorityPatterns,
        });
        entry.interactions = interactions;

        // Enqueue pages discovered via interactions
        for (const interaction of interactions) {
          if (interaction.navigatedTo && !visited.has(interaction.navigatedTo)) {
            queue.push({ path: interaction.navigatedTo, depth: depth + 1 });
          }
        }
      }

      // Enqueue discovered links
      for (const link of entry.linksFound) {
        if (!visited.has(link)) {
          queue.push({ path: link, depth: depth + 1 });
        }
      }

      pages.push(entry);
    } finally {
      await page.close();
    }
  }

  await browser.close();

  const durationMs = Math.round(performance.now() - start);
  const endpoints = deduplicateEndpoints(pages);

  return {
    timestamp: new Date().toISOString(),
    baseUrl: config.baseUrl,
    durationMs,
    pages,
    endpoints,
  };
}

/** Deduplicate API calls by (method, pathname). First observed shape wins. */
function deduplicateEndpoints(pages: PageEntry[]): ApiCall[] {
  const seen = new Map<string, ApiCall>();

  for (const page of pages) {
    for (const call of page.apiCalls) {
      addIfNew(seen, call);
    }
    for (const interaction of page.interactions) {
      for (const call of interaction.apiCalls) {
        addIfNew(seen, call);
      }
    }
  }

  return [...seen.values()];
}

function addIfNew(seen: Map<string, ApiCall>, call: ApiCall): void {
  try {
    const pathname = new URL(call.url).pathname;
    const key = `${call.method} ${pathname}`;
    if (!seen.has(key)) {
      seen.set(key, call);
    }
  } catch {
    // Malformed URL, skip
  }
}

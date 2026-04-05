import { chromium } from "playwright";
import type { A11yExtractConfig, A11yLink, A11yPageReport } from "../types.ts";

/**
 * Parse a Playwright ariaSnapshot YAML string into structured arrays.
 *
 * The format looks like:
 *   - heading "Dashboard" [level=1]
 *   - button "Submit"
 *   - link "Page 1":
 *       - /url: /page1
 *   - textbox "Username"
 *   - alert "Error message"
 */
export function parseAriaSnapshot(snapshot: string): Omit<A11yPageReport, "page"> {
  const headings: string[] = [];
  const buttons: string[] = [];
  const inputs: string[] = [];
  const links: A11yLink[] = [];
  const errors: string[] = [];
  const emptyStates: string[] = [];

  const lines = snapshot.split("\n");

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;

    // Match role "name" patterns
    const match = line.match(
      /- (heading|button|link|textbox|combobox|spinbutton|alert)\s+"([^"]+)"/
    );
    if (!match) continue;

    const [, role, name] = match;

    switch (role) {
      case "heading":
        headings.push(name!);
        break;
      case "button":
        buttons.push(name!);
        break;
      case "textbox":
      case "combobox":
      case "spinbutton":
        inputs.push(name!);
        break;
      case "link": {
        const link: A11yLink = { text: name! };
        // Check the next line for /url:
        const nextLine = lines[i + 1];
        if (nextLine) {
          const urlMatch = nextLine.match(/- \/url:\s+(.+)/);
          if (urlMatch) {
            link.href = urlMatch[1]!.trim();
          }
        }
        links.push(link);
        break;
      }
      case "alert":
        errors.push(name!);
        break;
    }

    // Check for empty state patterns in the name
    if (name) {
      const lower = name.toLowerCase();
      if (
        lower.includes("no data") ||
        lower.includes("no results") ||
        lower.includes("empty")
      ) {
        emptyStates.push(name);
      }
    }
  }

  return { headings, buttons, inputs, links, errors, emptyStates };
}

/**
 * Layer 3: Extract the Chrome accessibility tree for each page
 * and compress it to a JSON object with structured arrays.
 */
export async function extractA11yTree(
  config: A11yExtractConfig
): Promise<A11yPageReport[]> {
  const browser = await chromium.launch({ headless: true });
  const results: A11yPageReport[] = [];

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

      const url = `${config.baseUrl}${pagePath}`;
      await page.goto(url, { waitUntil: "networkidle" });

      const snapshot = await page.locator(":root").ariaSnapshot();
      const extracted = parseAriaSnapshot(snapshot);

      results.push({
        page: url,
        ...extracted,
      });

      await context.close();
    }
  } finally {
    await browser.close();
  }

  return results;
}

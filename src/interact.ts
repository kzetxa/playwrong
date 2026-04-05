import type { Page } from "playwright";
import type { A11yData, ApiCall, Interaction } from "./model.ts";
import { summarizeShape } from "./layers/api-audit.ts";
import { parseAriaSnapshot } from "./layers/a11y-extract.ts";
import {
  sortButtonsByPriority,
  safeDefaultForInput,
  DEFAULT_SKIP_PATTERNS,
  DEFAULT_PRIORITY_PATTERNS,
} from "./safe-defaults.ts";

interface InteractOptions {
  maxInteractions: number;
  skipPatterns?: RegExp[];
  priorityPatterns?: RegExp[];
}

/**
 * Pass 2: Interaction pass on a single page.
 *
 * Systematically clicks buttons (priority-sorted), fills inputs with safe
 * defaults, and submits forms. Records API calls, console errors, navigation,
 * and a11y changes triggered by each interaction.
 *
 * Navigates back to the original page between interactions.
 */
export async function runInteractionPass(
  page: Page,
  baseUrl: string,
  path: string,
  a11y: A11yData,
  options: InteractOptions,
): Promise<Interaction[]> {
  const interactions: Interaction[] = [];
  const origin = new URL(baseUrl).origin;
  const originalUrl = `${baseUrl}${path}`;
  let budget = options.maxInteractions;

  // --- Click buttons (priority-sorted) ---
  const sortedButtons = sortButtonsByPriority(
    a11y.buttons,
    options.skipPatterns ?? DEFAULT_SKIP_PATTERNS,
    options.priorityPatterns ?? DEFAULT_PRIORITY_PATTERNS,
  );

  for (const buttonLabel of sortedButtons) {
    if (budget <= 0) break;
    budget--;

    const interaction = await performInteraction(page, originalUrl, origin, path, {
      action: "click",
      selector: `button "${buttonLabel}"`,
      perform: async () => {
        const btn = page.getByRole("button", { name: buttonLabel });
        if (await btn.isVisible({ timeout: 1000 }).catch(() => false)) {
          await btn.click({ timeout: 3000 });
        }
      },
    });
    if (interaction) interactions.push(interaction);
  }

  // --- Fill inputs ---
  for (const inputLabel of a11y.inputs) {
    if (budget <= 0) break;
    budget--;

    const value = safeDefaultForInput(inputLabel);
    const interaction = await performInteraction(page, originalUrl, origin, path, {
      action: "fill",
      selector: `textbox "${inputLabel}"`,
      value,
      perform: async () => {
        const input = page.getByRole("textbox", { name: inputLabel });
        if (await input.isVisible({ timeout: 1000 }).catch(() => false)) {
          await input.fill(value, { timeout: 3000 });
        }
      },
    });
    if (interaction) interactions.push(interaction);
  }

  // --- Submit forms ---
  const formCount = await page.locator("form").count().catch(() => 0);
  for (let i = 0; i < formCount; i++) {
    if (budget <= 0) break;

    const form = page.locator("form").nth(i);
    const submitBtn = form.locator('button[type="submit"], input[type="submit"]').first();
    const hasSubmit = await submitBtn.isVisible({ timeout: 1000 }).catch(() => false);
    if (!hasSubmit) continue;

    budget--;
    const submitLabel = await submitBtn.textContent().catch(() => "submit") ?? "submit";

    const interaction = await performInteraction(page, originalUrl, origin, path, {
      action: "submit",
      selector: `form[${i}] "${submitLabel.trim()}"`,
      perform: async () => {
        // Fill all visible inputs in the form
        const inputs = form.locator('input:visible, textarea:visible, select:visible');
        const count = await inputs.count();
        for (let j = 0; j < count; j++) {
          const input = inputs.nth(j);
          const type = await input.getAttribute("type").catch(() => "text") ?? "text";
          if (type === "submit" || type === "hidden") continue;
          const label = await input.getAttribute("aria-label")
            ?? await input.getAttribute("placeholder")
            ?? await input.getAttribute("name")
            ?? "input";
          await input.fill(safeDefaultForInput(label), { timeout: 1000 }).catch(() => {});
        }
        // Click submit
        await submitBtn.click({ timeout: 3000 });
      },
    });
    if (interaction) interactions.push(interaction);
  }

  return interactions;
}

interface PerformArgs {
  action: Interaction["action"];
  selector: string;
  value?: string;
  perform: () => Promise<void>;
}

/** Execute a single interaction, capture its effects, and navigate back if needed. */
async function performInteraction(
  page: Page,
  originalUrl: string,
  origin: string,
  path: string,
  args: PerformArgs,
): Promise<Interaction | null> {
  const id = `${path}::${args.action}::${args.selector}`;
  const apiCalls: ApiCall[] = [];
  const consoleErrors: string[] = [];

  // Set up listeners scoped to this interaction
  const onResponse = async (response: import("playwright").Response) => {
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
      } catch {}

      apiCalls.push({
        method: request.method(),
        url: responseUrl,
        statusCode: response.status(),
        responseShape,
        triggeredBy: id,
      });
    } catch {}
  };

  const onConsole = (msg: import("playwright").ConsoleMessage) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  };

  page.on("response", onResponse);
  page.on("console", onConsole);

  let navigatedTo: string | undefined;
  let a11yAfter: A11yData | undefined;

  try {
    const urlBefore = page.url();
    await args.perform();

    // Wait for any triggered network activity to settle
    await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});

    const urlAfter = page.url();
    if (urlAfter !== urlBefore) {
      try {
        const parsed = new URL(urlAfter);
        if (parsed.origin === origin) {
          navigatedTo = parsed.pathname;
        }
      } catch {}

      // Take a11y snapshot of the new page
      try {
        const snapshot = await page.locator(":root").ariaSnapshot();
        const parsed = parseAriaSnapshot(snapshot);
        a11yAfter = {
          headings: parsed.headings,
          buttons: parsed.buttons,
          inputs: parsed.inputs,
          links: parsed.links.map((l) => ({ text: l.text, href: l.href })),
          errors: parsed.errors,
          emptyStates: parsed.emptyStates,
        };
      } catch {}

      // Navigate back to original page
      await page.goto(originalUrl, { waitUntil: "networkidle", timeout: 10000 }).catch(() => {});
    }
  } catch {
    // Interaction failed (element disappeared, page crashed, etc.) — skip
    // Try to recover by navigating back
    await page.goto(originalUrl, { waitUntil: "networkidle", timeout: 10000 }).catch(() => {});
  } finally {
    page.removeListener("response", onResponse);
    page.removeListener("console", onConsole);
  }

  return {
    id,
    action: args.action,
    selector: args.selector,
    value: args.value,
    navigatedTo,
    apiCalls,
    consoleErrors,
    a11yAfter,
  };
}

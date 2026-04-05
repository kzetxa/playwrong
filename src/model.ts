import type { BrowserContext } from "playwright";

/** A network request observed during page navigation or interaction. */
export interface ApiCall {
  method: string;
  url: string;
  statusCode: number;
  responseShape: Record<string, string> | null;
  /** Interaction id that triggered this call, if any. Absent for navigation-time calls. */
  triggeredBy?: string;
}

/** A link extracted from the accessibility tree. */
export interface A11yData {
  headings: string[];
  buttons: string[];
  inputs: string[];
  links: Array<{ text: string; href?: string }>;
  errors: string[];
  emptyStates: string[];
}

/** A recorded interaction with a page element. */
export interface Interaction {
  /** Stable id: `${path}::${action}::${selector}` */
  id: string;
  action: "click" | "fill" | "submit";
  /** A11y-based selector (role + name). */
  selector: string;
  /** For fill actions: the safe default value used. */
  value?: string;
  /** Path navigated to, if the interaction caused navigation. */
  navigatedTo?: string;
  /** API calls triggered by this interaction. */
  apiCalls: ApiCall[];
  /** Console errors triggered by this interaction. */
  consoleErrors: string[];
  /** A11y snapshot after interaction, if the page changed. */
  a11yAfter?: A11yData;
}

/** What the crawler discovers about a single page. */
export interface PageEntry {
  path: string;
  /** How many hops from a seed URL (seeds = 0). */
  depth: number;
  statusCode: number;
  consoleErrors: string[];
  failedRequests: string[];
  a11y: A11yData;
  /** API calls observed during navigation (not interaction-triggered). */
  apiCalls: ApiCall[];
  /** Hrefs discovered on this page. */
  linksFound: string[];
  /** Interactions performed during the interaction pass. */
  interactions: Interaction[];
}

/** The complete crawl output. */
export interface AppModel {
  timestamp: string;
  baseUrl: string;
  durationMs: number;
  pages: PageEntry[];
  /** Deduplicated union of all API calls across pages, by (method, pathname). */
  endpoints: ApiCall[];
}

/** Configuration for a crawl run. */
export interface CrawlConfig {
  baseUrl: string;
  seeds?: string[];
  maxPages?: number;
  maxDepth?: number;
  maxInteractions?: number;
  /** Set to false to skip the interaction pass (structural only). */
  interact?: boolean;
  cookie?: string;
  /** Hook that runs before any pages are visited. Use for auth setup. */
  beforeCrawl?: (context: BrowserContext) => Promise<void>;
  /** Regex patterns for buttons to skip (destructive/session-ending). */
  skipPatterns?: RegExp[];
  /** Regex patterns for high-priority buttons (likely state transitions). */
  priorityPatterns?: RegExp[];
}

/** Configuration for test generation. */
export interface GenerateConfig {
  model: AppModel;
  outputDir: string;
  baseUrl?: string;
  format?: "tests" | "specs";
  tiers?: Array<"health" | "api" | "interaction">;
}

/** A single regression or addition found by the diff. */
export interface DiffEntry {
  type: string;
  severity: "error" | "warning" | "info";
  [key: string]: unknown;
}

/** Output of comparing two AppModels. */
export interface DiffReport {
  regressions: DiffEntry[];
  additions: DiffEntry[];
  summary: { errors: number; warnings: number; info: number };
}

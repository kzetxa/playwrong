/** Configuration for the audit pipeline. */
export interface AuditConfig {
  /** Base URL of the target application (e.g. "https://g0vs1g.ai"). */
  baseUrl: string;
  /** API endpoint names to audit. Defaults to the standard set. */
  endpoints?: string[];
  /** Page paths to audit. Defaults to the standard set. */
  pages?: string[];
  /** Raw Cookie header value for authenticated requests (e.g. "session=abc123"). */
  cookie?: string;
}

/** Combined report from all three pipeline layers. */
export interface AuditReport {
  /** ISO timestamp of when the report was generated. */
  timestamp: string;
  /** Base URL that was audited. */
  baseUrl: string;
  /** Total pipeline execution time in milliseconds. */
  durationMs: number;
  /** Layer 1: API endpoint health results. */
  apiHealth: ApiAuditEntry[];
  /** Layer 2: Console errors and failed requests per page. */
  consoleErrors: PageConsoleReport[];
  /** Layer 3: Compressed accessibility tree per page. */
  accessibility: A11yPageReport[];
}

/** Result of auditing a single API endpoint. */
export interface ApiAuditEntry {
  /** The endpoint name (e.g. "health"). */
  endpoint: string;
  /** HTTP status code returned. */
  statusCode: number;
  /** Response time in milliseconds. */
  responseTimeMs: number;
  /** Summary of the response JSON shape (keys at top level), or null on error. */
  responseShape: Record<string, string> | null;
  /** Error message if the request failed, or null on success. */
  error: string | null;
}

/** Result of capturing console errors and failed requests for a single page. */
export interface PageConsoleReport {
  /** The page URL that was navigated to. */
  page: string;
  /** Console error messages captured on the page. */
  consoleErrors: string[];
  /** URLs of failed network requests. */
  failedRequests: string[];
}

/** Configuration for Layer 2 console capture. */
export interface ConsoleCaptureConfig {
  /** Base URL of the target application. */
  baseUrl: string;
  /** Page paths to navigate and capture errors from. */
  pages: string[];
  /** Raw Cookie header value for authenticated page access. */
  cookie?: string;
}

/** Default API endpoints to audit. */
export const DEFAULT_ENDPOINTS = [
  "health",
  "council/latest",
  "execute/proposals",
  "feedback/calibration",
  "broker/status",
  "public/stats",
] as const;

/** Default page paths to audit. */
export const DEFAULT_PAGES = [
  "/dashboard",
  "/council",
  "/explore",
  "/execute",
  "/feedback",
  "/settings",
] as const;

/** Configuration for Layer 3 accessibility tree extraction. */
export interface A11yExtractConfig {
  /** Base URL of the target application. */
  baseUrl: string;
  /** Page paths to extract accessibility trees from. */
  pages: string[];
  /** Raw Cookie header value for authenticated page access. */
  cookie?: string;
}

/** A link extracted from the accessibility tree. */
export interface A11yLink {
  /** Visible text of the link. */
  text: string;
  /** href attribute if available. */
  href?: string;
}

/** Compressed accessibility tree report for a single page. */
export interface A11yPageReport {
  /** The page URL that was analyzed. */
  page: string;
  /** Heading text content extracted from the a11y tree. */
  headings: string[];
  /** Button labels extracted from the a11y tree. */
  buttons: string[];
  /** Input labels extracted from the a11y tree. */
  inputs: string[];
  /** Links extracted from the a11y tree. */
  links: A11yLink[];
  /** Error indicators (alerts, aria-invalid, etc.). */
  errors: string[];
  /** Empty state indicators found on the page. */
  emptyStates: string[];
}

/** Injectable layer functions for the pipeline. */
export interface PipelineLayers {
  auditApi: (config: AuditConfig) => Promise<ApiAuditEntry[]>;
  captureConsole: (config: ConsoleCaptureConfig) => Promise<PageConsoleReport[]>;
  extractA11y: (config: A11yExtractConfig) => Promise<A11yPageReport[]>;
}

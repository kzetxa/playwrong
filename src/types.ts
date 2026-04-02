/** Configuration for the audit pipeline. */
export interface AuditConfig {
  /** Base URL of the target application (e.g. "https://g0vs1g.ai"). */
  baseUrl: string;
  /** API endpoint names to audit. Defaults to the standard set. */
  endpoints?: string[];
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

/** Default API endpoints to audit. */
export const DEFAULT_ENDPOINTS = [
  "health",
  "council",
  "execute",
  "feedback",
  "broker",
  "explore",
] as const;

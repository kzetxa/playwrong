import type { AuditConfig, ApiAuditEntry } from "../types.ts";
import { DEFAULT_ENDPOINTS } from "../types.ts";

/**
 * Layer 1: Fetch each API endpoint directly (no browser) and produce
 * a structured report entry per endpoint.
 */
export async function auditApiEndpoints(
  config: AuditConfig
): Promise<ApiAuditEntry[]> {
  const endpoints = config.endpoints ?? [...DEFAULT_ENDPOINTS];
  const results: ApiAuditEntry[] = [];

  for (const endpoint of endpoints) {
    const url = `${config.baseUrl}/api/${endpoint}`;
    const start = performance.now();

    try {
      const headers: Record<string, string> = {};
      if (config.cookie) headers["Cookie"] = config.cookie;
      const res = await fetch(url, { headers });
      const elapsed = performance.now() - start;

      let responseShape: Record<string, string> | null = null;
      let error: string | null = null;

      try {
        const body = await res.json();
        responseShape = summarizeShape(body);

        if (!res.ok) {
          error = extractErrorMessage(body) ?? `HTTP ${res.status}`;
        }
      } catch {
        // Response was not valid JSON
        if (!res.ok) {
          error = `HTTP ${res.status}`;
        }
      }

      if (!res.ok && !error) {
        error = `HTTP ${res.status}`;
      }

      results.push({
        endpoint,
        statusCode: res.status,
        responseTimeMs: Math.round(elapsed * 100) / 100,
        responseShape,
        error,
      });
    } catch (err) {
      const elapsed = performance.now() - start;
      results.push({
        endpoint,
        statusCode: 0,
        responseTimeMs: Math.round(elapsed * 100) / 100,
        responseShape: null,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return results;
}

/** Extract an error message from a JSON response body. */
export function extractErrorMessage(body: unknown): string | null {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  const obj = body as Record<string, unknown>;
  // Check common error-message field names
  for (const key of ["error", "message", "error_message", "detail"]) {
    if (typeof obj[key] === "string" && obj[key].length > 0) {
      return obj[key] as string;
    }
  }
  return null;
}

/** Summarize the shape of a JSON value as a Record<string, type>. */
export function summarizeShape(value: unknown): Record<string, string> {
  if (value === null) return { _root: "null" };
  if (Array.isArray(value)) return { _root: "array" };
  if (typeof value !== "object") return { _root: typeof value };

  const shape: Record<string, string> = {};
  for (const [key, val] of Object.entries(value)) {
    if (Array.isArray(val)) {
      shape[key] = "array";
    } else if (val === null) {
      shape[key] = "null";
    } else {
      shape[key] = typeof val;
    }
  }
  return shape;
}

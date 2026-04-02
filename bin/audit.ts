#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { runPipeline } from "../src/pipeline.ts";

const { values } = parseArgs({
  options: {
    "base-url": { type: "string" },
    token: { type: "string" },
    output: { type: "string" },
  },
  strict: true,
});

const baseUrl = values["base-url"];
const token = values.token ?? process.env.FOUNDER_TOKEN;
const outputPath = values.output;

if (!baseUrl) {
  console.error(
    "Usage: bun run bin/audit.ts --base-url <url> [--token <token>] [--output <path>]",
  );
  process.exit(1);
}

// --- Health-check wait ---

async function waitForHealth(
  url: string,
  maxRetries = 12,
  intervalMs = 5000,
): Promise<boolean> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return true;
    } catch {
      // connection refused, DNS failure, etc.
    }
    if (i < maxRetries - 1) {
      console.error(
        `Health check ${i + 1}/${maxRetries} failed, retrying in ${intervalMs / 1000}s...`,
      );
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }
  return false;
}

console.error(`Waiting for ${baseUrl} to become healthy...`);
const healthy = await waitForHealth(baseUrl);
if (!healthy) {
  console.error("Staging instance did not become healthy within 60s");
  process.exit(1);
}
console.error("Health check passed, starting audit...");

// --- Authenticate if token provided ---

let cookie: string | undefined;
if (token) {
  console.error("Authenticating with founder token...");
  const res = await fetch(`${baseUrl}/api/auth/founder-token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
    redirect: "manual",
  });

  const setCookie = res.headers.getSetCookie();
  if (setCookie.length > 0) {
    // Extract just the cookie key=value pairs, strip attributes
    cookie = setCookie
      .map((c) => c.split(";")[0]!)
      .join("; ");
    console.error("Authentication successful.");
  } else if (res.ok) {
    console.error("Warning: auth returned 200 but no Set-Cookie header.");
  } else {
    console.error(`Warning: auth failed with status ${res.status}, proceeding unauthenticated.`);
  }
}

// --- Run pipeline ---

const report = await runPipeline({ baseUrl, cookie });

// --- Output ---

const json = JSON.stringify(report, null, 2);
if (outputPath) {
  await Bun.write(outputPath, json);
  console.error(`Report written to ${outputPath}`);
} else {
  console.log(json);
}

// --- Exit code: 1 if any 5xx ---

const failures = report.apiHealth.filter((e) => e.statusCode >= 500);
if (failures.length > 0) {
  console.error(
    `\nCritical failures (${failures.length} endpoints with 5xx):`,
  );
  for (const f of failures) {
    console.error(`  - ${f.endpoint}: ${f.statusCode}`);
  }
  process.exit(1);
}

console.error(`\nAudit complete. ${report.apiHealth.length} endpoints checked, all healthy.`);

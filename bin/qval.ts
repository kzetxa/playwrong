#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const subcommand = process.argv[2];

if (subcommand === "crawl") {
  await runCrawl();
} else if (subcommand === "generate") {
  await runGenerate();
} else if (subcommand === "diff") {
  await runDiff();
} else {
  console.error("Usage: qval <crawl|generate|diff> [options]");
  console.error("");
  console.error("Commands:");
  console.error("  crawl     Crawl an app and produce an AppModel");
  console.error("  generate  Generate Playwright tests from an AppModel");
  console.error("  diff      Compare two AppModels for regressions");
  process.exit(1);
}

// --- crawl ---

async function runCrawl() {
  const { values } = parseArgs({
    args: process.argv.slice(3),
    options: {
      "base-url": { type: "string" },
      output: { type: "string" },
      "max-pages": { type: "string" },
      "max-depth": { type: "string" },
      "max-interactions": { type: "string" },
      "no-interact": { type: "boolean", default: false },
      seeds: { type: "string" },
      token: { type: "string" },
      cookie: { type: "string" },
    },
    strict: true,
  });

  const baseUrl = values["base-url"];
  if (!baseUrl) {
    console.error("Usage: qval crawl --base-url <url> [options]");
    process.exit(1);
  }

  const token = values.token ?? process.env.FOUNDER_TOKEN;

  // Handle token-based auth
  let cookie = values.cookie;
  if (token && !cookie) {
    console.error("Authenticating with founder token...");
    try {
      const res = await fetch(`${baseUrl}/api/auth/founder-token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        redirect: "manual",
      });
      const setCookie = res.headers.getSetCookie();
      if (setCookie.length > 0) {
        cookie = setCookie.map((c) => c.split(";")[0]!).join("; ");
        console.error("Authentication successful.");
      } else {
        console.error(`Warning: auth returned ${res.status} with no Set-Cookie header.`);
      }
    } catch (err) {
      console.error(`Warning: auth failed: ${err}`);
    }
  }

  const { crawl } = await import("../src/crawler.ts");

  const model = await crawl({
    baseUrl,
    seeds: values.seeds?.split(",").map((s) => s.trim()),
    maxPages: values["max-pages"] ? parseInt(values["max-pages"]) : undefined,
    maxDepth: values["max-depth"] ? parseInt(values["max-depth"]) : undefined,
    maxInteractions: values["max-interactions"] ? parseInt(values["max-interactions"]) : undefined,
    interact: !values["no-interact"],
    cookie,
  });

  const json = JSON.stringify(model, null, 2);
  if (values.output) {
    await Bun.write(values.output, json);
    console.error(`Model written to ${values.output}`);
  } else {
    console.log(json);
  }

  console.error(`\nCrawl complete. ${model.pages.length} pages, ${model.endpoints.length} endpoints discovered.`);
}

// --- generate ---

async function runGenerate() {
  const { values } = parseArgs({
    args: process.argv.slice(3),
    options: {
      model: { type: "string" },
      output: { type: "string", default: "tests/generated" },
      "base-url": { type: "string" },
      format: { type: "string", default: "tests" },
      tiers: { type: "string", default: "health,api,interaction" },
    },
    strict: true,
  });

  if (!values.model) {
    console.error("Usage: qval generate --model <path> [options]");
    process.exit(1);
  }

  const modelJson = await Bun.file(values.model).text();
  const model = JSON.parse(modelJson);

  const { generate } = await import("../src/generate.ts");

  const outputDir = values.output!;
  const format = values.format as "tests" | "specs";
  const tiers = values.tiers!.split(",").map((t) => t.trim()) as Array<"health" | "api" | "interaction">;

  const files = generate({
    model,
    outputDir,
    baseUrl: values["base-url"],
    format,
    tiers,
  });

  await mkdir(outputDir, { recursive: true });

  for (const [filename, content] of files) {
    const filepath = join(outputDir, filename);
    await Bun.write(filepath, content);
    console.error(`  Written: ${filepath}`);
  }

  console.error(`\nGenerated ${files.size} files in ${outputDir}`);
}

// --- diff ---

async function runDiff() {
  const { values } = parseArgs({
    args: process.argv.slice(3),
    options: {
      baseline: { type: "string" },
      current: { type: "string" },
      output: { type: "string" },
      "fail-on": { type: "string", default: "error" },
    },
    strict: true,
  });

  if (!values.baseline || !values.current) {
    console.error("Usage: qval diff --baseline <path> --current <path> [options]");
    process.exit(1);
  }

  const baselineJson = await Bun.file(values.baseline).text();
  const currentJson = await Bun.file(values.current).text();
  const baseline = JSON.parse(baselineJson);
  const current = JSON.parse(currentJson);

  const { diffModels, shouldFail } = await import("../src/diff.ts");

  const report = diffModels(baseline, current);
  const json = JSON.stringify(report, null, 2);

  if (values.output) {
    await Bun.write(values.output, json);
    console.error(`Diff report written to ${values.output}`);
  } else {
    console.log(json);
  }

  const { errors, warnings, info } = report.summary;
  console.error(`\nDiff: ${errors} error(s), ${warnings} warning(s), ${info} info`);

  const failOn = values["fail-on"] as "error" | "warning";
  if (shouldFail(report, failOn)) {
    process.exit(1);
  }
}

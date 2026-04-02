import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import type { Server } from "bun";
import { auditApiEndpoints } from "../src/layers/api-audit.ts";

let mockServer: Server;
let baseUrl: string;

beforeAll(() => {
  mockServer = Bun.serve({
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/api/health") {
        return Response.json({ status: "ok", uptime: 12345 });
      }
      return new Response("Not Found", { status: 404 });
    },
  });
  baseUrl = `http://localhost:${mockServer.port}`;
});

afterAll(() => {
  mockServer.stop();
});

describe("SC-1: api-health-check", () => {
  it("report entry contains status 200, response time > 0ms, and non-empty response shape", async () => {
    const report = await auditApiEndpoints({
      baseUrl,
      endpoints: ["health"],
    });

    expect(report).toBeArray();
    expect(report).toHaveLength(1);

    const entry = report[0]!;
    expect(entry.endpoint).toBe("health");
    expect(entry.statusCode).toBe(200);
    expect(entry.responseTimeMs).toBeGreaterThan(0);
    expect(entry.responseShape).toBeTruthy();
    expect(Object.keys(entry.responseShape as object).length).toBeGreaterThan(0);
  });
});

// @vitest-environment node
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { Router } from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { API_PREFIX } from "../../shared/account-api.js";
import { createApiApp } from "../src/app-base.js";
import { readConfig } from "../src/config/env.js";

const allowedOrigin = "https://library.example.test";
const config = readConfig({
  PORT: "8787",
  LIBFLOW_ALLOWED_ORIGINS: allowedOrigin,
  LIBFLOW_TRUST_PROXY_HOPS: "0",
});
const servers = [];
let baseUrl;
let webDirectory;

async function listen(app) {
  const server = createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  servers.push(server);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP test listener.");
  return `http://127.0.0.1:${address.port}`;
}

beforeAll(async () => {
  webDirectory = await mkdtemp(join(tmpdir(), "libflow-phase9-web-"));
  await writeFile(join(webDirectory, "index.html"), "<!doctype html><title>LibFlow</title>");
  await writeFile(join(webDirectory, "app.js"), "window.libflow = true;");
  baseUrl = await listen(
    createApiApp(config, Router(), {
      isReady: () => true,
      webRoot: webDirectory,
    }),
  );
});

afterAll(async () => {
  await Promise.all(
    servers.map(
      (server) =>
        new Promise((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve())),
        ),
    ),
  );
  await rm(webDirectory, { recursive: true, force: true });
});

describe("standalone Express API and production web host", () => {
  it("serves liveness independently from database readiness", async () => {
    const app = createApiApp(config, Router(), { isReady: () => false });
    const url = await listen(app);
    const response = await fetch(`${url}${API_PREFIX}/health/live`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", service: "libflow-360-api" });
  });

  it("returns ready when the readiness check succeeds", async () => {
    const response = await fetch(`${baseUrl}${API_PREFIX}/health/ready`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "ready" });
  });

  it("keeps the existing health URL as a readiness check", async () => {
    const response = await fetch(`${baseUrl}${API_PREFIX}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", service: "libflow-360-api" });
  });

  it("returns service unavailable when database readiness fails", async () => {
    const app = createApiApp(config, Router(), { isReady: () => false });
    const url = await listen(app);
    for (const endpoint of ["health", "health/ready"]) {
      const response = await fetch(`${url}${API_PREFIX}/${endpoint}`);
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ status: "unavailable" });
    }
  });

  it("returns JSON for an unknown API route instead of the SPA", async () => {
    const response = await fetch(`${baseUrl}${API_PREFIX}/missing`, {
      headers: { Accept: "text/html" },
    });
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toMatchObject({ code: "ROUTE_NOT_FOUND" });
  });

  it("serves routes mounted on the API router", async () => {
    const router = Router();
    router.get("/example", (_req, res) => res.json({ source: "express" }));
    const url = await listen(createApiApp(config, router));
    const response = await fetch(`${url}${API_PREFIX}/example`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ source: "express" });
  });

  it("echoes an explicitly allowed origin on API requests", async () => {
    const response = await fetch(`${baseUrl}${API_PREFIX}/health`, {
      headers: { Origin: allowedOrigin },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe(allowedOrigin);
  });

  it("allows the write verbs and CSRF header used by the REST client", async () => {
    const response = await fetch(`${baseUrl}${API_PREFIX}/example`, {
      method: "OPTIONS",
      headers: {
        Origin: allowedOrigin,
        "Access-Control-Request-Method": "PUT",
        "Access-Control-Request-Headers": "authorization,content-type,x-libflow-csrf",
      },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-methods")).toContain("PUT");
    expect(response.headers.get("access-control-allow-headers")).toContain("X-LibFlow-CSRF");
  });

  it("rejects browser requests from an unlisted origin", async () => {
    const response = await fetch(`${baseUrl}${API_PREFIX}/health`, {
      headers: { Origin: "https://attacker.example.test" },
    });
    expect(response.status).toBe(403);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("sets non-cacheable and nosniff response headers", async () => {
    const response = await fetch(`${baseUrl}${API_PREFIX}/health`);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-powered-by")).toBeNull();
  });

  it("serves production assets from Express", async () => {
    const response = await fetch(`${baseUrl}/app.js`);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("window.libflow");
  });

  it("serves the React shell for direct page navigation", async () => {
    const response = await fetch(`${baseUrl}/app/reports`, {
      headers: { Accept: "text/html" },
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("<title>LibFlow</title>");
  });

  it("never falls back to HTML for the socket endpoint", async () => {
    const response = await fetch(`${baseUrl}/socket.io/`, {
      headers: { Accept: "text/html" },
    });
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("application/json");
  });

  it("ignores unknown environment variables", () => {
    expect(readConfig({ UNKNOWN_SETTING: "unused" }).host).toBe("127.0.0.1");
  });

  it.each(["0", "65536", "8787.5", "invalid"])("rejects invalid port %s", (port) => {
    expect(() => readConfig({ PORT: port })).toThrow("PORT must be an integer");
  });
});

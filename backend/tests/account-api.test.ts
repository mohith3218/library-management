// @vitest-environment node
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { API_PREFIX } from "../../shared/account-api.ts";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config/env.ts";

const chiefId = "00000000-0000-4000-8000-000000000001";
const memberId = "00000000-0000-4000-8000-000000000002";
const coId = "00000000-0000-4000-8000-000000000003";
const createdId = "00000000-0000-4000-8000-000000000004";
const serviceKey = "fixture-service-role";
const publicKey = "fixture-publishable-key";
const allowedOrigin = "https://library.example.test";
const sampleMember = {
  name: "Test Teacher",
  email: "new@example.test",
  phone: "9000000000",
  password: "example-password",
  role: "teacher",
  department: "Academic services",
};
const proof = {
  identifier: "test-member",
  phone: "9000000001",
  pin: "0123",
  answer: "test answer",
  branch: "Test",
  newPassword: "replacement-password",
};

const profile = { status: "active", must_change_password: false };
const roles = new Map([
  [chiefId, "librarian"],
  [memberId, "student"],
  [coId, "co_librarian"],
]);
const testTokens = new Map([
  ["chief-token", chiefId],
  ["member-token", memberId],
  ["co-token", coId],
]);
const writes: Array<{ action: string; data?: Record<string, unknown> }> = [];
let failProfileWrite = false;

function reply(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(value));
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const parts: Buffer[] = [];
  for await (const part of req) parts.push(part);
  return parts.length ? JSON.parse(Buffer.concat(parts).toString("utf8")) : {};
}

async function supabaseFixture(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const bearer = req.headers.authorization;
  if (url.pathname === "/auth/v1/user") {
    const id = testTokens.get(bearer?.replace("Bearer ", "") ?? "");
    if (!id) return reply(res, 401, { msg: "Invalid fixture token" });
    return reply(res, 200, {
      id,
      email: id === memberId ? "member@example.test" : "staff@example.test",
    });
  }
  if (url.pathname === "/auth/v1/token") {
    const data = await readBody(req);
    if (
      req.headers.apikey !== publicKey ||
      data.email !== "member@example.test" ||
      data.password !== "correct-password"
    ) {
      return reply(res, 400, { msg: "Incorrect fixture credentials", code: "invalid_credentials" });
    }
    return reply(res, 200, {
      access_token: "fixture-token",
      refresh_token: "fixture-refresh",
      expires_in: 3600,
      user: { id: memberId, email: data.email },
    });
  }
  if (bearer !== `Bearer ${serviceKey}`)
    return reply(res, 403, { msg: "Fixture admin key required" });

  if (url.pathname === "/rest/v1/profiles" && req.method === "GET")
    return reply(res, 200, [profile]);
  if (url.pathname === "/rest/v1/user_roles") {
    const id = url.searchParams.get("user_id")?.slice(3) ?? "";
    return reply(res, 200, roles.has(id) ? [{ role: roles.get(id) }] : []);
  }
  if (url.pathname === "/rest/v1/rpc/recovery_question") {
    const data = await readBody(req);
    return reply(
      res,
      200,
      data.p_identifier === proof.identifier ? "What is your recovery question?" : null,
    );
  }
  if (url.pathname === "/rest/v1/rpc/verify_recovery") {
    const data = await readBody(req);
    return reply(
      res,
      200,
      data.p_identifier === proof.identifier &&
        data.p_pin === proof.pin &&
        data.p_answer === proof.answer &&
        data.p_phone === proof.phone &&
        data.p_branch === proof.branch
        ? memberId
        : null,
    );
  }
  if (url.pathname === "/auth/v1/admin/users" && req.method === "POST") {
    const data = await readBody(req);
    if (data.email === "taken@example.test") {
      res.setHeader("x-supabase-api-version", "2024-01-01");
      return reply(res, 422, {
        code: "email_exists",
        msg: "A user with this email address already exists.",
      });
    }
    writes.push({ action: "create", data });
    return reply(res, 200, { id: createdId });
  }
  if (url.pathname.startsWith("/auth/v1/admin/users/")) {
    const id = url.pathname.split("/").at(-1);
    if (req.method === "PUT")
      writes.push({ action: "set-password", data: { id, ...(await readBody(req)) } });
    if (req.method === "DELETE") writes.push({ action: "delete", data: { id } });
    return reply(res, 200, { id });
  }
  if (url.pathname === "/rest/v1/profiles" && req.method === "PATCH") {
    if (failProfileWrite) return reply(res, 500, { message: "private fixture diagnostic" });
    const id = url.searchParams.get("id")?.slice(3);
    writes.push({ action: "set-flag", data: { id, ...(await readBody(req)) } });
    return reply(res, 200, [{ id }]);
  }
  return reply(res, 404, { msg: "Unmapped fixture request" });
}

const servers: Server[] = [];
async function listen(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  servers.push(server);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP test listener.");
  return `http://127.0.0.1:${address.port}`;
}

let api: string;
let unconfigured: string;

beforeAll(async () => {
  const supabaseUrl = await listen(
    createServer((req, res) => {
      void supabaseFixture(req, res).catch(() => reply(res, 500, { msg: "Fixture error" }));
    }),
  );
  api = await listen(
    createServer(
      createApp(
        readConfig({
          SUPABASE_URL: supabaseUrl,
          LIBFLOW_SERVICE_ROLE_KEY: serviceKey,
          SUPABASE_PUBLISHABLE_KEY: publicKey,
          LIBFLOW_ALLOWED_ORIGINS: allowedOrigin,
        }),
      ),
    ),
  );
  unconfigured = await listen(createServer(createApp(readConfig({}))));
});

beforeEach(() => {
  writes.length = 0;
  profile.status = "active";
  profile.must_change_password = false;
  failProfileWrite = false;
});

afterAll(async () => {
  await Promise.all(
    servers.map(
      (server) =>
        new Promise<void>((resolve, reject) =>
          server.close((err) => (err ? reject(err) : resolve())),
        ),
    ),
  );
});

function request(
  path: string,
  { data, token, ...init }: RequestInit & { data?: object; token?: string } = {},
  base = api,
) {
  const headers = new Headers(init.headers);
  if (data) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(`${base}${API_PREFIX}${path}`, {
    ...init,
    headers,
    method: init.method ?? (data ? "POST" : "GET"),
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
}

describe("Express account API", () => {
  it("reports process health without contacting Supabase", async () => {
    const response = await request("/health", {}, unconfigured);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", service: "libflow-360-api" });
  });

  it("loads the recovery question using the existing RPC", async () => {
    const response = await request("/auth/recovery/question", {
      data: { identifier: " test-member " },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ question: "What is your recovery question?" });
  });

  it("verifies recovery proof before replacing the password and clearing the flag", async () => {
    expect(
      (await request("/auth/recovery/reset", { data: { ...proof, pin: "9999" } })).status,
    ).toBe(422);
    expect(writes).toEqual([]);
    const response = await request("/auth/recovery/reset", { data: proof });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(writes).toEqual([
      { action: "set-password", data: { id: memberId, password: proof.newPassword } },
      { action: "set-flag", data: { id: memberId, must_change_password: false } },
    ]);
  });

  it("creates members, drops fields outside the API contract and rejects a duplicate email", async () => {
    const response = await request("/members", {
      token: "co-token",
      data: { ...sampleMember, status: "active", category_id: 7 },
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true, userId: createdId });
    expect(writes[0]).toMatchObject({
      action: "create",
      data: {
        email: sampleMember.email,
        email_confirm: true,
        user_metadata: { role: "teacher", category_id: 7, department: sampleMember.department },
      },
    });
    expect(writes[0]?.data?.user_metadata).not.toHaveProperty("status");
    expect(
      (
        await request("/members", {
          token: "chief-token",
          data: {
            ...sampleMember,
            email: "taken@example.test",
          },
        })
      ).status,
    ).toBe(409);
    expect(writes).toHaveLength(1);
  });

  it("deletes a permitted member and protects the Chief Librarian", async () => {
    expect(
      (await request(`/members/${chiefId}`, { method: "DELETE", token: "co-token" })).status,
    ).toBe(403);
    expect(writes).toEqual([]);
    const response = await request(`/members/${memberId}`, {
      method: "DELETE",
      token: "chief-token",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(writes).toEqual([{ action: "delete", data: { id: memberId } }]);
  });

  it("sets forced change before changing a member password and keeps the result out of caches", async () => {
    failProfileWrite = true;
    expect(
      (await request(`/members/${memberId}/password-reset`, { method: "POST", token: "co-token" }))
        .status,
    ).toBe(503);
    expect(writes).toEqual([]);
    failProfileWrite = false;
    const response = await request(`/members/${memberId}/password-reset`, {
      method: "POST",
      token: "co-token",
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(body).toEqual({ ok: true, tempPassword: expect.stringMatching(/^LF!/) });
    expect(writes).toEqual([
      { action: "set-flag", data: { id: memberId, must_change_password: true } },
      { action: "set-password", data: { id: memberId, password: body.tempPassword } },
    ]);
  });

  it("reconfirms the current account password before deleting that account", async () => {
    expect(
      (
        await request("/account/deletion", {
          token: "chief-token",
          data: { password: "correct-password" },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await request("/account/deletion", {
          token: "member-token",
          data: { password: "wrong-password" },
        })
      ).status,
    ).toBe(403);
    expect(writes).toEqual([]);
    const response = await request("/account/deletion", {
      token: "member-token",
      data: { password: "correct-password" },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(writes).toEqual([{ action: "delete", data: { id: memberId } }]);
  });

  it("rejects missing sessions, ineligible accounts and unauthorized roles", async () => {
    const create = (token: string) => request("/members", { token, data: sampleMember });
    expect((await create("")).status).toBe(401);
    expect((await create("invalid-token")).status).toBe(401);
    expect((await create("member-token")).status).toBe(403);
    for (const status of ["pending", "suspended"]) {
      profile.status = status;
      expect((await create("co-token")).status).toBe(403);
    }
    profile.status = "active";
    profile.must_change_password = true;
    expect((await create("co-token")).status).toBe(403);
    expect(writes).toEqual([]);
  });

  it("returns controlled errors for invalid data, requests and unconfigured dependencies", async () => {
    expect(
      (
        await request("/members", {
          token: "chief-token",
          data: { ...sampleMember, role: "librarian" },
        })
      ).status,
    ).toBe(400);
    expect(
      (await request("/members/not-a-member-id", { method: "DELETE", token: "chief-token" }))
        .status,
    ).toBe(400);
    expect(
      (
        await request("/members", {
          token: "chief-token",
          data: { ...sampleMember, category_id: "7" },
        })
      ).status,
    ).toBe(400);
    const recovery = "/auth/recovery/reset";
    expect((await request(recovery, { method: "POST", body: "plain" })).status).toBe(415);
    const jsonHeaders = { "Content-Type": "application/json" };
    expect(
      (await request(recovery, { method: "POST", headers: jsonHeaders, body: "{" })).status,
    ).toBe(400);
    expect(
      (await request(recovery, { method: "POST", headers: jsonHeaders, body: " ".repeat(8200) }))
        .status,
    ).toBe(413);
    expect((await request("/unknown")).status).toBe(404);
    const missing = await request(
      "/auth/recovery/question",
      { data: { identifier: proof.identifier } },
      unconfigured,
    );
    expect(missing.status).toBe(503);
    expect(await missing.json()).toMatchObject({ ok: false, code: "SERVICE_NOT_CONFIGURED" });
    expect(writes).toEqual([]);
  });

  it("serves CORS preflight for an allowed origin and denies other origins", async () => {
    const response = await request("/members", {
      method: "OPTIONS",
      headers: {
        Origin: allowedOrigin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Authorization, Content-Type",
      },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(allowedOrigin);
    expect(response.headers.get("access-control-allow-credentials")).toBeNull();
    const denied = await request("/health", {
      headers: { Origin: "https://another.example.test" },
    });
    expect(denied.status).toBe(403);
    expect(denied.headers.get("access-control-allow-origin")).toBeNull();
    expect((await request("/health", { headers: { Origin: api } })).status).toBe(200);
  });

  it("rate limits anonymous recovery requests", async () => {
    const server = await listen(createServer(createApp(readConfig({}))));
    for (let i = 0; i < 10; i++) {
      expect(
        (
          await request(
            "/auth/recovery/question",
            { data: { identifier: proof.identifier } },
            server,
          )
        ).status,
      ).toBe(503);
    }
    const limited = await request(
      "/auth/recovery/question",
      { data: { identifier: proof.identifier } },
      server,
    );
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("connects the production frontend Axios client to the real Express routes", async () => {
    vi.stubEnv("VITE_API_BASE_URL", api + API_PREFIX);
    const { supabase } = await import("../../src/integrations/supabase/client.ts");
    const session = vi.spyOn(supabase.auth, "getSession");
    session.mockResolvedValue({ data: { session: null }, error: null });
    try {
      const { accountApi } = await import("../../src/integrations/supabase/account-api.ts");
      await expect(accountApi.recoveryQuestion({ identifier: proof.identifier })).resolves.toEqual({
        question: "What is your recovery question?",
      });
      await expect(accountApi.recoveryReset({ ...proof, pin: "9999" })).rejects.toThrow(
        "Details did not match.",
      );
      await expect(accountApi.createMember(sampleMember)).rejects.toThrow("Sign in to continue.");
      session.mockResolvedValue({
        data: {
          session: { access_token: "chief-token" } as import("@supabase/supabase-js").Session,
        },
        error: null,
      });
      await expect(accountApi.createMember(sampleMember)).resolves.toEqual({
        ok: true,
        userId: createdId,
      });
      await expect(accountApi.deleteMember({ userId: memberId })).resolves.toEqual({ ok: true });
    } finally {
      session.mockRestore();
      vi.unstubAllEnvs();
    }
  });
});

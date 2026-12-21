import { randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiApp } from "../../src/app-base.js";
import { jwtModels } from "../../src/auth/jwt-models.js";
import { jwtService } from "../../src/auth/jwt-service.js";
import { jwtConfig } from "../../src/auth/jwt-config.js";
import { readConfig } from "../../src/config/env.js";
import { mongoConfig, openMongo, prepareMongo } from "../../src/config/mongo.js";
import { jwtRoutes } from "../../src/routes/jwt-routes.js";
const origin = "https://libflow.example.test";
const secret = randomBytes(32).toString("hex");
const password = "test initial passphrase";
const replacement = "test replacement passphrase";
const mail = new Map();
const roles = ["librarian", "co_librarian", "teacher", "student"];
const ids = Object.fromEntries(roles.map((role) => [role, randomUUID()]));
let repl;
let database;
let models;
let service;
let server;
let url;
const config = {
  origin,
  secure: true,
  secret,
  bcryptCost: 4,
  async sendReset(email, link) {
    mail.set(email, link);
  },
};
beforeAll(async () => {
  repl = await MongoMemoryReplSet.create({
    binary: { version: process.env.MONGOMS_VERSION || "8.0.18" },
    replSet: { count: 1, ip: "127.0.0.1", storageEngine: "wiredTiger" },
    instanceOpts: [{ launchTimeout: 60_000, args: ["--wiredTigerCacheSizeGB", "0.25"] }],
  });
  database = await openMongo(mongoConfig(repl.getUri(), "libflow_jwt_test"));
  await prepareMongo(database);
  models = await jwtModels(database.db);
  service = await jwtService(database, models, config);
  const hash = await bcrypt.hash(password, 4);
  await database.models.users.insertMany(
    roles.map((role) => ({
      _id: ids[role],
      role,
      name: role,
      email: role + "@example.test",
      status: "active",
    })),
  );
  await models.credentials.insertMany(
    roles.map((role) => ({ _id: ids[role], verified: true, hash })),
  );
  await database.models.categories.create({ _id: 1, name: "Course" });
  await database.models.branches.create({
    _id: 2,
    categoryId: 1,
    name: "Branch",
    code: "BR",
    active: true,
  });
  await database.models.academicYears.create({
    _id: 3,
    categoryId: 1,
    yearNumber: 1,
    label: "Year 1",
  });
});
beforeEach(async () => {
  const app = createApiApp(
    readConfig({ LIBFLOW_APP_ORIGIN: origin }),
    jwtRoutes(database, service, config),
  );
  await new Promise((resolve, reject) => {
    server = app.listen(0, "127.0.0.1", (error) => (error ? reject(error) : resolve()));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test HTTP listener.");
  url = "http://127.0.0.1:" + address.port + "/api/v1/auth/jwt";
});
afterEach(async () => {
  if (server) await new Promise((resolve) => server.close(() => resolve()));
});
afterAll(async () => {
  await database?.db.close();
  await repl?.stop();
});
function get(path, token) {
  return fetch(url + path, { headers: token ? { Authorization: "Bearer " + token } : {} });
}
function post(path, payload = {}, headers = {}) {
  return fetch(url + path, {
    method: "POST",
    headers: {
      Origin: origin,
      "X-LibFlow-CSRF": "1",
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(payload),
  });
}
async function login(email, value = password) {
  const response = await post("/login", { email, password: value });
  expect(response.status).toBe(200);
  const header = response.headers.get("set-cookie");
  const { token } = await response.json();
  return { token, cookie: header.split(";")[0], header };
}
async function resetLink(email) {
  await vi.waitFor(() => expect(mail.has(email)).toBe(true));
  return new URLSearchParams(new URL(mail.get(email)).hash.slice(1)).get("reset");
}
async function assertUnverifiedEnrollment(email, expected) {
  const profile = await database.models.users.findOne({ email }).lean();
  expect(profile).toMatchObject(expected);
  const credential = await models.credentials.findById(profile._id).select("+hash").lean();
  expect(Boolean(credential?.hash)).toBe(true);
  expect(credential.verified).toBe(false);
  expect(credential.hash === password).toBe(false);
  expect(await bcrypt.compare(password, credential.hash)).toBe(true);
  return profile;
}
describe("JWT authentication over HTTP and an isolated MongoDB replica set", () => {
  it("permits initial Chief enrollment only once, requires email setup and leaves existing accounts intact", async () => {
    expect(
      await service.bootstrapChief({ email: "new-chief@example.test", name: "Synthetic Chief" }),
    ).toBe("already-configured");
    const isolated = await openMongo(mongoConfig(repl.getUri(), "libflow_initial_chief_test"));
    try {
      await prepareMongo(isolated);
      const authModels = await jwtModels(isolated.db);
      const auth = await jwtService(isolated, authModels, config);
      await isolated.models.users.create({
        _id: randomUUID(),
        email: "existing@example.test",
        name: "Existing Synthetic Teacher",
        role: "teacher",
        status: "active",
      });
      expect(
        await auth.bootstrapChief({ email: "existing@example.test", name: "Synthetic Chief" }),
      ).toBe("email-in-use");
      expect(
        (await isolated.models.users.findOne({ email: "existing@example.test" }).lean()).role,
      ).toBe("teacher");
      const outcomes = await Promise.all([
        auth.bootstrapChief({ email: "first-chief@example.test", name: "Synthetic Chief One" }),
        auth.bootstrapChief({ email: "second-chief@example.test", name: "Synthetic Chief Two" }),
      ]);
      expect(outcomes.filter((outcome) => outcome === "created")).toHaveLength(1);
      const chiefs = await isolated.models.users.find({ role: "librarian" }).lean();
      expect(chiefs).toHaveLength(1);
      const chief = chiefs[0];
      expect(chief.mustChangePassword).toBe(true);
      const credential = await authModels.credentials.findById(chief._id).select("+hash").lean();
      expect(credential.verified).toBe(false);
      expect(credential.hash === null).toBe(true);
      const preActivation = await auth.login(chief.email, password).then(
        () => "unexpected sign-in",
        (error) => error.code,
      );
      expect(preActivation).toBe("INVALID_CREDENTIALS");
      await auth.reset(await resetLink(chief.email), password);
      const signedIn = await auth.login(chief.email, password);
      const profile = await auth.access(signedIn.token);
      expect(profile).toMatchObject({
        _id: chief._id,
        role: "librarian",
        status: "active",
        mustChangePassword: false,
      });
      expect(await isolated.models.auditLogs.countDocuments({ action: "chief.enrolled" })).toBe(1);
      expect(
        await auth.bootstrapChief({
          email: "another@example.test",
          name: "Another Synthetic Chief",
        }),
      ).toBe("already-configured");
    } finally {
      await isolated.db.close();
    }
  });
  it("requires explicit initial Chief configuration and SMTP for production enrollment", () => {
    const env = { LIBFLOW_JWT_SECRET: secret, LIBFLOW_AUTH_ORIGIN: origin };
    expect(jwtConfig(env).chiefEnrollment).toBeUndefined();
    expect(() => jwtConfig({ ...env, LIBFLOW_BOOTSTRAP_CHIEF: "true" })).toThrow(
      /valid initial Chief/,
    );
    const enrollment = {
      ...env,
      LIBFLOW_BOOTSTRAP_CHIEF: "true",
      LIBFLOW_BOOTSTRAP_CHIEF_EMAIL: " Chief@Example.Test ",
      LIBFLOW_BOOTSTRAP_CHIEF_NAME: "Synthetic Chief",
    };
    expect(jwtConfig(enrollment).chiefEnrollment).toEqual({
      email: "chief@example.test",
      name: "Synthetic Chief",
    });
    expect(() => jwtConfig({ ...enrollment, NODE_ENV: "production" })).toThrow(/requires SMTP/);
    const passwordEnrollment = {
      ...enrollment,
      NODE_ENV: "production",
      LIBFLOW_AUTH_ACTIVATION_MODE: "password",
    };
    expect(() => jwtConfig(passwordEnrollment)).toThrow(/initial Chief Librarian password/);
    const configured = jwtConfig({
      ...passwordEnrollment,
      LIBFLOW_BOOTSTRAP_CHIEF_PASSWORD: password,
    });
    expect(configured.activationMode).toBe("password");
    expect(configured.chiefEnrollment.password === password).toBe(true);
  });
  it("supports existing and new password registrations without email while preserving approval and account restrictions", async () => {
    const isolated = await openMongo(mongoConfig(repl.getUri(), "libflow_password_mode_test"));
    let httpServer;
    try {
      await prepareMongo(isolated);
      const authModels = await jwtModels(isolated.db);
      const legacy = await jwtService(isolated, authModels, config);
      const teacherEmail = "password-old-teacher@example.test";
      await legacy.register({
        email: teacherEmail,
        password,
        programRole: "teacher",
        name: "Synthetic Teacher",
        phone: "9000000111",
        rollNumber: "P-OLD",
      });
      const oldProfile = await isolated.models.users.findOne({ email: teacherEmail }).lean();
      expect((await authModels.credentials.findById(oldProfile._id).lean()).verified).toBe(false);

      await isolated.models.categories.create({ _id: 1, name: "Synthetic category" });
      await isolated.models.branches.create({
        _id: 2,
        categoryId: 1,
        name: "Synthetic branch",
        code: "TEST",
        active: true,
      });
      await isolated.models.academicYears.create({
        _id: 3,
        categoryId: 1,
        yearNumber: 1,
        label: "Synthetic year",
      });
      const passwordConfig = {
        ...config,
        activationMode: "password",
        mailMode: "preview",
        sendReset: vi.fn(),
      };
      const auth = await jwtService(isolated, authModels, passwordConfig);
      expect(
        await auth.bootstrapChief({
          email: "password-chief@example.test",
          name: "Synthetic Chief",
          password,
        }),
      ).toBe("created");
      expect(
        await auth.bootstrapChief({
          email: "other-chief@example.test",
          name: "Other Synthetic Chief",
          password,
        }),
      ).toBe("already-configured");
      const app = createApiApp(
        readConfig({ LIBFLOW_APP_ORIGIN: origin }),
        jwtRoutes(isolated, auth, passwordConfig),
      );
      await new Promise((resolve, reject) => {
        httpServer = app.listen(0, "127.0.0.1", (error) => (error ? reject(error) : resolve()));
      });
      const base = "http://127.0.0.1:" + httpServer.address().port + "/api/v1/auth/jwt";
      const request = (path, body, headers = {}) =>
        fetch(base + path, {
          method: "POST",
          headers: {
            Origin: origin,
            "X-LibFlow-CSRF": "1",
            "Content-Type": "application/json",
            ...headers,
          },
          body: JSON.stringify(body),
        });
      const signIn = async (email, value = password) => {
        const response = await request("/login", { email, password: value });
        expect(response.status).toBe(200);
        const { token } = await response.json();
        const me = await fetch(base + "/me", { headers: { Authorization: "Bearer " + token } });
        expect(me.status).toBe(200);
        return {
          token,
          profile: await me.json(),
          cookie: response.headers.get("set-cookie").split(";")[0],
        };
      };
      expect(await (await fetch(base + "/options")).json()).toEqual({
        emailVerificationRequired: false,
        emailRecoveryAvailable: false,
      });
      const chief = await signIn("password-chief@example.test");
      expect(chief.profile.role).toBe("librarian");
      const teacher = await signIn(teacherEmail);
      expect(teacher.profile.role).toBe("teacher");
      expect((await authModels.credentials.findById(oldProfile._id).lean()).verified).toBe(false);
      const studentEmail = "password-student@example.test";
      const coEmail = "password-co@example.test";
      const inputs = [
        {
          email: studentEmail,
          programRole: "student",
          rollNumber: "P-STU",
          categoryId: 1,
          branchId: 2,
          yearId: 3,
        },
        { email: coEmail, programRole: "co_librarian", rollNumber: "P-CO" },
        { email: "password-new-teacher@example.test", programRole: "teacher", rollNumber: "P-NEW" },
      ];
      for (const input of inputs) {
        const response = await request("/register", {
          ...input,
          name: "Synthetic Member",
          phone: "9000000112",
          password,
        });
        expect(response.status).toBe(202);
        expect(await response.json()).toEqual({ accepted: true, emailVerificationRequired: false });
      }
      expect((await signIn(studentEmail)).profile.role).toBe("student");
      expect((await signIn("password-new-teacher@example.test")).profile.role).toBe("teacher");
      expect((await request("/login", { email: coEmail, password })).status).toBe(401);
      const chiefHeaders = { Authorization: "Bearer " + chief.token };
      const approvals = await (await fetch(base + "/approvals", { headers: chiefHeaders })).json();
      expect(approvals).toHaveLength(1);
      expect(
        (await request("/approvals/" + approvals[0].id, { approve: true }, chiefHeaders)).status,
      ).toBe(204);
      expect((await signIn(coEmail)).profile.role).toBe("co_librarian");
      expect(
        (await request("/login", { email: coEmail, password: "incorrect password" })).status,
      ).toBe(401);
      expect((await request("/recovery", { email: teacherEmail })).status).toBe(503);
      expect(passwordConfig.sendReset).not.toHaveBeenCalled();
      const resetResult = await auth
        .manageMember(chief.profile.id, teacher.profile.id, "reset")
        .then(
          () => "unexpected reset",
          (error) => error.code,
        );
      expect(resetResult).toBe("RECOVERY_UNAVAILABLE");
      await auth.changePassword(teacher.profile.id, password, replacement);
      const changed = await signIn(teacherEmail, replacement);
      expect((await request("/refresh", {}, { Cookie: changed.cookie })).status).toBe(200);
      await auth.manageMember(chief.profile.id, teacher.profile.id, "suspended");
      expect((await request("/login", { email: teacherEmail, password: replacement })).status).toBe(
        401,
      );
      expect(
        (await fetch(base + "/me", { headers: { Authorization: "Bearer " + changed.token } }))
          .status,
      ).toBe(401);
    } finally {
      if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
      await isolated.db.close();
    }
  });
  it("authenticates all roles and restricts owner and Chief Librarian resources", async () => {
    for (const role of roles) {
      const { token, header } = await login(role + "@example.test");
      expect(header).toMatch(/HttpOnly; Secure; SameSite=Strict/);
      expect(header).toContain("Path=/;");
      expect(header.startsWith("__Host-libflow_refresh=")).toBe(true);
      const current = await get("/me", token);
      expect(await current.json()).toEqual({
        id: ids[role],
        email: role + "@example.test",
        name: role,
        status: "active",
        role,
      });
      expect((await get("/profiles/" + ids[role], token)).status).toBe(200);
      const other = role === "student" ? "teacher" : "student";
      expect((await get("/profiles/" + ids[other], token)).status).toBe(403);
      expect((await get("/approvals", token)).status).toBe(role === "librarian" ? 200 : 403);
      if (role !== "librarian") {
        expect(
          (
            await post(
              "/approvals/" + ids.librarian,
              { approve: true },
              { Authorization: "Bearer " + token },
            )
          ).status,
        ).toBe(403);
      }
    }
    expect((await get("/me")).status).toBe(401);
    expect(await models.credentials.findById(ids.student).lean()).not.toHaveProperty("hash");
  });
  it("rotates refresh once across concurrent requests and revokes access on logout", async () => {
    const { token, cookie } = await login("student@example.test");
    const attempts = await Promise.all([
      post("/refresh", {}, { Cookie: cookie }),
      post("/refresh", {}, { Cookie: cookie }),
    ]);
    expect(attempts.map((res) => res.status).sort()).toEqual([200, 401]);
    const updated = attempts.find((res) => res.ok);
    const rotated = updated.headers.get("set-cookie").split(";")[0];
    expect(rotated).not.toBe(cookie);
    expect((await post("/logout", {}, { Cookie: rotated })).status).toBe(204);
    expect((await get("/me", token)).status).toBe(401);
    expect((await post("/refresh", {}, { Cookie: rotated })).status).toBe(401);
  });
  it("rejects invalid or expired JWTs and requests that fail CSRF checks", async () => {
    const { token, cookie } = await login("teacher@example.test");
    const claims = jwt.decode(token);
    const expired = jwt.sign({ ...claims, exp: 1 }, secret, { algorithm: "HS256" });
    const algorithm = jwt.sign(claims, secret, { algorithm: "HS384" });
    expect((await get("/me", expired)).status).toBe(401);
    expect((await get("/me", algorithm)).status).toBe(401);
    expect((await get("/me", token + "invalid")).status).toBe(401);
    expect((await post("/refresh", {}, { Cookie: cookie, "X-LibFlow-CSRF": "" })).status).toBe(403);
    expect(
      (await post("/logout", {}, { Cookie: cookie, Origin: "https://untrusted.example.test" }))
        .status,
    ).toBe(403);
    expect((await get("/me", token)).status).toBe(200);
    expect(
      (await fetch(url.replace("/jwt", "/recovery/question"), { method: "POST" })).status,
    ).toBe(404);
  });
  it("enrolls a student and requires verified email plus Chief approval for a Co-Librarian", async () => {
    const data = { name: "Synthetic Member", phone: "9000000091", password };
    const email = "enroll@example.test";
    const academicResponse = await get("/academics");
    expect(academicResponse.status).toBe(200);
    expect(await academicResponse.json()).toEqual({
      categories: [{ id: 1, name: "Course" }],
      branches: [{ id: 2, category_id: 1, name: "Branch", code: "BR", active: true }],
      years: [{ id: 3, category_id: 1, year_number: 1, label: "Year 1" }],
    });
    expect(
      (
        await post("/register", {
          ...data,
          email,
          programRole: "librarian",
          rollNumber: "forbidden",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await post("/register", {
          ...data,
          email,
          programRole: "student",
          rollNumber: "enroll-s",
          categoryId: 1,
          yearId: 3,
          branchId: 10,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await post("/register", {
          ...data,
          email,
          programRole: "student",
          rollNumber: "enroll-s",
          categoryId: 1,
          yearId: 3,
          branchId: 2,
        })
      ).status,
    ).toBe(202);
    await assertUnverifiedEnrollment(email, { status: "active", role: "student" });
    expect((await post("/login", { email, password })).status).toBe(401);
    expect((await post("/reset", { token: await resetLink(email), password })).status).toBe(204);
    await login(email);
    const co = "pending@example.test";
    expect(
      (
        await post("/register", {
          ...data,
          email: co,
          programRole: "co_librarian",
          rollNumber: "enroll-co",
        })
      ).status,
    ).toBe(202);
    const coProfile = await assertUnverifiedEnrollment(co, {
      status: "pending",
      role: null,
      requestedRole: "co_librarian",
    });
    expect((await post("/reset", { token: await resetLink(co), password })).status).toBe(204);
    expect((await post("/login", { email: co, password })).status).toBe(401);
    const chief = await login("librarian@example.test");
    const pending = await (await get("/approvals", chief.token)).json();
    expect(pending).toHaveLength(1);
    expect(pending[0].role).toBeNull();
    const chiefHeaders = { Authorization: "Bearer " + chief.token };
    expect(
      (await post("/approvals/" + ids.librarian, { approve: true }, chiefHeaders)).status,
    ).toBe(409);
    expect(
      (await post("/approvals/" + pending[0].id, { approve: true }, chiefHeaders)).status,
    ).toBe(204);
    const approved = await database.models.users.findById(coProfile._id).lean();
    expect(approved).toMatchObject({ status: "active", role: "co_librarian", requestedRole: null });
    await login(co);
  });
  it("enrolls a teacher and keeps repeated registration requests from creating duplicate accounts", async () => {
    const email = "enroll-teacher@example.test";
    const registration = {
      name: "Synthetic Teacher",
      email: " Enroll-Teacher@Example.Test ",
      phone: "9000000092",
      password,
      programRole: "teacher",
      rollNumber: "enroll-t",
    };
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await post("/register", registration);
      expect(response.status).toBe(202);
      expect(await response.json()).toEqual({ accepted: true, emailVerificationRequired: true });
    }
    const users = await database.models.users.find({ email }).lean();
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ role: "teacher", status: "active" });
    await assertUnverifiedEnrollment(email, { role: "teacher", status: "active" });
    const unverified = await post("/login", { email, password });
    expect(unverified.status).toBe(401);
    const genericError = await unverified.json();
    expect(genericError.code).toBe("INVALID_CREDENTIALS");
    const nonexistent = await post("/login", { email: "no-such-synthetic@example.test", password });
    expect(nonexistent.status).toBe(401);
    expect(await nonexistent.json()).toEqual(genericError);
    expect((await post("/reset", { token: await resetLink(email), password })).status).toBe(204);
    const verified = await models.credentials.findById(users[0]._id).select("+hash").lean();
    expect(verified.verified).toBe(true);
    expect(await bcrypt.compare(password, verified.hash)).toBe(true);
    const incorrect = await post("/login", { email, password: "incorrect password" });
    expect(incorrect.status).toBe(401);
    expect(await incorrect.json()).toEqual(genericError);
    await login(" ENROLL-TEACHER@EXAMPLE.TEST ");
  });
  it("returns generic recovery responses and consumes a reset link once, revoking all sessions", async () => {
    const email = "teacher@example.test";
    const first = await login(email);
    const second = await login(email);
    const known = await post("/recovery", { email });
    const unknown = await post("/recovery", { email: "unknown@example.test" });
    expect([known.status, await known.text()]).toEqual([unknown.status, await unknown.text()]);
    const token = await resetLink(email);
    const reset = await Promise.all([
      post("/reset", { token, password: replacement }),
      post("/reset", { token, password: replacement }),
    ]);
    expect(reset.map((response) => response.status).sort()).toEqual([204, 400]);
    for (const old of [first, second]) {
      expect((await get("/me", old.token)).status).toBe(401);
      expect((await post("/refresh", {}, { Cookie: old.cookie })).status).toBe(401);
    }
    expect((await post("/login", { email, password })).status).toBe(401);
    await login(email, replacement);
    const stored = await models.credentials.findById(ids.teacher).select("+hash").lean();
    expect(stored?.hash).not.toBe(replacement);
    expect(await bcrypt.compare(replacement, stored.hash)).toBe(true);
  });
  it("preserves imported UUIDs and blocks unenrolled and suspended accounts", async () => {
    const email = "imported@example.test";
    const _id = randomUUID();
    await database.models.users.create({
      _id,
      role: "teacher",
      status: "active",
      email,
      name: "Imported Synthetic",
    });
    expect((await post("/recovery", { email })).status).toBe(202);
    expect((await post("/login", { email, password })).status).toBe(401);
    expect(mail.has(email)).toBe(false);
    await models.credentials.create({ _id });
    expect((await post("/recovery", { email })).status).toBe(202);
    expect((await post("/reset", { token: await resetLink(email), password })).status).toBe(204);
    const { token, cookie } = await login(email);
    expect((await (await get("/me", token)).json()).id).toBe(_id);
    await database.models.users.updateOne({ _id }, { $set: { status: "suspended" } });
    expect((await get("/me", token)).status).toBe(401);
    expect((await post("/refresh", {}, { Cookie: cookie })).status).toBe(401);
  });
  it("confirms the current password before changing it and closes every session", async () => {
    const email = "co_librarian@example.test";
    const first = await login(email);
    const second = await login(email);
    const headers = { Authorization: "Bearer " + first.token };
    expect(
      (await post("/password", { oldPassword: "incorrect", password: replacement }, headers))
        .status,
    ).toBe(401);
    expect(
      (await post("/password", { oldPassword: password, password: replacement }, headers)).status,
    ).toBe(204);
    expect((await get("/me", first.token)).status).toBe(401);
    expect((await get("/me", second.token)).status).toBe(401);
    await login(email, replacement);
  });
  it("rate-limits repeated recovery requests uniformly", async () => {
    for (let attempt = 0; attempt < 8; attempt++) {
      expect((await post("/recovery", { email: "nonexistent@example.test" })).status).toBe(202);
    }
    const denied = await post("/recovery", { email: "student@example.test" });
    expect(denied.status).toBe(429);
    expect(denied.headers.get("retry-after")).toMatch(/^\d+$/);
  });
});

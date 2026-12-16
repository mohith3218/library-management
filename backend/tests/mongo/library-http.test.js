import { randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApiApp } from "../../src/app-base.js";
import { jwtModels } from "../../src/auth/jwt-models.js";
import { jwtService } from "../../src/auth/jwt-service.js";
import { readConfig } from "../../src/config/env.js";
import { mongoConfig, openMongo, prepareMongo } from "../../src/config/mongo.js";
import { addDays, libraryToday } from "../../src/models/library-values.js";
import { jwtRoutes } from "../../src/routes/jwt-routes.js";
import { libraryRoutes } from "../../src/routes/library-routes.js";
const origin = "https://library.example.test";
const password = "synthetic library passphrase";
const roles = ["librarian", "co_librarian", "teacher", "student"];
const ids = Object.fromEntries(roles.map((role) => [role, randomUUID()]));
const tokens = new Map();
const links = new Map();
let replica;
let database;
let server;
let base;
function call(path, method = "GET", token, data, csrf = "1") {
  return fetch(base + path, {
    method,
    headers: {
      Origin: origin,
      "X-LibFlow-CSRF": csrf,
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(data ? { "Content-Type": "application/json" } : {}),
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
}
const library = (role, path, method = "GET", data) =>
  call("/library" + path, method, tokens.get(role), data);
const login = (email) => call("/auth/jwt/login", "POST", undefined, { email, password });
async function catalogBook(title, totalCopies = 1) {
  expect(
    (
      await library("co_librarian", "/books", "POST", {
        title,
        author: "Synthetic Author",
        totalCopies,
      })
    ).status,
  ).toBe(204);
  const payload = await (await library("student", "/books?q=" + encodeURIComponent(title))).json();
  return payload.results[0].id;
}
const issuePayload = (bookId, memberId, issueDate = libraryToday()) => ({
  bookId,
  memberId,
  issueDate,
  requestId: randomUUID(),
});
beforeAll(async () => {
  replica = await MongoMemoryReplSet.create({
    binary: { version: process.env.MONGOMS_VERSION ?? "8.0.18" },
    replSet: { count: 1, ip: "127.0.0.1", storageEngine: "wiredTiger" },
    instanceOpts: [{ args: ["--wiredTigerCacheSizeGB", "0.25"] }],
  });
  database = await openMongo(mongoConfig(replica.getUri(), "phase5_library_test"));
  await prepareMongo(database);
  const config = {
    origin,
    secure: true,
    secret: randomBytes(32).toString("hex"),
    bcryptCost: 4,
    async sendReset(email, link) {
      links.set(email, link);
    },
  };
  const credentials = await jwtModels(database.db);
  const auth = await jwtService(database, credentials, config);
  const hash = await bcrypt.hash(password, config.bcryptCost);
  await database.models.users.insertMany(
    roles.map((role) => ({
      _id: ids[role],
      role,
      name: "Synthetic " + role,
      email: role + "@example.test",
      status: "active",
    })),
  );
  await credentials.credentials.insertMany(
    roles.map((role) => ({ _id: ids[role], verified: true, hash })),
  );
  const router = jwtRoutes(database, auth, config);
  router.use("/library", libraryRoutes(database, auth, config));
  const app = createApiApp(readConfig({ LIBFLOW_APP_ORIGIN: origin }), router);
  await new Promise((resolve, reject) => {
    server = app.listen(0, "127.0.0.1", (err) => (err ? reject(err) : resolve()));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test server.");
  base = "http://127.0.0.1:" + address.port + "/api/v1";
  for (const role of roles) {
    const response = await login(role + "@example.test");
    expect(response.status).toBe(200);
    tokens.set(role, (await response.json()).token);
  }
});
afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(() => resolve()));
  await database?.db.close();
  await replica?.stop();
});
describe("Express library endpoints with MongoDB", () => {
  it("validates JWT, roles, request bodies and catalogue writes", async () => {
    expect((await call("/library/books")).status).toBe(401);
    const book = { title: "Rest Catalogue", author: "Synthetic", totalCopies: 2 };
    for (const role of ["student", "teacher"]) {
      for (const path of ["/members", "/dashboard", "/reports/audit", "/fines", "/approvals"])
        expect((await library(role, path)).status).toBe(403);
      expect((await library(role, "/books", "POST", book)).status).toBe(403);
      expect((await library(role, "/profile")).status).toBe(200);
    }
    expect((await call("/library/books", "POST", tokens.get("librarian"), book, "")).status).toBe(
      403,
    );
    expect(
      (await library("librarian", "/books", "POST", { ...book, totalCopies: -1 })).status,
    ).toBe(400);
    const id = await catalogBook(book.title);
    expect((await library("librarian", "/books/" + id, "PUT", book)).status).toBe(204);
    expect(await database.models.books.findById(id).lean()).toMatchObject({
      totalCopies: 2,
      availableCopies: 2,
    });
    expect((await library("librarian", "/books/" + id, "DELETE")).status).toBe(204);
    expect(await (await library("student", "/books?q=Rest%20Catalogue")).json()).toMatchObject({
      total: 0,
    });
  });
  it("uses 15 and 30 days, renews once, and calculates and collects exactly ₹2 per day", async () => {
    const studentBook = await catalogBook("Student Loan");
    const teacherBook = await catalogBook("Teacher Loan");
    const issued = addDays(libraryToday(), -35);
    const studentData = issuePayload(studentBook, ids.student, issued);
    const studentLoan = await (await library("librarian", "/loans", "POST", studentData)).json();
    expect(studentLoan.due_date).toBe(addDays(issued, 15));
    const replay = await (await library("librarian", "/loans", "POST", studentData)).json();
    expect(replay).toMatchObject({ id: studentLoan.id });
    const teacherLoan = await (
      await library(
        "co_librarian",
        "/loans",
        "POST",
        issuePayload(teacherBook, ids.teacher, issued),
      )
    ).json();
    expect(teacherLoan).toMatchObject({ due_date: addDays(issued, 30) });
    expect((await library("teacher", "/loans/" + studentLoan.id + "/renew", "POST")).status).toBe(
      403,
    );
    expect(
      (await library("co_librarian", "/loans/" + studentLoan.id + "/renew", "POST")).status,
    ).toBe(204);
    expect(
      (await library("co_librarian", "/loans/" + studentLoan.id + "/renew", "POST")).status,
    ).toBe(409);
    expect((await library("librarian", "/books/" + studentBook, "DELETE")).status).toBe(409);
    const own = await (await library("student", "/me/loans?memberId=" + ids.teacher)).json();
    expect(own).toEqual([
      expect.objectContaining({ id: studentLoan.id, due_date: addDays(issued, 30) }),
    ]);
    const stats = await (await library("co_librarian", "/dashboard")).json();
    expect(stats).toMatchObject({ stats: { issued: 2, overdue: 2 } });
    const result = await library("librarian", "/loans/" + studentLoan.id + "/return", "POST", {});
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ fine: 10 });
    expect(
      await (await library("librarian", "/loans/" + studentLoan.id + "/return", "POST", {})).json(),
    ).toMatchObject({ fine: 10 });
    expect(await database.models.books.findById(studentBook).lean()).toMatchObject({
      availableCopies: 1,
    });
    const [fine] = await (await library("student", "/me/fines")).json();
    expect(fine?.amount).toBe(10);
    expect(await (await library("teacher", "/me/fines")).json()).toEqual([]);
    const path = "/fines/" + fine.id + "/collect";
    expect((await library("student", path, "POST", { mode: "cash" })).status).toBe(403);
    expect((await library("co_librarian", path, "POST", { mode: "cash" })).status).toBe(204);
    expect((await library("librarian", path, "POST", { mode: "upi" })).status).toBe(409);
    expect(await (await library("librarian", "/dashboard")).json()).toMatchObject({
      stats: { fines_collected: 10 },
    });
  });
  it("keeps stock and lending limits correct under concurrency and rolls back write failures", async () => {
    const single = await catalogBook("Contended Stock");
    const concurrent = await Promise.all(
      [ids.student, ids.teacher].map((member) =>
        library("librarian", "/loans", "POST", issuePayload(single, member)),
      ),
    );
    expect(concurrent.map((r) => r.status).sort()).toEqual([200, 409]);
    for (const response of concurrent) {
      if (response.ok) {
        const { id } = await response.json();
        expect((await library("librarian", "/loans/" + id + "/return", "POST", {})).status).toBe(
          200,
        );
      }
    }
    const titles = await Promise.all(
      ["Limit A", "Limit B", "Limit C", "Limit D"].map((title) => catalogBook(title)),
    );
    const attempts = await Promise.all(
      titles.map((book) => library("librarian", "/loans", "POST", issuePayload(book, ids.student))),
    );
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 200, 200, 409]);
    const rollback = await catalogBook("Rollback Stock");
    const before = await database.models.counters.findById("auditLogs").lean();
    await database.models.counters.updateOne(
      { _id: "auditLogs" },
      { $set: { value: Number.MAX_SAFE_INTEGER } },
    );
    try {
      expect(
        (await library("librarian", "/loans", "POST", issuePayload(rollback, ids.teacher))).status,
      ).toBe(503);
      expect(await database.models.books.findById(rollback).lean()).toMatchObject({
        availableCopies: 1,
      });
      expect(await database.models.transactions.countDocuments({ bookId: rollback })).toBe(0);
    } finally {
      await database.models.counters.updateOne(
        { _id: "auditLogs" },
        { $set: { value: before.value } },
      );
    }
  });
  it("manages academic categories, notifications, reports and fixed library settings", async () => {
    expect(
      (await library("co_librarian", "/categories", "POST", { name: "STAGING Course" })).status,
    ).toBe(204);
    expect(
      (await library("librarian", "/categories", "POST", { name: "staging course" })).status,
    ).toBe(409);
    const academic = await (await library("student", "/academics")).json();
    const categoryId = academic.categories[0].id;
    expect(
      (await library("librarian", "/categories/" + categoryId, "PUT", { name: "Renamed Course" }))
        .status,
    ).toBe(204);
    await database.models.branches.create({
      _id: 1,
      categoryId,
      name: "Test Branch",
      code: "BR",
      active: true,
    });
    expect((await library("librarian", "/categories/" + categoryId, "DELETE")).status).toBe(409);
    expect(
      (
        await library("co_librarian", "/settings", "PUT", {
          warningDaysBeforeDue: 4,
          dailyFinePaise: 0,
        })
      ).status,
    ).toBe(204);
    expect(await (await library("student", "/settings")).json()).toMatchObject({
      daily_fine_rate: 2,
      warning_days_before_due: 4,
    });
    expect((await library("student", "/settings", "PUT", { warningDaysBeforeDue: 0 })).status).toBe(
      403,
    );
    const announcement = { title: "Notice", body: "Synthetic library notice", priority: "NORMAL" };
    expect((await library("co_librarian", "/announcements", "POST", announcement)).status).toBe(
      204,
    );
    expect(await (await library("student", "/announcements")).json()).toEqual([
      expect.objectContaining(announcement),
    ]);
    expect(
      (
        await library("librarian", "/notifications", "POST", {
          userId: ids.teacher,
          title: "Private",
          message: "Teacher only",
        })
      ).status,
    ).toBe(204);
    expect(
      (
        await library("librarian", "/notifications", "POST", {
          userId: null,
          title: "All",
          message: "Broadcast",
        })
      ).status,
    ).toBe(204);
    const list = await (await library("teacher", "/notifications")).json();
    const privateId = list.find((n) => n.title === "Private").id;
    const broadcastId = list.find((n) => n.title === "All").id;
    expect(
      await (
        await library("student", "/notifications/read", "POST", { ids: [privateId, broadcastId] })
      ).json(),
    ).toEqual({ count: 1 });
    expect(await (await library("student", "/notifications/unread")).json()).toEqual({ count: 0 });
    expect(await (await library("teacher", "/notifications/unread")).json()).toEqual({ count: 2 });
    expect((await library("co_librarian", "/reports/backup")).status).toBe(403);
    const backup = await (await library("librarian", "/reports/backup")).text();
    expect(JSON.parse(backup)).toHaveProperty("transactions");
    expect(backup).not.toMatch(/refreshHash|password_credentials|\$2b\$/);
    const audit = await (await library("co_librarian", "/reports/audit")).json();
    expect(audit.map((x) => x.action)).toEqual(
      expect.arrayContaining([
        "report.exported",
        "fine.collected",
        "loan.returned",
        "settings.updated",
      ]),
    );
  });
  it("invites and suspends members, preserves Chief protection and revokes old JWTs", async () => {
    const email = "invited@example.test";
    const member = { name: "Invited", email, phone: "9999999999", role: "teacher" };
    expect((await library("co_librarian", "/members", "POST", member)).status).toBe(204);
    await vi.waitFor(() => expect(links.has(email)).toBe(true));
    expect((await login(email)).status).toBe(401);
    const token = new URLSearchParams(new URL(links.get(email)).hash.slice(1)).get("reset");
    expect((await call("/auth/jwt/reset", "POST", undefined, { token, password })).status).toBe(
      204,
    );
    const session = await (await login(email)).json();
    const [record] = await (await library("co_librarian", "/members?q=Invited")).json();
    const path = "/members/" + record.id;
    expect((await library("co_librarian", "/members/" + ids.librarian, "DELETE")).status).toBe(403);
    expect(
      (await library("co_librarian", path + "/status", "PUT", { status: "suspended" })).status,
    ).toBe(204);
    expect((await call("/library/profile", "GET", session.token)).status).toBe(401);
    expect(
      (await library("co_librarian", path + "/status", "PUT", { status: "active" })).status,
    ).toBe(204);
    expect((await call("/library/profile", "GET", session.token)).status).toBe(401);
    expect((await library("librarian", path + "/reset", "POST")).status).toBe(204);
    expect((await login(email)).status).toBe(401);
    expect((await library("co_librarian", path, "DELETE")).status).toBe(204);
    expect((await library("librarian", path + "/status", "PUT", { status: "active" })).status).toBe(
      404,
    );
  });
  it("requires the account owner's current password and preserves the Chief Librarian", async () => {
    const email = "self-close@example.test";
    expect(
      (
        await library("librarian", "/members", "POST", {
          name: "Synthetic Self Close",
          email,
          phone: "9000000002",
          role: "student",
        })
      ).status,
    ).toBe(204);
    await vi.waitFor(() => expect(links.has(email)).toBe(true));
    const setup = new URLSearchParams(new URL(links.get(email)).hash.slice(1)).get("reset");
    expect(
      (await call("/auth/jwt/reset", "POST", undefined, { token: setup, password })).status,
    ).toBe(204);
    const session = await (await login(email)).json();
    expect(
      (await call("/library/profile/close", "POST", session.token, { password: "incorrect" }))
        .status,
    ).toBe(401);
    expect((await call("/library/profile/close", "POST", session.token, { password })).status).toBe(
      204,
    );
    expect((await call("/library/profile", "GET", session.token)).status).toBe(401);
    expect((await login(email)).status).toBe(401);
    expect((await library("librarian", "/profile/close", "POST", { password })).status).toBe(403);
  });
});

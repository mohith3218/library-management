import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { once } from "node:events";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { LIBRARY_CHANGED, SOCKET_PATH } from "../../../shared/realtime.js";
import { createApiApp } from "../../src/app-base.js";
import { jwtModels } from "../../src/auth/jwt-models.js";
import { jwtService } from "../../src/auth/jwt-service.js";
import { readConfig } from "../../src/config/env.js";
import { mongoConfig, openMongo, prepareMongo } from "../../src/config/mongo.js";
import { addDays, libraryToday } from "../../src/models/library-values.js";
import { jwtRoutes } from "../../src/routes/jwt-routes.js";
import { libraryRoutes } from "../../src/routes/library-routes.js";
import { attachLibrarySocket } from "../../src/realtime/socket-server.js";

const { io } = createRequire(new URL("../../../frontend/package.json", import.meta.url))(
  "socket.io-client",
);
const config = {
  origin: "https://library.example.test",
  secret: randomBytes(32).toString("hex"),
  bcryptCost: 4,
  async sendReset() {},
};
const roles = ["librarian", "co_librarian", "teacher", "student"];
const ids = Object.fromEntries(roles.map((role) => [role, randomUUID()]));
const credentials = new Map();
const sockets = new Set();
const sessions = new Map();
let replica, database, service, realtime, base;
const password = "isolated socket password";

function openSocket(token, extra = {}) {
  const socket = io(base, {
    path: SOCKET_PATH,
    transports: ["websocket"],
    auth: { token, role: "librarian", userId: ids.librarian },
    extraHeaders: { Origin: config.origin },
    forceNew: true,
    autoConnect: false,
    reconnection: false,
    ...extra,
  });
  sockets.add(socket);
  return socket;
}
function attach(token, extra) {
  const socket = openSocket(token, extra);
  const topics = [];
  socket.on(LIBRARY_CHANGED, (message) => {
    expect(Object.keys(message)).toEqual(["topics"]);
    topics.push(...message.topics);
  });
  return { socket, topics };
}
function http(role, path, method = "GET", body) {
  return fetch(base + "/api/v1/library" + path, {
    method,
    headers: {
      Origin: config.origin,
      "X-LibFlow-CSRF": "1",
      Authorization: "Bearer " + credentials.get(role).token,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body && { body: JSON.stringify(body) }),
  });
}
const seen = (role, topic) =>
  vi.waitFor(() => expect(sessions.get(role).topics).toContain(topic), { timeout: 5000 });
const reset = () => {
  for (const { topics } of sessions.values()) topics.length = 0;
};
async function barrier() {
  expect(
    (
      await http("librarian", "/announcements", "POST", {
        title: "Stream checkpoint",
        body: "Synthetic public fixture",
        priority: "NORMAL",
      })
    ).status,
  ).toBe(204);
  await Promise.all(roles.map((role) => seen(role, "announcements")));
}

beforeAll(async () => {
  replica = await MongoMemoryReplSet.create({
    binary: { version: process.env.MONGOMS_VERSION ?? "8.0.18" },
    replSet: { count: 1, ip: "127.0.0.1", storageEngine: "wiredTiger" },
    instanceOpts: [{ args: ["--wiredTigerCacheSizeGB", "0.25"] }],
  });
  database = await openMongo(mongoConfig(replica.getUri(), "phase7_socket_test"));
  await prepareMongo(database);
  const models = await jwtModels(database.db);
  service = await jwtService(database, models, config);
  const hash = await bcrypt.hash(password, 4);
  for (const role of roles) {
    await database.models.users.create({
      _id: ids[role],
      status: "active",
      role,
      name: role,
      email: role + "@example.test",
    });
    await models.credentials.create({ _id: ids[role], hash, verified: true });
    credentials.set(role, await service.login(role + "@example.test", password));
  }
  const router = jwtRoutes(database, service, config);
  router.use("/library", libraryRoutes(database, service, config));
  const server = createServer(
    createApiApp(readConfig({ LIBFLOW_APP_ORIGIN: config.origin }), router),
  );
  realtime = attachLibrarySocket(server, database, service, config);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
  for (const role of roles) {
    const session = attach(credentials.get(role).token);
    sessions.set(role, session);
    await vi.waitFor(
      async () => {
        const connected = new Promise((resolve) => {
          session.socket.once("connect", () => resolve(true));
          session.socket.once("connect_error", () => resolve(false));
        });
        session.socket.connect();
        expect(await connected).toBe(true);
      },
      { timeout: 8000 },
    );
  }
});

afterAll(async () => {
  for (const socket of sockets) socket.disconnect();
  await realtime?.close();
  await database?.db.close();
  await replica?.stop();
});

it("rejects missing or invalid tokens, unapproved origins and client room requests", async () => {
  for (const token of [undefined, "invalid"]) {
    const socket = openSocket(token);
    const rejected = once(socket, "connect_error");
    socket.connect();
    expect((await rejected)[0].data.code).toBe("AUTH_REQUIRED");
  }
  const badOrigin = openSocket(credentials.get("student").token, {
    extraHeaders: { Origin: "https://wrong.example.test" },
  });
  const blocked = new Promise((resolve) => badOrigin.once("connect_error", resolve));
  badOrigin.connect();
  expect(await blocked).toBeInstanceOf(Error);
  const student = openSocket(credentials.get("student").token);
  const connected = once(student, "connect");
  student.connect();
  await connected;
  const removed = once(student, "disconnect");
  student.emit("join", "staff");
  expect((await removed)[0]).toBe("io server disconnect");
});

it("updates public stock and scopes committed issue, renewal, return and fine events", async () => {
  reset();
  expect(
    (
      await http("librarian", "/books", "POST", {
        title: "Socket fixture",
        author: "Synthetic",
        totalCopies: 1,
      })
    ).status,
  ).toBe(204);
  await Promise.all(roles.map((role) => seen(role, "books")));
  const book = await database.models.books.findOne({ title: "Socket fixture" }).lean();
  reset();
  const issued = await http("librarian", "/loans", "POST", {
    bookId: book._id,
    memberId: ids.student,
    issueDate: addDays(libraryToday(), -40),
    requestId: randomUUID(),
  });
  expect(issued.status).toBe(200);
  const loan = await issued.json();
  await seen("teacher", "books");
  expect(
    (await (await http("teacher", "/books?q=Socket")).json()).results[0].available_copies,
  ).toBe(0);
  await barrier();
  for (const role of ["librarian", "co_librarian", "student"]) await seen(role, "transactions");
  expect(sessions.get("teacher").topics).not.toContain("transactions");
  reset();
  expect((await http("librarian", "/loans/" + loan.id + "/renew", "POST")).status).toBe(204);
  await seen("student", "transactions");
  reset();
  expect((await http("co_librarian", "/loans/" + loan.id + "/return", "POST", {})).status).toBe(
    200,
  );
  await seen("teacher", "books");
  await barrier();
  await seen("student", "fines");
  expect(sessions.get("teacher").topics).not.toContain("fines");
  expect((await database.models.books.findById(book._id).lean()).availableCopies).toBe(1);
  const fine = await database.models.fines.findOne({ transactionId: loan.id }).lean();
  reset();
  expect(
    (await http("librarian", "/fines/" + fine._id + "/collect", "POST", { mode: "cash" })).status,
  ).toBe(204);
  await seen("student", "fines");
  expect((await database.models.fines.findById(fine._id).lean()).paid).toBe(true);
});

it("keeps private notifications, approval and administrative signals in their authorized rooms", async () => {
  reset();
  expect(
    (
      await http("librarian", "/notifications", "POST", {
        userId: ids.student,
        title: "Private",
        message: "Synthetic fixture",
      })
    ).status,
  ).toBe(204);
  const pending = randomUUID();
  await database.models.users.create({
    _id: pending,
    status: "pending",
    requestedRole: "co_librarian",
    name: "Synthetic applicant",
    email: "applicant@example.test",
  });
  await barrier();
  await seen("student", "notifications");
  await seen("librarian", "approvals");
  await seen("co_librarian", "audit");
  for (const role of ["teacher", "librarian", "co_librarian"])
    expect(sessions.get(role).topics).not.toContain("notifications");
  for (const role of ["teacher", "student", "co_librarian"])
    expect(sessions.get(role).topics).not.toContain("approvals");
  expect(sessions.get("student").topics).not.toContain("audit");
  reset();
  const notification = await database.models.notifications.findOne({ userId: ids.student }).lean();
  expect(
    (await http("student", "/notifications/read", "POST", { ids: [notification._id] })).status,
  ).toBe(200);
  await barrier();
  await seen("student", "notifications");
  expect(sessions.get("teacher").topics).not.toContain("notifications");
  reset();
  const approval = await fetch(base + "/api/v1/auth/jwt/approvals/" + pending, {
    method: "POST",
    headers: {
      Origin: config.origin,
      "X-LibFlow-CSRF": "1",
      "Content-Type": "application/json",
      Authorization: "Bearer " + credentials.get("librarian").token,
    },
    body: JSON.stringify({ approve: true }),
  });
  expect(approval.status).toBe(204);
  await seen("librarian", "approvals");
  await seen("co_librarian", "members");
  expect(await database.models.users.findById(pending).lean()).toMatchObject({
    status: "active",
    role: "co_librarian",
  });
  reset();
  expect(
    (
      await http("librarian", "/notifications", "POST", {
        userId: null,
        title: "Broadcast",
        message: "Synthetic fixture",
      })
    ).status,
  ).toBe(204);
  await Promise.all(roles.map((role) => seen(role, "notifications")));
});

it("does not broadcast writes from a rolled-back transaction", async () => {
  reset();
  await expect(
    database.db.transaction(async (session) => {
      await database.models.books.create(
        [
          {
            _id: 9999,
            title: "Uncommitted",
            author: "Fixture",
            totalCopies: 1,
            availableCopies: 1,
          },
        ],
        { session },
      );
      throw Error("synthetic rollback");
    }),
  ).rejects.toThrow("synthetic rollback");
  await barrier();
  expect(sessions.get("student").topics).not.toContain("books");
  expect(await database.models.books.exists({ _id: 9999 })).toBeNull();
});

it("reconnects after transport loss and disconnects expired, revoked and suspended sessions", async () => {
  const transient = openSocket(credentials.get("teacher").token, {
    reconnection: true,
    reconnectionDelay: 20,
  });
  const first = once(transient, "connect");
  transient.connect();
  await first;
  const reconnected = once(transient, "connect");
  transient.io.engine.close();
  await reconnected;

  const { sub, sid, iss, aud } = jwt.decode(credentials.get("teacher").token);
  const short = jwt.sign({ sub, sid, iss, aud, kind: "access" }, config.secret, { expiresIn: 3 });
  const expiring = openSocket(short);
  const connected = once(expiring, "connect");
  expiring.connect();
  await connected;
  expect((await once(expiring, "disconnect"))[0]).toBe("io server disconnect");

  const extra = await service.login("student@example.test", password);
  const revoked = openSocket(extra.token);
  const ready = once(revoked, "connect");
  revoked.connect();
  await ready;
  const loggedOut = once(revoked, "disconnect");
  await service.logout(extra.refresh);
  await loggedOut;
  const stale = openSocket(extra.token);
  const rejected = once(stale, "connect_error");
  stale.connect();
  expect((await rejected)[0].data.code).toBe("AUTH_REQUIRED");

  const teacher = sessions.get("teacher").socket;
  const suspended = once(teacher, "disconnect");
  expect(
    (await http("librarian", "/members/" + ids.teacher + "/status", "PUT", { status: "suspended" }))
      .status,
  ).toBe(204);
  await suspended;
});

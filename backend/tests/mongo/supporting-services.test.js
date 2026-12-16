import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import bcrypt from "bcrypt";
import { Router } from "express";
import sharp from "sharp";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createApiApp } from "../../src/app-base.js";
import { jwtModels } from "../../src/auth/jwt-models.js";
import { jwtService } from "../../src/auth/jwt-service.js";
import { readConfig } from "../../src/config/env.js";
import { mongoConfig, openMongo, prepareMongo } from "../../src/config/mongo.js";
import { addDays, libraryToday } from "../../src/models/library-values.js";
import { createLoanReminders, processLoanMail } from "../../src/jobs/library-deliveries.js";
import { attachLibrarySocket } from "../../src/realtime/socket-server.js";
import { libraryRoutes } from "../../src/routes/library-routes.js";
import { cleanCoverAssets } from "../../src/services/book-covers.js";
import { createCoverStorage, maxCoverBytes } from "../../src/services/cover-storage.js";
import { LIBRARY_CHANGED, SOCKET_PATH } from "../../../shared/realtime.js";

const { io } = createRequire(new URL("../../../frontend/package.json", import.meta.url))(
  "socket.io-client",
);
const config = {
  origin: "https://library.example.test",
  secret: randomBytes(32).toString("hex"),
  bcryptCost: 4,
  async sendReset() {},
};
const password = "synthetic supporting services password";
const today = libraryToday();
const ids = Object.fromEntries(["staff", "member", "other"].map((role) => [role, randomUUID()]));
const tokens = {};
let replica, database, socketServer, base, storage, cloudPut, cloudRemove, png;
const clients = [];

function call(role, path, method = "GET", body) {
  const json = body && !(body instanceof FormData) && typeof body !== "string";
  return fetch(base + "/api/v1/library" + path, {
    method,
    headers: {
      Origin: config.origin,
      "X-LibFlow-CSRF": "1",
      ...(role && { Authorization: "Bearer " + tokens[role] }),
      ...(json && { "Content-Type": "application/json" }),
    },
    ...(body && { body: json ? JSON.stringify(body) : body }),
  });
}
function form(bytes = png, type = "image/png") {
  const data = new FormData();
  data.append("cover", new Blob([bytes], { type }), "test-cover");
  return data;
}
async function newBook(title) {
  expect(
    (await call("staff", "/books", "POST", { title, author: "Synthetic", totalCopies: 4 })).status,
  ).toBe(204);
  return (await database.models.books.findOne({ title }).lean())._id;
}
async function connect(role) {
  const socket = io(base, {
    path: SOCKET_PATH,
    transports: ["websocket"],
    forceNew: true,
    autoConnect: false,
    extraHeaders: { Origin: config.origin },
    auth: { token: tokens[role] },
    reconnection: false,
  });
  clients.push(socket);
  await vi.waitFor(
    async () => {
      const result = new Promise((resolve) => {
        const ready = () => {
          socket.off("connect_error", failed);
          resolve(true);
        };
        const failed = () => {
          socket.off("connect", ready);
          resolve(false);
        };
        socket.once("connect", ready).once("connect_error", failed);
      });
      socket.connect();
      expect(await result).toBe(true);
    },
    { timeout: 10000 },
  );
  return socket;
}

beforeAll(async () => {
  replica = await MongoMemoryReplSet.create({
    binary: { version: process.env.MONGOMS_VERSION ?? "8.0.18" },
    replSet: { count: 1, ip: "127.0.0.1", storageEngine: "wiredTiger" },
    instanceOpts: [{ args: ["--wiredTigerCacheSizeGB", "0.25"] }],
  });
  database = await openMongo(mongoConfig(replica.getUri(), "phase8_services_test"));
  await prepareMongo(database);
  const models = await jwtModels(database.db);
  const auth = await jwtService(database, models, config);
  const hash = await bcrypt.hash(password, 4);
  for (const [label, id] of Object.entries(ids)) {
    const email = label + "@example.test";
    await database.models.users.create({
      _id: id,
      name: label,
      email,
      status: "active",
      role: label === "staff" ? "librarian" : "student",
    });
    await models.credentials.create({ _id: id, hash, verified: true });
    tokens[label] = (await auth.login(email, password)).token;
  }
  png = await sharp({ create: { width: 8, height: 12, channels: 3, background: "#700020" } })
    .png()
    .toBuffer();
  storage = createCoverStorage(database.models, {});
  cloudPut = vi.fn();
  cloudRemove = vi.fn();
  storage.stores.cloudinary = { put: cloudPut, remove: cloudRemove, read: vi.fn() };
  const router = libraryRoutes(database, auth, config, storage);
  const parent = createApiApp(
    readConfig({ LIBFLOW_APP_ORIGIN: config.origin }),
    Router().use("/library", router),
  );
  const server = createServer(parent);
  socketServer = attachLibrarySocket(server, database, auth, config);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
});

afterAll(async () => {
  for (const client of clients) client.disconnect();
  await socketServer?.close();
  await database?.db.close();
  await replica?.stop();
});

it("detects upcoming and overdue loans, deduplicates concurrent scans, and signals only the member", async () => {
  const member = await connect("member");
  const other = await connect("other");
  const otherEvents = [];
  other.on(LIBRARY_CHANGED, (message) => otherEvents.push(...message.topics));
  const memberEvents = [];
  member.on(LIBRARY_CHANGED, (message) => memberEvents.push(...message.topics));
  const bookIds = [
    await newBook("Upcoming fixture"),
    await newBook("Overdue fixture"),
    await newBook("Outside window fixture"),
  ];
  await database.models.settings.updateOne(
    { _id: "library" },
    { $set: { warningDaysBeforeDue: 1 } },
    { upsert: true },
  );
  await database.models.transactions.insertMany(
    [
      { _id: 100, dueDate: addDays(today, 1) },
      { _id: 101, dueDate: addDays(today, -1) },
      { _id: 102, dueDate: addDays(today, 2) },
    ].map(({ _id, dueDate }, index) => ({
      _id,
      bookId: bookIds[index],
      memberId: index === 2 ? ids.other : ids.member,
      issueDate: addDays(today, -20),
      dueDate,
      status: "issued",
    })),
  );
  const result = await Promise.all([
    createLoanReminders(database, today),
    createLoanReminders(database, today),
  ]);
  expect(result.reduce((a, b) => a + b)).toBe(2);
  expect(await createLoanReminders(database, today)).toBe(0);
  expect(
    await database.models.emailDeliveries.countDocuments({
      kind: { $in: ["upcoming", "overdue"] },
    }),
  ).toBe(2);
  expect(await database.models.fines.countDocuments()).toBe(0);
  await vi.waitFor(
    () => expect(memberEvents.filter((topic) => topic === "notifications")).toHaveLength(2),
    { timeout: 8000 },
  );
  expect(otherEvents).not.toContain("notifications");
  const delivery = await (await call("member", "/notifications")).json();
  expect(delivery).toHaveLength(2);
});

it("reclaims expired leases and retries provider failures without logging private data", async () => {
  const now = new Date();
  const log = vi.fn();
  const fail = vi.fn().mockRejectedValue(new Error("PRIVATE provider detail"));
  await database.models.emailDeliveries.updateOne(
    { _id: "overdue:101:" + addDays(today, -1) },
    {
      $set: { status: "sending", claim: "stale", nextAttemptAt: new Date(+now - 1) },
    },
  );
  expect(await processLoanMail(database, fail, { log, clock: () => now })).toBe(2);
  expect(fail).toHaveBeenCalledTimes(2);
  expect(log.mock.calls.flat()).toEqual(["Library mail retry.", "Library mail retry."]);
  const sender = vi.fn().mockResolvedValue("previewed");
  const later = () => new Date(+now + 61_000);
  const results = await Promise.all([
    processLoanMail(database, sender, { log, clock: later }),
    processLoanMail(database, sender, { log, clock: later }),
  ]);
  expect(results.reduce((a, b) => a + b)).toBe(2);
  expect(sender).toHaveBeenCalledTimes(2);
  expect(
    await database.models.emailDeliveries.countDocuments({ status: "previewed", attempts: 2 }),
  ).toBe(2);
});

it("queues one issue, return and fine-payment confirmation with the existing circulation rules", async () => {
  const bookId = await newBook("Mail transactions");
  const issued = await call("staff", "/loans", "POST", {
    bookId,
    memberId: ids.other,
    issueDate: addDays(today, -20),
    requestId: randomUUID(),
  });
  expect(issued.status).toBe(200);
  const { id } = await issued.json();
  for (const _attempt of [1, 2])
    expect((await call("staff", `/loans/${id}/return`, "POST", {})).status).toBe(200);
  const fine = await database.models.fines.findOne({ transactionId: id }).lean();
  expect(fine.amountPaise).toBe(1000);
  expect((await call("staff", `/fines/${fine._id}/collect`, "POST", { mode: "cash" })).status).toBe(
    204,
  );
  const deliveries = await database.models.emailDeliveries.find({ loanId: id }).lean();
  expect(deliveries.map((item) => item.kind).sort()).toEqual(["fine-paid", "issued", "returned"]);
});

it("rejects unauthorized, spoofed, oversized, and malformed cover uploads", async () => {
  const id = await newBook("Cover permissions");
  const path = `/books/${id}/cover`;
  expect((await call(null, path, "PUT", form())).status).toBe(401);
  expect((await call("member", path, "PUT", form())).status).toBe(403);
  expect((await call("staff", path, "PUT", {})).status).toBe(415);
  expect((await call("staff", path, "PUT", form(Buffer.from("fake"), "image/png"))).status).toBe(
    400,
  );
  expect((await call("staff", path, "PUT", form(Buffer.alloc(maxCoverBytes + 1)))).status).toBe(
    413,
  );
  const duplicateFiles = form();
  duplicateFiles.append("extra", new Blob([png], { type: "image/png" }), "extra");
  expect((await call("staff", path, "PUT", duplicateFiles)).status).toBe(400);
  expect(await database.models.coverAssets.countDocuments()).toBe(0);
});

it("stores normalized images and replaces and removes covers while preserving book data", async () => {
  const id = await newBook("Cover lifecycle");
  const path = `/books/${id}/cover`;
  const first = await call("staff", path, "PUT", form());
  expect(first.status).toBe(200);
  const { coverAssetId } = await first.json();
  const image = await call("member", path);
  expect(image.headers.get("content-type")).toBe("image/webp");
  expect((await sharp(Buffer.from(await image.arrayBuffer())).metadata()).format).toBe("webp");
  const second = await call("staff", path, "PUT", form());
  expect(second.status).toBe(200);
  const replacement = (await second.json()).coverAssetId;
  expect(replacement).not.toBe(coverAssetId);
  expect(await database.models.coverAssets.findById(coverAssetId).lean()).toMatchObject({
    state: "obsolete",
  });
  expect((await call("staff", path, "DELETE")).status).toBe(204);
  expect((await call("member", path)).status).toBe(404);
  expect(await database.models.books.findById(id).lean()).toMatchObject({
    title: "Cover lifecycle",
    availableCopies: 4,
  });
  await cleanCoverAssets(database.models, storage, new Date(Date.now() + 1000));
  expect(await database.models.coverAssets.countDocuments()).toBe(0);
});

it("keeps the previous cover on provider failure and queues cleanup when the database write fails", async () => {
  const id = await newBook("Cloud consistency");
  const path = `/books/${id}/cover`;
  const stored = (await (await call("staff", path, "PUT", form())).json()).coverAssetId;
  storage.mode = "cloudinary";
  try {
    cloudPut.mockRejectedValueOnce(new Error("private Cloudinary details"));
    const failed = await call("staff", path, "PUT", form());
    expect(failed.status).toBe(503);
    expect(await failed.text()).not.toContain("private Cloudinary");
    cloudPut.mockImplementationOnce(async () => {
      // Simulate a concurrent archive after the provider accepted the image.
      await database.models.books.updateOne({ _id: id }, { $set: { archivedAt: new Date() } });
    });
    expect((await call("staff", path, "PUT", form())).status).toBe(404);
    expect(await database.models.books.findById(id).lean()).toMatchObject({ coverAssetId: stored });
    await cleanCoverAssets(database.models, storage, new Date(Date.now() + 601_000));
    expect(cloudRemove).toHaveBeenCalledTimes(2);
    expect(await database.models.coverAssets.countDocuments({ storage: "cloudinary" })).toBe(0);
  } finally {
    storage.mode = "mongo";
  }
});

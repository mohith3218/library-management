import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { mongoConfig, openMongo, prepareMongo } from "../../src/config/mongo.js";
import { createApp } from "../../src/app.js";
import { readConfig } from "../../src/config/env.js";
import {
  applyPostgresSnapshot,
  planPostgresSnapshot,
} from "../../src/migration/postgres-snapshot.js";
import { mongoAccountRepository } from "../../src/models/mongo-account-repository.js";
import { mongoCatalogueRepository } from "../../src/models/mongo-catalogue-repository.js";
import { mongoCirculationRepository } from "../../src/models/mongo-circulation-repository.js";
import { mongoLibraryRepository } from "../../src/models/mongo-library-repository.js";
import { defaultRules } from "../../src/models/library-values.js";
import {
  chief,
  pending,
  snapshotFixture,
  student,
  teacher,
  timestamp,
} from "./snapshot-fixture.js";
let repl;
let mongo;
const issueDate = "2026-12-01";
beforeAll(async () => {
  repl = await MongoMemoryReplSet.create({
    binary: { version: process.env.MONGOMS_VERSION || "8.0.18" },
    replSet: { count: 1, ip: "127.0.0.1", storageEngine: "wiredTiger" },
    instanceOpts: [{ args: ["--wiredTigerCacheSizeGB", "0.25"] }],
  });
});
beforeEach(async () => {
  mongo = await openMongo(
    mongoConfig(repl.getUri(), `libflow_test_${randomUUID().replaceAll("-", "")}`),
  );
  await prepareMongo(mongo);
});
afterEach(async () => {
  await mongo?.db.close();
});
afterAll(async () => {
  await repl?.stop();
});
async function seed() {
  await mongo.models.users.create([
    {
      _id: chief,
      role: "librarian",
      status: "active",
      name: "Test Librarian",
      email: "librarian@example.test",
    },
    {
      _id: student,
      role: "student",
      status: "active",
      name: "Test Student",
      email: "student@example.test",
      rollNumber: "TEST-A",
      phone: "9000000001",
      categoryId: 1,
      branchId: 4,
      yearId: 7,
    },
    {
      _id: teacher,
      role: "teacher",
      status: "active",
      name: "Test Teacher",
      email: "teacher@example.test",
    },
    {
      _id: pending,
      role: "teacher",
      requestedRole: "co_librarian",
      status: "pending",
      name: "Test Applicant",
      email: "applicant@example.test",
    },
  ]);
  await mongo.models.categories.create({ _id: 1, name: "Academic" });
  await mongo.models.branches.create({ _id: 4, categoryId: 1, name: "Test Branch", code: "TB" });
  await mongo.models.academicYears.create({
    _id: 7,
    categoryId: 1,
    yearNumber: 1,
    label: "Year 1",
  });
}
function addBook(title, totalCopies = 1) {
  return mongoCatalogueRepository(mongo).createBook(chief, {
    title,
    author: "Test author",
    category: null,
    totalCopies,
  });
}
async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP listener.");
  return `http://127.0.0.1:${address.port}`;
}
describe("MongoDB repositories and migration", () => {
  it("connects to an isolated replica set and builds schema constraints and unique indexes", async () => {
    expect((await mongo.db.db.admin().command({ hello: 1 })).setName).toBeTruthy();
    await seed();
    await expect(
      mongo.models.users.create({
        _id: randomUUID(),
        email: "STUDENT@example.test",
        name: "Duplicate",
        role: "student",
        status: "active",
      }),
    ).rejects.toMatchObject({ code: 11000 });
    await expect(
      mongo.models.books.create({
        _id: 3,
        title: "Invalid",
        author: "Test",
        totalCopies: 1,
        availableCopies: 2,
      }),
    ).rejects.toThrow("Stock exceeds total");
    await expect(
      mongo.models.transactions.create({
        _id: 2,
        bookId: 3,
        memberId: student,
        issueDate,
        dueDate: "2026-02-31",
        status: "issued",
      }),
    ).rejects.toMatchObject({ name: "ValidationError" });
  });
  it("preserves Supabase UUIDs, verifies new recovery proofs, and applies Chief approval", async () => {
    await seed();
    const accounts = mongoAccountRepository(mongo.models);
    const catalogue = mongoCatalogueRepository(mongo);
    expect(await accounts.profileAccess(student)).toMatchObject({
      status: "active",
      mustChangePassword: false,
    });
    expect(await accounts.role(chief)).toBe("librarian");
    await accounts.setMustChangePassword(student, true);
    expect(await accounts.profileAccess(student)).toMatchObject({ mustChangePassword: true });
    await accounts.setMustChangePassword(student, false);
    await accounts.enrollRecovery(student, {
      question: "Test?",
      answer: "Test answer",
      pin: "0123",
    });
    expect(await accounts.recoveryQuestion("test-a")).toBe("Test?");
    const proof = {
      identifier: "STUDENT@example.test",
      answer: "TEST answer",
      pin: "0123",
      phone: "9000000001",
      branch: "tb",
    };
    expect(await accounts.verifyRecovery(proof)).toBe(student);
    expect(await accounts.verifyRecovery({ ...proof, pin: "0999" })).toBeNull();
    expect(await accounts.verifyRecovery({ ...proof, branch: "other" })).toBeNull();
    expect(await mongo.models.recovery.findById(student).lean()).not.toHaveProperty("digest");
    await expect(catalogue.changeMemberStatus(chief, pending, "active")).rejects.toMatchObject({
      code: "STATUS_RESTRICTED",
    });
    await expect(catalogue.reviewCoLibrarian(teacher, pending, true)).rejects.toMatchObject({
      code: "STAFF_REQUIRED",
    });
    expect(await catalogue.coLibrarianRequests(chief)).toHaveLength(1);
    await catalogue.reviewCoLibrarian(chief, pending, true);
    expect(await accounts.role(pending)).toBe("co_librarian");
    expect(await accounts.profileAccess(pending)).toMatchObject({ status: "active" });
    const freshId = randomUUID();
    const fresh = {
      userId: freshId,
      name: "New fixture",
      email: "new@example.test",
      programRole: "co_librarian",
    };
    expect(await catalogue.provisionProfile(fresh)).toMatchObject({
      status: "pending",
      role: null,
    });
    expect(await catalogue.provisionProfile(fresh)).toMatchObject({ _id: freshId });
    await expect(
      catalogue.provisionProfile({ ...fresh, email: "other@example.test" }),
    ).rejects.toMatchObject({ code: "IDENTITY_MISMATCH" });
  });
  it("uses the MongoDB account adapter with the existing Express authorization and Supabase token lookup", async () => {
    await seed();
    const accounts = mongoAccountRepository(mongo.models);
    await accounts.enrollRecovery(student, {
      question: "Fixture question?",
      answer: "Test",
      pin: "0123",
    });
    const identity = createServer((req, res) => {
      res.setHeader("Content-Type", "application/json");
      if (req.url !== "/auth/v1/user" || req.headers.authorization !== "Bearer staging-fixture") {
        res.writeHead(401).end('{"msg":"Unknown fixture"}');
        return;
      }
      res.end(JSON.stringify({ id: student, email: "student@example.test" }));
    });
    const supabaseUrl = await listen(identity);
    const app = createServer(
      createApp(
        readConfig({
          SUPABASE_URL: supabaseUrl,
          LIBFLOW_SERVICE_ROLE_KEY: "staging-fixture",
        }),
        accounts,
      ),
    );
    const url = await listen(app);
    try {
      const question = await fetch(`${url}/api/v1/auth/recovery/question`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: "TEST-A" }),
      });
      expect(await question.json()).toEqual({ question: "Fixture question?" });
      const restricted = await fetch(`${url}/api/v1/members`, {
        method: "POST",
        headers: { Authorization: "Bearer staging-fixture" },
      });
      expect(restricted.status).toBe(403);
      expect(await restricted.json()).toMatchObject({ code: "STAFF_REQUIRED" });
    } finally {
      await Promise.all(
        [identity, app].map((server) => new Promise((resolve) => server.close(() => resolve()))),
      );
    }
  });
  it("runs catalogue, academic lookup, settings, announcement and private notification operations", async () => {
    await seed();
    const catalogue = mongoCatalogueRepository(mongo);
    const library = mongoLibraryRepository(mongo);
    expect(await catalogue.categories()).toHaveLength(1);
    expect(await catalogue.branches(1, true)).toHaveLength(1);
    expect(await catalogue.academicYears(1)).toHaveLength(1);
    await catalogue.saveProfile(student, {
      name: "Updated",
      phone: null,
      avatar: null,
      pictureVisibility: null,
      monthlyReadingGoal: 3,
    });
    const book = await addBook("Arithmetic [A]");
    expect((await catalogue.search({ query: "[A]" })).total).toBe(1);
    await catalogue.updateBook(chief, book._id, {
      title: book.title,
      author: book.author,
      category: "Books",
      totalCopies: 2,
    });
    expect((await catalogue.search()).results[0]?.availableCopies).toBe(2);
    await catalogue.archiveBook(chief, book._id);
    expect((await catalogue.search()).total).toBe(0);
    const notice = await library.postAnnouncement(chief, {
      title: "Notice",
      body: "Test",
      priority: "IMPORTANT",
    });
    expect(await library.announcements(student)).toHaveLength(1);
    const broadcast = await library.createNotification(chief, {
      userId: null,
      title: "Broadcast",
      message: "Test",
    });
    const privateNote = await library.createNotification(chief, {
      userId: teacher,
      title: "Private",
      message: "Test",
    });
    expect(await library.markRead(student, [broadcast._id, privateNote._id])).toBe(1);
    expect(await library.notifications(student, true)).toEqual([]);
    expect(await library.notifications(teacher, true)).toEqual([{ count: 2 }]);
    expect(await library.readRules(student)).toMatchObject(defaultRules);
    await library.writeRules(chief, { ...defaultRules, warningDaysBeforeDue: 3 });
    expect(await library.readRules(student)).toMatchObject({ warningDaysBeforeDue: 3 });
    expect(await library.removeAnnouncement(chief, notice._id)).toBe(true);
    expect(await library.activity(chief)).not.toHaveLength(0);
    expect((await library.backup(chief)).books).toHaveLength(1);
  });
  it("enforces borrowing periods, deduplicates issue and return, renews once and collects one fine", async () => {
    await seed();
    const loans = mongoCirculationRepository(mongo);
    const book = await addBook("Student book");
    const teacherBook = await addBook("Teacher book");
    const input = {
      actor: chief,
      memberId: student,
      bookId: book._id,
      issueDate,
      requestId: randomUUID(),
    };
    const first = await loans.issue(input);
    expect(first.dueDate).toBe("2026-12-16");
    expect((await loans.issue(input))._id).toBe(first._id);
    await expect(loans.issue({ ...input, requestId: randomUUID() })).rejects.toMatchObject({
      code: "ALREADY_BORROWED",
    });
    expect(
      (await loans.issue({ actor: chief, memberId: teacher, bookId: teacherBook._id, issueDate }))
        .dueDate,
    ).toBe("2026-12-31");
    expect((await loans.renew(chief, first._id)).dueDate).toBe("2026-12-31");
    await expect(loans.renew(chief, first._id)).rejects.toMatchObject({
      code: "RENEWAL_UNAVAILABLE",
    });
    const result = await loans.returnBook(chief, first._id, "2027-01-03");
    expect(result.fine).toMatchObject({ amountPaise: 600, paid: false });
    expect((await loans.returnBook(chief, first._id, "2027-01-03")).fine?._id).toBe(
      result.fine?._id,
    );
    expect(await mongo.models.fines.countDocuments()).toBe(1);
    expect((await mongo.models.books.findById(book._id))?.availableCopies).toBe(1);
    const paid = await loans.collectFine(chief, result.fine._id, "cash");
    expect(paid).toMatchObject({ paid: true, paymentMode: "cash", collectedBy: chief });
    await expect(loans.collectFine(chief, result.fine._id, "upi")).rejects.toMatchObject({
      code: "FINE_ALREADY_PAID",
    });
    expect(await loans.memberFines(student)).toHaveLength(1);
    expect(await loans.staffFines(chief, { paid: true, branchId: 4 })).toHaveLength(1);
    expect(await loans.activeLoans(chief, true, "2027-01-03", "Teacher book")).toHaveLength(1);
    expect(await mongoLibraryRepository(mongo).dashboard(chief, "2027-01-03")).toMatchObject({
      finesCollectedPaise: 600,
      overdue: 1,
    });
  });
  it("protects the last copy and three-loan limit under concurrent writes", async () => {
    await seed();
    const loans = mongoCirculationRepository(mongo);
    const single = await addBook("Last copy");
    const competition = await Promise.allSettled(
      [teacher, student].map((memberId) =>
        loans.issue({ actor: chief, memberId, bookId: single._id, issueDate }),
      ),
    );
    expect(competition.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect((await mongo.models.books.findById(single._id))?.availableCopies).toBe(0);
    const prior = await mongo.models.transactions.countDocuments({ memberId: student });
    const added = await Promise.all(["A", "B", "C", "D"].map((name) => addBook(name)));
    const tries = await Promise.allSettled(
      added.map((book) =>
        loans.issue({ actor: chief, memberId: student, bookId: book._id, issueDate }),
      ),
    );
    expect(tries.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(3 - prior);
    expect(
      await mongo.models.transactions.countDocuments({ memberId: student, status: "issued" }),
    ).toBe(3);
    await expect(
      loans.issue({ actor: chief, memberId: pending, bookId: single._id, issueDate }),
    ).rejects.toMatchObject({ code: "MEMBER_CANNOT_BORROW" });
  });
  it("rolls back stock, loan and fine when a return audit write cannot be completed", async () => {
    await seed();
    const loans = mongoCirculationRepository(mongo);
    const book = await addBook("Rollback");
    const loan = await loans.issue({
      actor: chief,
      memberId: student,
      bookId: book._id,
      issueDate,
    });
    await mongo.models.counters.deleteOne({ _id: "auditLogs" });
    await expect(loans.returnBook(chief, loan._id, "2026-12-18")).rejects.toMatchObject({
      code: "ALLOCATION_UNAVAILABLE",
    });
    expect((await mongo.models.books.findById(book._id))?.availableCopies).toBe(0);
    expect((await mongo.models.transactions.findById(loan._id))?.status).toBe("issued");
    expect(await mongo.models.fines.countDocuments()).toBe(0);
  });
  it("validates, applies, reconciles and repeats an authorized snapshot without replacing records", async () => {
    const fixture = snapshotFixture();
    const bytes = Buffer.from(JSON.stringify(fixture));
    const plan = planPostgresSnapshot(bytes, mongo.models);
    await plan.validate();
    expect(await mongo.models.users.countDocuments()).toBe(0);
    expect((await applyPostgresSnapshot(mongo, plan)).applied).toBe(true);
    const coverAssetId = randomUUID();
    await mongo.models.books.updateOne({ _id: 12 }, { $set: { coverAssetId } });
    await mongo.models.transactions.updateOne({ _id: 15 }, { $inc: { reminderRevision: 1 } });
    expect((await applyPostgresSnapshot(mongo, plan)).applied).toBe(false);
    expect((await mongo.models.books.findById(12)).coverAssetId).toBe(coverAssetId);
    expect((await mongo.models.transactions.findById(15).select("+reminderRevision")).reminderRevision).toBe(1);
    expect(await mongo.models.users.exists({ _id: student })).toBeTruthy();
    expect(await mongo.models.users.findById(student).lean()).toMatchObject({
      createdAt: new Date("2026-12-01T09:00:00.123Z"),
      sourceTimestamp: timestamp,
    });
    expect(await mongo.models.fines.findById(9).lean()).toMatchObject({ amountPaise: 200 });
    expect(await mongo.models.transactions.findById(15).lean()).toMatchObject({
      bookId: 12,
      memberId: teacher,
    });
    const different = planPostgresSnapshot(
      Buffer.from(JSON.stringify(fixture, null, 2)),
      mongo.models,
    );
    await expect(applyPostgresSnapshot(mongo, different)).rejects.toThrow("different import");
    expect((await addBook("After migration"))._id).toBe(13);
    await expect(applyPostgresSnapshot(mongo, plan)).rejects.toThrow("Record count differs");
  });
  it("rejects incomplete exports, broken references, inconsistent stock and a nonempty target", async () => {
    const fixture = snapshotFixture();
    const plan = (value) => planPostgresSnapshot(Buffer.from(JSON.stringify(value)), mongo.models);
    expect(() => plan({ books: fixture.books })).toThrow("Missing array");
    const badReference = structuredClone(fixture);
    badReference.transactions[0].book_id = 999;
    expect(() => plan(badReference)).toThrow("Missing relationship");
    const badStock = structuredClone(fixture);
    badStock.books[0].available_copies = 1;
    expect(() => plan(badStock)).toThrow("Catalogue stock");
    await seed();
    await expect(applyPostgresSnapshot(mongo, plan(fixture))).rejects.toThrow("must be empty");
    expect(await mongo.models.books.countDocuments()).toBe(0);
  });
  it("runs the migration CLI in dry-run and repeatable apply modes on a separate staging database", async () => {
    const folder = await mkdtemp(join(tmpdir(), "libflow-migration-"));
    const input = join(folder, "authorized-test-export.json");
    const cli = fileURLToPath(new URL("../../scripts/migrate-postgres.js", import.meta.url));
    const check = fileURLToPath(new URL("../../scripts/check-mongo.js", import.meta.url));
    const env = {
      ...process.env,
      MONGODB_MIGRATION_URI: repl.getUri(),
      MONGODB_MIGRATION_DB_NAME: `libflow_cli_${randomUUID().replaceAll("-", "")}`,
      MONGODB_DB_NAME: "libflow_application_fixture",
    };
    try {
      await writeFile(input, JSON.stringify(snapshotFixture()));
      const ping = await promisify(execFile)(process.execPath, [check], {
        env: { ...env, MONGODB_URI: env.MONGODB_MIGRATION_URI },
      });
      expect(ping.stdout).toContain("topology, and ping verified.");
      const execute = async (action, settings = env) => {
        const { stdout } = await promisify(execFile)(process.execPath, [cli, input, action], {
          env: settings,
        });
        return JSON.parse(stdout);
      };
      expect(await execute("--dry-run", { ...env, MONGODB_MIGRATION_URI: "" })).toMatchObject({
        mode: "dry-run",
        targetCounts: { users: 3, transactions: 2 },
      });
      await expect(
        execute("--apply", { ...env, MONGODB_MIGRATION_DB_NAME: env.MONGODB_DB_NAME }),
      ).rejects.toMatchObject({ stderr: expect.stringContaining("distinct from the application") });
      expect(await execute("--apply")).toMatchObject({
        applied: true,
        counts: { users: 3, transactions: 2 },
      });
      expect(await execute("--apply")).toMatchObject({
        applied: false,
        counts: { users: 3, transactions: 2 },
      });
    } finally {
      await unlink(input);
      await rmdir(folder);
    }
  });
});

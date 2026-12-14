import { createHash } from "node:crypto";
import { Error as MongooseError, type Model } from "mongoose";
import type { MongoDatabase } from "../config/mongo.ts";
import {
  defaultRules,
  numericCollections,
  uuidPattern,
  validDay,
} from "../models/library-values.ts";
import type { MongoModels } from "../models/mongo-models.ts";

type Row = Record<string, unknown>;
const sourceTables = [
  "profiles",
  "user_roles",
  "categories",
  "branches",
  "academic_years",
  "books",
  "transactions",
  "fines",
  "announcements",
  "notifications",
  "audit_log",
  "settings",
] as const;
const targetCollections = [
  "categories",
  "branches",
  "academicYears",
  "users",
  "books",
  "transactions",
  "fines",
  "announcements",
  "notifications",
  "auditLogs",
  "settings",
] as const;
type Target = (typeof targetCollections)[number];
type Tables = Record<Target, Row[]>;

export class SnapshotError extends Error {}
const bad = (message: string): never => {
  throw new SnapshotError(message);
};
const record = (value: unknown): Row =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Row)
    : bad("Expected an object.");
function text(value: unknown, key: string) {
  return typeof value === "string" && value.trim() ? value : bad(`Invalid ${key}.`);
}
function uuid(value: unknown) {
  const id = text(value, "UUID").toLowerCase();
  return uuidPattern.test(id) ? id : bad("Invalid UUID.");
}
function integer(value: unknown, key: string, min = 0) {
  const number = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof number === "number" && Number.isSafeInteger(number) && number >= min
    ? number
    : bad(`Invalid integer for ${key}.`);
}
const id = (value: unknown) => integer(value, "identifier", 1);
const flag = (value: unknown) => (typeof value === "boolean" ? value : bad("Invalid boolean."));
function day(value: unknown) {
  return typeof value === "string" && validDay(value) ? value : bad("Invalid calendar date.");
}
function timestamp(value: unknown, field: "createdAt" | "postedAt" | "paidAt") {
  const valueWithZone = text(value, "timestamp");
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(
      valueWithZone,
    ) ||
    !validDay(valueWithZone.slice(0, 10))
  ) {
    return bad("Use ISO timestamps with explicit time zones.");
  }
  const date = new Date(valueWithZone);
  return Number.isFinite(date.getTime())
    ? { [field]: date, sourceTimestamp: valueWithZone }
    : bad("Invalid timestamp.");
}
const optional = <T>(value: unknown, parse: (value: unknown) => T) =>
  value == null || value === "" ? null : parse(value);
const optionalText = (value: unknown) => optional(value, (item) => text(item, "text field"));
function paise(value: unknown) {
  const string = typeof value === "number" || typeof value === "string" ? String(value) : "";
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(string);
  if (!match) return bad("Invalid amount or more than two decimal places.");
  return integer(Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")), "amount");
}

function rows(input: Row, name: (typeof sourceTables)[number]) {
  const value = input[name];
  return Array.isArray(value) ? value : bad(`Missing array ${name}.`);
}
const settingMap = {
  student_borrow_days: "studentBorrowDays",
  teacher_borrow_days: "teacherBorrowDays",
  max_books_per_student: "maxBooksPerStudent",
  max_books_per_teacher: "maxBooksPerTeacher",
  warning_days_before_due: "warningDaysBeforeDue",
  daily_fine_rate: "dailyFinePaise",
  max_renewals: "maxRenewals",
} as const;

function documentModel(models: MongoModels, name: Target | "recovery" | "readReceipts") {
  return models[name] as unknown as Model<Row>;
}

function mapRows<T>(raw: unknown[], name: string, convert: (row: Row) => T) {
  return raw.map((entry, index) => {
    try {
      return convert(record(entry));
    } catch (error) {
      if (error instanceof SnapshotError)
        throw new SnapshotError(`${name} row ${index + 1}. ${error.message}`);
      throw error;
    }
  });
}

function index(rows: Row[], collection: string) {
  const result = new Map<unknown, Row>();
  for (const row of rows) {
    if (result.has(row._id)) bad(`Duplicate identifier in ${collection}.`);
    result.set(row._id, row);
  }
  return result;
}

function checkRelationships(tables: Tables) {
  const keyed = Object.fromEntries(
    targetCollections.map((key) => [key, index(tables[key], key)]),
  ) as Record<Target, Map<unknown, Row>>;
  function reference(collection: Target, key: unknown, field: string) {
    if (key != null && !keyed[collection].has(key)) bad(`Missing relationship for ${field}.`);
  }
  function unique(rows: Row[], field: string) {
    const seen = new Set<string>();
    for (const row of rows) {
      if (typeof row[field] !== "string") continue;
      const value = row[field].normalize("NFC").toLowerCase();
      if (seen.has(value)) bad(`Duplicate ${field} in profiles.`);
      seen.add(value);
    }
  }
  unique(tables.users, "email");
  unique(tables.users, "rollNumber");
  for (const row of [...tables.branches, ...tables.academicYears])
    reference("categories", row.categoryId, "academic category");
  for (const row of tables.users) {
    reference("categories", row.categoryId, "profile category");
    reference("branches", row.branchId, "profile branch");
    reference("academicYears", row.yearId, "profile academic year");
    const branch = keyed.branches.get(row.branchId);
    const year = keyed.academicYears.get(row.yearId);
    if (
      (branch && branch.categoryId !== row.categoryId) ||
      (year && year.categoryId !== row.categoryId)
    ) {
      bad("A profile branch or year belongs to a different category.");
    }
  }
  const openPairs = new Set<string>();
  const stock = new Map<unknown, number>();
  const memberLoans = new Map<unknown, number>();
  for (const row of tables.transactions) {
    reference("books", row.bookId, "loan book");
    reference("users", row.memberId, "loan member");
    reference("users", row.createdBy, "loan creator");
    if (row.status !== "issued") continue;
    const pair = `${row.bookId}:${row.memberId}`;
    if (openPairs.has(pair)) bad("Duplicate open loan for a member and book.");
    openPairs.add(pair);
    stock.set(row.bookId, (stock.get(row.bookId) ?? 0) + 1);
    memberLoans.set(row.memberId, (memberLoans.get(row.memberId) ?? 0) + 1);
    if ((memberLoans.get(row.memberId) ?? 0) > 3) bad("A member has more than three open loans.");
  }
  for (const row of tables.books) {
    if (Number(row.totalCopies) - Number(row.availableCopies) !== (stock.get(row._id) ?? 0)) {
      bad("Catalogue stock does not match open loans.");
    }
  }
  const charged = new Set<unknown>();
  for (const row of tables.fines) {
    reference("transactions", row.transactionId, "fine loan");
    reference("users", row.collectedBy, "fine collector");
    if (
      keyed.transactions.get(row.transactionId)?.status !== "returned" ||
      charged.has(row.transactionId)
    ) {
      bad("A fine duplicates a charge or refers to an open loan.");
    }
    charged.add(row.transactionId);
  }
  for (const row of tables.announcements) reference("users", row.postedBy, "announcement author");
  for (const row of tables.notifications) reference("users", row.userId, "notification recipient");
  for (const row of tables.auditLogs) reference("users", row.actor, "audit actor");
}

export function planPostgresSnapshot(bytes: Buffer, models: MongoModels) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(bytes.toString("utf8"));
  } catch {
    return bad("Input is not valid JSON.");
  }
  const raw = record(parsed);
  const source = Object.fromEntries(sourceTables.map((name) => [name, rows(raw, name)])) as Record<
    (typeof sourceTables)[number],
    unknown[]
  >;
  const roles = new Map<string, string>();
  mapRows(source.user_roles, "user_roles", (row) => {
    const userId = uuid(row.user_id);
    if (roles.has(userId)) bad("Multiple roles require an explicit mapping.");
    roles.set(userId, text(row.role, "role"));
  });
  const settings: Row = { _id: "library" };
  mapRows(source.settings, "settings", (row) => {
    const key = text(row.key, "key");
    if (!Object.hasOwn(settingMap, key)) bad("Unmapped setting.");
    const target = settingMap[key as keyof typeof settingMap];
    if (target in settings) bad("Duplicate setting.");
    settings[target] = key === "daily_fine_rate" ? paise(row.value) : integer(row.value, key);
  });
  for (const key of Object.keys(defaultRules) as Array<keyof typeof defaultRules>) {
    if (!(key in settings)) bad(`Missing library rule ${key}.`);
    if (key !== "warningDaysBeforeDue" && settings[key] !== defaultRules[key]) {
      bad(`Legacy rule ${key} differs from the approved Phase 3 rules.`);
    }
  }

  const tables: Tables = {
    users: mapRows(source.profiles, "profiles", (row) => {
      const _id = uuid(row.id);
      const role = roles.get(_id) ?? null;
      roles.delete(_id);
      return {
        _id,
        role,
        name: text(row.name, "name"),
        email: text(row.email, "email"),
        phone: optionalText(row.phone),
        rollNumber: optionalText(row.roll_number),
        department: optionalText(row.department),
        categoryId: optional(row.category_id, id),
        branchId: optional(row.branch_id, id),
        yearId: optional(row.year_id, id),
        session: optionalText(row.session),
        avatar: optionalText(row.avatar),
        pictureVisibility: optionalText(row.picture_visibility),
        dailyLimitMinutes: optional(row.daily_limit_minutes, (value) =>
          integer(value, "daily limit"),
        ),
        quietHoursEnabled: optional(row.quiet_hours_enabled, flag),
        monthlyReadingGoal: optional(row.monthly_reading_goal, (value) =>
          integer(value, "reading goal"),
        ),
        status: text(row.status, "status"),
        requestedRole: optionalText(row.requested_role),
        mustChangePassword: flag(row.must_change_password),
        ...timestamp(row.created_at, "createdAt"),
      };
    }),
    books: mapRows(source.books, "books", (row) => ({
      _id: id(row.id),
      title: text(row.title, "title"),
      author: text(row.author, "author"),
      category: optionalText(row.category),
      totalCopies: integer(row.total_copies, "total copies", 1),
      availableCopies: integer(row.available_copies, "available copies"),
      ...timestamp(row.created_at, "createdAt"),
    })),
    categories: mapRows(source.categories, "categories", (row) => ({
      _id: id(row.id),
      name: text(row.name, "name"),
    })),
    branches: mapRows(source.branches, "branches", (row) => ({
      _id: id(row.id),
      categoryId: id(row.category_id),
      name: text(row.name, "name"),
      code: text(row.code, "code"),
      active: flag(row.active),
    })),
    academicYears: mapRows(source.academic_years, "academic_years", (row) => ({
      _id: id(row.id),
      categoryId: id(row.category_id),
      yearNumber: integer(row.year_number, "year", 1),
      label: text(row.label, "label"),
    })),
    transactions: mapRows(source.transactions, "transactions", (row) => ({
      _id: id(row.id),
      bookId: id(row.book_id),
      memberId: uuid(row.member_id),
      createdBy: optional(row.created_by, uuid),
      issueDate: day(row.issue_date),
      dueDate: day(row.due_date),
      returnDate: optional(row.return_date, day),
      renewCount: integer(row.renew_count, "renew count"),
      status: text(row.status, "status"),
      ...timestamp(row.created_at, "createdAt"),
    })),
    fines: mapRows(source.fines, "fines", (row) => ({
      _id: id(row.id),
      transactionId: id(row.transaction_id),
      amountPaise: paise(row.amount),
      paid: flag(row.paid),
      paymentMode: optionalText(row.payment_mode),
      ...(row.paid_at == null || row.paid_at === ""
        ? { paidAt: null }
        : timestamp(row.paid_at, "paidAt")),
      collectedBy: optional(row.collected_by, uuid),
    })),
    announcements: mapRows(source.announcements, "announcements", (row) => ({
      _id: id(row.id),
      title: text(row.title, "title"),
      body: text(row.body, "body"),
      priority: text(row.priority, "priority"),
      postedBy: optional(row.posted_by, uuid),
      ...timestamp(row.posted_at, "postedAt"),
    })),
    notifications: mapRows(source.notifications, "notifications", (row) => ({
      _id: id(row.id),
      title: text(row.title, "title"),
      message: text(row.message, "message"),
      userId: optional(row.user_id, uuid),
      read: flag(row.read),
      ...timestamp(row.created_at, "createdAt"),
    })),
    auditLogs: mapRows(source.audit_log, "audit_log", (row) => ({
      _id: id(row.id),
      action: text(row.action, "action"),
      details: optionalText(row.details),
      actor: optional(row.actor, uuid),
      ...timestamp(row.created_at, "createdAt"),
    })),
    settings: [settings],
  };
  if (roles.size) bad("A role has no matching profile.");
  checkRelationships(tables);
  return {
    tables,
    sourceCounts: Object.fromEntries(sourceTables.map((name) => [name, source[name].length])),
    targetCounts: Object.fromEntries(targetCollections.map((name) => [name, tables[name].length])),
    digest: createHash("sha256").update(bytes).digest("hex"),
    async validate() {
      for (const name of targetCollections) {
        for (const [position, row] of tables[name].entries()) {
          const doc = new (documentModel(models, name))(row);
          try {
            await doc.validate();
          } catch (error) {
            const fields =
              error instanceof MongooseError.ValidationError
                ? ` Fields: ${Object.keys(error.errors).join(", ")}.`
                : "";
            throw new SnapshotError(
              `${name} row ${position + 1} failed target schema validation.${fields}`,
            );
          }
          tables[name][position] = doc.toObject();
        }
      }
    },
  };
}

type Plan = ReturnType<typeof planPostgresSnapshot>;
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export async function applyPostgresSnapshot({ db, models }: MongoDatabase, plan: Plan) {
  await plan.validate();
  return db.transaction(async (session) => {
    const prior = await models.imports.findById("postgres-initial-v1").session(session).lean();
    if (prior && prior.digest !== plan.digest)
      bad("The staging database contains a different import.");
    if (!prior) {
      for (const collection of [...targetCollections, "recovery", "readReceipts"] as const) {
        if (await documentModel(models, collection).exists({}).session(session))
          bad("The initial import target must be empty.");
      }
      const run = new models.imports({ _id: "postgres-initial-v1", digest: plan.digest });
      await run.save({ session });
      for (const collection of targetCollections) {
        if (plan.tables[collection].length) {
          await documentModel(models, collection).insertMany(plan.tables[collection], {
            session,
            ordered: true,
          });
        }
      }
      for (const collection of numericCollections) {
        const maximum = plan.tables[collection].reduce(
          (max, row) => Math.max(max, Number(row._id)),
          0,
        );
        await models.counters.updateOne(
          { _id: collection },
          { $max: { value: maximum } },
          { session, upsert: true },
        );
      }
    }
    const observed = {} as Tables;
    for (const collection of targetCollections) {
      const query = documentModel(models, collection).find().session(session);
      if (collection === "users") query.select("+loanRevision");
      const documents = await query.lean();
      observed[collection] = documents as Row[];
      const expected = plan.tables[collection];
      if (documents.length !== expected.length) bad(`Record count differs for ${collection}.`);
      const byId = new Map(expected.map((row) => [row._id, canonical(row)]));
      if (documents.some((row) => byId.get(row._id) !== canonical(row)))
        bad(`Stored data differs for ${collection}.`);
    }
    checkRelationships(observed);
    return { applied: !prior, counts: plan.targetCounts };
  });
}

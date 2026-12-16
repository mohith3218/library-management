import { Schema } from "mongoose";
import { coverAsset, emailDelivery } from "./supporting-models.js";
import {
  defaultRules,
  paymentModes,
  roles,
  statuses,
  uuidPattern,
  validDay,
} from "./library-values.js";
const schemaOptions = { versionKey: false, strict: "throw" };
const integer = (value) => Number.isSafeInteger(value);
const optionalInteger = (value) => value === null || integer(value);
const natural = { type: Number, required: true, min: 0, validate: integer };
const positive = { ...natural, min: 1 };
const text = { type: String, required: true, trim: true, maxlength: 320 };
const optionalText = { type: String, trim: true, default: null, maxlength: 1000 };
const stamp = { type: Date, required: true, default: Date.now };
const sourceTimestamp = { type: String, maxlength: 64 };
const memberRef = { type: String, ref: "User", match: uuidPattern, required: true };
const optionalMember = { ...memberRef, required: false, default: null };
const day = { type: String, required: true, validate: validDay };
const collation = { locale: "en", strength: 2 };
const user = new Schema(
  {
    _id: { type: String, match: uuidPattern, required: true },
    name: text,
    email: { ...text, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
    phone: optionalText,
    rollNumber: optionalText,
    department: optionalText,
    categoryId: { type: Number, ref: "Category", default: null, min: 1, validate: optionalInteger },
    branchId: { type: Number, ref: "Branch", default: null, min: 1, validate: optionalInteger },
    yearId: { type: Number, ref: "AcademicYear", default: null, min: 1, validate: optionalInteger },
    session: optionalText,
    avatar: optionalText,
    pictureVisibility: optionalText,
    dailyLimitMinutes: { type: Number, min: 0, validate: optionalInteger, default: null },
    quietHoursEnabled: { type: Boolean, default: null },
    monthlyReadingGoal: { type: Number, min: 0, validate: optionalInteger, default: null },
    status: { type: String, enum: statuses, required: true },
    archivedAt: { type: Date, default: null },
    role: { type: String, enum: roles, default: null },
    requestedRole: { type: String, enum: roles, default: null },
    mustChangePassword: { type: Boolean, default: false, required: true },
    loanRevision: { ...natural, default: 0, select: false },
    createdAt: stamp,
    sourceTimestamp,
  },
  schemaOptions,
);
user.index({ email: 1 }, { unique: true, collation });
user.index(
  { rollNumber: 1 },
  {
    unique: true,
    collation,
    partialFilterExpression: { rollNumber: { $type: "string" } },
  },
);
user.index({ status: 1, role: 1, name: 1 });
const recovery = new Schema(
  {
    _id: memberRef,
    question: text,
    salt: { ...text, select: false },
    digest: { ...text, select: false },
  },
  schemaOptions,
);
const book = new Schema(
  {
    _id: positive,
    title: text,
    author: text,
    category: optionalText,
    totalCopies: positive,
    availableCopies: natural,
    coverAssetId: { type: String, match: uuidPattern },
    archivedAt: { type: Date, default: null },
    createdAt: stamp,
    sourceTimestamp,
  },
  schemaOptions,
);
book.pre("validate", function () {
  if (this.availableCopies > this.totalCopies)
    this.invalidate("availableCopies", "Stock exceeds total copies.");
});
book.index({ archivedAt: 1, title: 1 });
book.index({ archivedAt: 1, category: 1, title: 1 });
const category = new Schema({ _id: positive, name: text }, schemaOptions);
const branch = new Schema(
  {
    _id: positive,
    categoryId: { ...positive, ref: "Category" },
    name: text,
    code: text,
    active: { type: Boolean, required: true, default: true },
  },
  schemaOptions,
);
branch.index({ categoryId: 1, active: 1, name: 1 });
const year = new Schema(
  {
    _id: positive,
    categoryId: { ...positive, ref: "Category" },
    yearNumber: positive,
    label: text,
  },
  schemaOptions,
);
year.index({ categoryId: 1, yearNumber: 1 });
const transaction = new Schema(
  {
    _id: positive,
    bookId: { ...positive, ref: "Book" },
    memberId: memberRef,
    createdBy: optionalMember,
    issueDate: day,
    dueDate: day,
    returnDate: {
      ...day,
      required: false,
      default: null,
      validate: (value) => value === null || validDay(value),
    },
    renewCount: { ...natural, default: 0, max: 1 },
    reminderRevision: { ...natural, required: false, select: false },
    status: { type: String, enum: ["issued", "returned"], required: true },
    requestId: { type: String, match: uuidPattern, default: undefined },
    createdAt: stamp,
    sourceTimestamp,
  },
  schemaOptions,
);
transaction.pre("validate", function () {
  if (this.dueDate < this.issueDate) this.invalidate("dueDate", "Due date precedes issue date.");
  if (
    (this.status === "returned") !== Boolean(this.returnDate) ||
    (this.returnDate && this.returnDate < this.issueDate)
  ) {
    this.invalidate("returnDate", "Return date and status are inconsistent.");
  }
});
transaction.index(
  { bookId: 1, memberId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "issued" },
  },
);
transaction.index({ requestId: 1 }, { unique: true, sparse: true });
transaction.index({ memberId: 1, status: 1, issueDate: -1 });
transaction.index({ status: 1, dueDate: 1 });
transaction.index({ createdAt: -1 });
const fine = new Schema(
  {
    _id: positive,
    transactionId: { ...positive, ref: "Transaction", unique: true },
    amountPaise: natural,
    paid: { type: Boolean, required: true, default: false },
    paymentMode: { type: String, enum: paymentModes, default: null },
    paidAt: { type: Date, default: null },
    sourceTimestamp,
    collectedBy: optionalMember,
  },
  schemaOptions,
);
fine.index({ paid: 1, paidAt: -1 });
const announcement = new Schema(
  {
    _id: positive,
    title: text,
    body: { type: String, required: true, trim: true, maxlength: 20000 },
    priority: { type: String, enum: ["NORMAL", "IMPORTANT"], required: true },
    postedBy: optionalMember,
    postedAt: stamp,
    sourceTimestamp,
  },
  schemaOptions,
);
announcement.index({ postedAt: -1 });
const notification = new Schema(
  {
    _id: positive,
    userId: optionalMember,
    title: text,
    message: { type: String, required: true, trim: true, maxlength: 20000 },
    read: { type: Boolean, required: true, default: false },
    createdAt: stamp,
    sourceTimestamp,
  },
  schemaOptions,
);
notification.index({ userId: 1, createdAt: -1 });
const readReceipt = new Schema(
  {
    notificationId: { ...positive, ref: "Notification" },
    userId: memberRef,
    readAt: stamp,
  },
  schemaOptions,
);
readReceipt.index({ notificationId: 1, userId: 1 }, { unique: true });
readReceipt.index({ userId: 1, notificationId: 1 });
const audit = new Schema(
  {
    _id: positive,
    actor: optionalMember,
    action: text,
    details: { ...optionalText, maxlength: 20000 },
    createdAt: stamp,
    sourceTimestamp,
  },
  schemaOptions,
);
audit.index({ createdAt: -1 });
const settings = new Schema(
  {
    _id: { type: String, enum: ["library"], required: true },
    studentBorrowDays: { ...positive, default: defaultRules.studentBorrowDays, max: 365 },
    teacherBorrowDays: { ...positive, default: defaultRules.teacherBorrowDays, max: 365 },
    maxBooksPerStudent: { ...positive, default: defaultRules.maxBooksPerStudent, max: 3 },
    maxBooksPerTeacher: { ...positive, default: defaultRules.maxBooksPerTeacher, max: 3 },
    warningDaysBeforeDue: { ...natural, default: defaultRules.warningDaysBeforeDue, max: 365 },
    dailyFinePaise: { ...natural, default: defaultRules.dailyFinePaise, max: 1_000_000 },
    maxRenewals: { ...natural, default: defaultRules.maxRenewals, max: 1 },
  },
  schemaOptions,
);
const counter = new Schema(
  { _id: { type: String, required: true }, value: natural },
  schemaOptions,
);
const importRun = new Schema(
  {
    _id: { type: String, enum: ["postgres-initial-v1"], required: true },
    digest: { ...text, match: /^[0-9a-f]{64}$/ },
    appliedAt: stamp,
  },
  schemaOptions,
);
export function registerMongoModels(db) {
  return {
    users: db.model("User", user, "users"),
    recovery: db.model("RecoveryCredential", recovery, "recovery_credentials"),
    books: db.model("Book", book, "books"),
    coverAssets: db.model("BookCoverAsset", coverAsset, "book_cover_assets"),
    emailDeliveries: db.model("EmailDelivery", emailDelivery, "email_deliveries"),
    categories: db.model("Category", category, "categories"),
    branches: db.model("Branch", branch, "branches"),
    academicYears: db.model("AcademicYear", year, "academic_years"),
    transactions: db.model("Transaction", transaction, "transactions"),
    fines: db.model("Fine", fine, "fines"),
    announcements: db.model("Announcement", announcement, "announcements"),
    notifications: db.model("Notification", notification, "notifications"),
    readReceipts: db.model("NotificationRead", readReceipt, "notification_reads"),
    auditLogs: db.model("AuditLog", audit, "audit_logs"),
    settings: db.model("LibrarySettings", settings, "library_settings"),
    counters: db.model("Counter", counter, "library_counters"),
    imports: db.model("MigrationRun", importRun, "migration_runs"),
  };
}

export const roles = ["student", "teacher", "co_librarian", "librarian"] as const;
export const statuses = ["active", "pending", "suspended"] as const;
export const paymentModes = ["cash", "upi", "online"] as const;
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const numericCollections = [
  "books",
  "categories",
  "branches",
  "academicYears",
  "transactions",
  "fines",
  "announcements",
  "notifications",
  "auditLogs",
] as const;
export type NumericCollection = (typeof numericCollections)[number];

export const defaultRules = {
  studentBorrowDays: 15,
  teacherBorrowDays: 30,
  maxBooksPerStudent: 3,
  maxBooksPerTeacher: 3,
  warningDaysBeforeDue: 2,
  dailyFinePaise: 200,
  maxRenewals: 1,
};

const dayMs = 86_400_000;
export function validDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function addDays(value: string, days: number) {
  return new Date(Date.parse(value) + days * dayMs).toISOString().slice(0, 10);
}

export function overdueDays(due: string, end: string) {
  return Math.max(0, (Date.parse(end) - Date.parse(due)) / dayMs);
}

const localDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function libraryToday() {
  const date = Object.fromEntries(
    localDate.formatToParts(new Date()).map(({ type, value }) => [type, value]),
  );
  return `${date.year}-${date.month}-${date.day}`;
}

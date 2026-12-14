export const chief = "00000000-0000-4000-8000-000000000001";
export const student = "00000000-0000-4000-8000-000000000002";
export const teacher = "00000000-0000-4000-8000-000000000003";
export const pending = "00000000-0000-4000-8000-000000000004";
export const timestamp = "2026-12-01T09:00:00.123456Z";

export function snapshotFixture() {
  return {
    profiles: [
      {
        id: chief,
        name: "Library Chief",
        email: "chief@example.test",
        status: "active",
        must_change_password: false,
        created_at: timestamp,
      },
      {
        id: student,
        name: "Test Student",
        email: "student@example.test",
        roll_number: "TEST-A",
        phone: "9000000001",
        status: "active",
        category_id: 1,
        branch_id: 4,
        year_id: 7,
        must_change_password: false,
        created_at: timestamp,
      },
      {
        id: teacher,
        name: "Test Teacher",
        email: "teacher@example.test",
        status: "active",
        must_change_password: false,
        created_at: timestamp,
      },
    ],
    user_roles: [
      { user_id: chief, role: "librarian" },
      { user_id: student, role: "student" },
      { user_id: teacher, role: "teacher" },
    ],
    categories: [{ id: 1, name: "Academic" }],
    branches: [{ id: 4, category_id: 1, name: "Test Branch", code: "TB", active: true }],
    academic_years: [{ id: 7, category_id: 1, year_number: 1, label: "Year 1" }],
    books: [
      {
        id: 11,
        title: "Open loan",
        author: "Test author",
        category: "Test category",
        total_copies: 1,
        available_copies: 0,
        created_at: timestamp,
      },
      {
        id: 12,
        title: "Returned loan",
        author: "Test author",
        total_copies: 1,
        available_copies: 1,
        created_at: timestamp,
      },
    ],
    transactions: [
      {
        id: 14,
        book_id: 11,
        member_id: student,
        issue_date: "2026-12-01",
        due_date: "2026-12-16",
        return_date: null,
        renew_count: 0,
        status: "issued",
        created_by: chief,
        created_at: timestamp,
      },
      {
        id: 15,
        book_id: 12,
        member_id: teacher,
        issue_date: "2026-12-01",
        due_date: "2026-12-31",
        return_date: "2027-01-01",
        renew_count: 0,
        status: "returned",
        created_by: chief,
        created_at: timestamp,
      },
    ],
    fines: [{ id: 9, transaction_id: 15, amount: "2.00", paid: false }],
    announcements: [
      {
        id: 6,
        title: "Test notice",
        body: "Test message",
        priority: "NORMAL",
        posted_by: chief,
        posted_at: timestamp,
      },
    ],
    notifications: [
      {
        id: 2,
        user_id: null,
        title: "Test notice",
        message: "Test message",
        read: false,
        created_at: timestamp,
      },
    ],
    audit_log: [
      { id: 8, actor: chief, action: "test.import", details: null, created_at: timestamp },
    ],
    settings: [
      { key: "student_borrow_days", value: "15" },
      { key: "teacher_borrow_days", value: "30" },
      { key: "max_books_per_student", value: "3" },
      { key: "max_books_per_teacher", value: "3" },
      { key: "warning_days_before_due", value: "2" },
      { key: "daily_fine_rate", value: "2" },
      { key: "max_renewals", value: "1" },
    ],
  };
}

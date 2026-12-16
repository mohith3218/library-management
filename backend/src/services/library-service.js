import { defaultRules, libraryToday, overdueDays } from "../models/library-values.js";
import { mongoCatalogueRepository } from "../models/mongo-catalogue-repository.js";
import { mongoCirculationRepository } from "../models/mongo-circulation-repository.js";
import { mongoLibraryRepository } from "../models/mongo-library-repository.js";
import { nextNumber, requireStaff, writeAudit } from "../models/mongo-operations.js";
import { ApiError } from "../utils/api-error.js";
export const profileView = (p) => ({
  id: p._id,
  name: p.name,
  email: p.email,
  phone: p.phone ?? null,
  roll_number: p.rollNumber ?? null,
  department: p.department ?? null,
  category_id: p.categoryId ?? null,
  branch_id: p.branchId ?? null,
  year_id: p.yearId ?? null,
  session: p.session ?? null,
  avatar: p.avatar ?? null,
  status: p.status,
  role: p.role ?? null,
  requested_role: p.requestedRole ?? null,
  must_change_password: p.mustChangePassword,
  picture_visibility: p.pictureVisibility ?? null,
  daily_limit_minutes: p.dailyLimitMinutes ?? null,
  quiet_hours_enabled: p.quietHoursEnabled ?? null,
  monthly_reading_goal: p.monthlyReadingGoal ?? null,
  created_at: p.createdAt,
});
const loanView = (loan, date) => {
  const book = loan.book ?? (typeof loan.bookId === "object" ? loan.bookId : undefined);
  const member = loan.member ?? (typeof loan.memberId === "object" ? loan.memberId : undefined);
  const late = overdueDays(loan.dueDate, loan.returnDate ?? date);
  return {
    id: loan._id,
    book_id: book?._id ?? loan.bookId,
    member_id: typeof loan.memberId === "string" ? loan.memberId : loan.memberId._id,
    issue_date: loan.issueDate,
    due_date: loan.dueDate,
    return_date: loan.returnDate ?? null,
    renew_count: loan.renewCount,
    status: loan.status,
    created_by: loan.createdBy ?? null,
    created_at: loan.createdAt,
    book_title: book?.title ?? "",
    book_author: book?.author ?? "",
    member_name: member?.name ?? "",
    roll_number: member?.rollNumber ?? null,
    member_phone: member?.phone ?? null,
    is_overdue: loan.status === "issued" && late > 0,
    late_days: late,
    fine_amount: (late * defaultRules.dailyFinePaise) / 100,
  };
};
const fineView = (fine) => ({
  id: fine._id,
  transaction_id: fine.transactionId,
  amount: fine.amountPaise / 100,
  paid: fine.paid,
  payment_mode: fine.paymentMode ?? null,
  paid_at: fine.paidAt ?? null,
  collected_by: fine.collectedBy ?? null,
  transactions: {
    book_id: fine.loan.bookId,
    due_date: fine.loan.dueDate,
    books: fine.book ? { title: fine.book.title } : null,
    profiles: fine.member
      ? {
          name: fine.member.name,
          phone: fine.member.phone,
          roll_number: fine.member.rollNumber,
          category_id: fine.member.categoryId,
          branch_id: fine.member.branchId,
          year_id: fine.member.yearId,
        }
      : null,
  },
});
const bookView = (b) => ({
  coverAssetId: b.coverAssetId ?? null,
  id: b._id,
  title: b.title,
  author: b.author,
  category: b.category ?? null,
  total_copies: b.totalCopies,
  available_copies: b.availableCopies,
  created_at: b.createdAt,
});
const announcementView = (a) => ({
  id: a._id,
  title: a.title,
  body: a.body,
  priority: a.priority,
  posted_by: a.postedBy ?? null,
  posted_at: a.postedAt,
});
const settingsView = (warn) => ({
  student_borrow_days: defaultRules.studentBorrowDays,
  teacher_borrow_days: defaultRules.teacherBorrowDays,
  max_books_per_student: defaultRules.maxBooksPerStudent,
  max_books_per_teacher: defaultRules.maxBooksPerTeacher,
  daily_fine_rate: defaultRules.dailyFinePaise / 100,
  max_renewals: defaultRules.maxRenewals,
  warning_days_before_due: warn,
});
export function libraryService(database) {
  const { db, models } = database;
  const catalogue = mongoCatalogueRepository(database);
  const circulation = mongoCirculationRepository(database);
  const library = mongoLibraryRepository(database);
  const future = (date) => {
    if (date > libraryToday())
      throw new ApiError(400, "FUTURE_DATE", "Use today or an earlier date.");
  };
  return {
    catalogue,
    circulation,
    library,
    async categories() {
      const [categories, branches, years] = await Promise.all([
        catalogue.categories(),
        catalogue.branches(),
        catalogue.academicYears(),
      ]);
      return {
        categories: categories.map((c) => ({ id: c._id, name: c.name })),
        branches: branches.map((b) => ({
          id: b._id,
          category_id: b.categoryId,
          name: b.name,
          code: b.code,
          active: b.active,
        })),
        years: years.map((y) => ({
          id: y._id,
          category_id: y.categoryId,
          year_number: y.yearNumber,
          label: y.label,
        })),
      };
    },
    async saveCategory(actor, name, id) {
      await db.transaction(async (session) => {
        await requireStaff(models, actor, session);
        const allocated = await nextNumber(models, "categories", session);
        const existing = await models.categories
          .findOne({ name })
          .collation({ locale: "en", strength: 2 })
          .session(session);
        if (existing && existing._id !== id)
          throw new ApiError(409, "DUPLICATE_CATEGORY", "A category already has this name.");
        if (id === undefined) {
          await models.categories.create([{ _id: allocated, name }], { session });
        } else {
          const { matchedCount } = await models.categories.updateOne(
            { _id: id },
            { $set: { name } },
            { session },
          );
          if (!matchedCount) throw new ApiError(404, "CATEGORY_NOT_FOUND", "Category not found.");
        }
        await writeAudit(
          models,
          actor,
          id === undefined ? "category.created" : "category.updated",
          String(id ?? allocated),
          session,
        );
      });
    },
    async removeCategory(actor, id) {
      await db.transaction(async (session) => {
        await requireStaff(models, actor, session);
        if (
          (await models.users.exists({ categoryId: id }).session(session)) ||
          (await models.branches.exists({ categoryId: id }).session(session)) ||
          (await models.academicYears.exists({ categoryId: id }).session(session))
        ) {
          throw new ApiError(
            409,
            "CATEGORY_IN_USE",
            "This category is linked to members, branches or academic years.",
          );
        }
        const removed = await models.categories.deleteOne({ _id: id }, { session });
        if (!removed.deletedCount)
          throw new ApiError(404, "CATEGORY_NOT_FOUND", "Category not found.");
        await writeAudit(models, actor, "category.deleted", String(id), session);
      });
    },
    async books(query, page, pageSize) {
      const { results, total } = await catalogue.search({ query, page, pageSize });
      return { results: results.map(bookView), total };
    },
    async issue(actor, input) {
      future(input.issueDate);
      return loanView(await circulation.issue({ actor, ...input }), libraryToday());
    },
    async returnBook(actor, id, date) {
      future(date);
      const { loan, fine } = await circulation.returnBook(actor, id, date);
      return { loan: loanView(loan, date), fine: (fine?.amountPaise ?? 0) / 100 };
    },
    async activeLoans(actor, overdueOnly, query = "") {
      const date = libraryToday();
      return (await circulation.activeLoans(actor, overdueOnly, date, query)).map((l) =>
        loanView(l, date),
      );
    },
    async memberLoans(p) {
      const date = libraryToday();
      return (await circulation.memberLoans(p._id)).map((l) =>
        loanView(
          {
            ...l,
            member: {
              name: p.name,
              ...(p.rollNumber && { rollNumber: p.rollNumber }),
            },
          },
          date,
        ),
      );
    },
    async memberFines(actor) {
      return (await circulation.memberFines(actor)).map(fineView);
    },
    async staffFines(actor) {
      return (await circulation.staffFines(actor)).map(fineView);
    },
    async dashboard(actor) {
      const date = libraryToday();
      const [s, recent, overdue] = await Promise.all([
        library.dashboard(actor, date),
        library.recentLoans(actor),
        circulation.activeLoans(actor, true, date),
      ]);
      return {
        stats: {
          total_books: s.books,
          total_members: s.members,
          issued: s.issued,
          overdue: s.overdue,
          fines_collected: s.finesCollectedPaise / 100,
          fines_pending: s.finesPendingPaise / 100,
        },
        recent: recent.slice(0, 5).map((l) => loanView(l, date)),
        overdue: overdue.slice(0, 20).map((l) => loanView(l, date)),
      };
    },
    async announcements(actor) {
      return (await library.announcements(actor)).map(announcementView);
    },
    async notifications(actor) {
      return (await library.notifications(actor)).map((n) => ({
        id: n._id,
        user_id: n.userId,
        title: n.title,
        message: n.message,
        read: n.read,
        created_at: n.createdAt,
      }));
    },
    async activity(actor) {
      return (await library.activity(actor)).map((l) => ({
        id: l._id,
        actor: l.actor ?? null,
        action: l.action,
        details: l.details ?? null,
        created_at: l.createdAt,
      }));
    },
    async settings(actor) {
      return settingsView((await library.readRules(actor)).warningDaysBeforeDue);
    },
    async updateSettings(actor, warningDaysBeforeDue) {
      await library.writeRules(actor, { ...defaultRules, warningDaysBeforeDue });
    },
  };
}

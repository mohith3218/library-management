import type { MongoDatabase } from "../config/mongo.ts";
import { ApiError } from "../utils/api-error.ts";
import { statuses } from "./library-values.ts";
import { nextNumber, requireStaff, searchPattern, writeAudit } from "./mongo-operations.ts";

type BookInput = { title: string; author: string; category: string | null; totalCopies: number };
type ProfileProvision = {
  userId: string;
  name: string;
  email: string;
  programRole: "student" | "teacher" | "co_librarian";
  phone?: string;
  rollNumber?: string;
  department?: string;
  session?: string;
  categoryId?: number;
  branchId?: number;
  yearId?: number;
};
const notFound = () => new ApiError(404, "BOOK_NOT_FOUND", "Book not found.");

export function mongoCatalogueRepository({ db, models }: MongoDatabase) {
  return {
    // The caller supplies a verified Supabase identity, never a browser-supplied user ID.
    async provisionProfile({ userId, programRole, ...profile }: ProfileProvision) {
      if (
        programRole !== "student" &&
        programRole !== "teacher" &&
        programRole !== "co_librarian"
      ) {
        throw new ApiError(400, "INVALID_ROLE", "Choose an eligible registration role.");
      }
      const staged = programRole === "co_librarian";
      return db.transaction(async (session) => {
        const existing = await models.users.findById(userId).session(session).lean();
        if (existing) {
          if (existing.email.toLowerCase() !== profile.email.trim().toLowerCase()) {
            throw new ApiError(
              409,
              "IDENTITY_MISMATCH",
              "This identity already belongs to another profile.",
            );
          }
          return existing;
        }
        if (
          profile.categoryId &&
          !(await models.categories.exists({ _id: profile.categoryId }).session(session))
        ) {
          throw new ApiError(400, "INVALID_ACADEMIC_DATA", "Choose an existing category.");
        }
        if (
          profile.branchId &&
          (!profile.categoryId ||
            !(await models.branches
              .exists({
                _id: profile.branchId,
                categoryId: profile.categoryId,
                active: true,
              })
              .session(session)))
        ) {
          throw new ApiError(
            400,
            "INVALID_ACADEMIC_DATA",
            "Choose an active branch in the category.",
          );
        }
        if (
          profile.yearId &&
          (!profile.categoryId ||
            !(await models.academicYears
              .exists({
                _id: profile.yearId,
                categoryId: profile.categoryId,
              })
              .session(session)))
        ) {
          throw new ApiError(400, "INVALID_ACADEMIC_DATA", "Choose a year in the category.");
        }
        const member = new models.users({
          ...profile,
          _id: userId,
          status: staged ? "pending" : "active",
          role: staged ? null : programRole,
          requestedRole: staged ? programRole : null,
        });
        await member.save({ session });
        return member.toObject();
      });
    },
    async search({ query = "", page = 0, pageSize = 20 } = {}) {
      if (
        !Number.isSafeInteger(page) ||
        page < 0 ||
        !Number.isInteger(pageSize) ||
        pageSize < 1 ||
        pageSize > 200 ||
        !Number.isSafeInteger(page * pageSize)
      ) {
        throw new ApiError(400, "INVALID_PAGE", "Check the requested page.");
      }
      const term = searchPattern(query);
      const filter = query.trim()
        ? {
            archivedAt: null,
            $or: [{ title: term }, { author: term }, { category: term }],
          }
        : { archivedAt: null };
      const [results, total] = await Promise.all([
        models.books
          .find(filter)
          .sort({ title: 1, _id: 1 })
          .skip(page * pageSize)
          .limit(pageSize)
          .lean(),
        models.books.countDocuments(filter),
      ]);
      return { results, total };
    },
    async createBook(actor: string, input: BookInput) {
      return db.transaction(async (session) => {
        await requireStaff(models, actor, session);
        const _id = await nextNumber(models, "books", session);
        const doc = new models.books({ ...input, _id, availableCopies: input.totalCopies });
        await doc.save({ session });
        await writeAudit(models, actor, "book.created", String(_id), session);
        return doc.toObject();
      });
    },
    async updateBook(actor: string, id: number, input: BookInput) {
      return db.transaction(async (session) => {
        await requireStaff(models, actor, session);
        const book = await models.books.findOne({ _id: id, archivedAt: null }).session(session);
        if (!book) throw notFound();
        const borrowed = book.totalCopies - book.availableCopies;
        if (input.totalCopies < borrowed) {
          throw new ApiError(
            409,
            "COPIES_IN_USE",
            "The total cannot be lower than the number of books on loan.",
          );
        }
        book.set({ ...input, availableCopies: input.totalCopies - borrowed });
        await book.save({ session });
        await writeAudit(models, actor, "book.updated", String(id), session);
        return book.toObject();
      });
    },
    async archiveBook(actor: string, id: number) {
      return db.transaction(async (session) => {
        await requireStaff(models, actor, session);
        const book = await models.books.findOne({ _id: id, archivedAt: null }).session(session);
        if (!book) throw notFound();
        if (book.availableCopies !== book.totalCopies) {
          throw new ApiError(409, "COPIES_IN_USE", "Return all copies before removing this book.");
        }
        book.archivedAt = new Date();
        await book.save({ session });
        await writeAudit(models, actor, "book.archived", String(id), session);
      });
    },
    categories: () => models.categories.find().sort({ _id: 1 }).lean(),
    branches: (categoryId?: number, activeOnly = false) =>
      models.branches
        .find({
          ...(categoryId !== undefined && { categoryId }),
          ...(activeOnly && { active: true }),
        })
        .sort({ name: 1 })
        .lean(),
    academicYears: (categoryId?: number) =>
      models.academicYears
        .find(categoryId === undefined ? {} : { categoryId })
        .sort({ yearNumber: 1 })
        .lean(),
    async members(actor: string, query = "", status?: (typeof statuses)[number]) {
      await requireStaff(models, actor);
      const term = searchPattern(query);
      return models.users
        .find({
          ...(status && { status }),
          ...(query.trim() && { $or: [{ name: term }, { email: term }, { rollNumber: term }] }),
        })
        .sort({ name: 1, _id: 1 })
        .limit(200)
        .lean();
    },
    async saveProfile(
      userId: string,
      profile: {
        name: string;
        phone: string | null;
        avatar: string | null;
        pictureVisibility: string | null;
        monthlyReadingGoal: number | null;
      },
    ) {
      const { name, phone, avatar, pictureVisibility, monthlyReadingGoal } = profile;
      const row = await models.users
        .findOneAndUpdate(
          { _id: userId, status: "active", mustChangePassword: false },
          { $set: { name, phone, avatar, pictureVisibility, monthlyReadingGoal } },
          { runValidators: true, returnDocument: "after" },
        )
        .lean();
      if (!row)
        throw new ApiError(
          403,
          "ACCOUNT_RESTRICTED",
          "This action is unavailable for your account.",
        );
      return row;
    },
    async changeMemberStatus(actor: string, memberId: string, status: "active" | "suspended") {
      if (status !== "active" && status !== "suspended")
        throw new ApiError(400, "INVALID_STATUS", "Invalid status.");
      return db.transaction(async (session) => {
        await requireStaff(models, actor, session);
        const target = await models.users.findById(memberId).session(session);
        if (!target) throw new ApiError(404, "MEMBER_NOT_FOUND", "Library member not found.");
        if (
          memberId === actor ||
          target.role === "librarian" ||
          (target.requestedRole === "co_librarian" && target.role !== "co_librarian")
        ) {
          throw new ApiError(
            403,
            "STATUS_RESTRICTED",
            "This account requires the appropriate approval action.",
          );
        }
        target.status = status;
        await target.save({ session });
        await writeAudit(models, actor, "member.status", memberId, session);
      });
    },
    async coLibrarianRequests(actor: string) {
      if ((await requireStaff(models, actor)).role !== "librarian") {
        throw new ApiError(
          403,
          "CHIEF_REQUIRED",
          "Only the Chief Librarian can review approval requests.",
        );
      }
      return models.users
        .find({ status: "pending", requestedRole: "co_librarian" })
        .sort({ createdAt: 1 })
        .lean();
    },
    async reviewCoLibrarian(actor: string, memberId: string, approve: boolean) {
      return db.transaction(async (session) => {
        if ((await requireStaff(models, actor, session)).role !== "librarian") {
          throw new ApiError(
            403,
            "CHIEF_REQUIRED",
            "Only the Chief Librarian can review approval requests.",
          );
        }
        const target = await models.users
          .findOne({ _id: memberId, status: "pending", requestedRole: "co_librarian" })
          .session(session);
        if (!target)
          throw new ApiError(409, "APPROVAL_UNAVAILABLE", "This request is no longer pending.");
        target.status = approve ? "active" : "suspended";
        if (approve) {
          target.role = "co_librarian";
          target.requestedRole = null;
        }
        await target.save({ session });
        await writeAudit(
          models,
          actor,
          approve ? "member.approved" : "member.rejected",
          memberId,
          session,
        );
      });
    },
  };
}

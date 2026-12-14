import type { PipelineStage } from "mongoose";
import type { MongoDatabase } from "../config/mongo.ts";
import { ApiError } from "../utils/api-error.ts";
import {
  addDays,
  defaultRules,
  libraryToday,
  overdueDays,
  paymentModes,
  uuidPattern,
  validDay,
} from "./library-values.ts";
import {
  nextNumber,
  requireActive,
  requireStaff,
  searchPattern,
  writeAudit,
} from "./mongo-operations.ts";

type PaymentMode = (typeof paymentModes)[number];
const fineLoan: PipelineStage[] = [
  {
    $lookup: { from: "transactions", localField: "transactionId", foreignField: "_id", as: "loan" },
  },
  { $unwind: "$loan" },
];
const relatedBook = (localField: string): PipelineStage[] => [
  {
    $lookup: {
      from: "books",
      localField,
      foreignField: "_id",
      as: "book",
      pipeline: [{ $project: { title: 1, author: 1 } }],
    },
  },
  { $unwind: "$book" },
];
const relatedMember = (localField: string): PipelineStage[] => [
  {
    $lookup: {
      from: "users",
      localField,
      foreignField: "_id",
      as: "member",
      pipeline: [
        { $project: { name: 1, phone: 1, rollNumber: 1, categoryId: 1, branchId: 1, yearId: 1 } },
      ],
    },
  },
  { $unwind: "$member" },
];
const conflict = (code: string, message: string) => new ApiError(409, code, message);
const missingLoan = () => new ApiError(404, "LOAN_NOT_FOUND", "Loan not found.");

function checkDate(value: string) {
  if (!validDay(value)) throw new ApiError(400, "INVALID_DATE", "Use a valid calendar date.");
}

export function mongoCirculationRepository({ db, models }: MongoDatabase) {
  return {
    async issue(input: {
      actor: string;
      memberId: string;
      bookId: number;
      issueDate: string;
      requestId?: string;
    }) {
      const { actor, bookId, memberId, issueDate, requestId } = input;
      checkDate(issueDate);
      if (requestId !== undefined && !uuidPattern.test(requestId)) {
        throw new ApiError(400, "INVALID_REQUEST_ID", "Use a UUID for the issue request.");
      }
      try {
        return await db.transaction(async (session) => {
          await requireStaff(models, actor, session);
          // One write to the member record serializes different-book issues for that member.
          const member = await models.users
            .findOneAndUpdate(
              {
                _id: memberId,
                status: "active",
                mustChangePassword: false,
                role: { $in: ["student", "teacher"] },
              },
              { $inc: { loanRevision: 1 } },
              { returnDocument: "after", session },
            )
            .lean();
          if (!member)
            throw new ApiError(403, "MEMBER_CANNOT_BORROW", "This member cannot borrow books.");
          if (requestId) {
            const existing = await models.transactions
              .findOne({ requestId })
              .session(session)
              .lean();
            if (existing) {
              if (
                existing.bookId === bookId &&
                existing.memberId === memberId &&
                existing.issueDate === issueDate &&
                existing.createdBy === actor
              )
                return existing;
              throw conflict("ISSUE_KEY_IN_USE", "This request ID belongs to another issue.");
            }
          }
          const rules =
            (await models.settings.findById("library").session(session).lean()) ?? defaultRules;
          const teacher = member.role === "teacher";
          const limit = teacher ? rules.maxBooksPerTeacher : rules.maxBooksPerStudent;
          if (
            await models.transactions
              .exists({ memberId, bookId, status: "issued" })
              .session(session)
          ) {
            throw conflict("ALREADY_BORROWED", "This member already has this book on loan.");
          }
          if (
            (await models.transactions
              .countDocuments({ memberId, status: "issued" })
              .session(session)) >= limit
          ) {
            throw conflict("BORROW_LIMIT", "This member has reached the borrowing limit.");
          }
          const stock = await models.books.updateOne(
            { _id: bookId, archivedAt: null, availableCopies: { $gt: 0 } },
            { $inc: { availableCopies: -1 } },
            { session },
          );
          if (!stock.modifiedCount) throw conflict("OUT_OF_STOCK", "No copies are available.");

          const _id = await nextNumber(models, "transactions", session);
          const loan = new models.transactions({
            _id,
            bookId,
            memberId,
            issueDate,
            createdBy: actor,
            status: "issued",
            requestId,
            dueDate: addDays(
              issueDate,
              teacher ? rules.teacherBorrowDays : rules.studentBorrowDays,
            ),
          });
          await loan.save({ session });
          await writeAudit(models, actor, "loan.issued", String(_id), session);
          return loan.toObject();
        });
      } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === 11000) {
          throw conflict("DUPLICATE_ISSUE", "This loan or issue request already exists.");
        }
        throw error;
      }
    },
    async returnBook(actor: string, id: number, returnDate: string) {
      checkDate(returnDate);
      return db.transaction(async (session) => {
        await requireStaff(models, actor, session);
        const loan = await models.transactions.findById(id).session(session);
        if (!loan) throw missingLoan();
        if (loan.status === "returned") {
          if (loan.returnDate !== returnDate)
            throw conflict("ALREADY_RETURNED", "This loan already has a return date.");
          return {
            loan: loan.toObject(),
            fine: await models.fines.findOne({ transactionId: id }).session(session).lean(),
          };
        }
        if (returnDate < loan.issueDate)
          throw new ApiError(400, "INVALID_DATE", "Return cannot precede issue.");
        const stock = await models.books.updateOne(
          { _id: loan.bookId, $expr: { $lt: ["$availableCopies", "$totalCopies"] } },
          { $inc: { availableCopies: 1 } },
          { session },
        );
        if (!stock.modifiedCount)
          throw conflict("STOCK_INCONSISTENT", "Book stock needs reconciliation.");
        loan.status = "returned";
        loan.returnDate = returnDate;
        await loan.save({ session });

        const rules =
          (await models.settings.findById("library").session(session).lean()) ?? defaultRules;
        const amountPaise = overdueDays(loan.dueDate, returnDate) * rules.dailyFinePaise;
        const fine =
          amountPaise > 0
            ? new models.fines({
                _id: await nextNumber(models, "fines", session),
                transactionId: id,
                amountPaise,
              })
            : null;
        if (fine) await fine.save({ session });
        await writeAudit(models, actor, "loan.returned", String(id), session);
        return { loan: loan.toObject(), fine: fine?.toObject() ?? null };
      });
    },
    async renew(actor: string, id: number) {
      return db.transaction(async (session) => {
        await requireStaff(models, actor, session);
        const loan = await models.transactions.findById(id).session(session);
        if (!loan) throw missingLoan();
        const rules =
          (await models.settings.findById("library").session(session).lean()) ?? defaultRules;
        if (loan.status !== "issued" || loan.renewCount >= rules.maxRenewals) {
          throw conflict("RENEWAL_UNAVAILABLE", "This loan cannot be renewed again.");
        }
        const member = await requireActive(models, loan.memberId, session);
        if (member.role !== "student" && member.role !== "teacher") {
          throw new ApiError(403, "MEMBER_CANNOT_BORROW", "This member cannot renew books.");
        }
        loan.dueDate = addDays(
          loan.dueDate,
          member.role === "teacher" ? rules.teacherBorrowDays : rules.studentBorrowDays,
        );
        loan.renewCount += 1;
        await loan.save({ session });
        await writeAudit(models, actor, "loan.renewed", String(id), session);
        return loan.toObject();
      });
    },
    async collectFine(actor: string, fineId: number, mode: PaymentMode) {
      if (!paymentModes.includes(mode))
        throw new ApiError(400, "INVALID_PAYMENT_MODE", "Choose a supported payment mode.");
      return db.transaction(async (session) => {
        await requireStaff(models, actor, session);
        const fine = await models.fines.findById(fineId).session(session);
        if (!fine) throw new ApiError(404, "FINE_NOT_FOUND", "Fine not found.");
        if (fine.paid) {
          if (fine.paymentMode === mode) return fine.toObject();
          throw conflict("FINE_ALREADY_PAID", "This fine has already been collected.");
        }
        fine.paid = true;
        fine.paidAt = new Date();
        fine.paymentMode = mode;
        fine.collectedBy = actor;
        await fine.save({ session });
        await writeAudit(models, actor, "fine.collected", String(fineId), session);
        return fine.toObject();
      });
    },
    async memberLoans(memberId: string) {
      await requireActive(models, memberId);
      return models.transactions
        .find({ memberId })
        .sort({ issueDate: -1 })
        .populate("bookId", "title author")
        .lean();
    },
    async memberFines(memberId: string) {
      await requireActive(models, memberId);
      return models.fines.aggregate([
        ...fineLoan,
        { $match: { "loan.memberId": memberId } },
        ...relatedBook("loan.bookId"),
        { $sort: { _id: -1 } },
      ]);
    },
    async staffFines(
      actor: string,
      filters: { paid?: boolean; categoryId?: number; branchId?: number; yearId?: number } = {},
    ) {
      await requireStaff(models, actor);
      const { paid, categoryId, branchId, yearId } = filters;
      return models.fines.aggregate([
        { $match: paid === undefined ? {} : { paid } },
        ...fineLoan,
        ...relatedMember("loan.memberId"),
        {
          $match: {
            ...(categoryId !== undefined && { "member.categoryId": categoryId }),
            ...(branchId !== undefined && { "member.branchId": branchId }),
            ...(yearId !== undefined && { "member.yearId": yearId }),
          },
        },
        ...relatedBook("loan.bookId"),
        { $sort: { _id: -1 } },
        { $limit: 500 },
      ]);
    },
    async activeLoans(actor: string, overdueOnly = false, asOf = libraryToday(), query = "") {
      await requireStaff(models, actor);
      checkDate(asOf);
      const term = searchPattern(query);
      return models.transactions.aggregate([
        { $match: { status: "issued", ...(overdueOnly && { dueDate: { $lt: asOf } }) } },
        ...relatedBook("bookId"),
        ...relatedMember("memberId"),
        {
          $match: query.trim()
            ? {
                $or: [
                  { "book.title": term },
                  { "member.name": term },
                  { "member.rollNumber": term },
                ],
              }
            : {},
        },
        { $sort: { dueDate: 1 } },
        { $limit: 200 },
      ]);
    },
  };
}

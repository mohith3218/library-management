import type { MongoDatabase } from "../config/mongo.ts";
import { ApiError } from "../utils/api-error.ts";
import { defaultRules, libraryToday, validDay } from "./library-values.ts";
import { nextNumber, requireActive, requireStaff, writeAudit } from "./mongo-operations.ts";

export function mongoLibraryRepository({ db, models }: MongoDatabase) {
  return {
    async announcements(userId: string) {
      await requireActive(models, userId);
      return models.announcements.find().sort({ postedAt: -1, _id: -1 }).limit(100).lean();
    },
    async postAnnouncement(
      actor: string,
      input: { title: string; body: string; priority: "NORMAL" | "IMPORTANT" },
    ) {
      return db.transaction(async (session) => {
        await requireStaff(models, actor, session);
        const _id = await nextNumber(models, "announcements", session);
        const doc = new models.announcements({ ...input, _id, postedBy: actor });
        await doc.save({ session });
        await writeAudit(models, actor, "announcement.posted", String(_id), session);
        return doc.toObject();
      });
    },
    async removeAnnouncement(actor: string, id: number) {
      return db.transaction(async (session) => {
        await requireStaff(models, actor, session);
        const { deletedCount } = await models.announcements.deleteOne({ _id: id }).session(session);
        if (deletedCount)
          await writeAudit(models, actor, "announcement.removed", String(id), session);
        return Boolean(deletedCount);
      });
    },
    async createNotification(
      actor: string,
      input: { userId: string | null; title: string; message: string },
    ) {
      return db.transaction(async (session) => {
        await requireStaff(models, actor, session);
        if (input.userId && !(await models.users.exists({ _id: input.userId }).session(session))) {
          throw new ApiError(404, "MEMBER_NOT_FOUND", "Library member not found.");
        }
        const _id = await nextNumber(models, "notifications", session);
        const doc = new models.notifications({ ...input, _id });
        await doc.save({ session });
        return doc.toObject();
      });
    },
    async notifications(userId: string, onlyUnread = false) {
      await requireActive(models, userId);
      return models.notifications.aggregate([
        { $match: { userId: { $in: [userId, null] } } },
        {
          $lookup: {
            from: "notification_reads",
            localField: "_id",
            foreignField: "notificationId",
            pipeline: [{ $match: { userId } }],
            as: "receipts",
          },
        },
        { $set: { read: { $or: ["$read", { $gt: [{ $size: "$receipts" }, 0] }] } } },
        ...(onlyUnread
          ? [{ $match: { read: false } }, { $count: "count" }]
          : [
              { $project: { receipts: 0 } },
              { $sort: { createdAt: -1 as const, _id: -1 as const } },
              { $limit: 100 },
            ]),
      ]);
    },
    async markRead(userId: string, ids: number[]) {
      await requireActive(models, userId);
      if (ids.length > 200 || ids.some((id) => !Number.isSafeInteger(id) || id < 1)) {
        throw new ApiError(400, "INVALID_NOTIFICATIONS", "Check the notification selection.");
      }
      const accessible = await models.notifications
        .find({ _id: { $in: ids }, userId: { $in: [userId, null] } })
        .select("_id")
        .lean();
      // Each upsert uses the unique user/notification index and can be repeated independently.
      for (const notification of accessible) {
        await models.readReceipts.updateOne(
          { userId, notificationId: notification._id },
          { $setOnInsert: { readAt: new Date() } },
          { upsert: true },
        );
      }
      return accessible.length;
    },
    async readRules(userId: string) {
      await requireActive(models, userId);
      return (await models.settings.findById("library").lean()) ?? defaultRules;
    },
    async writeRules(actor: string, rules: typeof defaultRules) {
      return db.transaction(async (session) => {
        await requireStaff(models, actor, session);
        const doc =
          (await models.settings.findById("library").session(session)) ??
          new models.settings({ _id: "library" });
        for (const name of Object.keys(defaultRules) as Array<keyof typeof defaultRules>)
          doc.set(name, rules[name]);
        await doc.save({ session });
        await writeAudit(models, actor, "settings.updated", "library", session);
        return doc.toObject();
      });
    },
    async activity(actor: string) {
      await requireStaff(models, actor);
      return models.auditLogs.find().sort({ createdAt: -1, _id: -1 }).limit(200).lean();
    },
    async dashboard(actor: string, asOf = libraryToday()) {
      await requireStaff(models, actor);
      if (!validDay(asOf)) throw new ApiError(400, "INVALID_DATE", "Use a valid calendar date.");
      const [books, members, issued, overdue, sums] = await Promise.all([
        models.books.countDocuments({ archivedAt: null }),
        models.users.countDocuments({ role: { $in: ["student", "teacher"] } }),
        models.transactions.countDocuments({ status: "issued" }),
        models.transactions.countDocuments({ status: "issued", dueDate: { $lt: asOf } }),
        models.fines.aggregate<{ _id: boolean; total: number }>([
          { $group: { _id: "$paid", total: { $sum: "$amountPaise" } } },
        ]),
      ]);
      return {
        books,
        members,
        issued,
        overdue,
        finesCollectedPaise: sums.find((row) => row._id)?.total ?? 0,
        finesPendingPaise: sums.find((row) => !row._id)?.total ?? 0,
      };
    },
    async recentLoans(actor: string) {
      await requireStaff(models, actor);
      return models.transactions
        .find()
        .sort({ createdAt: -1, _id: -1 })
        .limit(20)
        .populate("bookId", "title author")
        .populate("memberId", "name phone rollNumber")
        .lean();
    },
    async backup(actor: string) {
      await requireStaff(models, actor);
      return db.transaction(async (session) => ({
        exportedAt: new Date(),
        books: await models.books.find().session(session).lean(),
        members: await models.users
          .find()
          .select("name email phone rollNumber department")
          .session(session)
          .lean(),
        transactions: await models.transactions.find().session(session).lean(),
        fines: await models.fines.find().session(session).lean(),
        settings:
          (await models.settings.findById("library").session(session).lean()) ?? defaultRules,
        announcements: await models.announcements.find().session(session).lean(),
      }));
    },
  };
}

import { randomUUID } from "node:crypto";
import { requireStaff, writeAudit } from "../models/mongo-operations.js";
import { ApiError } from "../utils/api-error.js";
import { coverUnavailable, normalizeCover } from "./cover-storage.js";

const missing = () => new ApiError(404, "COVER_NOT_FOUND", "Book cover not found.");
const bookMissing = () => new ApiError(404, "BOOK_NOT_FOUND", "Book not found.");
export async function markCoverObsolete(models, id, session) {
  if (!id) return;
  await models.coverAssets.updateOne(
    { _id: id },
    { $set: { state: "obsolete", cleanupAt: new Date() } },
    { session },
  );
}

export function bookCoverService({ db, models }, storage) {
  return {
    async read(bookId) {
      const book = await models.books
        .findOne({ _id: bookId, archivedAt: null })
        .select("coverAssetId")
        .lean();
      if (!book?.coverAssetId) throw missing();
      const asset = await models.coverAssets
        .findOne({ _id: book.coverAssetId, state: "active" })
        .lean();
      if (!asset) throw missing();
      try {
        return await storage.stores[asset.storage].read(asset._id);
      } catch {
        throw coverUnavailable();
      }
    },
    async replace(actor, bookId, file) {
      if (!(await models.books.exists({ _id: bookId, archivedAt: null }))) throw bookMissing();
      const data = await normalizeCover(file);
      const id = randomUUID();
      await models.coverAssets.create({
        _id: id,
        storage: storage.mode,
        state: "pending",
        cleanupAt: new Date(Date.now() + 600_000),
      });
      let uploaded = false;
      try {
        try {
          await storage.stores[storage.mode].put(id, data);
          uploaded = true;
        } catch {
          throw coverUnavailable();
        }
        await db.transaction(async (session) => {
          await requireStaff(models, actor, session);
          const asset = await models.coverAssets.updateOne(
            { _id: id, state: "pending", cleanupAt: { $gt: new Date() } },
            { $set: { state: "active" }, $unset: { cleanupAt: 1 } },
            { session },
          );
          if (!asset.modifiedCount) throw coverUnavailable();
          const book = await models.books
            .findOneAndUpdate(
              { _id: bookId, archivedAt: null },
              { $set: { coverAssetId: id } },
              { session },
            )
            .lean();
          if (!book) throw bookMissing();
          await markCoverObsolete(models, book.coverAssetId, session);
          await writeAudit(models, actor, "book.cover_updated", String(bookId), session);
        });
        return { coverAssetId: id };
      } catch (error) {
        await models.coverAssets
          .updateOne(
            { _id: id, state: "pending" },
            { $set: { state: "obsolete", ...(uploaded && { cleanupAt: new Date() }) } },
          )
          .catch(() => {});
        throw error;
      }
    },
    async remove(actor, bookId) {
      await db.transaction(async (session) => {
        await requireStaff(models, actor, session);
        const book = await models.books
          .findOneAndUpdate(
            { _id: bookId, archivedAt: null },
            { $unset: { coverAssetId: 1 } },
            { session },
          )
          .lean();
        if (!book) throw bookMissing();
        if (!book.coverAssetId) return;
        await markCoverObsolete(models, book.coverAssetId, session);
        await writeAudit(models, actor, "book.cover_removed", String(bookId), session);
      });
    },
  };
}

export async function cleanCoverAssets(models, storage, now = new Date(), limit = 25) {
  for (let index = 0; index < limit; index++) {
    const claimUntil = new Date(+now + 300_000);
    const asset = await models.coverAssets
      .findOneAndUpdate(
        {
          state: { $in: ["pending", "obsolete"] },
          cleanupAt: { $lte: now },
          storage: { $in: Object.keys(storage.stores) },
        },
        { $set: { state: "obsolete", cleanupAt: claimUntil } },
        { returnDocument: "after" },
      )
      .lean();
    if (!asset) return;
    try {
      await storage.stores[asset.storage].remove(asset._id);
      await models.coverAssets.deleteOne({
        _id: asset._id,
        state: "obsolete",
        cleanupAt: claimUntil,
      });
    } catch {
      console.warn("Book cover cleanup deferred.");
    }
  }
}

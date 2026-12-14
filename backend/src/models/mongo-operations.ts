import type { ClientSession } from "mongoose";
import { ApiError } from "../utils/api-error.ts";
import type { NumericCollection } from "./library-values.ts";
import type { MongoModels } from "./mongo-models.ts";

export function searchPattern(value: string) {
  return new RegExp(
    value
      .trim()
      .slice(0, 120)
      .replace(/[.*+?^$(){}|[\]\\]/g, "\\$&"),
    "i",
  );
}

export async function nextNumber(
  models: MongoModels,
  collection: NumericCollection,
  session?: ClientSession,
) {
  const row = await models.counters
    .findOneAndUpdate(
      { _id: collection, value: { $lt: Number.MAX_SAFE_INTEGER } },
      { $inc: { value: 1 } },
      { returnDocument: "after", ...(session && { session }) },
    )
    .lean();
  if (!row)
    throw new ApiError(503, "ALLOCATION_UNAVAILABLE", "The number allocator is unavailable.");
  return row.value;
}

export async function requireActive(models: MongoModels, userId: string, session?: ClientSession) {
  const query = models.users.findOne({ _id: userId, status: "active", mustChangePassword: false });
  const profile = await (session ? query.session(session) : query).lean();
  if (!profile)
    throw new ApiError(403, "ACCOUNT_RESTRICTED", "This action is unavailable for your account.");
  return profile;
}

export async function requireStaff(models: MongoModels, userId: string, session?: ClientSession) {
  const profile = await requireActive(models, userId, session);
  if (profile.role !== "co_librarian" && profile.role !== "librarian") {
    throw new ApiError(403, "STAFF_REQUIRED", "Only library staff can perform this action.");
  }
  return profile;
}

export async function writeAudit(
  models: MongoModels,
  actor: string,
  action: string,
  details: string,
  session: ClientSession,
) {
  const _id = await nextNumber(models, "auditLogs", session);
  await models.auditLogs.create([{ _id, actor, action, details }], { session });
}

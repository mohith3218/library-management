import { ApiError } from "../utils/api-error.js";
export function searchPattern(value) {
  return new RegExp(
    value
      .trim()
      .slice(0, 120)
      .replace(/[.*+?^$(){}|[\]\\]/g, "\\$&"),
    "i",
  );
}
export async function nextNumber(models, collection, session) {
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
export async function requireActive(models, userId, session) {
  const query = models.users.findOne({
    _id: userId,
    status: "active",
    mustChangePassword: false,
    archivedAt: null,
  });
  const profile = await (session ? query.session(session) : query).lean();
  if (!profile)
    throw new ApiError(403, "ACCOUNT_RESTRICTED", "This action is unavailable for your account.");
  return profile;
}
export async function requireStaff(models, userId, session) {
  const profile = await requireActive(models, userId, session);
  if (profile.role !== "co_librarian" && profile.role !== "librarian") {
    throw new ApiError(403, "STAFF_REQUIRED", "Only library staff can perform this action.");
  }
  return profile;
}
export async function writeAudit(models, actor, action, details, session) {
  const _id = await nextNumber(models, "auditLogs", session);
  await models.auditLogs.create([{ _id, actor, action, details }], { session });
}

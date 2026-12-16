import { setTimeout as delay } from "node:timers/promises";

const collections = [
  "books",
  "transactions",
  "fines",
  "announcements",
  "notifications",
  "notification_reads",
  "users",
  "audit_logs",
  "library_settings",
  "categories",
  "branches",
  "academic_years",
  "auth_sessions",
];

// The database stream only includes committed changes, including transactions and out-of-band writes.
export function watchLibrary(database, onChange, onAvailability) {
  const controller = new AbortController();
  let cursor;
  const consume = async () => {
    while (!controller.signal.aborted) {
      try {
        cursor = database.watch(
          [
            {
              $match: {
                "ns.coll": { $in: collections },
                operationType: { $in: ["insert", "update", "replace", "delete"] },
              },
            },
          ],
          { fullDocument: "updateLookup", maxAwaitTimeMS: 750 },
        );
        const first = await cursor.tryNext();
        if (controller.signal.aborted) return;
        onAvailability(true);
        if (first) await onChange(first);
        for await (const change of cursor) {
          if (controller.signal.aborted) return;
          await onChange(change);
        }
      } catch {
        if (!controller.signal.aborted) console.warn("Library change stream reconnecting.");
      } finally {
        onAvailability(false);
        await cursor?.close().catch(() => {});
      }
      await delay(1500, null, { signal: controller.signal }).catch(() => {});
    }
  };
  const running = consume();
  return async () => {
    controller.abort();
    await cursor?.close().catch(() => {});
    await running;
  };
}

const everyone = "library";
const staff = "staff";
const chief = "chief";
export const userRoom = (id) => "user:" + id;
export const sessionRoom = (id) => "session:" + id;

export async function dispatchLibraryChange(change, models, notify, revoke) {
  const { fullDocument: document, documentKey, ns, operationType, updateDescription } = change;
  switch (ns.coll) {
    case "books":
      return notify([everyone], "books");
    case "announcements":
      return notify([everyone], "announcements");
    case "notifications":
      if (document?.userId === null) return notify([everyone], "notifications");
      if (document?.userId) return notify([userRoom(document.userId)], "notifications");
      return;
    case "notification_reads":
      if (document?.userId) return notify([userRoom(document.userId)], "notifications");
      return;
    case "transactions":
      if (
        operationType === "update" &&
        updateDescription?.updatedFields?.reminderRevision !== undefined &&
        Object.keys(updateDescription.updatedFields).length === 1 &&
        !updateDescription.removedFields?.length
      )
        return;
      return notify(
        document?.memberId ? [staff, userRoom(document.memberId)] : [staff],
        "transactions",
      );
    case "fines": {
      const loan =
        document &&
        (await models.transactions.findById(document.transactionId).select("memberId").lean());
      return notify(loan?.memberId ? [staff, userRoom(loan.memberId)] : [staff], "fines");
    }
    case "users": {
      if (
        operationType === "update" &&
        updateDescription?.updatedFields?.loanRevision !== undefined &&
        Object.keys(updateDescription.updatedFields).length === 1 &&
        !updateDescription.removedFields?.length
      )
        return;
      const id = documentKey._id;
      if (
        !document ||
        document.status !== "active" ||
        document.mustChangePassword ||
        document.archivedAt
      )
        revoke(userRoom(id));
      await notify([staff], "members");
      await notify([chief], "approvals");
      return notify([userRoom(id)], "profile");
    }
    case "auth_sessions":
      if (operationType === "delete") revoke(sessionRoom(documentKey._id));
      return;
    case "audit_logs":
      return notify([staff], "audit");
    case "library_settings":
      return notify([everyone], "settings");
    case "categories":
    case "branches":
    case "academic_years":
      return notify([everyone], "academics");
  }
}

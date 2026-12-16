import { createHash, randomUUID } from "node:crypto";
import { addDays, defaultRules, libraryToday } from "../models/library-values.js";
import { nextNumber } from "../models/mongo-operations.js";
import { loanEmail } from "../services/library-mail.js";

const active = { status: "active", archivedAt: null };
const attemptLimit = 5;

export function queueLoanMail(models, kind, loan, session, extra = {}) {
  const reminder = kind === "upcoming" || kind === "overdue";
  const key = `${kind}:${loan._id}${reminder ? ":" + loan.dueDate : ""}`;
  return models.emailDeliveries.updateOne(
    { _id: key },
    {
      $setOnInsert: {
        kind,
        loanId: loan._id,
        userId: loan.memberId,
        dueDate: loan.dueDate,
        ...extra,
      },
    },
    { upsert: true, session },
  );
}

export async function createLoanReminders({ db, models }, today = libraryToday()) {
  const rules = await models.settings.findById("library").lean();
  const until = addDays(today, rules?.warningDaysBeforeDue ?? defaultRules.warningDaysBeforeDue);
  const candidates = models.transactions
    .find({ status: "issued", dueDate: { $lte: until } })
    .select("dueDate")
    .lean()
    .cursor();
  let created = 0;
  for await (const candidate of candidates) {
    const kind = candidate.dueDate < today ? "overdue" : "upcoming";
    const key = `${kind}:${candidate._id}:${candidate.dueDate}`;
    if (await models.emailDeliveries.exists({ _id: key })) continue;
    created += await db.transaction(async (session) => {
      if (await models.emailDeliveries.exists({ _id: key }).session(session)) return 0;
      const loan = await models.transactions
        .findOneAndUpdate(
          { _id: candidate._id, status: "issued", dueDate: candidate.dueDate },
          { $inc: { reminderRevision: 1 } },
          { session },
        )
        .lean();
      if (!loan || !(await models.users.exists({ _id: loan.memberId, ...active }).session(session)))
        return 0;
      const book = await models.books.findById(loan.bookId).select("title").session(session).lean();
      if (!book) return 0;
      const { upsertedCount } = await queueLoanMail(models, kind, loan, session);
      if (!upsertedCount) return 0;
      const { subject, text } = loanEmail({ kind, dueDate: loan.dueDate }, book.title);
      const _id = await nextNumber(models, "notifications", session);
      await models.notifications.create(
        [
          {
            _id,
            userId: loan.memberId,
            title: subject,
            message: text,
            read: false,
          },
        ],
        { session },
      );
      return 1;
    });
  }
  return created;
}

export async function processLoanMail(
  { models },
  sendMail,
  { clock = () => new Date(), maximum = 25, log = console.info } = {},
) {
  await models.emailDeliveries.updateMany(
    { status: "sending", nextAttemptAt: { $lte: clock() }, attempts: { $gte: attemptLimit } },
    { $set: { status: "failed", completedAt: clock() }, $unset: { claim: 1 } },
  );
  let processed = 0;
  while (processed < maximum) {
    const now = clock();
    const claim = randomUUID();
    const delivery = await models.emailDeliveries
      .findOneAndUpdate(
        {
          status: { $in: ["queued", "sending"] },
          nextAttemptAt: { $lte: now },
          attempts: { $lt: attemptLimit },
        },
        {
          $set: { status: "sending", claim, nextAttemptAt: new Date(+now + 300_000) },
          $inc: { attempts: 1 },
        },
        { sort: { nextAttemptAt: 1 }, returnDocument: "after" },
      )
      .lean();
    if (!delivery) break;
    processed++;
    const result = await deliver(delivery);
    const finishedAt = clock();
    const update =
      result === "retry"
        ? {
            status: "queued",
            nextAttemptAt: new Date(+finishedAt + 60_000 * 2 ** (delivery.attempts - 1)),
          }
        : { status: result, completedAt: finishedAt };
    const { modifiedCount } = await models.emailDeliveries.updateOne(
      { _id: delivery._id, claim },
      {
        $set: update,
        $unset: { claim: 1 },
      },
    );
    if (modifiedCount) log(`Library mail ${result}.`);
  }
  return processed;

  async function deliver(delivery) {
    const [user, loan] = await Promise.all([
      models.users
        .findOne({ _id: delivery.userId, ...active })
        .select("email")
        .lean(),
      models.transactions.findById(delivery.loanId).lean(),
    ]);
    if (!user || !loan) return "skipped";
    const reminder = ["upcoming", "overdue"].includes(delivery.kind);
    if (
      reminder &&
      (loan.status !== "issued" ||
        loan.dueDate !== delivery.dueDate ||
        (delivery.kind === "upcoming" && loan.dueDate < libraryToday()))
    )
      return "skipped";
    const book = await models.books.findById(loan.bookId).select("title").lean();
    if (!book) return "skipped";
    const stableId = createHash("sha256").update(delivery._id).digest("hex");
    try {
      return (await sendMail({
        ...loanEmail(delivery, book.title),
        to: user.email,
        messageId: `<${stableId}@libflow360.local>`,
      })) === "previewed"
        ? "previewed"
        : "sent";
    } catch {
      return delivery.attempts >= attemptLimit ? "failed" : "retry";
    }
  }
}

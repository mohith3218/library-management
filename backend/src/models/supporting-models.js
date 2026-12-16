import { Schema } from "mongoose";

export const mailKinds = ["issued", "returned", "upcoming", "overdue", "fine-paid"];
const options = { versionKey: false, strict: "throw" };
export const emailDelivery = new Schema(
  {
    _id: String,
    kind: { type: String, enum: mailKinds, required: true },
    userId: { type: String, required: true },
    loanId: { type: Number, required: true },
    dueDate: String,
    returnedOn: String,
    amountPaise: Number,
    status: {
      type: String,
      enum: ["queued", "sending", "sent", "previewed", "failed", "skipped"],
      default: "queued",
    },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    claim: String,
    completedAt: Date,
  },
  options,
);
emailDelivery.index({ status: 1, nextAttemptAt: 1 });

export const coverAsset = new Schema(
  {
    _id: String,
    storage: { type: String, enum: ["mongo", "cloudinary"], required: true },
    state: { type: String, enum: ["pending", "active", "obsolete"], required: true },
    data: { type: Buffer, select: false },
    cleanupAt: Date,
  },
  options,
);
coverAsset.index({ state: 1, cleanupAt: 1 });

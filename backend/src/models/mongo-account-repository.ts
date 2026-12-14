import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { RecoveryReset } from "../../../shared/account-api.ts";
import { ApiError, serviceUnavailable } from "../utils/api-error.ts";
import type { AccountRepository } from "./account-repository.ts";
import type { MongoModels } from "./mongo-models.ts";

const derive = promisify(scrypt);
const collation = { locale: "en", strength: 2 };
const normalized = (value: string) => value.normalize("NFKC").trim().toLowerCase();
const proof = (input: Pick<RecoveryReset, "pin" | "answer">) =>
  JSON.stringify([input.pin.trim(), normalized(input.answer)]);

export function mongoAccountRepository(models: MongoModels) {
  const findUser = (identifier: string) => {
    const key = identifier.trim();
    return models.users
      .findOne(key.includes("@") ? { email: key } : { rollNumber: key })
      .collation(collation)
      .select("_id role phone branchId status")
      .lean();
  };

  const repository = {
    async profileAccess(userId: string) {
      return await models.users.findById(userId).select("status mustChangePassword -_id").lean();
    },
    async role(userId: string) {
      return (await models.users.findById(userId).select("role").lean())?.role ?? null;
    },
    async recoveryQuestion(identifier: string) {
      const user = await findUser(identifier);
      if (user?.status !== "active") return null;
      return (await models.recovery.findById(user._id).select("question").lean())?.question ?? null;
    },
    async verifyRecovery(input: Omit<RecoveryReset, "newPassword">) {
      const user = await findUser(input.identifier);
      if (user?.status !== "active" || user.phone !== input.phone.trim()) return null;
      if (user.role === "student") {
        if (!user.branchId) return null;
        const branch = await models.branches.findById(user.branchId).select("name code").lean();
        if (
          !branch ||
          ![branch.name, branch.code].some((name) => normalized(name) === normalized(input.branch))
        ) {
          return null;
        }
      }
      const stored = await models.recovery.findById(user._id).select("+salt +digest").lean();
      if (!stored) return null;
      const expected = Buffer.from(stored.digest, "hex");
      const supplied = (await derive(proof(input), Buffer.from(stored.salt, "hex"), 32)) as Buffer;
      return expected.length === supplied.length && timingSafeEqual(expected, supplied)
        ? user._id
        : null;
    },
    async setMustChangePassword(userId: string, required: boolean) {
      const result = await models.users.updateOne(
        { _id: userId },
        { $set: { mustChangePassword: required } },
      );
      if (!result.matchedCount) throw serviceUnavailable();
    },
  } satisfies AccountRepository;

  return {
    ...repository,
    async enrollRecovery(userId: string, input: { question: string; answer: string; pin: string }) {
      if (
        !/^\d{4,6}$/.test(input.pin) ||
        !normalized(input.answer) ||
        input.answer.length > 256 ||
        !input.question.trim() ||
        input.question.length > 320
      ) {
        throw new ApiError(400, "INVALID_RECOVERY", "Check the recovery details.");
      }
      if (!(await models.users.exists({ _id: userId, status: "active" }))) {
        throw new ApiError(
          403,
          "ACCOUNT_RESTRICTED",
          "This action is unavailable for your account.",
        );
      }
      const salt = randomBytes(16);
      const digest = (await derive(proof(input), salt, 32)) as Buffer;
      await models.recovery.updateOne(
        { _id: userId },
        {
          $set: {
            question: input.question.trim(),
            salt: salt.toString("hex"),
            digest: digest.toString("hex"),
          },
        },
        { upsert: true, runValidators: true },
      );
    },
  };
}

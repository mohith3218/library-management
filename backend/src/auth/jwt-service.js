import { createHash, randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { uuidPattern } from "../models/library-values.js";
import { requireActive, requireStaff, writeAudit } from "../models/mongo-operations.js";
import { ApiError } from "../utils/api-error.js";
const issuer = "libflow-360";
const audience = "libflow-360-api";
export const sessionMs = 7 * 86400_000;
const digest = (value) => createHash("sha256").update(value).digest("hex");
const randomToken = () => randomBytes(32).toString("base64url");
const invalid = () => new ApiError(401, "AUTH_REQUIRED", "Sign in to continue.");
const credentialsError = () =>
  new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password, or account unavailable.");
export const passwordFits = (value) => !value.includes("\0") && Buffer.byteLength(value) <= 72;
const verifiedEmail = (value) => value.trim().toLowerCase();
const emailCollation = { locale: "en", strength: 2 };
const chiefEnrollmentMarker = "chief-enrollment-v1";
export function authOptions(config) {
  const emailVerificationRequired = config.activationMode !== "password";
  return {
    emailVerificationRequired,
    emailRecoveryAvailable: emailVerificationRequired || config.mailMode === "smtp",
  };
}
export async function jwtService({ db, models }, auth, config) {
  const { emailVerificationRequired, emailRecoveryAvailable } = authOptions(config);
  // Password-only enrollment accepts stored password credentials without marking an email verified.
  const activeCredential = emailVerificationRequired
    ? { verified: true }
    : { hash: { $type: "string" } };
  const requireRecovery = () => {
    if (!emailRecoveryAvailable) {
      throw new ApiError(
        503,
        "RECOVERY_UNAVAILABLE",
        "Email password recovery is unavailable. Contact the librarian.",
      );
    }
  };
  const dummyHash = await bcrypt.hash(randomToken(), config.bcryptCost);
  const lookup = (email) =>
    models.users
      .findOne({ email: verifiedEmail(email) })
      .collation(emailCollation)
      .lean();
  const sign = (userId, sid) =>
    jwt.sign({ sid, kind: "access" }, config.secret, {
      algorithm: "HS256",
      subject: userId,
      issuer,
      audience,
      expiresIn: "5m",
    });
  async function current(userId, version) {
    const [profile, credential] = await Promise.all([
      models.users
        .findOne({ _id: userId, status: "active", mustChangePassword: false, archivedAt: null })
        .lean(),
      auth.credentials.exists({ _id: userId, ...activeCredential, version }),
    ]);
    if (!profile?.role || !credential) throw invalid();
    return profile;
  }
  async function socketSession(token) {
    let claims;
    try {
      claims = jwt.verify(token, config.secret, { algorithms: ["HS256"], issuer, audience });
    } catch {
      throw invalid();
    }
    if (
      typeof claims === "string" ||
      claims.kind !== "access" ||
      typeof claims.exp !== "number" ||
      !claims.sub ||
      !uuidPattern.test(claims.sub) ||
      typeof claims.sid !== "string" ||
      !uuidPattern.test(claims.sid)
    )
      throw invalid();
    const session = await auth.sessions
      .findOne({
        _id: claims.sid,
        userId: claims.sub,
        expiresAt: { $gt: new Date() },
      })
      .lean();
    if (!session) throw invalid();
    const profile = await current(session.userId, session.version);
    return {
      profile,
      sessionId: session._id,
      expiresAt: Math.min(claims.exp * 1000, session.expiresAt.getTime()),
    };
  }
  async function requestLink(email) {
    requireRecovery();
    const profile = await lookup(email);
    if (
      !profile ||
      profile.archivedAt ||
      profile.status === "suspended" ||
      !(await auth.credentials.exists({ _id: profile._id }))
    )
      return;
    const token = randomToken();
    const now = Date.now();
    try {
      await auth.resets.updateOne(
        {
          _id: profile._id,
          $or: [{ issuedAt: { $lt: new Date(now - 60_000) } }, { issuedAt: { $exists: false } }],
        },
        {
          $set: {
            digest: digest(token),
            issuedAt: new Date(now),
            expiresAt: new Date(now + 20 * 60_000),
          },
        },
        { upsert: true },
      );
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === 11000) return;
      throw error;
    }
    // Keep mail transport timing and errors out of the public response.
    void Promise.resolve()
      .then(() => config.sendReset(profile.email, config.origin + "/forgot#reset=" + token))
      .catch(() => console.error("LibFlow authentication mail delivery failed."));
  }
  return {
    requestLink,
    async bootstrapChief({ email, name, password }) {
      const address = verifiedEmail(email);
      if (
        !emailVerificationRequired &&
        (typeof password !== "string" || password.length < 15 || !passwordFits(password))
      )
        throw new Error("Configure a valid initial Chief Librarian password.");
      const existingChief = { $or: [{ role: "librarian" }, { requestedRole: "librarian" }] };
      let result;
      try {
        result = await db.transaction(async (session) => {
          if (
            (await models.users.exists(existingChief).session(session)) ||
            (await models.counters.exists({ _id: chiefEnrollmentMarker }).session(session))
          )
            return "already-configured";
          if (
            await models.users.exists({ email: address }).collation(emailCollation).session(session)
          ) {
            return "email-in-use";
          }
          // A unique marker makes initial enrollment atomic across concurrent server starts.
          await models.counters.create([{ _id: chiefEnrollmentMarker, value: 1 }], { session });
          const id = randomUUID();
          await models.users.create(
            [
              {
                _id: id,
                name,
                email: address,
                role: "librarian",
                status: "active",
                mustChangePassword: emailVerificationRequired,
              },
            ],
            { session },
          );
          const hash = emailVerificationRequired
            ? null
            : await bcrypt.hash(password, config.bcryptCost);
          await auth.credentials.create([{ _id: id, hash }], { session });
          await writeAudit(models, null, "chief.enrolled", id, session);
          return "created";
        });
      } catch (error) {
        if (error?.code !== 11000) throw error;
        return "conflict";
      }
      if (result === "created" && emailVerificationRequired) {
        await requestLink(address).catch(() =>
          console.error("Initial Chief Librarian email setup could not be requested."),
        );
      }
      return result;
    },
    async inviteMember(actor, input) {
      requireRecovery();
      const id = randomUUID();
      const email = verifiedEmail(input.email);
      try {
        await db.transaction(async (session) => {
          await requireStaff(models, actor, session);
          await models.users.create(
            [
              {
                _id: id,
                ...input,
                email,
                status: "active",
                rollNumber: input.rollNumber || null,
              },
            ],
            { session },
          );
          await auth.credentials.create([{ _id: id }], { session });
          await writeAudit(models, actor, "member.invited", id, session);
        });
      } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === 11000)
          throw new ApiError(
            409,
            "DUPLICATE_MEMBER",
            "An account already uses this email or member ID.",
          );
        throw error;
      }
      await requestLink(email);
    },
    async manageMember(actor, targetId, action) {
      const email = await db.transaction(async (session) => {
        const operator = await requireStaff(models, actor, session);
        const target = await models.users
          .findOne({ _id: targetId, archivedAt: null })
          .session(session);
        if (!target) throw new ApiError(404, "MEMBER_NOT_FOUND", "Library member not found.");
        if (
          actor === targetId ||
          target.role === "librarian" ||
          (operator.role !== "librarian" &&
            (action === "reset" ||
              target.role === "co_librarian" ||
              target.requestedRole === "co_librarian")) ||
          (action === "active" && target.requestedRole === "co_librarian")
        ) {
          throw new ApiError(
            403,
            "MEMBER_PROTECTED",
            "This account requires a different approval or administrator.",
          );
        }
        if (action === "reset") {
          requireRecovery();
          if (target.status !== "active")
            throw new ApiError(
              409,
              "MEMBER_INACTIVE",
              "Activate the account before resetting its password.",
            );
          target.mustChangePassword = true;
          await auth.credentials.updateOne(
            { _id: targetId },
            {
              $set: { hash: null, verified: false },
              $inc: { version: 1 },
            },
            { upsert: true, session, setDefaultsOnInsert: false },
          );
        } else if (action === "archive") {
          if (
            await models.transactions
              .exists({ memberId: targetId, status: "issued" })
              .session(session)
          )
            throw new ApiError(
              409,
              "MEMBER_HAS_LOANS",
              "Return the member’s borrowed books first.",
            );
          target.status = "suspended";
          target.archivedAt = new Date();
          await auth.credentials.deleteOne({ _id: targetId }, { session });
        } else {
          target.status = action;
        }
        await target.save({ session });
        await auth.sessions.deleteMany({ userId: targetId }, { session });
        await auth.resets.deleteOne({ _id: targetId }, { session });
        await writeAudit(models, actor, "member." + action, targetId, session);
        return action === "reset" ? target.email : null;
      });
      if (email) await requestLink(email);
    },
    async closeAccount(userId, password) {
      const credential = await auth.credentials.findById(userId).select("+hash").lean();
      const matches = await bcrypt.compare(password, credential?.hash || dummyHash);
      if (!matches || !credential?.hash) throw credentialsError();
      await db.transaction(async (session) => {
        const account = await requireActive(models, userId, session);
        if (account.role === "librarian")
          throw new ApiError(
            403,
            "MEMBER_PROTECTED",
            "The Chief Librarian account cannot be deleted.",
          );
        if (
          await models.transactions.exists({ memberId: userId, status: "issued" }).session(session)
        )
          throw new ApiError(
            409,
            "MEMBER_HAS_LOANS",
            "Return your borrowed books before closing your account.",
          );
        const removed = await auth.credentials.deleteOne(
          { _id: userId, version: credential.version },
          { session },
        );
        if (!removed.deletedCount) throw credentialsError();
        await models.users.updateOne(
          { _id: userId },
          {
            $set: { status: "suspended", archivedAt: new Date() },
          },
          { session },
        );
        await auth.sessions.deleteMany({ userId }, { session });
        await auth.resets.deleteOne({ _id: userId }, { session });
        await writeAudit(models, userId, "member.closed", userId, session);
      });
    },
    async register(input) {
      const {
        email,
        password,
        programRole,
        name,
        phone,
        rollNumber,
        categoryId,
        branchId,
        yearId,
        session: academicSession,
      } = input;
      const pending = programRole === "co_librarian";
      const hash = await bcrypt.hash(password, config.bcryptCost);
      try {
        await db.transaction(async (session) => {
          if (
            programRole === "student" &&
            (!categoryId ||
              !branchId ||
              !yearId ||
              !(await models.categories.exists({ _id: categoryId }).session(session)) ||
              !(await models.branches
                .exists({ _id: branchId, categoryId, active: true })
                .session(session)) ||
              !(await models.academicYears.exists({ _id: yearId, categoryId }).session(session)))
          ) {
            throw new ApiError(
              400,
              "INVALID_ACADEMIC_DATA",
              "Choose a valid academic category, branch and year.",
            );
          }
          const _id = randomUUID();
          const student = programRole === "student";
          await models.users.create(
            [
              {
                _id,
                email: verifiedEmail(email),
                name,
                phone,
                rollNumber,
                categoryId: student ? (categoryId ?? null) : null,
                branchId: student ? (branchId ?? null) : null,
                yearId: student ? (yearId ?? null) : null,
                session: student ? (academicSession ?? null) : null,
                status: pending ? "pending" : "active",
                role: pending ? null : programRole,
                requestedRole: pending ? programRole : null,
              },
            ],
            { session },
          );
          await auth.credentials.create([{ _id, hash }], { session });
        });
      } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === 11000) return;
        throw error;
      }
      if (emailVerificationRequired) await requestLink(email);
    },
    async reset(token, password) {
      const hash = await bcrypt.hash(password, config.bcryptCost);
      await db.transaction(async (session) => {
        const link = await auth.resets
          .findOneAndDelete(
            {
              digest: digest(token),
              expiresAt: { $gt: new Date() },
            },
            { session },
          )
          .lean();
        if (
          !link ||
          !(await models.users
            .exists({ _id: link._id, status: { $ne: "suspended" }, archivedAt: null })
            .session(session))
        ) {
          throw new ApiError(400, "INVALID_LINK", "The link is invalid or expired.");
        }
        const result = await auth.credentials.updateOne(
          { _id: link._id },
          {
            $set: { hash, verified: true },
            $inc: { version: 1 },
          },
          { session },
        );
        if (!result.matchedCount)
          throw new ApiError(400, "INVALID_LINK", "The link is invalid or expired.");
        await models.users.updateOne(
          { _id: link._id },
          { $set: { mustChangePassword: false } },
          { session },
        );
        await auth.sessions.deleteMany({ userId: link._id }, { session });
      });
    },
    async changePassword(userId, oldPassword, newPassword) {
      const credential = await auth.credentials
        .findOne({ _id: userId, ...activeCredential })
        .select("+hash")
        .lean();
      const matches = await bcrypt.compare(oldPassword, credential?.hash || dummyHash);
      if (!matches || !credential?.hash) throw credentialsError();
      const hash = await bcrypt.hash(newPassword, config.bcryptCost);
      await db.transaction(async (session) => {
        const result = await auth.credentials.updateOne(
          { _id: userId, version: credential.version },
          {
            $set: { hash },
            $inc: { version: 1 },
          },
          { session },
        );
        if (!result.modifiedCount) throw credentialsError();
        await auth.sessions.deleteMany({ userId }, { session });
        await auth.resets.deleteOne({ _id: userId }, { session });
      });
    },
    async login(email, password) {
      const profile = await lookup(email);
      const credential = profile
        ? await auth.credentials.findById(profile._id).select("+hash").lean()
        : null;
      const matches = await bcrypt.compare(password, credential?.hash || dummyHash);
      if (
        !matches ||
        !credential?.hash ||
        (emailVerificationRequired && !credential.verified) ||
        profile?.archivedAt ||
        profile?.status !== "active" ||
        !profile.role ||
        profile.mustChangePassword
      )
        throw credentialsError();
      const sid = randomUUID();
      const refresh = sid + "." + randomToken();
      await auth.sessions.create({
        _id: sid,
        userId: profile._id,
        version: credential.version,
        refreshHash: digest(refresh),
        expiresAt: new Date(Date.now() + sessionMs),
      });
      return { token: sign(profile._id, sid), refresh, maxAge: sessionMs };
    },
    async access(token) {
      return (await socketSession(token)).profile;
    },
    socketSession,
    async refresh(value) {
      const sid = value.split(".")[0] ?? "";
      if (!uuidPattern.test(sid)) throw invalid();
      const match = { _id: sid, refreshHash: digest(value), expiresAt: { $gt: new Date() } };
      const session = await auth.sessions.findOne(match).lean();
      if (!session) throw invalid();
      await current(session.userId, session.version);
      const refresh = sid + "." + randomToken();
      if (
        !(await auth.sessions.updateOne(match, { $set: { refreshHash: digest(refresh) } }))
          .modifiedCount
      )
        throw invalid();
      return {
        token: sign(session.userId, sid),
        refresh,
        maxAge: session.expiresAt.getTime() - Date.now(),
      };
    },
    async logout(value) {
      await auth.sessions.deleteOne({ refreshHash: digest(value) });
    },
  };
}

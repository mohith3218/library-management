import { randomBytes } from "node:crypto";
import { ApiError } from "../utils/api-error.js";
const chiefProtected = () =>
  new ApiError(403, "CHIEF_ACCOUNT_PROTECTED", "The Chief Librarian account is protected.");
export function accountService(repository, identity) {
  async function checkMemberTarget(caller, memberId) {
    if (memberId === caller.userId) {
      throw new ApiError(403, "SELF_TARGET", "Use your account settings for this action.");
    }
    if ((await repository.role(memberId)) === "librarian") throw chiefProtected();
  }
  return {
    async caller(token) {
      const user = await identity.resolveToken(token);
      if (!user) throw new ApiError(401, "AUTH_REQUIRED", "Sign in to continue.");
      const [profile, role] = await Promise.all([
        repository.profileAccess(user.id),
        repository.role(user.id),
      ]);
      if (profile?.status !== "active" || profile.mustChangePassword) {
        throw new ApiError(
          403,
          "ACCOUNT_RESTRICTED",
          "This action is unavailable for your account.",
        );
      }
      return { userId: user.id, email: user.email, role };
    },
    async recoveryQuestion(identifier) {
      return { question: await repository.recoveryQuestion(identifier) };
    },
    async recoverPassword({ newPassword, ...credentials }) {
      const userId = await repository.verifyRecovery(credentials);
      if (!userId || !(await identity.replacePassword(userId, newPassword))) {
        throw new ApiError(422, "RECOVERY_REJECTED", "Details did not match.");
      }
      try {
        await repository.setMustChangePassword(userId, false);
      } catch {
        throw new ApiError(
          503,
          "PROFILE_UPDATE_FAILED",
          "Your password was updated. Contact library staff if you cannot sign in.",
        );
      }
      return { ok: true };
    },
    async createMember(input) {
      return { ok: true, userId: await identity.createMember(input) };
    },
    async deleteMember(caller, memberId) {
      await checkMemberTarget(caller, memberId);
      if (!(await identity.deleteUser(memberId))) {
        throw new ApiError(422, "MEMBER_DELETE_FAILED", "The member could not be deleted.");
      }
      return { ok: true };
    },
    async resetMemberPassword(caller, memberId) {
      await checkMemberTarget(caller, memberId);
      const tempPassword = `LF!${randomBytes(12).toString("base64url")}`;
      // The two stores cannot share a transaction. Set the access restriction before changing the password.
      await repository.setMustChangePassword(memberId, true);
      if (!(await identity.replacePassword(memberId, tempPassword))) {
        throw new ApiError(
          422,
          "MEMBER_RESET_FAILED",
          "The password could not be reset. Retry the reset.",
        );
      }
      return { ok: true, tempPassword };
    },
    async deleteAccount(caller, password) {
      if (caller.role === "librarian") throw chiefProtected();
      if (
        !caller.email ||
        (await identity.confirmPassword(caller.email, password)) !== caller.userId
      ) {
        throw new ApiError(403, "PASSWORD_INCORRECT", "Password incorrect.");
      }
      if (!(await identity.deleteUser(caller.userId))) {
        throw new ApiError(422, "ACCOUNT_DELETE_FAILED", "The account could not be deleted.");
      }
      return { ok: true };
    },
  };
}

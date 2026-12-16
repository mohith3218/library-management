import { ApiError, serviceUnavailable } from "../utils/api-error.js";
function checkProvider(error) {
  if (error && (!error.status || error.status >= 500)) throw serviceUnavailable();
}
export function supabaseIdentity(clients) {
  const admin = () => clients.admin().auth.admin;
  return {
    async resolveToken(token) {
      const { data, error } = await clients.admin().auth.getUser(token);
      checkProvider(error);
      return error ? null : data.user;
    },
    async confirmPassword(email, password) {
      const { data, error } = await clients
        .passwordCheck()
        .auth.signInWithPassword({ email, password });
      checkProvider(error);
      return error ? null : data.user?.id;
    },
    async createMember({ email, password, ...profile }) {
      const { data, error } = await admin().createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          ...profile,
          roll_number: profile.roll_number ?? null,
          department: profile.department ?? null,
          category_id: profile.category_id ?? null,
          branch_id: profile.branch_id ?? null,
          year_id: profile.year_id ?? null,
          session: profile.session ?? "2026-27",
        },
      });
      if (
        error?.code === "email_exists" ||
        error?.code === "user_already_exists" ||
        (error && /already registered|already exists|duplicate/i.test(error.message))
      ) {
        throw new ApiError(
          409,
          "MEMBER_ALREADY_EXISTS",
          "This roll number / staff ID or email is already registered.",
        );
      }
      checkProvider(error);
      if (error || !data.user)
        throw new ApiError(422, "MEMBER_CREATE_FAILED", "The member could not be added.");
      return data.user.id;
    },
    async replacePassword(userId, password) {
      const { error } = await admin().updateUserById(userId, { password });
      checkProvider(error);
      return !error;
    },
    async deleteUser(userId) {
      const { error } = await admin().deleteUser(userId);
      checkProvider(error);
      return !error;
    },
  };
}

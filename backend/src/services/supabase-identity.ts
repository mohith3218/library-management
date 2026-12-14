import type { AuthError } from "@supabase/supabase-js";
import type { NewMember } from "../../../shared/account-api.ts";
import type { SupabaseClients } from "../config/supabase.ts";
import { ApiError, serviceUnavailable } from "../utils/api-error.ts";

export type MemberRegistration = NewMember & { role: "student" | "teacher" };

function checkProvider(error: AuthError | null) {
  if (error && (!error.status || error.status >= 500)) throw serviceUnavailable();
}

export function supabaseIdentity(clients: SupabaseClients) {
  const admin = () => clients.admin().auth.admin;
  return {
    async resolveToken(token: string) {
      const { data, error } = await clients.admin().auth.getUser(token);
      checkProvider(error);
      return error ? null : data.user;
    },
    async confirmPassword(email: string, password: string) {
      const { data, error } = await clients
        .passwordCheck()
        .auth.signInWithPassword({ email, password });
      checkProvider(error);
      return error ? null : data.user?.id;
    },
    async createMember({ email, password, ...profile }: MemberRegistration) {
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
    async replacePassword(userId: string, password: string) {
      const { error } = await admin().updateUserById(userId, { password });
      checkProvider(error);
      return !error;
    },
    async deleteUser(userId: string) {
      const { error } = await admin().deleteUser(userId);
      checkProvider(error);
      return !error;
    },
  };
}

export type IdentityService = ReturnType<typeof supabaseIdentity>;

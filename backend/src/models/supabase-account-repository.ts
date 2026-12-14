import type { SupabaseClients } from "../config/supabase.ts";
import { serviceUnavailable } from "../utils/api-error.ts";
import type { AccountRepository, AccountRole } from "./account-repository.ts";

const roles = new Set<AccountRole>(["librarian", "co_librarian", "teacher", "student"]);

export function supabaseAccountRepository(clients: SupabaseClients): AccountRepository {
  return {
    async profileAccess(userId) {
      const { data, error } = await clients
        .admin()
        .from("profiles")
        .select("status,must_change_password")
        .eq("id", userId)
        .maybeSingle();
      if (error) throw serviceUnavailable();
      return (
        data && { status: data.status, mustChangePassword: data.must_change_password === true }
      );
    },
    async role(userId) {
      const { data, error } = await clients
        .admin()
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw serviceUnavailable();
      return roles.has(data?.role) ? (data?.role as AccountRole) : null;
    },
    async recoveryQuestion(identifier) {
      const { data, error } = await clients
        .admin()
        .rpc("recovery_question", { p_identifier: identifier });
      if (error) throw serviceUnavailable();
      return typeof data === "string" ? data : null;
    },
    async verifyRecovery(input) {
      const { data, error } = await clients.admin().rpc("verify_recovery", {
        p_identifier: input.identifier,
        p_pin: input.pin,
        p_answer: input.answer,
        p_phone: input.phone,
        p_branch: input.branch,
      });
      if (error?.code === "P0001") return null;
      if (error) throw serviceUnavailable();
      return typeof data === "string" ? data : null;
    },
    async setMustChangePassword(userId, required) {
      const { data, error } = await clients
        .admin()
        .from("profiles")
        .update({ must_change_password: required })
        .eq("id", userId)
        .select("id")
        .maybeSingle();
      if (error || !data) throw serviceUnavailable();
    },
  };
}

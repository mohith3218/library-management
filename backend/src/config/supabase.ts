import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { SupabaseConfig } from "./env.ts";
import { ApiError } from "../utils/api-error.ts";

const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

export function supabaseClients(config: SupabaseConfig) {
  function connect(key?: string) {
    if (!config.url || !key) {
      throw new ApiError(503, "SERVICE_NOT_CONFIGURED", "The library service is not configured.");
    }
    return createClient(config.url, key, { auth });
  }

  let admin: SupabaseClient | undefined;
  return {
    admin: () => (admin ??= connect(config.serviceRoleKey)),
    // Password confirmation creates a session. Keep it isolated from the admin client.
    passwordCheck: () => connect(config.publishableKey || config.serviceRoleKey),
  };
}

export type SupabaseClients = ReturnType<typeof supabaseClients>;

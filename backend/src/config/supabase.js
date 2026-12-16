import { createClient } from "@supabase/supabase-js";
import { ApiError } from "../utils/api-error.js";
const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
export function supabaseClients(config) {
  function connect(key) {
    if (!config.url || !key) {
      throw new ApiError(503, "SERVICE_NOT_CONFIGURED", "The library service is not configured.");
    }
    return createClient(config.url, key, { auth });
  }
  let admin;
  return {
    admin: () => (admin ??= connect(config.serviceRoleKey)),
    // Password confirmation creates a session. Keep it isolated from the admin client.
    passwordCheck: () => connect(config.publishableKey || config.serviceRoleKey),
  };
}

import { createApiApp } from "./app-base.js";
import { readConfig } from "./config/env.js";
import { supabaseClients } from "./config/supabase.js";
import { supabaseAccountRepository } from "./models/supabase-account-repository.js";
import { accountRoutes } from "./routes/account-routes.js";
import { accountService } from "./services/account-service.js";
import { supabaseIdentity } from "./services/supabase-identity.js";
export function createApp(config = readConfig(), repository, stagedAuth) {
  if (stagedAuth) return createApiApp(config, stagedAuth);
  const supabase = supabaseClients(config.supabase);
  return createApiApp(
    config,
    accountRoutes(
      accountService(repository ?? supabaseAccountRepository(supabase), supabaseIdentity(supabase)),
    ),
  );
}

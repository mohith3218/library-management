import express from "express";
import { API_PREFIX } from "../../shared/account-api.ts";
import { readConfig, type BackendConfig } from "./config/env.ts";
import { supabaseClients } from "./config/supabase.ts";
import { handleError, notFound } from "./middleware/errors.ts";
import { allowBrowserOrigins } from "./middleware/origin.ts";
import type { AccountRepository } from "./models/account-repository.ts";
import { supabaseAccountRepository } from "./models/supabase-account-repository.ts";
import { accountRoutes } from "./routes/account-routes.ts";
import { accountService } from "./services/account-service.ts";
import { supabaseIdentity } from "./services/supabase-identity.ts";

export function createApp(config: BackendConfig = readConfig(), repository?: AccountRepository) {
  const app = express();
  const supabase = supabaseClients(config.supabase);
  const accounts = accountService(
    repository ?? supabaseAccountRepository(supabase),
    supabaseIdentity(supabase),
  );
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustedProxyHops || false);
  app.use((_req, res, next) => {
    res.set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    next();
  });
  app.use(API_PREFIX, allowBrowserOrigins(config.allowedOrigins));
  app.get(`${API_PREFIX}/health`, (_req, res) => {
    res.json({ status: "ok", service: "libflow-360-api" });
  });
  app.use(API_PREFIX, accountRoutes(accounts));
  app.use(notFound);
  app.use(handleError);
  return app;
}

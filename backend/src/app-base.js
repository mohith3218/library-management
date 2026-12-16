import express from "express";
import { API_PREFIX } from "../../shared/account-api.js";
import { handleError, notFound } from "./middleware/errors.js";
import { allowBrowserOrigins } from "./middleware/origin.js";
export function createApiApp(config, routes) {
  const app = express();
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
  app.use(API_PREFIX, routes);
  app.use(notFound);
  app.use(handleError);
  return app;
}

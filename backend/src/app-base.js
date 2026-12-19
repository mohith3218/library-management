import express from "express";
import { API_PREFIX } from "../../shared/account-api.js";
import { handleError, notFound } from "./middleware/errors.js";
import { allowBrowserOrigins } from "./middleware/origin.js";
export function createApiApp(config, routes, { isReady = () => true, webRoot } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustedProxyHops || false);
  app.use((_req, res, next) => {
    res.set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    next();
  });
  app.use(API_PREFIX, allowBrowserOrigins(config.allowedOrigins));
  app.get(`${API_PREFIX}/health/live`, (_req, res) => {
    res.json({ status: "ok", service: "libflow-360-api" });
  });
  app.get(`${API_PREFIX}/health/ready`, async (_req, res) => {
    const ready = await isReady();
    res.status(ready ? 200 : 503).json({
      status: ready ? "ready" : "unavailable",
      service: "libflow-360-api",
    });
  });
  app.get(`${API_PREFIX}/health`, async (_req, res) => {
    const ready = await isReady();
    res.status(ready ? 200 : 503).json({
      status: ready ? "ok" : "unavailable",
      service: "libflow-360-api",
    });
  });
  app.use(API_PREFIX, routes);
  if (webRoot) {
    app.use(express.static(webRoot, { index: false, fallthrough: true }));
    app.use((req, res, next) => {
      if (
        req.method !== "GET" ||
        !req.accepts("html") ||
        req.path === API_PREFIX ||
        req.path.startsWith(API_PREFIX + "/") ||
        req.path.startsWith("/socket.io/")
      ) {
        next();
        return;
      }
      res.sendFile("index.html", { root: webRoot });
    });
  }
  app.use(notFound);
  app.use(handleError);
  return app;
}

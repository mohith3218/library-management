import cors from "cors";
import type { Request } from "express";
import { ApiError } from "../utils/api-error.ts";

export function allowBrowserOrigins(allowedOrigins: ReadonlySet<string>) {
  return cors<Request>((req, callback) => {
    const origin = req.get("origin");
    const sameOrigin = `${req.protocol}://${req.get("host")}`;
    if (origin && origin !== sameOrigin && !allowedOrigins.has(origin)) {
      callback(new ApiError(403, "ORIGIN_DENIED", "This request origin is not allowed."));
      return;
    }
    callback(null, {
      origin: origin || false,
      methods: ["GET", "HEAD", "POST", "DELETE"],
      allowedHeaders: ["Accept", "Authorization", "Content-Type"],
      exposedHeaders: ["Retry-After"],
    });
  });
}

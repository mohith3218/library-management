import cors from "cors";
import { ApiError } from "../utils/api-error.js";
export function allowBrowserOrigins(allowedOrigins) {
  return cors((req, callback) => {
    const origin = req.get("origin");
    const sameOrigin = `${req.protocol}://${req.get("host")}`;
    if (origin && origin !== sameOrigin && !allowedOrigins.has(origin)) {
      callback(new ApiError(403, "ORIGIN_DENIED", "This request origin is not allowed."));
      return;
    }
    callback(null, {
      origin: origin || false,
      methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
      allowedHeaders: ["Accept", "Authorization", "Content-Type", "X-LibFlow-CSRF"],
      exposedHeaders: ["Retry-After"],
    });
  });
}

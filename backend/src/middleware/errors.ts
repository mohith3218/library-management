import type { ErrorRequestHandler, RequestHandler } from "express";
import { ApiError } from "../utils/api-error.ts";

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new ApiError(404, "ROUTE_NOT_FOUND", "Library operation not found."));
};

function normalize(error: unknown) {
  if (error instanceof ApiError) return error;
  if (error instanceof URIError)
    return new ApiError(400, "INVALID_INPUT", "Check the submitted details.");
  if (error && typeof error === "object" && "type" in error) {
    switch (error.type) {
      case "entity.parse.failed":
      case "request.size.invalid":
      case "request.aborted":
        return new ApiError(400, "INVALID_JSON", "The request contains invalid JSON.");
      case "entity.too.large":
        return new ApiError(413, "BODY_TOO_LARGE", "The request is too large.");
      case "encoding.unsupported":
      case "charset.unsupported":
        return new ApiError(415, "UNSUPPORTED_ENCODING", "The request encoding is unsupported.");
    }
  }
  return new ApiError(
    500,
    "INTERNAL_ERROR",
    "The library service could not complete this request.",
  );
}

export const handleError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const response = normalize(error);
  if (response.status === 401) res.set("WWW-Authenticate", "Bearer");
  res.status(response.status).json({ ok: false, code: response.code, message: response.message });
};

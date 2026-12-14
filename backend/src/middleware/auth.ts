import type { RequestHandler } from "express";
import type { AccountService, Caller } from "../services/account-service.ts";
import { ApiError } from "../utils/api-error.ts";

export function authenticate(accounts: AccountService): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer (\S+)$/i.exec(req.get("authorization") ?? "")?.[1];
    if (!token) throw new ApiError(401, "AUTH_REQUIRED", "Sign in to continue.");
    res.locals.caller = await accounts.caller(token);
    next();
  };
}

export const requireStaff: RequestHandler = (_req, res, next) => {
  const { role } = res.locals.caller as Caller;
  if (role !== "librarian" && role !== "co_librarian") {
    throw new ApiError(403, "STAFF_REQUIRED", "Only library staff can perform this action.");
  }
  next();
};

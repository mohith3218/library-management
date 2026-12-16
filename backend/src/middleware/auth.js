import { ApiError } from "../utils/api-error.js";
export function authenticate(accounts) {
  return async (req, res, next) => {
    const token = /^Bearer (\S+)$/i.exec(req.get("authorization") ?? "")?.[1];
    if (!token) throw new ApiError(401, "AUTH_REQUIRED", "Sign in to continue.");
    res.locals.caller = await accounts.caller(token);
    next();
  };
}
export const requireStaff = (_req, res, next) => {
  const { role } = res.locals.caller;
  if (role !== "librarian" && role !== "co_librarian") {
    throw new ApiError(403, "STAFF_REQUIRED", "Only library staff can perform this action.");
  }
  next();
};

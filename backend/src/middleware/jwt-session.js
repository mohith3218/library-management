import { ApiError } from "../utils/api-error.js";
export const viewer = (res) => res.locals.profile;
export function jwtSession(auth) {
  return async (req, res, next) => {
    const token = req.get("authorization")?.match(/^Bearer ([^ ]{1,2048})$/i)?.[1];
    if (!token) throw new ApiError(401, "AUTH_REQUIRED", "Sign in to continue.");
    res.locals.profile = await auth.access(token);
    next();
  };
}
export const sameOrigin = (origin) => (req, _res, next) => {
  if (
    !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
    (req.get("origin") !== origin || req.get("x-libflow-csrf") !== "1")
  ) {
    throw new ApiError(403, "CSRF_DENIED", "This request origin is not allowed.");
  }
  next();
};
export const staff = (_req, res, next) => {
  if (!["librarian", "co_librarian"].includes(viewer(res).role ?? ""))
    throw new ApiError(403, "STAFF_REQUIRED", "Only library staff can perform this action.");
  next();
};
export const chief = (_req, res, next) => {
  if (viewer(res).role !== "librarian")
    throw new ApiError(403, "CHIEF_REQUIRED", "Only the Chief Librarian can perform this action.");
  next();
};

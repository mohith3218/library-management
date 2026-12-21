import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { body, matchedData, param } from "express-validator";
import { authOptions, passwordFits } from "../auth/jwt-service.js";
import { jsonBody, validate } from "../middleware/validation.js";
import { chief, jwtSession, sameOrigin, viewer } from "../middleware/jwt-session.js";
import { mongoCatalogueRepository } from "../models/mongo-catalogue-repository.js";
import { ApiError } from "../utils/api-error.js";
const email = body("email").isString().bail().trim().isLength({ max: 320 }).isEmail();
const password = (field, minimum) =>
  body(field)
    .isString()
    .bail()
    .custom((value) => value.length >= minimum && passwordFits(value));
const text = (field, min, max) => body(field).isString().bail().trim().isLength({ min, max });
const lookup = (field) =>
  body(field)
    .optional()
    .custom((value) => typeof value === "number" && Number.isSafeInteger(value) && value > 0);
const profileDto = (profile) => ({
  id: profile._id,
  name: profile.name,
  email: profile.email,
  role: profile.role,
  status: profile.status,
});
export function jwtRoutes(database, auth, config) {
  const router = Router();
  const { models } = database;
  const catalogue = mongoCatalogueRepository(database);
  const mount = "/auth/jwt";
  const options = authOptions(config);
  const cookieName = config.secure ? "__Host-libflow_refresh" : "libflow_dev_refresh";
  const cookie = { httpOnly: true, secure: config.secure, sameSite: "strict", path: "/" };
  const readCookie = (req) => {
    const prefix = cookieName + "=";
    const matching = (req.get("cookie") ?? "")
      .split(";")
      .map((part) => part.trim())
      .filter((part) => part.startsWith(prefix));
    return matching.length === 1 ? matching[0].slice(prefix.length) : "";
  };
  const issue = (res, session) => {
    res.cookie(cookieName, session.refresh, { ...cookie, maxAge: session.maxAge });
    res.json({ token: session.token });
  };
  const authenticate = jwtSession(auth);
  const throttle = (limit) =>
    rateLimit({
      windowMs: 15 * 60_000,
      limit,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      handler: () => {
        throw new ApiError(429, "RATE_LIMIT", "Too many requests. Try again later.");
      },
    });
  router.use(mount, sameOrigin(config.origin));
  router.get(mount + "/options", throttle(120), (_req, res) => res.json(options));
  router.post(
    mount + "/register",
    throttle(12),
    jsonBody,
    [
      email,
      password("password", 15),
      text("name", 2, 160),
      text("phone", 10, 10).matches(/^\d{10}$/),
      text("rollNumber", 1, 128),
      body("programRole").isString().bail().isIn(["student", "teacher", "co_librarian"]),
      lookup("categoryId"),
      lookup("branchId"),
      lookup("yearId"),
      text("session", 1, 32).optional(),
    ],
    validate,
    async (req, res) => {
      await auth.register(matchedData(req));
      res
        .status(202)
        .json({ accepted: true, emailVerificationRequired: options.emailVerificationRequired });
    },
  );
  router.post(
    mount + "/login",
    throttle(15),
    jsonBody,
    [email, password("password", 1)],
    validate,
    async (req, res) => {
      const data = matchedData(req);
      issue(res, await auth.login(data.email, data.password));
    },
  );
  router.post(mount + "/refresh", throttle(120), async (req, res) => {
    issue(res, await auth.refresh(readCookie(req)));
  });
  router.post(mount + "/logout", async (req, res) => {
    await auth.logout(readCookie(req));
    res.clearCookie(cookieName, cookie).sendStatus(204);
  });
  router.post(mount + "/recovery", throttle(8), jsonBody, [email], validate, (req, res) => {
    if (!options.emailRecoveryAvailable)
      throw new ApiError(
        503,
        "RECOVERY_UNAVAILABLE",
        "Email password recovery is unavailable. Contact the librarian.",
      );
    const data = matchedData(req);
    res.status(202).json({ accepted: true });
    void auth
      .requestLink(data.email)
      .catch(() => console.error("LibFlow recovery could not be queued."));
  });
  router.post(
    mount + "/reset",
    throttle(10),
    jsonBody,
    [text("token", 43, 43).matches(/^[A-Za-z0-9_-]+$/), password("password", 15)],
    validate,
    async (req, res) => {
      const data = matchedData(req);
      await auth.reset(data.token, data.password);
      res.clearCookie(cookieName, cookie).sendStatus(204);
    },
  );
  router.get(mount + "/academics", throttle(120), async (_req, res) => {
    const [categories, branches, years] = await Promise.all([
      models.categories.find().sort({ _id: 1 }).lean(),
      models.branches.find({ active: true }).sort({ name: 1 }).lean(),
      models.academicYears.find().sort({ yearNumber: 1 }).lean(),
    ]);
    res.json({
      categories: categories.map(({ _id: id, name }) => ({ id, name })),
      branches: branches.map(({ _id: id, categoryId, name, code, active }) => ({
        id,
        category_id: categoryId,
        name,
        code,
        active,
      })),
      years: years.map(({ _id: id, categoryId, yearNumber, label }) => ({
        id,
        category_id: categoryId,
        year_number: yearNumber,
        label,
      })),
    });
  });
  router.get(mount + "/me", authenticate, (_req, res) => {
    res.json(profileDto(viewer(res)));
  });
  router.post(
    mount + "/password",
    throttle(10),
    authenticate,
    jsonBody,
    [password("oldPassword", 1), password("password", 15)],
    validate,
    async (req, res) => {
      const data = matchedData(req);
      await auth.changePassword(viewer(res)._id, data.oldPassword, data.password);
      res.clearCookie(cookieName, cookie).sendStatus(204);
    },
  );
  router.get(
    mount + "/profiles/:id",
    authenticate,
    [param("id").isUUID()],
    validate,
    (req, res) => {
      const profile = viewer(res);
      if (profile._id !== req.params.id)
        throw new ApiError(403, "OWNER_REQUIRED", "This profile is private.");
      res.json(profileDto(profile));
    },
  );
  router.get(mount + "/approvals", authenticate, chief, async (_req, res) => {
    res.json((await catalogue.coLibrarianRequests(viewer(res)._id)).map(profileDto));
  });
  router.post(
    mount + "/approvals/:id",
    authenticate,
    chief,
    jsonBody,
    [param("id").isUUID(), body("approve").custom((value) => typeof value === "boolean")],
    validate,
    async (req, res) => {
      const { id, approve } = matchedData(req);
      await catalogue.reviewCoLibrarian(viewer(res)._id, id, approve);
      res.sendStatus(204);
    },
  );
  return router;
}

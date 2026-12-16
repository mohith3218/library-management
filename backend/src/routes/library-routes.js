import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { body, param, query } from "express-validator";
import { passwordFits } from "../auth/jwt-service.js";
import {
  input,
  memberId,
  mutate,
  read,
  recordId,
  returnDate,
} from "../controllers/library-controller.js";
import { chief, jwtSession, sameOrigin, staff } from "../middleware/jwt-session.js";
import { jsonBody, validate } from "../middleware/validation.js";
import { coverUpload } from "../middleware/cover-upload.js";
import { paymentModes, statuses, uuidPattern, validDay } from "../models/library-values.js";
import { libraryService, profileView } from "../services/library-service.js";
import { ApiError } from "../utils/api-error.js";
import { bookCoverService } from "../services/book-covers.js";
import { createCoverStorage } from "../services/cover-storage.js";
const text = (key, max, min = 1) => body(key).isString().bail().trim().isLength({ min, max });
const integer = (key, min, max) =>
  body(key).custom((v) => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max);
const id = param("id").isInt({ min: 1, max: Number.MAX_SAFE_INTEGER });
const uuid = param("id").isUUID();
const search = query("q").optional().isString().bail().trim().isLength({ max: 120 });
const word = (key, words) => body(key).isString().bail().isIn(words);
const date = (key) => body(key).isString().bail().custom(validDay);
const book = [
  text("title", 320),
  text("author", 320),
  text("category", 160).optional({ values: "null" }),
  integer("totalCopies", 1, 100000),
];
const requestId = body("requestId").isString().bail().isUUID();
const confirmPassword = body("password")
  .isString()
  .bail()
  .custom((v) => v.length > 0 && passwordFits(v));
const closeThrottle = rateLimit({
  windowMs: 15 * 60_000,
  limit: 8,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: () => {
    throw new ApiError(429, "RATE_LIMIT", "Too many requests. Try again later.");
  },
});
const urls = (v) => {
  const url = URL.parse(v);
  return Boolean(
    url && ["https:", "http:"].includes(url.protocol) && !url.username && !url.password,
  );
};
export function libraryRoutes(
  database,
  auth,
  config,
  storage = createCoverStorage(database.models, {}),
) {
  const r = Router();
  const svc = libraryService(database);
  const { catalogue, circulation, library } = svc;
  const covers = bookCoverService(database, storage);
  r.use(sameOrigin(config.origin), jwtSession(auth));
  r.get(
    "/profile",
    read((u) => profileView(u)),
  );
  r.put(
    "/profile",
    jsonBody,
    [
      text("name", 160, 2),
      body("phone").custom((v) => v === null || (typeof v === "string" && /^\d{10}$/.test(v))),
      body("avatar").custom(
        (v) => v === null || (typeof v === "string" && v.length <= 1000 && urls(v)),
      ),
      word("pictureVisibility", ["everyone", "staff", "nobody"]),
      body("monthlyReadingGoal").custom(
        (v) =>
          v === null || (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= 100000),
      ),
    ],
    validate,
    mutate((u, req) => catalogue.saveProfile(u._id, input(req))),
  );
  r.post(
    "/profile/close",
    closeThrottle,
    jsonBody,
    [confirmPassword],
    validate,
    mutate((u, req) => auth.closeAccount(u._id, input(req).password)),
  );
  r.get(
    "/books",
    [
      search,
      query("page").optional().isInt({ min: 0, max: 10000 }),
      query("pageSize").optional().isInt({ min: 1, max: 200 }),
    ],
    validate,
    read((_u, req) => {
      const data = input(req);
      return svc.books(data.q ?? "", Number(data.page ?? 0), Number(data.pageSize ?? 20));
    }),
  );
  r.post(
    "/books",
    staff,
    jsonBody,
    book,
    validate,
    mutate((u, req) =>
      catalogue.createBook(u._id, {
        ...input(req),
        category: input(req).category ?? null,
      }),
    ),
  );
  r.put(
    "/books/:id",
    staff,
    jsonBody,
    [id, ...book],
    validate,
    mutate((u, req) => {
      const { title, author, totalCopies, category } = input(req);
      return catalogue.updateBook(u._id, recordId(req), {
        title,
        author,
        totalCopies,
        category: category ?? null,
      });
    }),
  );
  r.delete(
    "/books/:id",
    staff,
    [id],
    validate,
    mutate((u, req) => catalogue.archiveBook(u._id, recordId(req))),
  );
  r.get("/books/:id/cover", [id], validate, async (req, res) => {
    res.type("image/webp").send(await covers.read(recordId(req)));
  });
  r.put(
    "/books/:id/cover",
    staff,
    [id],
    validate,
    coverUpload,
    read((u, req) => covers.replace(u._id, recordId(req), req.file)),
  );
  r.delete(
    "/books/:id/cover",
    staff,
    [id],
    validate,
    mutate((u, req) => covers.remove(u._id, recordId(req))),
  );
  r.get(
    "/academics",
    read(() => svc.categories()),
  );
  r.post(
    "/categories",
    staff,
    jsonBody,
    [text("name", 160)],
    validate,
    mutate((u, req) => svc.saveCategory(u._id, input(req).name)),
  );
  r.put(
    "/categories/:id",
    staff,
    jsonBody,
    [id, text("name", 160)],
    validate,
    mutate((u, req) => svc.saveCategory(u._id, input(req).name, recordId(req))),
  );
  r.delete(
    "/categories/:id",
    staff,
    [id],
    validate,
    mutate((u, req) => svc.removeCategory(u._id, recordId(req))),
  );
  r.get(
    "/members",
    staff,
    [search, query("status").optional().isString().bail().isIn(statuses)],
    validate,
    read(async (u, req) => {
      const { q, status } = input(req);
      return (await catalogue.members(u._id, q, status)).map(profileView);
    }),
  );
  r.post(
    "/members",
    staff,
    jsonBody,
    [
      text("name", 160, 2),
      text("email", 320).isEmail(),
      text("phone", 10, 10).matches(/^\d{10}$/),
      word("role", ["student", "teacher"]),
      text("rollNumber", 128, 0).optional(),
      text("department", 160, 0).optional(),
    ],
    validate,
    mutate((u, req) => auth.inviteMember(u._id, input(req))),
  );
  r.put(
    "/members/:id/status",
    staff,
    jsonBody,
    [uuid, word("status", ["active", "suspended"])],
    validate,
    mutate((u, req) => auth.manageMember(u._id, memberId(req), input(req).status)),
  );
  r.delete(
    "/members/:id",
    staff,
    [uuid],
    validate,
    mutate((u, req) => auth.manageMember(u._id, memberId(req), "archive")),
  );
  r.post(
    "/members/:id/reset",
    chief,
    [uuid],
    validate,
    mutate((u, req) => auth.manageMember(u._id, memberId(req), "reset")),
  );
  r.get(
    "/approvals",
    chief,
    read(async (u) => (await catalogue.coLibrarianRequests(u._id)).map(profileView)),
  );
  r.get(
    "/loans",
    staff,
    [search, query("overdue").optional().isIn(["true", "false"])],
    validate,
    read((u, req) => {
      const { q, overdue } = input(req);
      return svc.activeLoans(u._id, overdue === "true", q);
    }),
  );
  r.get(
    "/me/loans",
    read((u) => svc.memberLoans(u)),
  );
  r.post(
    "/loans",
    staff,
    jsonBody,
    [
      integer("bookId", 1, Number.MAX_SAFE_INTEGER),
      body("memberId").isString().bail().isUUID(),
      date("issueDate"),
      requestId,
    ],
    validate,
    read((u, req) => svc.issue(u._id, input(req))),
  );
  r.post(
    "/loans/:id/return",
    staff,
    jsonBody,
    [id, date("date").optional()],
    validate,
    read((u, req) => svc.returnBook(u._id, recordId(req), returnDate(req))),
  );
  r.post(
    "/loans/:id/renew",
    staff,
    [id],
    validate,
    mutate((u, req) => circulation.renew(u._id, recordId(req))),
  );
  r.get(
    "/fines",
    staff,
    read((u) => svc.staffFines(u._id)),
  );
  r.get(
    "/me/fines",
    read((u) => svc.memberFines(u._id)),
  );
  r.post(
    "/fines/:id/collect",
    staff,
    jsonBody,
    [id, word("mode", paymentModes)],
    validate,
    mutate((u, req) => circulation.collectFine(u._id, recordId(req), input(req).mode)),
  );
  r.get(
    "/dashboard",
    staff,
    read((u) => svc.dashboard(u._id)),
  );
  r.get(
    "/announcements",
    read((u) => svc.announcements(u._id)),
  );
  r.post(
    "/announcements",
    staff,
    jsonBody,
    [text("title", 320), text("body", 4000), word("priority", ["NORMAL", "IMPORTANT"])],
    validate,
    mutate((u, req) => library.postAnnouncement(u._id, input(req))),
  );
  r.delete(
    "/announcements/:id",
    staff,
    [id],
    validate,
    mutate((u, req) => library.removeAnnouncement(u._id, recordId(req))),
  );
  r.get(
    "/notifications",
    read((u) => svc.notifications(u._id)),
  );
  r.get(
    "/notifications/unread",
    read(async (u) => ({ count: (await library.notifications(u._id, true))[0]?.count ?? 0 })),
  );
  r.post(
    "/notifications/read",
    jsonBody,
    [
      body("ids").isArray({ min: 1, max: 200 }),
      body("ids.*").custom((v) => typeof v === "number" && Number.isSafeInteger(v) && v > 0),
    ],
    validate,
    read((u, req) => library.markRead(u._id, input(req).ids).then((count) => ({ count }))),
  );
  r.post(
    "/notifications",
    staff,
    jsonBody,
    [
      body("userId").custom((v) => v === null || (typeof v === "string" && uuidPattern.test(v))),
      text("title", 320),
      text("message", 4000),
    ],
    validate,
    mutate((u, req) => library.createNotification(u._id, input(req))),
  );
  r.get(
    "/settings",
    read((u) => svc.settings(u._id)),
  );
  r.put(
    "/settings",
    staff,
    jsonBody,
    [integer("warningDaysBeforeDue", 0, 365)],
    validate,
    mutate((u, req) => svc.updateSettings(u._id, input(req).warningDaysBeforeDue)),
  );
  r.get(
    "/reports/audit",
    staff,
    read((u) => svc.activity(u._id)),
  );
  r.get(
    "/reports/backup",
    staff,
    read(async (u) => {
      if (u.role !== "librarian")
        throw new ApiError(
          403,
          "CHIEF_REQUIRED",
          "Only the Chief Librarian can export member records.",
        );
      return library.backup(u._id);
    }),
  );
  return r;
}

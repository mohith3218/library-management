import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { accountController } from "../controllers/account-controller.js";
import { authenticate, requireStaff } from "../middleware/auth.js";
import {
  createMemberRules,
  deleteAccountRules,
  jsonBody,
  recoveryQuestionRules,
  recoveryResetRules,
  targetMemberRules,
  validate,
} from "../middleware/validation.js";
import { ApiError } from "../utils/api-error.js";
export function accountRoutes(accounts) {
  const router = Router();
  const controller = accountController(accounts);
  const caller = authenticate(accounts);
  const staff = [caller, requireStaff];
  const limitRecovery = rateLimit({
    limit: 10,
    windowMs: 15 * 60_000,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(
        new ApiError(429, "RECOVERY_RATE_LIMITED", "Too many recovery attempts. Try again later."),
      ),
  });
  router.post(
    "/auth/recovery/question",
    limitRecovery,
    jsonBody,
    recoveryQuestionRules,
    validate,
    controller.recoveryQuestion,
  );
  router.post(
    "/auth/recovery/reset",
    limitRecovery,
    jsonBody,
    recoveryResetRules,
    validate,
    controller.recoveryReset,
  );
  router.post("/members", staff, jsonBody, createMemberRules, validate, controller.createMember);
  router.delete("/members/:memberId", staff, targetMemberRules, validate, controller.deleteMember);
  router.post(
    "/members/:memberId/password-reset",
    staff,
    targetMemberRules,
    validate,
    controller.resetMemberPassword,
  );
  router.post(
    "/account/deletion",
    caller,
    jsonBody,
    deleteAccountRules,
    validate,
    controller.deleteAccount,
  );
  return router;
}

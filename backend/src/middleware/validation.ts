import express, { type RequestHandler } from "express";
import { body, param, validationResult } from "express-validator";
import { ApiError } from "../utils/api-error.ts";

const text = (field: string) => body(field).isString().bail().trim();
const plain = (field: string) => body(field).isString().bail();
const identifier = () => text("identifier").isLength({ min: 1, max: 320 });
const phone = () => text("phone").matches(/^\d{10}$/);
const optionalText = (field: string) => text(field).optional().isLength({ max: 256 });
const optionalLookup = (field: string) =>
  body(field)
    .optional({ values: "null" })
    .custom(
      (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value > 0,
    );

const requireJson: RequestHandler = (req, _res, next) => {
  if (req.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !== "application/json") {
    throw new ApiError(415, "JSON_REQUIRED", "Send a JSON request.");
  }
  next();
};

export const jsonBody = [requireJson, express.json({ limit: 8_192, inflate: false })];
export const recoveryQuestionRules = [identifier()];
export const recoveryResetRules = [
  identifier(),
  phone(),
  text("pin").matches(/^\d{4,6}$/),
  text("answer").isLength({ min: 1, max: 256 }),
  text("branch").isLength({ max: 256 }),
  plain("newPassword").isLength({ min: 6, max: 256 }),
];
export const createMemberRules = [
  text("name").isLength({ min: 2, max: 160 }),
  text("email").isLength({ max: 320 }).isEmail(),
  phone(),
  plain("password").isLength({ min: 6, max: 256 }),
  plain("role").isIn(["student", "teacher"]),
  optionalText("roll_number"),
  optionalText("department"),
  optionalLookup("category_id"),
  optionalLookup("branch_id"),
  optionalLookup("year_id"),
  optionalText("session"),
];
export const targetMemberRules = [param("memberId").isUUID()];
export const deleteAccountRules = [plain("password").isLength({ min: 1, max: 256 })];

export const validate: RequestHandler = (req, _res, next) => {
  if (!validationResult(req).isEmpty()) {
    throw new ApiError(400, "INVALID_INPUT", "Check the submitted details.");
  }
  next();
};

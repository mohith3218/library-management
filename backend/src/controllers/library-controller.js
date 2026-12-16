import { matchedData } from "express-validator";
import { viewer } from "../middleware/jwt-session.js";
import { libraryToday } from "../models/library-values.js";
export const input = (req) => matchedData(req);
export const recordId = (req) => Number(input(req).id);
export const memberId = (req) => input(req).id;
export const returnDate = (req) => input(req).date ?? libraryToday();
export function read(action) {
  return async (req, res) => {
    res.json(await action(viewer(res), req));
  };
}
export function mutate(action) {
  return async (req, res) => {
    await action(viewer(res), req);
    res.sendStatus(204);
  };
}

import type { Request, Response } from "express";
import { matchedData } from "express-validator";
import type { RecoveryQuestion, RecoveryReset } from "../../../shared/account-api.ts";
import type { AccountService, Caller } from "../services/account-service.ts";
import type { MemberRegistration } from "../services/supabase-identity.ts";

export function accountController(accounts: AccountService) {
  return {
    async recoveryQuestion(req: Request, res: Response) {
      const { identifier } = matchedData<RecoveryQuestion>(req);
      res.json(await accounts.recoveryQuestion(identifier));
    },
    async recoveryReset(req: Request, res: Response) {
      res.json(await accounts.recoverPassword(matchedData<RecoveryReset>(req)));
    },
    async createMember(req: Request, res: Response) {
      res.status(201).json(await accounts.createMember(matchedData<MemberRegistration>(req)));
    },
    async deleteMember(req: Request, res: Response) {
      const { memberId } = matchedData<{ memberId: string }>(req);
      res.json(await accounts.deleteMember(res.locals.caller as Caller, memberId));
    },
    async resetMemberPassword(req: Request, res: Response) {
      const { memberId } = matchedData<{ memberId: string }>(req);
      res.json(await accounts.resetMemberPassword(res.locals.caller as Caller, memberId));
    },
    async deleteAccount(req: Request, res: Response) {
      const { password } = matchedData<{ password: string }>(req);
      res.json(await accounts.deleteAccount(res.locals.caller as Caller, password));
    },
  };
}

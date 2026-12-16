import { matchedData } from "express-validator";
export function accountController(accounts) {
  return {
    async recoveryQuestion(req, res) {
      const { identifier } = matchedData(req);
      res.json(await accounts.recoveryQuestion(identifier));
    },
    async recoveryReset(req, res) {
      res.json(await accounts.recoverPassword(matchedData(req)));
    },
    async createMember(req, res) {
      res.status(201).json(await accounts.createMember(matchedData(req)));
    },
    async deleteMember(req, res) {
      const { memberId } = matchedData(req);
      res.json(await accounts.deleteMember(res.locals.caller, memberId));
    },
    async resetMemberPassword(req, res) {
      const { memberId } = matchedData(req);
      res.json(await accounts.resetMemberPassword(res.locals.caller, memberId));
    },
    async deleteAccount(req, res) {
      const { password } = matchedData(req);
      res.json(await accounts.deleteAccount(res.locals.caller, password));
    },
  };
}

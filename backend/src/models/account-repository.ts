import type { RecoveryReset } from "../../../shared/account-api.ts";

export type AccountRole = "librarian" | "co_librarian" | "teacher" | "student";

export interface AccountRepository {
  profileAccess(userId: string): Promise<{ status: string; mustChangePassword: boolean } | null>;
  role(userId: string): Promise<AccountRole | null>;
  recoveryQuestion(identifier: string): Promise<string | null>;
  verifyRecovery(credentials: Omit<RecoveryReset, "newPassword">): Promise<string | null>;
  setMustChangePassword(userId: string, required: boolean): Promise<void>;
}

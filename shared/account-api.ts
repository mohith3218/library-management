export const API_PREFIX = "/api/v1";

export type RecoveryQuestion = { identifier: string };
export type RecoveryReset = RecoveryQuestion & {
  pin: string;
  answer: string;
  phone: string;
  branch: string;
  newPassword: string;
};

export type NewMember = {
  name: string;
  email: string;
  phone: string;
  password: string;
  role: string;
  roll_number?: string;
  department?: string;
  category_id?: number | null;
  branch_id?: number | null;
  year_id?: number | null;
  session?: string;
};

export type ApiFailure = { ok: false; code: string; message: string };
export type AccountResult<T = object> = ({ ok: true } & T) | ApiFailure;

import type { AxiosRequestConfig } from "axios";
import {
  API_PREFIX,
  type AccountResult,
  type ApiFailure,
  type NewMember,
  type RecoveryQuestion,
  type RecoveryReset,
} from "../../../shared/account-api";
import { supabase } from "./client";

const unavailable = "The library service is unavailable.";
const transport: AxiosRequestConfig = {
  baseURL: import.meta.env.VITE_API_BASE_URL?.trim() || API_PREFIX,
  timeout: 15_000,
  adapter: "fetch",
  withCredentials: false,
  withXSRFToken: false,
  fetchOptions: { cache: "no-store" },
};

async function call<T>(request: AxiosRequestConfig, requiresSession = true): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (requiresSession) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Sign in to continue.");
    headers.Authorization = `Bearer ${token}`;
  }
  const { default: axios } = await import("axios");
  try {
    const response = await axios.request<T>({ ...transport, ...request, headers });
    const contentType = response.headers["content-type"];
    if (typeof contentType !== "string" || !contentType.includes("application/json")) {
      throw new Error(unavailable);
    }
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError<ApiFailure>(error) ? error.response?.data?.message : null;
    throw new Error(typeof message === "string" ? message : unavailable);
  }
}

export const accountApi = {
  recoveryQuestion: (data: RecoveryQuestion) =>
    call<{ question: string | null }>(
      { method: "POST", url: "/auth/recovery/question", data },
      false,
    ),
  recoveryReset: (data: RecoveryReset) =>
    call<AccountResult>({ method: "POST", url: "/auth/recovery/reset", data }, false),
  createMember: (data: NewMember) =>
    call<AccountResult<{ userId: string }>>({ method: "POST", url: "/members", data }),
  deleteMember: ({ userId }: { userId: string }) =>
    call<AccountResult>({ method: "DELETE", url: `/members/${encodeURIComponent(userId)}` }),
  resetMemberPassword: ({ userId }: { userId: string }) =>
    call<AccountResult<{ tempPassword: string }>>({
      method: "POST",
      url: `/members/${encodeURIComponent(userId)}/password-reset`,
    }),
  deleteAccount: (data: { password: string }) =>
    call<AccountResult>({ method: "POST", url: "/account/deletion", data }),
};

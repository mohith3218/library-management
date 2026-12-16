import { API_PREFIX } from "../../../../shared/account-api.js";
import { getSupabase } from "@/integrations/supabase/client";
const unavailable = "The library service is unavailable.";
const transport = {
  baseURL: import.meta.env.VITE_API_BASE_URL?.trim() || API_PREFIX,
  timeout: 15_000,
  adapter: "fetch",
  withCredentials: false,
  withXSRFToken: false,
  fetchOptions: { cache: "no-store" },
};
async function call(request, requiresSession = true) {
  const headers = { Accept: "application/json" };
  if (requiresSession) {
    const { data } = await getSupabase().auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Sign in to continue.");
    headers.Authorization = `Bearer ${token}`;
  }
  const { default: axios } = await import("axios");
  try {
    const response = await axios.request({ ...transport, ...request, headers });
    const contentType = response.headers["content-type"];
    if (typeof contentType !== "string" || !contentType.includes("application/json")) {
      throw new Error(unavailable);
    }
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message : null;
    throw new Error(typeof message === "string" ? message : unavailable);
  }
}
export const accountApi = {
  recoveryQuestion: (data) => call({ method: "POST", url: "/auth/recovery/question", data }, false),
  recoveryReset: (data) => call({ method: "POST", url: "/auth/recovery/reset", data }, false),
  createMember: (data) => call({ method: "POST", url: "/members", data }),
  deleteMember: ({ userId }) =>
    call({ method: "DELETE", url: `/members/${encodeURIComponent(userId)}` }),
  resetMemberPassword: ({ userId }) =>
    call({
      method: "POST",
      url: `/members/${encodeURIComponent(userId)}/password-reset`,
    }),
  deleteAccount: (data) => call({ method: "POST", url: "/account/deletion", data }),
};

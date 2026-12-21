import { API_PREFIX } from "../../../shared/account-api.js";
let client;
function getClient() {
  client ??= import("axios").then(({ default: axios }) =>
    axios.create({
      baseURL: API_PREFIX,
      withCredentials: true,
      timeout: 15000,
      headers: { "X-LibFlow-CSRF": "1" },
    }),
  );
  return client;
}
let token;
let refreshRequest;
const authPath = "/auth/jwt";
const authError = (error) => error?.response;
export const unauthorized = (error) => authError(error)?.status === 401;
function unexpectedResponse(message) {
  return Object.assign(new Error(message), { code: "UNEXPECTED_API_RESPONSE" });
}
function readAccessToken(response) {
  const value = response?.token;
  if (typeof value !== "string" || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(value)) {
    throw unexpectedResponse("The authentication API did not return an access token.");
  }
  return value;
}
function refresh() {
  refreshRequest ??= getClient()
    .then((api) => api.post(authPath + "/refresh"))
    .then(({ data }) => {
      token = readAccessToken(data);
    })
    .finally(() => {
      refreshRequest = undefined;
    });
  return refreshRequest;
}
export async function socketAccessToken(refreshRequested) {
  if (refreshRequested || !token) await refresh();
  return token;
}
export async function authenticated(request) {
  const api = await getClient();
  if (!token) await refresh();
  const usedToken = token;
  try {
    return (await request(api, { Authorization: "Bearer " + usedToken })).data;
  } catch (error) {
    if (!unauthorized(error)) throw error;
    let details = authError(error)?.data;
    if (details instanceof Blob) {
      try {
        details = JSON.parse(await details.text());
      } catch {
        throw error;
      }
    }
    if (details?.code !== "AUTH_REQUIRED") throw error;
    if (usedToken === token) await refresh();
    return (await request(api, { Authorization: "Bearer " + token })).data;
  }
}
export const jwtAuth = {
  async login(email, password) {
    const api = await getClient();
    const { data } = await api.post(authPath + "/login", { email, password });
    token = readAccessToken(data);
  },
  async logout() {
    const api = await getClient();
    await refreshRequest?.catch(() => undefined);
    await api.post(authPath + "/logout");
    token = undefined;
  },
  me: () => authenticated((api, headers) => api.get(authPath + "/me", { headers })),
  async register(data) {
    const response = await (await getClient()).post(authPath + "/register", data);
    if (response.status !== 202 || response.data?.accepted !== true) {
      throw unexpectedResponse("The registration API did not confirm the request.");
    }
    return { emailVerificationRequired: response.data.emailVerificationRequired !== false };
  },
  async options() {
    const { data } = await (await getClient()).get(authPath + "/options");
    if (
      typeof data?.emailVerificationRequired !== "boolean" ||
      typeof data?.emailRecoveryAvailable !== "boolean"
    )
      throw unexpectedResponse("The authentication API did not return its account options.");
    return data;
  },
  recover: async (email) => (await getClient()).post(authPath + "/recovery", { email }),
  async reset(resetToken, password) {
    const api = await getClient();
    await api.post(authPath + "/reset", { token: resetToken, password });
    token = undefined;
  },
  async changePassword(oldPassword, password) {
    await authenticated((api, headers) =>
      api.post(authPath + "/password", { oldPassword, password }, { headers }),
    );
    token = undefined;
  },
  async academics() {
    const { data } = await (await getClient()).get(authPath + "/academics");
    if (![data?.categories, data?.branches, data?.years].every(Array.isArray)) {
      throw unexpectedResponse("The academic choices API did not return the expected lists.");
    }
    return data;
  },
  approvals: () => authenticated((api, headers) => api.get(authPath + "/approvals", { headers })),
  review: (id, approve) =>
    authenticated((api, headers) =>
      api.post(authPath + "/approvals/" + encodeURIComponent(id), { approve }, { headers }),
    ),
};

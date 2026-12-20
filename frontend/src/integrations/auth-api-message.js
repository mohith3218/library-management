export function authApiMessage(error, fallback) {
  const status = error?.response?.status;
  if (error?.code === "ECONNABORTED" || error?.code === "ETIMEDOUT") {
    return "The library service took too long to respond. Please try again shortly.";
  }
  if (error?.code === "ERR_NETWORK" || (error?.request && !error?.response)) {
    return "Could not connect to the library service. Check your connection and try again shortly.";
  }
  if (error?.code === "UNEXPECTED_API_RESPONSE" || status === 404 || status === 405) {
    return "The library API is unavailable. Please contact the librarian if the problem continues.";
  }
  if (status === 429) return "Too many requests. Please wait before trying again.";
  if (status === 400 || status === 422) return fallback;
  if (status >= 500)
    return "The library service is temporarily unavailable. Please try again later.";
  return fallback;
}

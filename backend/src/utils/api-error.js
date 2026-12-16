export class ApiError extends Error {
  status;
  code;
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const serviceUnavailable = () =>
  new ApiError(503, "SERVICE_UNAVAILABLE", "The library service is unavailable.");

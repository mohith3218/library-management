export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const serviceUnavailable = () =>
  new ApiError(503, "SERVICE_UNAVAILABLE", "The library service is unavailable.");

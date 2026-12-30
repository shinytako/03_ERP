export type ErrorCode =
  | "bad_request"
  | "unauthenticated"
  | "forbidden"
  | "password_change_required"
  | "not_found"
  | "conflict"
  | "idempotency_in_progress"
  | "idempotency_conflict"
  | "rate_limited"
  | "unavailable"
  | "internal";

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly headers?: HeadersInit;

  constructor(status: number, code: ErrorCode, message: string, headers?: HeadersInit) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export function errorBody(code: ErrorCode, message: string, requestId: string) {
  return { error: { code, message, request_id: requestId } };
}

export function jsonError(
  status: number,
  code: ErrorCode,
  message: string,
  requestId: string,
  extraHeaders?: HeadersInit,
): Response {
  const headers = new Headers(extraHeaders);
  headers.set("X-Request-Id", requestId);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(errorBody(code, message, requestId)), {
    status,
    headers,
  });
}

export function requestIdFrom(request: Request): string {
  return request.headers.get("x-request-id") ?? crypto.randomUUID();
}

export function originAllowed(request: Request, expectedOrigin: string): boolean {
  return request.headers.get("origin") === expectedOrigin;
}

export function clientIp(request: Request): string {
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

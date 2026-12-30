import { ZodError } from "zod";
import { appOrigin } from "../env.ts";
import { ImportRejectedError } from "../import/reject.ts";
import { AppError, jsonError, originAllowed, requestIdFrom } from "./errors.ts";
import { forRequest } from "../log/logger.ts";

export async function handleRoute(
  request: Request,
  fn: (requestId: string) => Promise<Response>,
): Promise<Response> {
  const requestId = requestIdFrom(request);
  const log = forRequest(requestId);
  try {
    const response = await fn(requestId);
    response.headers.set("X-Request-Id", requestId);
    log.info({ path: new URL(request.url).pathname, status: response.status }, "request");
    return response;
  } catch (error) {
    if (error instanceof ImportRejectedError) {
      log.info({ path: new URL(request.url).pathname, code: error.code }, error.message);
      const headers = new Headers(error.headers);
      headers.set("X-Request-Id", requestId);
      headers.set("Content-Type", "application/json; charset=utf-8");
      return new Response(
        JSON.stringify({
          error: { code: error.code, message: error.message, request_id: requestId },
          report: error.report,
        }),
        { status: error.status, headers },
      );
    }
    if (error instanceof AppError) {
      log.info({ path: new URL(request.url).pathname, code: error.code }, error.message);
      return jsonError(error.status, error.code, error.message, requestId, error.headers);
    }
    if (error instanceof ZodError) {
      return jsonError(400, "bad_request", "La petición no es válida.", requestId);
    }
    log.error({ err: error, path: new URL(request.url).pathname }, "internal");
    return jsonError(
      500,
      "internal",
      `Ocurrió un error. Código de rastreo: ${requestId}`,
      requestId,
    );
  }
}

export function requireMutationOrigin(request: Request): void {
  if (!originAllowed(request, appOrigin())) {
    throw new AppError(403, "forbidden", "La petición no es válida.");
  }
}

export function jsonOk(body: unknown, requestId: string, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set("X-Request-Id", requestId);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body), { status: 200, headers });
}

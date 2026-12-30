import pino from "pino";

const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: {
    paths: [
      "password",
      "password_hash",
      "passwordHash",
      "csrf",
      "csrfToken",
      "cookie",
      "authorization",
      "temporaryPassword",
    ],
    remove: true,
  },
});

export function forRequest(requestId: string) {
  return logger.child({ request_id: requestId });
}

export { logger };

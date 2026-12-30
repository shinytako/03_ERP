export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const candidate = error as {
    code?: string;
    constraint_name?: string;
    message?: string;
    cause?: { code?: string; constraint_name?: string; message?: string };
  };
  const code = candidate.code ?? candidate.cause?.code;
  const name = candidate.constraint_name ?? candidate.cause?.constraint_name ?? "";
  const message = `${candidate.message ?? ""} ${candidate.cause?.message ?? ""}`;
  if (code !== "23505") {
    return false;
  }
  if (!constraint) {
    return true;
  }
  return name.includes(constraint) || message.includes(constraint);
}

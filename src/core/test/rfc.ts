import { randomBytes } from "node:crypto";

const RFC_SUFFIX = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function testRfc(prefix: string): string {
  const bytes = randomBytes(3);
  const suffix = Array.from(bytes, (byte) => RFC_SUFFIX[byte % RFC_SUFFIX.length]).join("");
  return `${prefix}010101${suffix}`.slice(0, 12);
}

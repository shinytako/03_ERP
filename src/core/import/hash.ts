import { createHash } from "node:crypto";

export function fileSha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function importPayloadHash(fileHash: string, moduleKey: string, tenantId: string): string {
  return createHash("sha256")
    .update(`${fileHash}\n${moduleKey}\n${tenantId}`)
    .digest("hex");
}

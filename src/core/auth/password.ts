import { hash, verify, argon2id } from "argon2";

const ARGON_OPTIONS = { type: argon2id } as const;

let dummyHashPromise: Promise<string> | undefined;

export async function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON_OPTIONS);
}

export async function verifyPassword(
  passwordHash: string,
  password: string,
): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

export async function dummyVerify(password: string): Promise<void> {
  dummyHashPromise ??= hashPassword("dummy-password-not-used");
  const dummyHash = await dummyHashPromise;
  await verifyPassword(dummyHash, password);
}

export function assertPasswordPolicy(password: string): void {
  if (password.length < 12) {
    throw new Error("La contraseña debe tener al menos 12 caracteres.");
  }
}

export function generateTemporaryPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const byte of bytes) {
    out += alphabet[byte % alphabet.length];
  }
  return out;
}

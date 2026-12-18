// Decision text at rest: AES-256-GCM, the WHOOP helper with its own key.
// The server holds DECISIONS_ENCRYPTION_KEY, so this protects against the
// dashboard, backups and a leaked database, not against the server itself.
// The privacy note on the Decide screen says so.
import { decodeTokenKey, decryptToken, encryptToken } from "@/lib/whoop/crypto";

let cached: Buffer | null = null;

export function decisionsKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  if (env === process.env && cached) return cached;
  const raw = env.DECISIONS_ENCRYPTION_KEY;
  if (!raw?.trim()) throw new Error("DECISIONS_ENCRYPTION_KEY is not set");
  let key: Buffer;
  try {
    key = decodeTokenKey(raw);
  } catch {
    throw new Error("DECISIONS_ENCRYPTION_KEY must decode to 32 bytes (openssl rand -base64 32)");
  }
  if (env === process.env) cached = key;
  return key;
}

export const decisionsConfigured = () => !!process.env.DECISIONS_ENCRYPTION_KEY?.trim();

export function enc(plain: string, key = decisionsKey()): string {
  return encryptToken(plain, key);
}

export function dec(cipher: string, key = decisionsKey()): string {
  return decryptToken(cipher, key);
}

export function encOpt(plain: string | null | undefined, key = decisionsKey()): string | null {
  return plain == null || plain === "" ? null : enc(plain, key);
}

export function decOpt(cipher: string | null | undefined, key = decisionsKey()): string | null {
  return cipher == null ? null : dec(cipher, key);
}

export const encJson = (v: unknown, key = decisionsKey()) => enc(JSON.stringify(v), key);
export const decJson = <T>(cipher: string | null | undefined, fallback: T, key = decisionsKey()): T =>
  cipher == null ? fallback : (JSON.parse(dec(cipher, key)) as T);

import crypto from "crypto";
import path from "path";

type SignedPayload = Record<string, string | number>;

function base64url(input: Buffer | string) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64url(input: string) {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = normalized.length % 4;
  const value = pad ? normalized + "=".repeat(4 - pad) : normalized;
  return Buffer.from(value, "base64");
}

export function signPayload(payload: SignedPayload, secret: string) {
  const encoded = base64url(JSON.stringify(payload));
  const signature = base64url(crypto.createHmac("sha256", secret).update(encoded).digest());
  return `${encoded}.${signature}`;
}

export function verifySignedPayload<T extends SignedPayload>(token: string, secret: string): T | null {
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;
  const expected = base64url(crypto.createHmac("sha256", secret).update(encoded).digest());
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (signatureBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(signatureBuffer, expectedBuffer)) {
    return null;
  }
  try {
    return JSON.parse(fromBase64url(encoded).toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function sanitizeFileName(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

export function createOpaqueFileName(id: string, extension: string) {
  const safeExtension = extension.startsWith(".") ? extension : `.${extension}`;
  return `${id}${safeExtension.toLowerCase()}`;
}

export function ensureSafeRelativePath(value: string) {
  const normalized = value.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("..")) {
    throw new Error("Unsafe storage path.");
  }
  return normalized;
}

export function guessDownloadName(fileName: string) {
  const parsed = path.parse(fileName);
  return sanitizeFileName(parsed.base || "media-upload");
}

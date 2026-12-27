import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const PREFIX = "enc:v1:";

/**
 * Derives a deterministic 32-byte encryption key from ENCRYPTION_KEY or NEXTAUTH_SECRET.
 * Enforces explicit secret presence in production.
 */
function getEncryptionKey(): Buffer {
  const rawSecret =
    process.env.ENCRYPTION_KEY ||
    process.env.NEXTAUTH_SECRET ||
    (process.env.NODE_ENV === "production"
      ? ""
      : "calmeet-dev-local-encryption-key-32bytes");

  if (!rawSecret) {
    throw new Error(
      "ENCRYPTION_KEY or NEXTAUTH_SECRET must be set in production to encrypt sensitive credentials."
    );
  }

  return crypto.createHash("sha256").update(rawSecret).digest();
}

/**
 * Encrypts a JSON-serializable object or string using AES-256-GCM authenticated encryption.
 */
export function encryptCredentials(payload: unknown): string {
  const plaintext = typeof payload === "string" ? payload : JSON.stringify(payload);
  if (plaintext.startsWith(PREFIX)) return plaintext;

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${PREFIX}${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

/**
 * Decrypts credentials stored with encryptCredentials(), while transparently
 * supporting legacy plaintext JSON strings or Prisma JSON objects.
 */
export function decryptCredentials<T = Record<string, unknown>>(stored: unknown): T {
  if (!stored) return {} as T;

  if (typeof stored === "object") {
    return stored as T;
  }

  if (typeof stored !== "string") {
    return {} as T;
  }

  if (!stored.startsWith(PREFIX)) {
    try {
      return JSON.parse(stored) as T;
    } catch {
      return {} as T;
    }
  }

  const encoded = stored.slice(PREFIX.length);
  const parts = encoded.split(":");
  if (parts.length !== 3) {
    throw new Error("Malformed encrypted credential payload.");
  }

  const [ivB64, authTagB64, dataB64] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(authTagB64, "base64");
  const ciphertext = Buffer.from(dataB64, "base64");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  return JSON.parse(decrypted) as T;
}

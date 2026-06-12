import { createHmac, pbkdf2Sync, timingSafeEqual } from "node:crypto";

type AdminTokenPayload = {
  sub: number;
  username: string;
  exp: number;
};

function base64UrlEncode(value: string) {
  return Buffer.from(value, "utf8").toString("base64url");
}

function base64UrlDecode(value: string) {
  return Buffer.from(value, "base64url").toString("utf8");
}

function sign(value: string, secret: string) {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

export function verifyPassword(password: string, passwordHash: string) {
  const [algorithm, iterationsValue, salt, expectedHash] = passwordHash.split("$");
  if (algorithm !== "pbkdf2_sha256" || !iterationsValue || !salt || !expectedHash) {
    return false;
  }

  const iterations = Number(iterationsValue);
  if (!Number.isInteger(iterations) || iterations <= 0) return false;

  const actualHash = pbkdf2Sync(password, salt, iterations, 32, "sha256").toString("hex");
  const actual = Buffer.from(actualHash, "hex");
  const expected = Buffer.from(expectedHash, "hex");

  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function createAdminToken(payload: Omit<AdminTokenPayload, "exp">, secret: string) {
  const fullPayload: AdminTokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + 8 * 60 * 60,
  };
  const body = base64UrlEncode(JSON.stringify(fullPayload));
  return `${body}.${sign(body, secret)}`;
}

export function verifyAdminToken(token: string, secret: string) {
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;

  const expectedSignature = sign(body, secret);
  const actual = Buffer.from(signature);
  const expected = Buffer.from(expectedSignature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(body)) as AdminTokenPayload;
    if (!payload.sub || !payload.username || !payload.exp) return null;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_SESSION_COOKIE = "vault13_admin_session";
const SESSION_MAX_AGE = 60 * 60 * 8;

function getSessionSecret() {
  return process.env.ADMIN_SESSION_SECRET;
}

export function isAdminAuthConfigured() {
  return Boolean(process.env.ADMIN_PASSWORD && getSessionSecret());
}

function signExpiry(expiresAt: string, secret: string) {
  return createHmac("sha256", secret).update(expiresAt).digest("hex");
}

export function isValidAdminPassword(password: unknown) {
  const expected = process.env.ADMIN_PASSWORD;
  if (typeof password !== "string" || !expected) return false;

  const suppliedDigest = createHash("sha256").update(password).digest();
  const expectedDigest = createHash("sha256").update(expected).digest();
  return timingSafeEqual(suppliedDigest, expectedDigest);
}

export function createAdminSessionCookie() {
  const secret = getSessionSecret();
  if (!secret) throw new Error("Admin session configuration is incomplete.");

  const expiresAt = String(Date.now() + SESSION_MAX_AGE * 1000);
  return {
    name: ADMIN_SESSION_COOKIE,
    value: `${expiresAt}.${signExpiry(expiresAt, secret)}`,
    options: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict" as const,
      path: "/",
      maxAge: SESSION_MAX_AGE,
    },
  };
}

export function clearAdminSessionCookie() {
  return {
    name: ADMIN_SESSION_COOKIE,
    value: "",
    options: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict" as const,
      path: "/",
      maxAge: 0,
    },
  };
}

function readSessionCookie(request: Request) {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const raw = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ADMIN_SESSION_COOKIE}=`))
    ?.slice(ADMIN_SESSION_COOKIE.length + 1);

  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

export function hasAdminSession(request: Request) {
  const secret = getSessionSecret();
  if (!secret) return false;

  const cookie = readSessionCookie(request);
  if (!cookie) return false;

  const [expiresAt, signature, ...unexpectedParts] = cookie.split(".");
  if (!expiresAt || !signature || unexpectedParts.length > 0) return false;
  if (!/^[0-9]+$/.test(expiresAt) || !/^[0-9a-f]{64}$/i.test(signature)) return false;

  const expiry = Number(expiresAt);
  if (!Number.isFinite(expiry) || expiry <= Date.now()) return false;

  const expectedSignature = Buffer.from(signExpiry(expiresAt, secret), "hex");
  const suppliedSignature = Buffer.from(signature, "hex");
  return expectedSignature.length === suppliedSignature.length &&
    timingSafeEqual(expectedSignature, suppliedSignature);
}

export const adminSessionMaxAge = SESSION_MAX_AGE;

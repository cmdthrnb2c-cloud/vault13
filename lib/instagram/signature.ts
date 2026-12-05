import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string) {
  if (!header || !appSecret) return false;
  const [scheme, hex] = header.split("=");
  if (scheme !== "sha256" || !hex || !/^[0-9a-f]+$/i.test(hex)) return false;

  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  const supplied = Buffer.from(hex, "hex");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export function verifyToken(supplied: string | null, expected: string | null) {
  if (!supplied || !expected) return false;
  const left = Buffer.from(supplied);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

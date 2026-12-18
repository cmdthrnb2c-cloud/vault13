import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  createAdminSessionCookie,
  hasAdminSession,
  isAdminAuthConfigured,
  isValidAdminPassword,
} from "@/lib/admin-auth";

function requestWithCookie(value?: string) {
  const headers = new Headers();
  if (value !== undefined) headers.set("cookie", `vault13_admin_session=${value}`);
  return new Request("https://vault13.test/api/admin/auth", { headers });
}

describe("admin session", () => {
  afterEach(() => {
    delete process.env.ADMIN_PASSWORD;
    delete process.env.ADMIN_SESSION_SECRET;
    vi.useRealTimers();
  });

  it("fails closed when admin configuration is missing", () => {
    expect(isAdminAuthConfigured()).toBe(false);
    expect(isValidAdminPassword("secret")).toBe(false);
    expect(hasAdminSession(requestWithCookie("1." + "ab".repeat(32)))).toBe(false);
  });

  it("compares passwords without accepting a different length", () => {
    process.env.ADMIN_PASSWORD = "correct-horse";
    process.env.ADMIN_SESSION_SECRET = "session-secret";

    expect(isAdminAuthConfigured()).toBe(true);
    expect(isValidAdminPassword("correct-horse")).toBe(true);
    expect(isValidAdminPassword("short")).toBe(false);
    expect(isValidAdminPassword("correct-horse-extra")).toBe(false);
    expect(isValidAdminPassword(123456)).toBe(false);
  });

  it("accepts a signed cookie and rejects tampering or expiry", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    process.env.ADMIN_PASSWORD = "correct-horse";
    process.env.ADMIN_SESSION_SECRET = "session-secret";

    const cookie = createAdminSessionCookie();
    expect(hasAdminSession(requestWithCookie(cookie.value))).toBe(true);
    expect(hasAdminSession(requestWithCookie())).toBe(false);

    const [expiry, signature] = cookie.value.split(".");
    expect(hasAdminSession(requestWithCookie(`${Number(expiry) + 1}.${signature}`))).toBe(false);
    expect(hasAdminSession(requestWithCookie(`${expiry}.${"0".repeat(64)}`))).toBe(false);

    vi.setSystemTime(new Date("2026-01-02T00:00:00Z"));
    expect(hasAdminSession(requestWithCookie(cookie.value))).toBe(false);
  });

  it("rejects a previously valid cookie when the session secret is removed", () => {
    process.env.ADMIN_PASSWORD = "correct-horse";
    process.env.ADMIN_SESSION_SECRET = "session-secret";
    const cookie = createAdminSessionCookie();

    delete process.env.ADMIN_SESSION_SECRET;
    expect(hasAdminSession(requestWithCookie(cookie.value))).toBe(false);
  });
});

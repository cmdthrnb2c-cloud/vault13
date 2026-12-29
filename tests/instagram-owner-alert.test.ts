import { afterEach, expect, it, vi } from "vitest";
import { notifyOwner } from "@/lib/instagram/owner-alert";

const mocks = vi.hoisted(() => ({ dm: vi.fn(), send: vi.fn() }));
vi.mock("@/lib/instagram/graph", () => ({ sendOwnerHandoff: mocks.dm }));
vi.mock("resend", () => ({ Resend: class { emails = { send: mocks.send }; } }));

afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

it("sends no email by default, or when the owner DM succeeds", async () => {
  mocks.dm.mockResolvedValueOnce({ ok: false, error: "no token" }).mockResolvedValueOnce({ ok: true });
  await notifyOwner("chat", 9, "incoming", "unanswered");
  vi.stubEnv("RESEND_API_KEY", "fixture");
  vi.stubEnv("INSTAGRAM_ALERT_FROM", "shop@store.test");
  vi.stubEnv("INSTAGRAM_ALERT_TO", "owner@store.test");
  vi.stubEnv("VAULT13_SITE_URL", "https://store.test");
  await notifyOwner("chat", 9, "incoming", "unanswered");
  expect(mocks.send).not.toHaveBeenCalled();
});

it("sends only the admin link on DM failure and preserves failed status if both providers fail", async () => {
  vi.stubEnv("RESEND_API_KEY", "fixture");
  vi.stubEnv("INSTAGRAM_ALERT_FROM", "shop@store.test");
  vi.stubEnv("INSTAGRAM_ALERT_TO", "owner@store.test");
  vi.stubEnv("VAULT13_SITE_URL", "https://store.test");
  mocks.dm.mockRejectedValue(new Error("outside window"));
  mocks.send.mockResolvedValueOnce({ data: { id: "alert" } }).mockRejectedValueOnce(new Error("offline"));
  const send = () => notifyOwner("БЗД 3-р байр 99112233", 9, "incoming", "manual_order");
  expect(await send()).toMatchObject({ ok: true });
  expect(await send()).toMatchObject({ ok: false });
  expect(mocks.send.mock.calls[0][0].text).toContain("https://store.test/admin/instagram?conversation=9");
  expect(JSON.stringify(mocks.send.mock.calls)).not.toMatch(/БЗД|99112233|incoming/);
  expect(mocks.send.mock.calls[0][1].idempotencyKey).toEqual(mocks.send.mock.calls[1][1].idempotencyKey);
});

import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase-server", () => ({
  createSupabaseAdminClient: vi.fn(() => ({
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        gte() { return this; },
        gt() { return this; },
        neq() { return this; },
        limit() { return this; },
        order() { return this; },
        maybeSingle: async () => ({ data: null, error: null }),
        insert() { return { error: null }; },
        update() { return { eq: async () => ({ error: null }) }; },
      };
    },
  })),
}));

import { GET, POST } from "@/app/api/instagram/webhook/route";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Instagram webhook regressions", () => {
  it("verifies Meta's subscription challenge", async () => {
    vi.stubEnv("INSTAGRAM_VERIFY_TOKEN", "verify-test-token");
    const request = new Request(
      "https://vault13.example/api/instagram/webhook?hub.mode=subscribe&hub.verify_token=verify-test-token&hub.challenge=challenge-42"
    );

    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("challenge-42");
  });

  it("rejects unsigned webhook messages", async () => {
    vi.stubEnv("META_APP_SECRET", "test-app-secret");
    const request = new Request("https://vault13.example/api/instagram/webhook", {
      method: "POST",
      body: JSON.stringify({ object: "instagram", entry: [] }),
    });

    const response = await POST(request);

    expect(response.status).toBe(403);
    expect(await response.text()).toBe("Invalid signature");
  });

  it("acknowledges signed echoes without processing them as customer messages", async () => {
    vi.stubEnv("META_APP_SECRET", "test-app-secret");
    const body = JSON.stringify({
      object: "instagram",
      entry: [{
        messaging: [{
          sender: { id: "business" },
          recipient: { id: "customer" },
          message: { mid: "echo-1", text: "Our own reply", is_echo: true },
        }],
      }],
    });
    const signature = `sha256=${createHmac("sha256", "test-app-secret").update(body).digest("hex")}`;
    const request = new Request("https://vault13.example/api/instagram/webhook", {
      method: "POST",
      headers: { "x-hub-signature-256": signature },
      body,
    });

    const response = await POST(request);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });
});

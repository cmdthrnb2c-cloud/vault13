import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ASK_WHICH_PRODUCT } from "@/lib/instagram/handoff-policy";
import { readInboundMessages } from "@/lib/instagram/payload";
import { isRealCustomerMessage, repeatsRecentBotReply } from "@/lib/instagram/burst";

const ARMANI = "Emporio Armani Meccanico rose gold mechanical — 904L ган, сафир шил, хотын А бүсэд үнэгүй хүргэлт. 399,000₮.";
const ASK_WITH_CTA = `${ASK_WHICH_PRODUCT} Та захиалах бол хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.`;

const state = vi.hoisted(() => ({
  afterCallbacks: [] as (() => Promise<void>)[],
  pauseTexts: [] as string[],
  claimMids: [] as string[],
  sent: [] as string[],
  waiting: true,
  recentBodies: [] as string[],
  outgoingMids: new Set<string>(),
}));

vi.mock("next/server", () => ({
  after: (callback: () => Promise<void>) => state.afterCallbacks.push(callback),
}));

vi.mock("@/lib/supabase-server", () => ({
  createSupabaseAdminClient: () => ({ from: () => ({}) }),
}));

vi.mock("@/lib/instagram/ai", () => ({
  createShopAi: () => ({
    sellerReply: async () => JSON.stringify({ reply: ASK_WHICH_PRODUCT, handoff: null, order: null }),
    analyzeMedia: async () => [],
  }),
}));

vi.mock("@/lib/instagram/graph", () => ({
  fetchInstagramPostDetails: vi.fn(async (attachment: unknown) => attachment),
  sendInstagramReply: vi.fn(async (input: { text: string }) => {
    state.sent.push(input.text);
    return { ok: true as const, messageId: "out-1" };
  }),
  sendOwnerHandoff: vi.fn(async () => ({ ok: true as const })),
  sendPrivateCommentReply: vi.fn(),
  sendPublicCommentReply: vi.fn(),
}));

vi.mock("@/lib/instagram/store", () => ({
  claimCustomerMessage: vi.fn(async (_supabase: unknown, message: { mid: string }) => {
    state.claimMids.push(message.mid);
    return {
      duplicate: false,
      conversationId: 7,
      mode: "bot" as const,
      handedOff: false,
      paused: false,
      draft: {},
      recentOrderId: null,
      lastCustomerMessageAt: new Date().toISOString(),
      lastBotReply: state.recentBodies.at(-1) ?? null,
      lastBotReplyAt: new Date().toISOString(),
      recentTurns: [],
      context: { confirmed: {}, assumptions: {} },
    };
  }),
  loadCatalog: vi.fn(async () => []),
  loadBotPaused: vi.fn(async () => false),
  pauseConversationAfterHumanReply: vi.fn(async (_supabase: unknown, input: { text: string }) => {
    state.pauseTexts.push(input.text);
  }),
  releaseClaim: vi.fn(async () => {}),
  saveBotTurn: vi.fn(async () => {}),
  recordPendingBotReply: vi.fn(async () => 44),
  earlierBotReply: vi.fn(async () => null),
  discardPendingBotReply: vi.fn(async () => {}),
  customerImageFollowed: vi.fn(async () => false),
  customerImagePreceded: vi.fn(async () => false),
  hasCustomerMessageSinceLastBotReply: vi.fn(async () => state.waiting),
  recentBotReplyBodies: vi.fn(async () => state.recentBodies),
  isRecordedOutgoingMessage: vi.fn(async (_supabase: unknown, mid: string) => state.outgoingMids.has(mid)),
  claimComment: vi.fn(),
  finishComment: vi.fn(),
  handoffCommentAuthor: vi.fn(),
}));

import { POST } from "@/app/api/instagram/webhook/route";
import { sendInstagramReply } from "@/lib/instagram/graph";

async function runDeferredWork() {
  const callbacks = state.afterCallbacks.splice(0);
  for (const callback of callbacks) await callback();
}

function signed(events: Record<string, unknown>[]) {
  const body = JSON.stringify({ object: "instagram", entry: [{ messaging: events }] });
  process.env.META_APP_SECRET = "app-secret";
  const signature = `sha256=${createHmac("sha256", "app-secret").update(body).digest("hex")}`;
  return new Request("https://shop.example/api/instagram/webhook", {
    method: "POST",
    headers: { "x-hub-signature-256": signature },
    body,
  });
}

afterEach(() => {
  state.afterCallbacks = [];
  state.pauseTexts = [];
  state.claimMids = [];
  state.sent = [];
  state.waiting = true;
  state.recentBodies = [];
  state.outgoingMids.clear();
  vi.unstubAllEnvs();
  vi.mocked(sendInstagramReply).mockClear();
});

describe("reply loop guards", () => {
  it("does not treat the bot's own alternating texts as a new customer", () => {
    const recent = [ASK_WHICH_PRODUCT, ARMANI, ASK_WITH_CTA];
    expect(isRealCustomerMessage({ body: ASK_WHICH_PRODUCT, attachments: [] }, recent, new Set())).toBe(false);
    expect(isRealCustomerMessage({ body: ARMANI, attachments: [] }, recent, new Set())).toBe(false);
    expect(isRealCustomerMessage({ body: ASK_WITH_CTA, attachments: [] }, recent, new Set())).toBe(false);
    expect(isRealCustomerMessage({
      body: "[Instagram referral context] {}",
      attachments: [],
    }, recent, new Set())).toBe(false);
    expect(isRealCustomerMessage({
      body: "",
      attachments: [{ type: "share", url: "https://vault13-six.vercel.app/watches" }],
    }, recent, new Set())).toBe(false);
    expect(isRealCustomerMessage({ body: "Une", attachments: [] }, recent, new Set())).toBe(true);
    expect(repeatsRecentBotReply(ASK_WHICH_PRODUCT, [ARMANI, ASK_WHICH_PRODUCT])).toBe(true);
    expect(repeatsRecentBotReply(ARMANI, [ASK_WHICH_PRODUCT])).toBe(false);
  });

  it("does not send the other alternating reply when no new customer message is waiting", async () => {
    state.waiting = false;
    state.recentBodies = [ASK_WHICH_PRODUCT];
    const response = await POST(signed([{
      sender: { id: "customer-1" },
      recipient: { id: "page-1" },
      timestamp: Date.now(),
      message: { mid: "echo-like", text: ASK_WHICH_PRODUCT },
    }]));
    expect(response.status).toBe(200);
    await runDeferredWork();
    expect(state.sent).toEqual([]);
  });

  it("blocks a reply that repeats any bot text from the last two minutes, not only the latest", async () => {
    state.waiting = true;
    state.recentBodies = [ASK_WHICH_PRODUCT, ARMANI];
    const response = await POST(signed([{
      sender: { id: "customer-1" },
      recipient: { id: "page-1" },
      timestamp: Date.now(),
      message: { mid: "again", text: "Sain uu" },
    }]));
    expect(response.status).toBe(200);
    await runDeferredWork();
    expect(state.sent).toEqual([]);
  });

  it("pauses for an owner echo whose sender id is not the configured business id", async () => {
    vi.stubEnv("INSTAGRAM_BUSINESS_ACCOUNT_ID", "17841111111111111");
    vi.stubEnv("META_APP_ID", "our-app");
    const response = await POST(signed([{
      sender: { id: "instagram-app-user" },
      recipient: { id: "customer-9" },
      app_id: "instagram-inbox",
      timestamp: Date.now(),
      message: { mid: "owner-1", text: "Armani 399k", is_echo: true },
    }]));
    expect(response.status).toBe(200);
    expect(state.pauseTexts).toEqual(["Armani 399k"]);
    expect(state.claimMids).toEqual([]);
    expect(state.sent).toEqual([]);
  });

  it("does not treat our own app send as a customer message when the echo flag is missing", async () => {
    vi.stubEnv("INSTAGRAM_BUSINESS_ACCOUNT_ID", "17841111111111111");
    vi.stubEnv("META_APP_ID", "our-app");
    state.outgoingMids.add("sent-mid");
    const response = await POST(signed([
      {
        sender: { id: "some-other-id" },
        recipient: { id: "customer-9" },
        app_id: "our-app",
        timestamp: Date.now(),
        message: { mid: "our-send", text: ARMANI },
      },
      {
        sender: { id: "customer-9" },
        recipient: { id: "17841111111111111" },
        timestamp: Date.now(),
        message: { mid: "sent-mid", text: ARMANI },
      },
    ]));
    expect(response.status).toBe(200);
    await runDeferredWork();
    expect(state.claimMids).toEqual([]);
    expect(state.sent).toEqual([]);
    expect(state.pauseTexts).toEqual([]);
  });

  it("ignores read, delivery, and message_edit events", () => {
    const messages = readInboundMessages({
      object: "instagram",
      entry: [{
        messaging: [
          { sender: { id: "customer-9" }, recipient: { id: "page" }, read: { mid: "m1" } },
          { sender: { id: "page" }, recipient: { id: "customer-9" }, delivery: { mids: ["m1"], watermark: 1 } },
          { sender: { id: "page" }, recipient: { id: "customer-9" }, message_edit: { mid: "m1", text: ARMANI, num_edit: 0 } },
        ],
      }],
    });
    expect(messages).toEqual([]);
  });
});

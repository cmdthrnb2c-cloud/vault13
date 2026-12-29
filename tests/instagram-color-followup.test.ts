import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";

const pepsi: BotProduct = {
  id: 1, name: "Rolex GMT-Master II Pepsi", category: "WATCHES", price: 250000,
  image: "", images: [], description: "", stock: 1, availability: "IN_STOCK", listingStatus: "available", variants: [],
};
const black: BotProduct = {
  id: 2, name: "Rolex Submariner Black", category: "WATCHES", price: 250000,
  image: "", images: [], description: "", stock: 1, availability: "IN_STOCK", listingStatus: "available", variants: [],
};

const state = vi.hoisted(() => ({
  afterCallbacks: [] as (() => Promise<void>)[],
  recentTurns: [] as { role: "customer" | "bot" | "admin"; text: string }[],
  context: { confirmed: {}, assumptions: {} } as { currentProductId?: number; confirmed: Record<string, string>; assumptions: Record<string, string> },
  replyText: "Rolex GMT-Master II Pepsi бэлэн байна.",
  lastUser: "",
}));

vi.mock("next/server", () => ({
  after: (callback: () => Promise<void>) => {
    state.afterCallbacks.push(callback);
  },
}));

vi.mock("@/lib/supabase-server", () => ({
  createSupabaseAdminClient: () => ({ from: () => ({}) }),
}));

vi.mock("@/lib/instagram/ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/instagram/ai")>();
  return {
    ...actual,
    createShopAi: () => ({
      sellerReply: async (request: { system: string; user: string }) => {
        state.lastUser = request.user;
        return JSON.stringify({ reply: state.replyText, handoff: null, order: null });
      },
      analyzeMedia: async () => [],
    }),
  };
});

vi.mock("@/lib/instagram/vision", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/instagram/vision")>();
  return {
    ...actual,
    createWatchVision: () => ({
      identify: async () => ({ modelId: "rolex-gmt-pepsi", confidence: 0.91, otherWatch: false, otherName: null }),
    }),
  };
});

vi.mock("@/lib/instagram/graph", () => ({
  fetchInstagramPostDetails: vi.fn(async (attachment: unknown) => attachment),
  sendInstagramReply: vi.fn(async () => ({ ok: true as const, messageId: "out-mid" })),
  sendOwnerHandoff: vi.fn(async () => ({ ok: true as const })),
  sendPrivateCommentReply: vi.fn(),
  sendPublicCommentReply: vi.fn(),
}));

vi.mock("@/lib/instagram/store", () => ({
  claimCustomerMessage: vi.fn(async (_supabase: unknown, message: { text?: string }) => {
    const claimed = {
      duplicate: false,
      conversationId: 7,
      mode: "bot" as const,
      handedOff: false,
      paused: false,
      draft: {},
      recentOrderId: null,
      lastCustomerMessageAt: new Date().toISOString(),
      lastBotReply: state.recentTurns.find((turn) => turn.role === "bot")?.text ?? null,
      recentTurns: [...state.recentTurns],
      context: state.context,
      websiteLinkSentToday: false,
    };
    if (message.text) state.recentTurns = [...state.recentTurns, { role: "customer" as const, text: message.text }];
    return claimed;
  }),
  loadCatalog: vi.fn(async () => [pepsi, black]),
  loadBotPaused: vi.fn(async () => false),
  pauseConversationAfterHumanReply: vi.fn(async () => {}),
  releaseClaim: vi.fn(async () => {}),
  saveBotTurn: vi.fn(async (_supabase: unknown, input: { reply: string; context?: typeof state.context }) => {
    state.recentTurns = [...state.recentTurns, { role: "bot", text: input.reply }];
    if (input.context) state.context = input.context as typeof state.context;
  }),
  recordPendingBotReply: vi.fn(async () => 44),
  earlierBotReply: vi.fn(async () => null),
  discardPendingBotReply: vi.fn(async () => {}),
  hasCustomerMessageSinceLastBotReply: vi.fn(async () => true),
  recentBotReplyBodies: vi.fn(async () => []),
  isRecordedOutgoingMessage: vi.fn(async () => false),
  customerImageFollowed: vi.fn(async () => false),
  customerImagePreceded: vi.fn(async () => false),
  claimComment: vi.fn(),
  finishComment: vi.fn(),
  handoffCommentAuthor: vi.fn(),
  loadOwnerReplyExamples: vi.fn(async () => []),
}));

vi.mock("@/lib/instagram/owner-examples", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/instagram/owner-examples")>();
  return {
    ...actual,
    loadOwnerReplyExamples: vi.fn(async () => []),
  };
});

import { POST } from "@/app/api/instagram/webhook/route";
import { sendInstagramReply } from "@/lib/instagram/graph";
import { recentBotReplyBodies } from "@/lib/instagram/store";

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

function customerEvent(mid: string, text: string, timestamp: number, image = false) {
  return {
    sender: { id: "17840000000000001" },
    recipient: { id: "17841111111111111" },
    timestamp,
    message: {
      mid,
      ...(text ? { text } : {}),
      ...(image ? { attachments: [{ type: "image", payload: { url: "https://lookaside.instagram.com/pepsi.jpg" } }] } : {}),
    },
  };
}

function sentTexts() {
  return vi.mocked(sendInstagramReply).mock.calls.map((call) => call[0].text);
}

afterEach(() => {
  state.afterCallbacks = [];
  state.recentTurns = [];
  state.context = { confirmed: {}, assumptions: {} };
  state.replyText = "Rolex GMT-Master II Pepsi бэлэн байна.";
  state.lastUser = "";
  vi.mocked(sendInstagramReply).mockClear();
});

describe("color follow-up webhook replies", () => {
  it("answers bnu with Submariner Black after a black preference even when AI says Pepsi", async () => {
    state.recentTurns = [
      { role: "customer", text: "rolex buh zagwar bas belen bgayu" },
      { role: "bot", text: "Rolex GMT-Master II Pepsi эсвэл Submariner Black?" },
      { role: "customer", text: "ihewchlen har ungu sonirhdog" },
    ];
    state.context = { confirmed: { discussedBrand: "rolex", preferredColor: "black" }, assumptions: {} };
    const response = await POST(signed([customerEvent("bnu-1", "bnu", Date.now())]));
    expect(response.status).toBe(200);
    await runDeferredWork();
    expect(sentTexts()).toHaveLength(1);
    expect(sentTexts()[0]).toContain("Rolex Submariner Black");
    expect(sentTexts()[0]).not.toContain("Pepsi");
  });

  it("answers a new availability question without replaying the previous quote", async () => {
    state.context = { confirmed: { discussedBrand: "rolex" }, assumptions: {} };
    await POST(signed([customerEvent("color-quote", "har ungu", Date.now())]));
    await runDeferredWork();
    const [quote] = sentTexts();
    expect(quote).toContain("250,000₮");
    vi.mocked(recentBotReplyBodies).mockResolvedValueOnce([quote]).mockResolvedValueOnce([quote]);
    await POST(signed([customerEvent("color-check", "bnu", Date.now())]));
    await runDeferredWork();
    expect(sentTexts()).toEqual([quote, "Rolex Submariner Black бэлэн байна."]);
  }, 10000);

  it("resolves color and bnu when both messages arrive in one payload", async () => {
    state.recentTurns = [{ role: "customer", text: "rolex buh zagwar bas belen bgayu" }];
    state.context = { confirmed: { discussedBrand: "rolex" }, assumptions: {} };
    const now = Date.now();
    const response = await POST(signed([
      customerEvent("color-1", "ihewchlen har ungu sonirhdog", now),
      customerEvent("bnu-1", "bnu", now + 400),
    ]));
    // The first deferred turn saves color context before the follow-up is answered.
    expect(response.status).toBe(200);
    await runDeferredWork();
    expect(sentTexts().some((text) => text.includes("Rolex Submariner Black"))).toBe(true);
    expect(sentTexts().join("\n")).not.toContain("Pepsi");
  });

  it("still merges a photo with bnu into the identified watch", async () => {
    state.replyText = "Rolex GMT-Master II Pepsi 250,000₮.";
    const now = Date.now();
    const response = await POST(signed([
      customerEvent("photo-1", "", now, true),
      customerEvent("text-1", "bnu", now + 400),
    ]));
    expect(response.status).toBe(200);
    await runDeferredWork();
    expect(sentTexts()).toHaveLength(1);
    expect(sentTexts()[0]).toContain("Rolex GMT-Master II Pepsi");
  });
});

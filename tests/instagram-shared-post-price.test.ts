import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { BURST_HOLD_MS } from "@/lib/instagram/burst";
import { ORDER_WEBSITE, SOFT_ORDER_CTA } from "@/lib/instagram/faq";
import { ASK_WHICH_PRODUCT } from "@/lib/instagram/handoff-policy";
import { catalogPriceLine, directWatchIntro } from "@/lib/instagram/seller-turn";

const CAPTION = "TISSOT PRX POWERMATIC 80 vault__13_watches";

function watch(id: number, name: string): BotProduct {
  return {
    id,
    name,
    category: "WATCHES",
    price: 300000,
    image: "",
    images: [],
    description: "",
    stock: 2,
    availability: "IN_STOCK",
    listingStatus: "available",
    variants: [],
  };
}

const blue = watch(1, "Tissot PRX Powermatic 80 Blue");
const black = watch(2, "Tissot PRX Powermatic 80 Black");

const state = vi.hoisted(() => ({
  afterCallbacks: [] as (() => Promise<void>)[],
  mediaMids: new Set<string>(),
  earlierReply: null as string | null,
  sent: [] as string[],
  previousPostCaption: "",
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
      sellerReply: async () => JSON.stringify({
        reply: ASK_WHICH_PRODUCT,
        handoff: null,
        order: null,
      }),
      analyzeMedia: async () => [],
    }),
  };
});

vi.mock("@/lib/instagram/graph", () => ({
  fetchInstagramPostDetails: vi.fn(async (attachment: unknown) => attachment),
  sendInstagramReply: vi.fn(async (input: { text: string }) => {
    state.sent.push(input.text);
    state.earlierReply = input.text;
    return { ok: true as const, messageId: `out-${state.sent.length}` };
  }),
  sendOwnerHandoff: vi.fn(async () => ({ ok: true as const })),
  sendPrivateCommentReply: vi.fn(),
  sendPublicCommentReply: vi.fn(),
}));

vi.mock("@/lib/instagram/store", () => ({
  claimCustomerMessage: vi.fn(async (_supabase: unknown, message: { mid: string; attachments?: { type?: string }[] }) => {
    if (message.attachments?.some((item) => item.type === "share" || item.type === "ig_post" || item.type === "image")) {
      state.mediaMids.add(message.mid);
    }
    return {
      duplicate: false,
      conversationId: 7,
      mode: "bot" as const,
      handedOff: false,
      paused: false,
      draft: {},
      recentOrderId: null,
      lastCustomerMessageAt: new Date().toISOString(),
      lastBotReply: state.earlierReply,
      recentTurns: [],
      previousPostCaption: state.previousPostCaption,
      context: { confirmed: {}, assumptions: {} },
    };
  }),
  loadCatalog: vi.fn(async () => [blue, black]),
  loadBotPaused: vi.fn(async () => false),
  pauseConversationAfterHumanReply: vi.fn(async () => {}),
  releaseClaim: vi.fn(async () => {}),
  saveBotTurn: vi.fn(async () => {}),
  recordPendingBotReply: vi.fn(async () => 44),
  earlierBotReply: vi.fn(async () => state.earlierReply),
  discardPendingBotReply: vi.fn(async () => {}),
  hasCustomerMessageSinceLastBotReply: vi.fn(async () => true),
  recentBotReplyBodies: vi.fn(async () => []),
  isRecordedOutgoingMessage: vi.fn(async () => false),
  customerImageFollowed: vi.fn(async (_supabase: unknown, _conversationId: number, mid: string) => (
    [...state.mediaMids].some((mediaMid) => mediaMid !== mid)
  )),
  customerImagePreceded: vi.fn(async (_supabase: unknown, _conversationId: number, mid: string) => (
    [...state.mediaMids].some((mediaMid) => mediaMid !== mid)
  )),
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

function shareEvent(mid: string, timestamp: number) {
  return {
    sender: { id: "17840000000000001" },
    recipient: { id: "17841111111111111" },
    timestamp,
    message: {
      mid,
      attachments: [{
        type: "share",
        payload: {
          url: "https://www.instagram.com/p/tissot-prx",
          title: CAPTION,
        },
      }],
    },
  };
}

function textEvent(mid: string, text: string, timestamp: number) {
  return {
    sender: { id: "17840000000000001" },
    recipient: { id: "17841111111111111" },
    timestamp,
    message: { mid, text },
  };
}

function expectTissotPrice(reply: string) {
  expect(reply).toContain("Tissot PRX");
  expect(reply).toContain("300,000₮");
  expect(reply).toContain("904L ган");
  expect(reply).not.toContain("аль загвар");
  expect(reply).not.toContain(SOFT_ORDER_CTA);
  expect(reply).not.toContain(ORDER_WEBSITE);
  expect(reply).not.toContain("Хүргүүлэх хаяг");
}

afterEach(() => {
  state.afterCallbacks = [];
  state.mediaMids.clear();
  state.earlierReply = null;
  state.sent = [];
  state.previousPostCaption = "";
  vi.useRealTimers();
  vi.mocked(sendInstagramReply).mockClear();
});

describe("shared Tissot post plus Une", () => {
  it("prices a same-price PRX line from the caption", () => {
    expect(catalogPriceLine(CAPTION, [blue, black])).toEqual({
      name: "Tissot PRX Powermatic 80",
      price: 300000,
    });
    expect(directWatchIntro("Tissot PRX Powermatic 80", 300000)).toContain("300,000₮");
  });

  it("answers once when the shared post and Une arrive in one webhook", async () => {
    const now = Date.now();
    const response = await POST(signed([
      shareEvent("share-1", now),
      textEvent("text-1", "Une", now + 400),
    ]));
    expect(response.status).toBe(200);
    await runDeferredWork();
    expect(state.sent).toHaveLength(1);
    expectTissotPrice(state.sent[0] ?? "");
  });

  it("answers once when Une arrives in the next webhook after the shared post", async () => {
    const now = Date.now();
    const shareResponse = await POST(signed([shareEvent("share-1", now)]));
    expect(shareResponse.status).toBe(200);
    await runDeferredWork();
    expect(state.sent).toHaveLength(1);

    const textResponse = await POST(signed([textEvent("text-1", "Une", now + 900)]));
    expect(textResponse.status).toBe(200);
    await runDeferredWork();
    expect(state.sent).toHaveLength(1);
    expectTissotPrice(state.sent[0] ?? "");
  });

  it("prices an ad whose title names the Tissot PRX", async () => {
    const now = Date.now();
    const response = await POST(signed([{
      sender: { id: "17840000000000001" },
      recipient: { id: "17841111111111111" },
      timestamp: now,
      referral: {
        source: "ADS",
        type: "OPEN_THREAD",
        ads_context_data: { ad_title: "TISSOT PRX POWERMATIC 80" },
      },
      message: { mid: "ad-1", text: "Une" },
    }]));
    expect(response.status).toBe(200);
    await runDeferredWork();
    expect(state.sent).toHaveLength(1);
    expectTissotPrice(state.sent[0] ?? "");
  });

  it("asks which product once when nothing identifies a watch", async () => {
    const now = Date.now();
    const response = await POST(signed([
      textEvent("ask-1", "Can I learn more about your business?", now),
      textEvent("ask-2", "Can I learn more about your business?", now + 500),
    ]));
    expect(response.status).toBe(200);
    await runDeferredWork();
    expect(state.sent).toEqual([ASK_WHICH_PRODUCT]);
  });

  it("drops a second identical fallback that arrives while the first is still the last reply", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T01:12:00.000Z"));
    try {
      const now = Date.now();
      const first = await POST(signed([textEvent("ask-1", "Can I learn more about your business?", now)]));
      expect(first.status).toBe(200);
      await runDeferredWork();
      const second = await POST(signed([textEvent("ask-2", "Can I learn more about your business?", now + 1_000)]));
      expect(second.status).toBe(200);
      const work = runDeferredWork();
      await vi.advanceTimersByTimeAsync(BURST_HOLD_MS);
      await work;
      expect(state.sent).toEqual([ASK_WHICH_PRODUCT]);
    } finally {
      vi.useRealTimers();
    }
  });
});

const casioCaption = "CASIO ⏱️\n149,000₮ → 109,000₮ 🔥\nӨдөр тутмын найдвартай сонголт";

it("answers a Casio post and delivery together without using old promotional pricing", async () => {
  const now = Date.now();
  const post = shareEvent("casio", now);
  post.message.attachments[0].type = "ig_post";
  post.message.attachments[0].payload.title = casioCaption;
  await POST(signed([post, textEvent("delivery", "Хүргэлт байгаа юу ?", now + 4000)]));
  await runDeferredWork();
  expect(state.sent).toHaveLength(1);
  expect(state.sent[0]).toMatch(/Casio.*Хотын А бүсэд хүргэлт үнэгүй/);
  expect(state.sent[0]).toContain("8,000₮");
  expect(state.sent[0]).not.toMatch(/149,000|109,000|ажилтан|аль загвар/);
});

it("uses the previous webhook's Casio caption for a delivery question", async () => {
  state.previousPostCaption = casioCaption;
  await POST(signed([textEvent("delivery2", "Хүргэлт байгаа юу ?", Date.now())]));
  await runDeferredWork();
  expect(state.sent).toHaveLength(1);
  expect(state.sent[0]).toMatch(/Casio.*Хотын А бүсэд хүргэлт үнэгүй/);
  expect(state.sent[0]).toContain("8,000₮");
});

it("answers a standalone Casio caption with store pricing", async () => {
  const post = shareEvent("casio-price", Date.now());
  post.message.attachments[0].payload.title = casioCaption;
  await POST(signed([post]));
  await runDeferredWork();
  expect(state.sent[0]).toMatch(/Casio.*149,000₮/);
  expect(state.sent[0]).not.toMatch(/109,000|ажилтан/);
});

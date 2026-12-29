import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { BURST_HOLD_MS } from "@/lib/instagram/burst";
import { ORDER_WEBSITE, SOFT_ORDER_CTA } from "@/lib/instagram/faq";

const PEPSI_INTRO = "Rolex GMT-Master II Pepsi — 904L ган, сафир шил, хотын А бүсэд үнэгүй хүргэлт. 250,000₮.";
const PEPSI_WITH_CTA = `${PEPSI_INTRO} ${SOFT_ORDER_CTA} Сайтаас ч захиалж болно: ${ORDER_WEBSITE}`;
const PEPSI_MATCH = {
  modelId: "rolex-gmt-pepsi",
  confidence: 0.91,
  otherWatch: false,
  otherName: null,
};

const pepsi: BotProduct = {
  id: 8,
  name: "Rolex GMT-Master II Pepsi",
  category: "WATCHES",
  price: 250000,
  image: "",
  images: [],
  description: "",
  stock: 1,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [],
};

const state = vi.hoisted(() => ({
  afterCallbacks: [] as (() => Promise<void>)[],
  imageMids: new Set<string>(),
  suppressBurstLookup: false,
  earlierReply: null as string | null,
  recentTurns: [] as { role: "customer" | "bot" | "admin"; text: string }[],
  replyText: "",
  lastUser: "",
  identify: null as null | ((url: string) => Promise<typeof PEPSI_MATCH>),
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
      identify: (url: string) => (state.identify ? state.identify(url) : Promise.resolve(PEPSI_MATCH)),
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
  claimCustomerMessage: vi.fn(async (_supabase: unknown, message: { mid: string; attachments?: { type?: string }[] }) => {
    if (message.attachments?.some((item) => item.type === "image")) state.imageMids.add(message.mid);
    return {
      duplicate: false,
      conversationId: 7,
      mode: "bot" as const,
      handedOff: false,
      paused: false,
      draft: {},
      recentOrderId: null,
      lastCustomerMessageAt: new Date().toISOString(),
      lastBotReply: state.recentTurns.find((turn) => turn.role === "bot")?.text ?? null,
      recentTurns: state.recentTurns,
      context: { confirmed: {}, assumptions: {} },
    };
  }),
  loadCatalog: vi.fn(async () => [pepsi]),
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
  customerImageFollowed: vi.fn(async (_supabase: unknown, _conversationId: number, mid: string) => {
    if (state.suppressBurstLookup) return false;
    return [...state.imageMids].some((imageMid) => imageMid !== mid);
  }),
  customerImagePreceded: vi.fn(async (_supabase: unknown, _conversationId: number, mid: string) => {
    if (state.suppressBurstLookup) return false;
    return [...state.imageMids].some((imageMid) => imageMid !== mid);
  }),
  claimComment: vi.fn(),
  finishComment: vi.fn(),
  handoffCommentAuthor: vi.fn(),
}));

import { POST } from "@/app/api/instagram/webhook/route";
import { sendInstagramReply } from "@/lib/instagram/graph";
import { discardPendingBotReply } from "@/lib/instagram/store";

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
      ...(image ? {
        attachments: [{ type: "image", payload: { url: "https://lookaside.instagram.com/pepsi.jpg" } }],
      } : {}),
    },
  };
}

function sentTexts() {
  return vi.mocked(sendInstagramReply).mock.calls.map((call) => call[0].text);
}

function expectProductIntroOnly() {
  expect(sentTexts()).toHaveLength(1);
  const reply = sentTexts()[0] ?? "";
  expect(reply).toContain("Rolex GMT-Master II Pepsi");
  expect(reply).toContain("904L ган");
  expect(reply).toContain("250,000₮");
  expect(reply).not.toContain(SOFT_ORDER_CTA);
  expect(reply).not.toContain(ORDER_WEBSITE);
  expect(reply).not.toContain("Хүргүүлэх хаяг");
}

function resetBurstState() {
  state.afterCallbacks = [];
  state.imageMids.clear();
  state.suppressBurstLookup = false;
  state.earlierReply = null;
  state.recentTurns = [];
  state.replyText = PEPSI_WITH_CTA;
  state.identify = null;
  state.lastUser = "";
}

resetBurstState();

afterEach(() => {
  resetBurstState();
  vi.useRealTimers();
  vi.mocked(sendInstagramReply).mockClear();
  vi.mocked(discardPendingBotReply).mockClear();
});

describe("photo then ene bnu is one product reply", () => {
  it("joins a photo and ene bnu in the same webhook into one price reply", async () => {
    state.suppressBurstLookup = true;
    const now = Date.now();
    const response = await POST(signed([
      customerEvent("photo-1", "", now, true),
      customerEvent("text-1", "ene bnu", now + 400),
    ]));

    expect(response.status).toBe(200);
    await runDeferredWork();
    expectProductIntroOnly();
    expect(state.lastUser).toContain("ene bnu");
    expect(state.lastUser).toContain("This watch is identified");
  });

  it("joins ene bnu and a following photo in the same webhook", async () => {
    state.suppressBurstLookup = true;
    const now = Date.now();
    const response = await POST(signed([
      customerEvent("text-1", "ene bnu", now),
      customerEvent("photo-1", "", now + 400, true),
    ]));

    expect(response.status).toBe(200);
    await runDeferredWork();
    expectProductIntroOnly();
    expect(state.lastUser).toContain("ene bnu");
  });

  it("answers once when ene bnu arrives while the photo reply is still in flight", async () => {
    let release: (value: typeof PEPSI_MATCH) => void = () => {};
    let started: () => void = () => {};
    const ready = new Promise<void>((resolve) => {
      started = resolve;
    });
    const pending = new Promise<typeof PEPSI_MATCH>((resolve) => {
      release = resolve;
    });
    state.identify = async () => {
      started();
      return pending;
    };

    const now = Date.now();
    const photoResponse = await POST(signed([customerEvent("photo-1", "", now, true)]));
    expect(photoResponse.status).toBe(200);
    const photoWork = runDeferredWork();
    await ready;

    const textResponse = await POST(signed([customerEvent("text-1", "ene bnu", now + 500)]));
    expect(textResponse.status).toBe(200);
    await runDeferredWork();
    expect(sendInstagramReply).not.toHaveBeenCalled();

    release(PEPSI_MATCH);
    await photoWork;
    expectProductIntroOnly();
  });

  it("answers once when ene bnu arrives just before the photo on the next webhook", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T05:00:10.000Z"));
    try {
      const now = Date.now();
      const textResponse = await POST(signed([customerEvent("text-1", "ene bnu", now)]));
      expect(textResponse.status).toBe(200);
      const textWork = runDeferredWork();
      const photoResponse = await POST(signed([customerEvent("photo-1", "", now + 400, true)]));
      expect(photoResponse.status).toBe(200);
      await runDeferredWork();
      await vi.advanceTimersByTimeAsync(BURST_HOLD_MS);
      await textWork;
      expectProductIntroOnly();
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops ene bnu when it arrives just after the photo reply was sent", async () => {
    const now = Date.now();
    const photoResponse = await POST(signed([customerEvent("photo-1", "", now, true)]));
    expect(photoResponse.status).toBe(200);
    await runDeferredWork();
    expectProductIntroOnly();

    const textResponse = await POST(signed([customerEvent("text-1", "ene bnu", now + 1_200)]));
    expect(textResponse.status).toBe(200);
    await runDeferredWork();
    expectProductIntroOnly();
  });

  it("still sends the ordering link on a real follow-up after the price", async () => {
    state.recentTurns = [{ role: "bot", text: PEPSI_INTRO }];
    state.replyText = "Rolex GMT-Master II Pepsi бэлэн байна.";
    state.earlierReply = PEPSI_INTRO;
    const response = await POST(signed([customerEvent("follow-1", "Яаж захиалах вэ?", Date.now())]));

    expect(response.status).toBe(200);
    await runDeferredWork();
    expect(sentTexts()).toHaveLength(1);
    const reply = sentTexts()[0] ?? "";
    expect(reply).toContain("Rolex GMT-Master II Pepsi");
    expect(reply).toContain(SOFT_ORDER_CTA);
    expect(reply).toContain(ORDER_WEBSITE);
    expect(reply.replaceAll(SOFT_ORDER_CTA, "")).not.toContain("Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй");
  });

  it("does not send a racing duplicate when the photo lookup misses", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T05:00:10.000Z"));
    state.suppressBurstLookup = true;
    state.earlierReply = PEPSI_INTRO;
    state.recentTurns = [{ role: "bot", text: PEPSI_INTRO }];
    state.replyText = PEPSI_WITH_CTA;
    try {
      const response = await POST(signed([
        customerEvent("text-1", "ene bnu", Date.now()),
      ]));
      expect(response.status).toBe(200);
      const work = runDeferredWork();
      await vi.advanceTimersByTimeAsync(BURST_HOLD_MS);
      await work;
      expect(sendInstagramReply).not.toHaveBeenCalled();
      expect(discardPendingBotReply).toHaveBeenCalledWith(expect.anything(), 44);
    } finally {
      vi.useRealTimers();
    }
  });
});

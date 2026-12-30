import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ASK_PHOTO_MODEL } from "@/lib/instagram/seller-turn";

const state = vi.hoisted(() => ({
  saveError: null as Error | null,
  sendOk: true,
  catalogError: null as Error | null,
  releaseCalls: 0,
  pauseCalls: 0,
  afterCallbacks: [] as (() => Promise<void>)[],
}));

vi.mock("next/server", () => ({
  after: (callback: () => Promise<void>) => state.afterCallbacks.push(callback),
}));

vi.mock("@/lib/supabase-server", () => ({
  createSupabaseAdminClient: () => ({ from: () => ({}) }),
}));

vi.mock("@/lib/instagram/ai", () => ({
  createShopAi: () => null,
}));

vi.mock("@/lib/instagram/graph", () => ({
  fetchInstagramPostDetails: vi.fn(async (attachment: unknown) => attachment),
  sendInstagramReply: vi.fn(async () => (
    state.sendOk
      ? { ok: true as const, messageId: "out-mid" }
      : { ok: false as const, error: "Instagram илгээх токен тохируулаагүй байна." }
  )),
  sendOwnerHandoff: vi.fn(async () => ({ ok: false as const, error: "no owner" })),
  sendPrivateCommentReply: vi.fn(),
  sendPublicCommentReply: vi.fn(),
}));

vi.mock("@/lib/instagram/store", () => ({
  claimCustomerMessage: vi.fn(async () => ({
    duplicate: false,
    conversationId: 7,
    mode: "bot" as const,
    handedOff: false,
    paused: false,
    draft: {},
    recentOrderId: null,
    lastCustomerMessageAt: new Date().toISOString(),
    lastBotReply: null,
    recentTurns: [],
    context: { confirmed: {}, assumptions: {} },
  })),
  loadCatalog: vi.fn(async () => {
    if (state.catalogError) throw state.catalogError;
    return [];
  }),
  findOutgoingProductId: vi.fn(async () => null),
  releaseClaim: vi.fn(async () => {
    state.releaseCalls += 1;
  }),
  pauseConversationAfterHumanReply: vi.fn(async () => {
    state.pauseCalls += 1;
  }),
  saveBotTurn: vi.fn(async () => {
    if (state.saveError) throw state.saveError;
  }),
  recordConversationHandoff: vi.fn(async () => {}),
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
  loadBotPaused: vi.fn(),
  placeInstagramOrder: vi.fn(),
}));

import { POST } from "@/app/api/instagram/webhook/route";
import { sendInstagramReply, sendOwnerHandoff } from "@/lib/instagram/graph";
import {
  recordPendingBotReply, saveBotTurn, claimCustomerMessage, placeInstagramOrder,
  loadCatalog, type ClaimedConversation,
} from "@/lib/instagram/store";
import { toBotCatalog } from "@/lib/instagram/catalog";
import { ORDER_SAVE_FAILED_REPLY } from "@/lib/instagram/auto-order";

async function runDeferredWork() {
  const callbacks = state.afterCallbacks.splice(0);
  for (const callback of callbacks) await callback();
}

function webhookRequest(
  text = "omega",
  attachments: { type: string; payload: { url: string } }[] = [],
) {
  const body = JSON.stringify({
    object: "instagram",
    entry: [{
      messaging: [{
        sender: { id: "17840000000000001" },
        recipient: { id: "17841111111111111" },
        timestamp: Date.now(),
        message: {
          mid: "in-mid",
          ...(text ? { text } : {}),
          ...(attachments.length > 0 ? { attachments } : {}),
        },
      }],
    }],
  });
  process.env.META_APP_SECRET = "app-secret";
  const signature = `sha256=${createHmac("sha256", "app-secret").update(body).digest("hex")}`;
  return new Request("https://shop.example/api/instagram/webhook", {
    method: "POST",
    headers: { "x-hub-signature-256": signature },
    body,
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.mocked(placeInstagramOrder).mockReset();
  state.saveError = null;
  state.sendOk = true;
  state.catalogError = null;
  state.releaseCalls = 0;
  state.pauseCalls = 0;
  state.afterCallbacks = [];
  vi.spyOn(console, "error").mockRestore();
  vi.mocked(sendInstagramReply).mockClear();
  vi.mocked(sendOwnerHandoff).mockClear();
  vi.mocked(saveBotTurn).mockClear();
});

describe("webhook after the Instagram reply is sent", () => {
  it("acks before deferred work and keeps the claim when saving the turn fails", async () => {
    state.saveError = new Error("column product_id does not exist");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await POST(webhookRequest());

    expect(response.status).toBe(200);
    expect(sendInstagramReply).not.toHaveBeenCalled();
    await runDeferredWork();
    expect(state.releaseCalls).toBe(0);
    expect(errorSpy).toHaveBeenCalledWith(
      "[instagram] reply was sent but the turn was not saved:",
      "column product_id does not exist"
    );
  });

  it("releases the claim after deferred processing when the reply was not sent", async () => {
    state.sendOk = false;
    state.saveError = new Error("database unavailable");
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await POST(webhookRequest());

    expect(response.status).toBe(200);
    await runDeferredWork();
    expect(state.releaseCalls).toBe(1);
  });

  it("acks first and releases the claim if deferred planning fails", async () => {
    state.catalogError = new Error("catalog down");
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await POST(webhookRequest());

    expect(response.status).toBe(200);
    await runDeferredWork();
    expect(state.releaseCalls).toBe(1);
  });

  it("answers an image-only customer message without owner handoff", async () => {
    const response = await POST(webhookRequest("", [{
      type: "image",
      payload: { url: "https://lookaside.instagram.com/image.jpg" },
    }]));

    expect(response.status).toBe(200);
    await runDeferredWork();
    expect(sendInstagramReply).toHaveBeenCalledWith(expect.objectContaining({
      recipientId: "17840000000000001",
      text: ASK_PHOTO_MODEL,
    }));
    expect(sendOwnerHandoff).not.toHaveBeenCalled();
    expect(saveBotTurn).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        context: expect.objectContaining({
          mediaEvidence: expect.objectContaining({
            attachmentTypes: ["image"],
          }),
        }),
      }),
    );
    expect(recordPendingBotReply).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ reply: expect.any(String) }));
    expect(saveBotTurn).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ pendingMessageId: 44 }));
  });

  it("pauses after a business-account reply even when the echo flag is missing", async () => {
    vi.stubEnv("INSTAGRAM_BUSINESS_ACCOUNT_ID", "17841111111111111");
    vi.stubEnv("META_APP_SECRET", "app-secret");
    const body = JSON.stringify({
      object: "instagram",
      entry: [{ messaging: [{
        sender: { id: "17841111111111111" },
        recipient: { id: "17840000000000001" },
        app_id: "manual-inbox",
        message: { mid: "owner-echo", text: "Би хариулж байна" },
      }] }],
    });
    const signature = `sha256=${createHmac("sha256", "app-secret").update(body).digest("hex")}`;
    const response = await POST(new Request("https://shop.example/api/instagram/webhook", {
      method: "POST",
      headers: { "x-hub-signature-256": signature },
      body,
    }));

    expect(response.status).toBe(200);
    expect(state.pauseCalls).toBe(1);
    expect(sendInstagramReply).not.toHaveBeenCalled();
  });
});

describe("autonomous DM delivery", () => {
  it("answers a general list question after a Pepsi pitch without continuing checkout", async () => {
    vi.mocked(loadCatalog).mockResolvedValueOnce(toBotCatalog([
      { id: 1, name: "Rolex GMT-Master II Pepsi", category: "WATCHES", price: 250000, stock: 2 },
      { id: 2, name: "Casio MTP", category: "WATCHES", price: 109000, stock: 1 },
      { id: 3, name: "Omega Seamaster", category: "WATCHES", price: 350000, stock: 1 },
      { id: 4, name: "Sold watch", category: "WATCHES", price: 90000, stock: 0 },
    ]));
    const pitch = "Rolex GMT-Master II Pepsi 250,000₮. Хаяг, утасны дугаараа үлдээгээрэй.";
    vi.mocked(claimCustomerMessage).mockResolvedValueOnce({
      duplicate: false, conversationId: 7, mode: "bot", handedOff: false, paused: false,
      draft: { awaiting: "details", productId: 1 }, recentOrderId: null,
      lastCustomerMessageAt: new Date().toISOString(), lastBotReply: pitch, lastBotReplyAt: null,
      recentTurns: [{ role: "customer", text: "tiin2" }, { role: "bot", text: pitch }],
      websiteLinkSentToday: true,
      context: { currentProductId: 1, selectedColor: "blue", confirmed: { discussedBrand: "rolex" }, assumptions: {} },
    });
    expect((await POST(webhookRequest("Tanaid ymr2 tsag bn"))).status).toBe(200);
    await runDeferredWork();
    expect(sendInstagramReply).toHaveBeenCalledTimes(1);
    const reply = vi.mocked(sendInstagramReply).mock.calls[0][0].text;
    expect(reply).toContain("Casio MTP — 109,000₮");
    expect(reply).toContain("Omega Seamaster — 350,000₮");
    expect(reply).not.toMatch(/Sold watch|хаяг|утас|https|904L|сафир|Сайн байна уу/i);
    const saved = vi.mocked(saveBotTurn).mock.calls[0][1];
    expect(saved).toMatchObject({ intent: "watch_overview", clearDraft: true, needsFollowup: false });
    expect(saved.context?.currentProductId).toBeUndefined();
    expect(saved.context?.selectedColor).toBeUndefined();
    expect(placeInstagramOrder).not.toHaveBeenCalled();
    expect(sendOwnerHandoff).not.toHaveBeenCalled();
  });

  it("sends only matched catalog files, records the item, and never pings staff on success", async () => {
    const { loadCatalog } = await import("@/lib/instagram/store");
    const { toBotCatalog } = await import("@/lib/instagram/catalog");
    const image = "https://shop.test/item.jpg";
    const video = "https://shop.test/item.mp4";
    vi.mocked(loadCatalog).mockResolvedValueOnce(toBotCatalog([
      { id: 20, name: "Omega Seamaster", price: 350000, stock: 1, image, videos: [video] },
    ]));
    const response = await POST(webhookRequest("Omega зураг, бичлэг явуулаач"));
    expect(response.status).toBe(200);
    await runDeferredWork();
    expect(sendInstagramReply).toHaveBeenCalledWith(expect.objectContaining({ imageUrls: [image], videoUrls: [video] }));
    expect(saveBotTurn).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      context: expect.objectContaining({ currentProductId: 20 }), needsFollowup: false, intent: "pictures",
    }));
    expect(sendOwnerHandoff).not.toHaveBeenCalled();
  });

  it("retains the work item when the file and owner notification both fail", async () => {
    const { loadCatalog } = await import("@/lib/instagram/store");
    const { toBotCatalog } = await import("@/lib/instagram/catalog");
    vi.mocked(loadCatalog).mockResolvedValueOnce(toBotCatalog([
      { id: 20, name: "Omega Seamaster", price: 350000, stock: 1, image: "https://shop.test/item.jpg" },
    ]));
    vi.mocked(sendInstagramReply).mockResolvedValueOnce({ ok: true, messageId: "text", deliveredMedia: [], mediaError: "network" });
    vi.mocked(sendOwnerHandoff).mockRejectedValueOnce(new Error("owner unavailable"));
    await POST(webhookRequest("Omega зураг явуул"));
    await runDeferredWork();
    expect(sendOwnerHandoff).toHaveBeenCalledTimes(1);
    expect(sendInstagramReply).toHaveBeenCalledTimes(1);
    expect(state.releaseCalls).toBe(0);
    expect(saveBotTurn).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      needsFollowup: true, sendStatus: "sent", deliveredMedia: [],
      handoff: expect.objectContaining({ notifyStatus: "failed", question: expect.stringContaining("илгээгдсэнгүй") }),
    }));
  });

  it("does not claim staff have already received an unanswered question", async () => {
    await POST(webhookRequest("Ажилтантай холбогдмоор байна"));
    await runDeferredWork();
    expect(sendInstagramReply).toHaveBeenCalledWith(expect.objectContaining({
      text: expect.stringContaining("ажилтан шалгах"),
    }));
    expect(sendOwnerHandoff).toHaveBeenCalledTimes(1);
  });
});

describe("automatic Instagram order recording", () => {
  const catalog = toBotCatalog([{ id: 17, name: "Omega Seamaster", category: "WATCHES", price: 350000, stock: 3 }]);
  const context = { currentProductId: 17, confirmed: {}, assumptions: {} };
  const details = { productId: 17, phone: "99112233", address: "БЗД 3-р байр" };
  const pending: ClaimedConversation = {
    duplicate: false, conversationId: 7, mode: "bot", handedOff: false, paused: false,
    draft: { awaiting: "details", detailsStartedAt: Date.now(), productId: 17, phone: details.phone },
    recentOrderId: null, lastCustomerMessageAt: new Date().toISOString(), lastBotReply: null,
    lastBotReplyAt: null, recentTurns: [
      { role: "customer", text: "авъя" },
      { role: "bot", text: "Сайн байна уу. Omega Seamaster 350,000₮. Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй." },
    ],
    websiteLinkSentToday: false, context,
  };
  async function receive(text: string, overrides: Partial<ClaimedConversation> = {}) {
    vi.mocked(claimCustomerMessage).mockResolvedValueOnce({ ...pending, ...overrides });
    if (!(overrides.paused || overrides.mode === "human" || overrides.duplicate)) {
      vi.mocked(loadCatalog).mockResolvedValueOnce(catalog);
    }
    expect((await POST(webhookRequest(text))).status).toBe(200);
    await runDeferredWork();
  }
  const saved = () => vi.mocked(saveBotTurn).mock.calls[0]?.[1];

  it("records one open order when product, address and phone are complete", async () => {
    vi.mocked(placeInstagramOrder).mockResolvedValueOnce({ ok: true, id: 321, total: 350000, duplicate: false });
    await receive("Хаяг БЗД 3-р байр");
    expect(placeInstagramOrder).toHaveBeenCalledTimes(1);
    expect(placeInstagramOrder).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      conversationId: 7,
      order: expect.objectContaining({
        customerPhone: details.phone,
        customerAddress: details.address,
        items: [expect.objectContaining({ id: 17, quantity: 1 })],
      }),
    }));
    expect(saved()).toMatchObject({ intent: "order_saved", orderId: 321, clearDraft: true });
    expect(saved().reply).toMatch(/бүртгэгдлээ/);
    expect(saved().reply).not.toMatch(/Батлах|урьдчилгаа/);
    expect(sendOwnerHandoff).toHaveBeenCalled();
  });

  it("greets a first-time customer even for a complete first message", async () => {
    vi.mocked(placeInstagramOrder).mockResolvedValueOnce({ ok: true, id: 88, total: 350000, duplicate: false });
    await receive("Omega Seamaster авъя 99112233 Хаяг:БЗД 3-р байр", { draft: {}, recentTurns: [] });
    expect(placeInstagramOrder).toHaveBeenCalledTimes(1);
    expect(saved().reply).toMatch(/^Сайн байна уу/);
    expect(saved().reply).toContain("бүртгэгдлээ");
  });

  it.each([
    ["Хаяг БЗД 3-р байр", { draft: { awaiting: "details" as const, detailsStartedAt: Date.now(), productId: 17 } }],
    ["99112233", { draft: { awaiting: "details" as const, detailsStartedAt: Date.now(), productId: 17 } }],
  ])("does not write a row when phone or address is missing (%s)", async (text, overrides) => {
    await receive(text, overrides);
    expect(placeInstagramOrder).not.toHaveBeenCalled();
    expect(saved()?.orderId ?? null).toBeNull();
    expect(saved()?.reply ?? "").not.toContain("бүртгэгдлээ");
  });

  it("will not reuse a stale number from an old conversation", async () => {
    await receive("Хаяг БЗД 3-р байр", { draft: {
      awaiting: "details", detailsStartedAt: Date.now() - 90000000, productId: 17, phone: details.phone,
    } });
    expect(placeInstagramOrder).not.toHaveBeenCalled();
  });

  it.each(["за", "ok", "тийм", "tiin2"])("never writes on %s alone", async text => {
    await receive(text, { draft: {}, recentTurns: [{ role: "bot", text: "Omega Seamaster 350,000₮." }] });
    expect(placeInstagramOrder).not.toHaveBeenCalled();
  });

  it.each([{ duplicate: true }, { mode: "human" as const }, { paused: true }])(
    "leaves a paused or already handled message alone (%j)", async override => {
      await receive("Хаяг БЗД 3-р байр", override);
      expect(placeInstagramOrder).not.toHaveBeenCalled();
      expect(sendInstagramReply).not.toHaveBeenCalled();
    },
  );

  it("does not create a second row when the same details are repeated", async () => {
    vi.mocked(placeInstagramOrder).mockResolvedValueOnce({ ok: true, id: 321, total: 350000, duplicate: true });
    await receive("Хаяг БЗД 3-р байр");
    expect(placeInstagramOrder).toHaveBeenCalledTimes(1);
    expect(saved().orderId).toBe(321);
  });

  it("does not write again after the conversation already has an order", async () => {
    await receive("Хаяг БЗД 3-р байр", { recentOrderId: 321 });
    expect(placeInstagramOrder).not.toHaveBeenCalled();
    expect(saved().reply).toContain("аль хэдийн бүртгэгдсэн");
    expect(saved().reply).not.toMatch(/Батлах/);
  });

  it("hands a later cancel to staff without claiming a new save", async () => {
    await receive("болих", { recentOrderId: 321, draft: {} });
    expect(placeInstagramOrder).not.toHaveBeenCalled();
    expect(saved().handoff?.reason).toBe("manual_order");
    expect(saved().reply).not.toContain("бүртгэгдлээ");
  });

  it("routes a save failure to staff without claiming the order was received", async () => {
    vi.mocked(placeInstagramOrder).mockResolvedValueOnce({ ok: false, error: "database unavailable" });
    await receive("Хаяг БЗД 3-р байр");
    expect(saved()).toMatchObject({ orderId: null, needsFollowup: true, intent: "handoff" });
    expect(saved().reply).toBe(ORDER_SAVE_FAILED_REPLY);
    expect(saved().reply).not.toContain("бүртгэгдлээ");
    expect(saved().reply).not.toContain("хүлээн авлаа");
  });

  it("never releases a submitted claim even if the receipt and logging both fail", async () => {
    state.sendOk = false;
    state.saveError = new Error("connection dropped");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(placeInstagramOrder).mockRejectedValueOnce(new Error("timeout"));
    await receive("Хаяг БЗД 3-р байр");
    expect(state.releaseCalls).toBe(0);
    expect(saved()?.reply ?? "").not.toContain("бүртгэгдлээ");
  });
});

describe("webhook damage photos and truthful handoff", () => {
  it("asks for a damage photo, flags staff, and does not claim холболоо if saving fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await POST(webhookRequest("Шил нь хагарсан ирлээ"))).status).toBe(200);
    await runDeferredWork();
    expect(sendInstagramReply).toHaveBeenCalledWith(expect.objectContaining({
      text: expect.stringContaining("Гэмтсэн хэсгийн зургийг"),
    }));
    expect(vi.mocked(sendInstagramReply).mock.calls[0][0].text).not.toContain("холболоо");
    expect(saveBotTurn).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      handoff: expect.objectContaining({ reason: "unanswered" }),
      context: expect.objectContaining({
        confirmed: expect.objectContaining({ damagePhotoAsked: 1 }),
      }),
    }));

    vi.mocked(sendInstagramReply).mockClear();
    vi.mocked(saveBotTurn).mockClear();
    state.saveError = new Error("handoff write failed");
    vi.mocked(claimCustomerMessage).mockResolvedValueOnce({
      duplicate: false, conversationId: 7, mode: "bot", handedOff: false, paused: false,
      draft: {}, recentOrderId: null, lastCustomerMessageAt: new Date().toISOString(),
      lastBotReply: null, lastBotReplyAt: null, recentTurns: [], websiteLinkSentToday: false,
      context: { confirmed: {}, assumptions: {} },
    });
    expect((await POST(webhookRequest("ажилтантай ярья"))).status).toBe(200);
    await runDeferredWork();
    const sent = vi.mocked(sendInstagramReply).mock.calls[0]?.[0]?.text ?? "";
    expect(sent).not.toContain("холболоо");
    expect(errorSpy).toHaveBeenCalled();
  });

  it("does not reply when staff paused the chat", async () => {
    vi.mocked(claimCustomerMessage).mockResolvedValueOnce({
      duplicate: false, conversationId: 7, mode: "human", handedOff: false, paused: false,
      draft: {}, recentOrderId: null, lastCustomerMessageAt: new Date().toISOString(),
      lastBotReply: null, lastBotReplyAt: null, recentTurns: [], websiteLinkSentToday: false,
      context: { confirmed: {}, assumptions: {} },
    });
    expect((await POST(webhookRequest("omega une"))).status).toBe(200);
    await runDeferredWork();
    expect(sendInstagramReply).not.toHaveBeenCalled();
  });
});

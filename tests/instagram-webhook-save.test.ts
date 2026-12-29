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
  confirmInstagramReview: vi.fn(),
  updatePendingCheckoutReply: vi.fn(async () => {}),
}));

import { POST } from "@/app/api/instagram/webhook/route";
import { sendInstagramReply, sendOwnerHandoff } from "@/lib/instagram/graph";
import {
  recordPendingBotReply, saveBotTurn, claimCustomerMessage, confirmInstagramReview,
  discardPendingBotReply, loadCatalog, updatePendingCheckoutReply, type ClaimedConversation,
} from "@/lib/instagram/store";
import { toBotCatalog } from "@/lib/instagram/catalog";
import { prepareReview } from "@/lib/instagram/order-review";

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
  vi.mocked(confirmInstagramReview).mockReset();
  vi.mocked(discardPendingBotReply).mockClear();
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
    expect(confirmInstagramReview).not.toHaveBeenCalled();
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

describe("opt-in Instagram order confirmation", () => {
  const sender = "17840000000000001";
  const catalog = toBotCatalog([{ id: 17, name: "Omega Seamaster", category: "WATCHES", price: 350000, stock: 3 }]);
  const context = { currentProductId: 17, confirmed: {}, assumptions: {} };
  const details = { productId: 17, phone: "99112233", address: "БЗД 3-р байр" };
  const draft = prepareReview(details, catalog, context)!;
  const sent = { ...draft, review: { ...draft.review, promptId: 33 } };
  const approve = "Батлах " + draft.review.code;
  const pending: ClaimedConversation = {
    duplicate: false, conversationId: 7, mode: "bot", handedOff: false, paused: false,
    draft: sent, recentOrderId: null, lastCustomerMessageAt: new Date().toISOString(), lastBotReply: null,
    lastBotReplyAt: null, recentTurns: [{ role: "bot", text: "Сайн байна уу. Omega Seamaster 350,000₮." }],
    websiteLinkSentToday: false, context,
  };
  async function receive(text: string, overrides: Partial<ClaimedConversation> = {}, enabled = sender) {
    vi.stubEnv("INSTAGRAM_ORDER_CONFIRMATION", enabled);
    vi.mocked(claimCustomerMessage).mockResolvedValueOnce({ ...pending, ...overrides });
    if (!(overrides.paused || overrides.handedOff || overrides.mode === "human" || overrides.duplicate)) {
      vi.mocked(loadCatalog).mockResolvedValueOnce(catalog);
    }
    expect((await POST(webhookRequest(text))).status).toBe(200);
    await runDeferredWork();
  }
  const saved = () => vi.mocked(saveBotTurn).mock.calls[0]?.[1];

  it("replaces a complete staff draft with a review and binds the outbound message", async () => {
    await receive("Хаяг БЗД 3-р байр", { draft: {
      awaiting: "details", detailsStartedAt: Date.now(), productId: 17, quantity: 2, phone: details.phone,
    } });
    expect(saved()).toMatchObject({ intent: "order_review", handoff: null, clearDraft: false,
      draft: { ...details, quantity: 2, awaiting: "confirm", review: { promptId: 44 } } });
    expect(saved().reply).toContain("700,000₮");
    expect(saved().reply).toContain("Батлах " + saved().draft.review?.code);
    expect(saved().reply).not.toContain(details.phone);
    expect(confirmInstagramReview).not.toHaveBeenCalled();
    expect(sendOwnerHandoff).not.toHaveBeenCalled();
  });

  it("greets a first-time customer even for a complete first message", async () => {
    await receive("Omega Seamaster авъя 99112233 Хаяг:БЗД 3-р байр", { draft: {}, recentTurns: [] });
    expect(saved()).toMatchObject({ intent: "order_review", orderId: null });
    expect(saved().reply).toMatch(/^Сайн байна уу/);
  });

  it.each(["", "17840000000000002"])("retains staff checkout when this sender is outside the pilot (%s)", async enabled => {
    await receive("Хаяг БЗД 3-р байр", { draft: {
      awaiting: "details", productId: 17, phone: details.phone,
    } }, enabled);
    expect(saved().handoff?.reason).toBe("manual_order");
    expect(confirmInstagramReview).not.toHaveBeenCalled();
  });

  it("will not reuse a stale number from an old conversation", async () => {
    await receive("Хаяг БЗД 3-р байр", { draft: {
      awaiting: "details", detailsStartedAt: Date.now() - 90000000, productId: 17, phone: details.phone,
    } });
    expect(saved()?.intent).not.toBe("order_review");
    expect(confirmInstagramReview).not.toHaveBeenCalled();
  });

  it.each(["за", "ok", "тийм", "tiin2", "Батлах 0000", "Хаяг СБД 4-р байр", "Болих"])("never writes on %s", async text => {
    await receive(text);
    expect(confirmInstagramReview).not.toHaveBeenCalled();
    expect(saved().clearDraft).toBe(text === "Болих");
    if (text.startsWith("Хаяг")) expect(saved().draft.review?.code).not.toBe(draft.review.code);
  });

  it.each([{ duplicate: true }, { mode: "human" as const }, { paused: true }, { handedOff: true }])(
    "leaves a paused or already handled message alone (%j)", async override => {
      await receive(approve, override);
      expect(confirmInstagramReview).not.toHaveBeenCalled();
      expect(sendInstagramReply).not.toHaveBeenCalled();
    },
  );

  it("writes only from an exact confirmation and sends a truthful pending-payment receipt", async () => {
    vi.mocked(confirmInstagramReview).mockResolvedValueOnce({ status: "saved", id: 321, total: 350000, duplicate: false });
    await receive(approve);
    expect(confirmInstagramReview).toHaveBeenCalledTimes(1);
    expect(confirmInstagramReview).toHaveBeenCalledWith(expect.anything(), 7, draft.id, "in-mid");
    expect(saved()).toMatchObject({ intent: "order_saved", orderId: 321, clearDraft: true,
      handoff: { reason: "manual_order", question: expect.stringContaining("#321") } });
    expect(updatePendingCheckoutReply).toHaveBeenCalledWith(expect.anything(), 7, 44, saved().reply, "order_saved");
    expect(saved().reply).toMatch(/#321.*350,000₮.*хүргэлтийн үед/);
    expect(sendOwnerHandoff).toHaveBeenCalledTimes(1);
    expect(saved().needsFollowup).toBe(true); // the test owner is unavailable
  });
  it("keeps a successfully notified checkout with the bot", async () => {
    vi.mocked(sendOwnerHandoff).mockResolvedValueOnce({ ok: true, messageId: "notice", deliveredMedia: [], mediaError: null });
    vi.mocked(confirmInstagramReview).mockResolvedValueOnce({ status: "saved", id: 101, total: 350000, duplicate: false });
    await receive(approve);
    expect(saved()).toMatchObject({ orderId: 101, needsFollowup: false, handoff: null });
  });
  it("does not send a second fulfillment alert for an already saved receipt", async () => {
    vi.mocked(confirmInstagramReview).mockResolvedValueOnce({ status: "saved", id: 321, total: 350000, duplicate: true });
    await receive(approve);
    expect(sendOwnerHandoff).not.toHaveBeenCalled();
    expect(saved().orderId).toBe(321);
  });
  it("silently drops a reply if a newer message superseded the attempted checkout", async () => {
    vi.mocked(confirmInstagramReview).mockResolvedValueOnce({ status: "superseded" });
    await receive(approve);
    expect(discardPendingBotReply).toHaveBeenCalledWith(expect.anything(), 44);
    expect(sendInstagramReply).not.toHaveBeenCalled();
    expect(saveBotTurn).not.toHaveBeenCalled();
  });
  it.each(["changed", "unknown"] as const)("routes a %s outcome to staff without claiming a sale", async status => {
    vi.mocked(confirmInstagramReview).mockResolvedValueOnce({ status });
    await receive(approve);
    expect(saved()).toMatchObject({ orderId: null, needsFollowup: true, intent: "handoff" });
    expect(saved().reply).not.toContain("бүртгэгдлээ");
    if (status === "unknown") expect(saved().reply).toContain("Дахин батлах шаардлагагүй");
  });
  it("alerts staff when the order was inserted but the buyer receipt failed", async () => {
    state.sendOk = false;
    vi.mocked(confirmInstagramReview).mockResolvedValueOnce({ status: "saved", id: 321, total: 350000, duplicate: false });
    await receive(approve);
    expect(saved()).toMatchObject({ orderId: 321, sendStatus: "failed", needsFollowup: true });
    expect(saved().handoff?.question).toContain("#321");
    expect(sendOwnerHandoff).toHaveBeenCalledTimes(1);
    expect(state.releaseCalls).toBe(0);
  });
  it("never releases a submitted claim even if the receipt and logging both fail", async () => {
    state.sendOk = false;
    state.saveError = new Error("connection dropped");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(confirmInstagramReview).mockResolvedValueOnce({ status: "unknown" });
    await receive(approve);
    expect(state.releaseCalls).toBe(0);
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

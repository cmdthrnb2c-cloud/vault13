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
import { recordPendingBotReply, saveBotTurn } from "@/lib/instagram/store";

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

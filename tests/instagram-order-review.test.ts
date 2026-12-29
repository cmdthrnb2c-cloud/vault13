import { afterEach, describe, expect, it, vi } from "vitest";
import { toBotCatalog, type BotProduct } from "@/lib/instagram/catalog";
import { checkoutEnabled, prepareReview, requestedQuantity, reviewControl, reviewText } from "@/lib/instagram/order-review";
import { explicitOrderAddress } from "@/lib/instagram/seller-order";
import { runAiSellerTurn } from "@/lib/instagram/seller-turn";
import { confirmInstagramReview } from "@/lib/instagram/store";
import { MESSAGING_WINDOW_MS } from "@/lib/instagram/window";
import type { SupabaseClient } from "@supabase/supabase-js";

const [item] = toBotCatalog([{ id: 1, name: "Omega Seamaster", category: "WATCHES", price: 350000, stock: 3 }]);
const catalog = [item];
const context = { currentProductId: 1, confirmed: {}, assumptions: {} };
const details = { phone: "99112233", productId: 1, address: "БЗД 3-р байр" };
const now = Date.now();
const initial = prepareReview(details, catalog, context, now)!;
const draft = { ...initial, review: { ...initial.review, promptId: 33 } };
const text = "Батлах " + draft.review.code;
const input = { draft, catalog, context, now, text };

afterEach(() => vi.unstubAllEnvs());

describe("review safeguards", () => {
  it("enables only scoped senders until deliberately opened to all accounts", () => {
    vi.stubEnv("INSTAGRAM_ORDER_CONFIRMATION", "");
    expect(checkoutEnabled("17840000000000001")).toBe(false);
    vi.stubEnv("INSTAGRAM_ORDER_CONFIRMATION", "17840000000000000, 17840000000000001");
    expect(checkoutEnabled("17840000000000001")).toBe(true);
    expect(checkoutEnabled("17840000000000002")).toBe(false);
    vi.stubEnv("INSTAGRAM_ORDER_CONFIRMATION", "all");
    expect(checkoutEnabled("17840000000000002")).toBe(true);
    expect(checkoutEnabled("")).toBe(false);
  });

  it("reads counts only from an explicit, recent and unambiguous customer request", () => {
    expect(requestedQuantity("СБД 3-р байр 99112233", [])).toBe(1);
    expect(requestedQuantity("Утас 99112233", [{ role: "customer", text: "2ш авъя" }])).toBe(2);
    expect(requestedQuantity("2 ширхэг 1 ширхэг", [])).toBe(0);
    expect(requestedQuantity("авъя", [{ role: "customer", text: "2 ш", createdAt: now - 90000000 }])).toBe(1);
    expect(requestedQuantity("авъя", [{ role: "customer", text: "2 ш" }, { role: "customer", text: "болих" }])).toBe(1);
  });

  it("skips inference when explicit contacts are sufficient", async () => {
    const complete = vi.fn();
    const result = await runAiSellerTurn({ text: "99112233 Хаяг БЗД 3-р байр", context, catalog, complete });
    expect(complete).not.toHaveBeenCalled();
    expect(result.order).toMatchObject({ phone: details.phone, address: details.address });
  });

  it.each(["Утас 8811 4433", "Хаяг:СБД 6-р байр", "2 ширхэг"])("changes the review and invalidates the old code for %s", edit => {
    const updated = reviewControl({ ...input, text: edit });
    if (updated?.kind !== "review") throw new Error("A new review was expected");
    expect(updated.draft.id).not.toBe(draft.id);
    expect(updated.draft.review.code).not.toBe(draft.review.code);
    expect(updated.draft.review.promptId).toBeUndefined();
    const delivered = { ...updated.draft, review: { ...updated.draft.review, promptId: 35 } };
    expect(reviewControl({ ...input, draft: delivered })?.kind).toBe("review");
    expect(reviewControl({ ...input, draft: delivered, text: "batlah " + delivered.review.code })?.kind).toBe("submit");
  });

  it("does not accept a code without a delivered prompt or after the time limit", () => {
    expect(reviewControl({ ...input, draft: initial })?.kind).not.toBe("submit");
    expect(reviewControl({ ...input, now: now + MESSAGING_WINDOW_MS + 1 })?.kind).toBe("stop");
    expect(reviewControl({ ...input, text: text + " үгүй" })?.kind).not.toBe("submit");
    expect(reviewControl({ ...input, draft: {}, text })?.kind).toBe("stop");
    expect(reviewControl({ ...input, draft: { awaiting: "details" }, text: "Болих" })?.kind).toBe("stop");
  });

  it("quotes the new price for fresh consent and sends unavailable items to staff", () => {
    expect(reviewControl({ ...input, catalog: [{ ...item, price: 370000 }] })).toMatchObject({
      kind: "review", reply: expect.stringContaining("370,000₮"), draft: { watchPrice: 370000 },
    });
    expect(reviewControl({ ...input, catalog: [{ ...item, stock: 0 }] })?.kind).toBe("staff");
    expect(reviewControl({ ...input, catalog: [{ ...item, name: "Different" }] })?.kind).toBe("staff");
    expect(reviewControl({ ...input, catalog: [{ ...item, availability: "PREORDER" }] })?.kind).toBe("staff");
  });

  it("requires one exact variant and uses its stock and price", () => {
    const variant: BotProduct = { ...item, variants: ["Blue", "Green"].map(color => ({
      color, images: [], availability: "IN_STOCK", price: 355000, sizes: [{ size: "OS", stock: 2 }],
    })) };
    expect(prepareReview(details, [variant], context)).toBeNull();
    const blue = { ...details, color: "Blue", quantity: 2 };
    const review = prepareReview(blue, [variant], context)!;
    expect(reviewText(review)).toMatch(/Blue × 2 ширхэг\nБарааны дүн 710,000₮/);
    expect(prepareReview({ ...blue, quantity: 3 }, [variant], context)).toBeNull();
    expect(prepareReview({ ...blue, quantity: 0 }, [variant], context)).toBeNull();
    expect(prepareReview(blue, [{ ...variant, category: "CLOTHING" }], context)).toBeNull();
  });

  it("defers a promised or currently available gift to staff", () => {
    expect(prepareReview(details, catalog, { ...context, confirmed: { lastGift: "2/old", lastGiftProductId: 1 } })).toBeNull();
    vi.stubEnv("INSTAGRAM_GIFT_OFFER", JSON.stringify({ productIds: [1], giftId: 2,
      start: new Date(now - 5000).toISOString(), end: new Date(now + 5000).toISOString() }));
    expect(prepareReview(details, [item, { ...item, id: 2, name: "Gift" }], context, now)).toBeNull();
  });
});

describe("product selection during delivery collection", () => {
  const watches = toBotCatalog([
    { id: 3, name: "Rolex Submariner Black", category: "WATCHES", price: 250000, stock: 3 },
    { id: 4, name: "Rolex Submariner Green", category: "WATCHES", price: 250000, stock: 3 },
  ]);
  const available = [item, ...watches];

  it.each([
    [3, "Хаяг БЗД 3-р хороо Ногоон байр 5", "БЗД 3-р хороо Ногоон байр 5"],
    [3, "БЗД 3-р хороо Ногоон байр 5", "БЗД 3-р хороо Ногоон байр 5"],
    [3, "Хаяг БЗД 3-р хороо\nНогоон байр 5", "БЗД 3-р хороо Ногоон байр 5"],
    [3, "BZD 3-r horoo nogoon bair 5", "BZD 3-r horoo nogoon bair 5"],
    [1, "Хаяг СБД Rolex дэлгүүрийн урд", "СБД Rolex дэлгүүрийн урд"],
  ] as const)("keeps watch %i for the delivery message %s", async (productId, message, address) => {
    const complete = vi.fn();
    const result = await runAiSellerTurn({
      text: message, catalog: available, complete,
      context: { ...context, currentProductId: productId },
      draft: { awaiting: "details", productId, phone: details.phone },
    });
    expect(result.handoff?.reason).toBe("manual_order");
    expect(result.order).toMatchObject({ address, phone: details.phone, model: available.find(w => w.id === productId)?.name });
    expect(result.context?.currentProductId).toBe(productId);
    expect(result.context?.confirmed.preferredColor).toBeUndefined();
    expect(complete).not.toHaveBeenCalled();
  });

  it("retains an explicitly named model before the address", async () => {
    const result = await runAiSellerTurn({
      text: "Omega Seamaster авъя 99112233 Хаяг СБД Rolex дэлгүүрийн урд",
      catalog: available, complete: null, context: { ...context, currentProductId: 3 },
    });
    expect(result.context?.currentProductId).toBe(1);
    expect(result.order).toMatchObject({ model: "Omega Seamaster", address: "СБД Rolex дэлгүүрийн урд" });
  });

  it("does not read a bare location outside checkout or a delivery question as consent", () => {
    expect(explicitOrderAddress("БЗД 3-р хороо Ногоон байр 5", false)).toBeNull();
    expect(explicitOrderAddress("БЗД 3-р байр луу хүргэх үү", true)).toBeNull();
    expect(explicitOrderAddress("БЗД 3-р байр хүргэлт хэд вэ?", true)).toBeNull();
    expect(explicitOrderAddress("Ногоон өнгө 2 ширхэг", true)).toBeNull();
  });

  it("requires a new confirmation after a district address edit without changing the model", () => {
    const change = reviewControl({ ...input, text: "БЗД 12-р байр, Ногоон хаалга" });
    if (change?.kind !== "review") throw new Error("Expected a corrected review");
    expect(change.draft).toMatchObject({ productId: 1, watchLabel: item.name, address: "БЗД 12-р байр, Ногоон хаалга" });
    expect(change.draft.review.code).not.toBe(draft.review.code);
    expect(reviewControl({ ...input, draft: change.draft })?.kind).not.toBe("submit");
  });

  it("preserves the exact catalog variant when a black-watch buyer sends contacts separately", async () => {
    const model: BotProduct = { ...watches[0], name: "Rolex Submariner", variants: ["Black", "Green"].map(color => ({
      color, images: [], availability: "IN_STOCK", sizes: [{ size: "OS", stock: 1 }],
    })) };
    const source = { catalog: [model], complete: null };
    const color = await runAiSellerTurn({ ...source, text: "har ungu" });
    const buy = await runAiSellerTurn({
      ...source, text: "авъя", turns: [{ role: "bot", text: color.reply }], context: color.context,
    });
    expect(buy.reply).toContain("утас");
    const phone = await runAiSellerTurn({
      ...source, text: details.phone, context: buy.context,
      turns: [{ role: "customer", text: "авъя" }, { role: "bot", text: buy.reply }],
    });
    expect(phone.order?.color).toBe("Black");
    const last = await runAiSellerTurn({
      ...source, text: "Хаяг БЗД Ногоон байр 5", context: phone.context,
      draft: { awaiting: "details", productId: model.id, phone: details.phone, color: phone.order?.color },
    });
    expect(last.order).toMatchObject({ color: "Black", phone: details.phone, address: "БЗД Ногоон байр 5" });
    expect(last.handoff?.reason).toBe("manual_order");
  });
});

describe("safe checkout RPC outcomes", () => {
  it.each([
    ["CHAT_PAUSED", "superseded"], ["STALE_CONFIRMATION", "superseded"],
    ["ITEM_CHANGED", "changed"], ["TOTAL_MISMATCH", "changed"], ["connection terminated", "unknown"],
  ])("maps %s without retrying the write", async (message, status) => {
    const rpc = vi.fn().mockResolvedValue({ error: { message } });
    expect((await confirmInstagramReview({ rpc } as unknown as SupabaseClient, 12, draft.id, "mid")).status).toBe(status);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("confirm_vault13_instagram_order", {
      p_conversation_id: 12, p_review_id: draft.id, p_inbound_mid: "mid",
    });
  });
  it("does not claim a sale on a timeout or a malformed receipt", async () => {
    const rpc = vi.fn().mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce({ data: { id: 5 } });
    const client = { rpc } as unknown as SupabaseClient;
    expect((await confirmInstagramReview(client, 12, draft.id, "mid")).status).toBe("unknown");
    expect((await confirmInstagramReview(client, 12, draft.id, "mid")).status).toBe("unknown");
  });
});

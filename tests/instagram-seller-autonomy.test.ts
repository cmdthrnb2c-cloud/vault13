import { afterEach, describe, expect, it, vi } from "vitest";
import { toBotCatalog, type BotProduct } from "@/lib/instagram/catalog";
import { DIRECT_ADDRESS_ASK, ORDER_SITE_LINE, SOFT_ORDER_CTA } from "@/lib/instagram/faq";
import { sendInstagramReply } from "@/lib/instagram/graph";
import { runAiSellerTurn, sellerUserPayload } from "@/lib/instagram/seller-turn";
import { blankConversationContext } from "@/lib/instagram/types";

const [omega, casio] = toBotCatalog([
  { id: 1, name: "Omega Seamaster Diver 300M", price: 350000, stock: 3, category: "WATCHES",
    image: "https://shop.test/omega.jpg", images: ["https://shop.test/omega.jpg", "http://shop.test/other.jpg"],
    videos: ["https://shop.test/omega.mp4"] },
  { id: 2, name: "Casio MTP", price: 109000, stock: 1, category: "WATCHES", image: "https://shop.test/casio.jpg" },
]);
const catalog = [omega, casio];
const first = { role: "bot" as const, text: "Сайн байна уу. Omega Seamaster Diver 300M 350,000₮." };
const context = { ...blankConversationContext(), currentProductId: 1 };
const complete = (reply: string, order: object | null = null) => async () => JSON.stringify({ reply, handoff: null, order });
const known = { catalog, context, turns: [first], complete: null };
const variants: BotProduct = {
  ...omega, variants: ["Black", "Blue"].map(color => ({
    color, images: ["https://shop.test/" + color + ".jpg"], availability: "IN_STOCK",
    sizes: [{ size: "OS", stock: 1 }],
  })),
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("VAULT 13 owner-style DM turns", () => {
  it("quotes a live price with delivery and scheduling without an order push", async () => {
    const answer = await runAiSellerTurn({ text: "Omega une", catalog, complete: complete("Omega Seamaster Diver 300M 350000₮. " + DIRECT_ADDRESS_ASK) });
    expect(answer.reply).toMatch(/^Сайн байна уу/);
    expect(answer.reply).toContain("350,000₮");
    expect(answer.reply).toContain("А бүсэд хүргэлт үнэгүй");
    expect(answer.reply).toContain("8,000₮");
    expect(answer.reply).toContain("цагаа тохирч болно");
    expect(answer.reply).not.toMatch(/хаяг|https|бэлэгтэй/i);
    expect(answer.context?.currentProductId).toBe(1);
  });
  it.each(["бодож байгаад хэлье", "Эргээд холбогдъё", "bodoj baigaad hely", "ergeed holbogdy"])("closes %s once without a link or staff", async text => {
    const answer = await runAiSellerTurn({ ...known, text });
    expect(answer.handoff).toBeNull();
    expect(answer.reply).toContain("Тэгээрэй");
    expect(answer.reply).not.toMatch(/https|ажилтан|\?|хаяг|утас|зураг/);
    const next = await runAiSellerTurn({ ...known, text, turns: [first, { role: "bot", text: answer.reply }] });
    expect(next.reply).not.toMatch(/хаяг|утас|зураг/);
  });
  it.each(["Баярлалаа", "өнгө нь?", "За", "тийм ээ", "ямар шилтэй вэ?"])("does not chase after %s", async text => {
    const answer = await runAiSellerTurn({ ...known, text,
      turns: [first, { role: "customer", text: "авъя" }],
      complete: complete("За. " + SOFT_ORDER_CTA + " " + ORDER_SITE_LINE) });
    expect(answer.reply).not.toMatch(/хаяг|утас|https|захиал/);
  });
  it("limits memory to catalog selection, stated purpose and budget, and refreshes prices", async () => {
    const answer = await runAiSellerTurn({ text: "Omega хар бэлгэнд авна, төсөв 350к", catalog, complete: null });
    expect(answer.context).toMatchObject({ currentProductId: 1, selectedColor: "black", budget: 350000, confirmed: { purpose: "gift" } });
    const current = [{ ...omega, price: 345000 }, casio];
    const payload = JSON.parse(sellerUserPayload({ text: "үнэ", catalog: current, turns: [], context: answer.context }));
    expect(payload.liveCatalog[0]).toMatchObject({ id: 1, price: 345000 });
    expect(payload.conversationContext).toMatchObject({ purpose: "gift", budget: { max: 350000 } });
    const switched = await runAiSellerTurn({ ...known, context: answer.context, text: "Casio өөртөө", complete: complete("Casio MTP бэлэн байна.") });
    expect(switched.context?.currentProductId).toBe(2);
    expect(switched.context?.selectedColor).toBeUndefined();
    expect(switched.context?.confirmed.purpose).toBe("self");
    expect(context).toEqual({ ...blankConversationContext(), currentProductId: 1 });
  });
  it("does not use the price of another model or offer sold-out stock", async () => {
    const a = await runAiSellerTurn({ ...known, text: "Omega үнэ?", complete: complete("Omega 109,000₮.") });
    expect(a.reply).toContain("350,000₮");
    const b = await runAiSellerTurn({ ...known, text: "Omega бэлэн үү?", catalog: [{ ...omega, stock: 0 }], complete: complete("Бэлэн байна.") });
    expect(b.reply).toContain("бэлэн алга");
    expect(b.reply).not.toContain("хаяг");
  });
  it("answers price and order steps for a known item during an AI outage", async () => {
    const unavailable = vi.fn().mockResolvedValue(null);
    const answer = await runAiSellerTurn({ ...known, text: "Omega хэд вэ?", complete: unavailable });
    expect(answer.reply).toContain("350,000₮");
    expect(answer.handoff).toBeNull();
    const next = await runAiSellerTurn({ ...known, text: "авъя", complete: unavailable });
    expect(next.reply).toContain(DIRECT_ADDRESS_ASK);
    expect(next.handoff).toBeNull();
  });
  it("never promises a fabricated bonus or a recorded order", async () => {
    for (const reply of ["Omega 350,000₮, бугуйвч бэлэгтэй.", "Захиалга баталгаажлаа."]) {
      const result = await runAiSellerTurn({ ...known, text: "Omega?", complete: complete(reply) });
      expect(result.handoff).not.toBeNull();
      expect(result.reply).not.toMatch(/бэлэгтэй|баталгаажлаа/);
    }
  });
  it("only announces an eligible, in-stock gift once, with its real local deadline", async () => {
    const end = "2026-12-30T12:00:00Z";
    vi.stubEnv("INSTAGRAM_GIFT_OFFER", JSON.stringify({ productIds: [1], giftId: 2, start: "2026-12-29T03:00:00Z", end }));
    const input = { text: "Omega үнэ", catalog, now: Date.parse(end) - 3600000, complete: complete("Omega 350,000₮.") };
    const offered = await runAiSellerTurn(input);
    expect(offered.reply).toContain("20:00 хүртэл Casio MTP бэлэгтэй");
    for (const change of [{ context: offered.context }, { now: Date.parse(end) },
      { catalog: [omega, { ...casio, stock: 0 }] }, { now: Date.parse("2026-12-29T02:59:00Z") }]) {
      const answer = await runAiSellerTurn({ ...input, ...change });
      expect(answer.reply).not.toContain("бэлэгтэй");
    }
  });
});

describe("catalog media in Instagram DM", () => {
  it("selects a unique item and never copies arbitrary or non-HTTPS links", async () => {
    const a = await runAiSellerTurn({ text: "Omega зураг, бичлэг явуулаач https://untrusted.test/x", catalog, complete: null });
    expect(a.media).toEqual({ images: [omega.image], videos: omega.videos });
    expect(a.reply).not.toContain("https");
    expect(a.handoff).toBeNull();
  });
  it("clarifies a missing model then a color and sends only its variant file", async () => {
    const input = { catalog: [variants, casio], complete: null };
    const model = await runAiSellerTurn({ ...input, text: "zurag ywuul" });
    expect(model.reply).toContain("Аль загварыг");
    const color = await runAiSellerTurn({ ...input, text: "Omega", context: model.context });
    expect(color.reply).toContain("Аль өнгийг");
    const exact = await runAiSellerTurn({ ...input, text: "har", context: color.context });
    expect(exact.media?.images).toEqual(["https://shop.test/Black.jpg"]);
    expect(exact.context?.confirmed.requestedMedia).toBeUndefined();
  });
  it("does not substitute a generic product video for a variant or reuse the last item", async () => {
    const missing = await runAiSellerTurn({ ...known, catalog: [variants], text: "хар бичлэг явуулаач" });
    expect(missing.handoff).not.toBeNull();
    expect(missing.media).toBeUndefined();
    for (const text of ["Rolex зураг явуул", "Omega Casio зураг явуул", "Seiko зураг явуул", "Garmin зураг явуул", "Omega De Ville зураг явуул"]) {
      const answer = await runAiSellerTurn({ ...known, text });
      expect(answer.media).toBeUndefined();
      expect(answer.reply).toContain("Аль загварыг");
    }
  });
  it("clears the last product on an unrecognized new photo", async () => {
    const answer = await runAiSellerTurn({ ...known, newMedia: true, text: "зураг явуул" });
    expect(answer.context?.currentProductId).toBeUndefined();
    expect(answer.media).toBeUndefined();
  });
  it("prioritizes an explicit person, authenticity or refund request over automatic media", async () => {
    for (const text of ["Хүнтэй ярья, зураг явуул", "orig uu зураг явуул", "мөнгөө буцааж авъя зураг явуул"]) {
      const answer = await runAiSellerTurn({ ...known, text });
      expect(answer.handoff).not.toBeNull();
      expect(answer.media).toBeUndefined();
    }
  });
  it("keeps the sent text and first attachment on a video network failure", async () => {
    vi.stubEnv("INSTAGRAM_ACCESS_TOKEN", "fixture");
    vi.stubEnv("INSTAGRAM_BUSINESS_ACCOUNT_ID", "100");
    const request = vi.fn().mockResolvedValueOnce(Response.json({ message_id: "msg" }))
      .mockResolvedValueOnce(Response.json({ message_id: "picture" })).mockRejectedValueOnce(new Error("timeout"));
    vi.stubGlobal("fetch", request);
    const sent = await sendInstagramReply({ recipientId: "200", text: "Бодит зураг", imageUrls: [omega.image], videoUrls: omega.videos, humanAgent: false });
    expect(sent).toMatchObject({ ok: true, messageId: "msg", deliveredMedia: [{ type: "image", mediaId: "picture" }], mediaError: expect.any(String) });
    expect(request).toHaveBeenCalledTimes(3);
    expect(JSON.parse(request.mock.calls[2][1].body).message.attachment.type).toBe("video");
  });
});

describe("draft data is verified against the customer message", () => {
  const turns = [first, { role: "customer" as const, text: "авъя" }, { role: "bot" as const, text: DIRECT_ADDRESS_ASK }];
  it("collects one missing field and gives staff a single complete draft without claiming a purchase", async () => {
    const part = await runAiSellerTurn({ ...known, turns, text: "9911 2233" });
    expect(part.order?.phone).toBe("99112233");
    expect(part.reply).toContain("хаяг");
    expect(part.reply).not.toContain("утас");
    const done = await runAiSellerTurn({ ...known, turns, text: "Хаяг БЗД 3-р байр", draft: { awaiting: "details", productId: 1, phone: "99112233" } });
    expect(done.order).toMatchObject({ phone: "99112233", address: "БЗД 3-р байр", model: omega.name, price: omega.price });
    expect(done.handoff?.reason).toBe("manual_order");
    expect(done.reply).not.toMatch(/99112233|баталгааж|бүртгэ|хаяг|утас/);
    expect(JSON.stringify(done.context)).not.toContain("99112233");
  });
  it("rejects invented contacts and does not transfer fields between products", async () => {
    const invented = await runAiSellerTurn({ ...known, turns, text: "За", complete: complete("За.", { phone: "99112233", address: "СБД 5" }) });
    expect(invented.order).toBeNull();
    expect(invented.handoff?.reason).not.toBe("manual_order");
    const switched = await runAiSellerTurn({ ...known, turns, text: "Casio хаяг СБД 6-р байр", draft: { productId: 1, phone: "99112233", awaiting: "details" } });
    expect(switched.order?.phone).toBeNull();
    expect(switched.handoff).toBeNull();
  });
});

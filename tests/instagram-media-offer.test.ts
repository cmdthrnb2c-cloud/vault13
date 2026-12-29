import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { DIRECT_ADDRESS_ASK, SOFT_ORDER_CTA } from "@/lib/instagram/faq";
import { STAFF_HANDOFF } from "@/lib/instagram/handoff";
import { MEDIA_OFFER_QUESTION } from "@/lib/instagram/seller-media";
import { identifiedPhotoNote, runAiSellerTurn } from "@/lib/instagram/seller-turn";

const tomi: BotProduct = {
  id: 13,
  name: "TOMI",
  category: "WATCHES",
  price: 128000,
  image: "https://shop.test/tomi.jpg",
  images: ["https://shop.test/tomi.jpg"],
  videos: ["https://shop.test/tomi.mp4"],
  description: "",
  stock: 2,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [],
};

const bare: BotProduct = { ...tomi, id: 14, image: "", images: [], videos: [] };

const complete = (reply: string) => async () => JSON.stringify({ reply, handoff: null, order: null });
const priceReply = "TOMI 128,000₮. 904L ган, сафир шил, хотын А бүсэд үнэгүй хүргэлт. А бүсээс гадуур 8,000₮. Хүргэлтийн цагаа тохирч болно.";
const sharedAd = {
  text: "Vne xedwe",
  catalog: [tomi],
  sharedPost: true,
  newMedia: true,
  photoNote: identifiedPhotoNote("TOMI"),
  complete: complete(priceReply),
};

describe("soft catalog media offer after a price reply", () => {
  it("adds the question to the first TOMI price reply from a shared ad", async () => {
    const first = await runAiSellerTurn(sharedAd);
    expect(first.reply).toContain("TOMI");
    expect(first.reply).toContain("128,000₮");
    expect(first.reply).toContain(MEDIA_OFFER_QUESTION);
    expect(first.reply).not.toContain(SOFT_ORDER_CTA);
    expect(first.reply).not.toContain(DIRECT_ADDRESS_ASK);
    expect(first.reply).not.toContain("Хүргүүлэх хаяг");
    expect(first.handoff).toBeNull();
    expect(first.context?.confirmed.mediaOfferAsked).toBe(1);
    expect(first.context?.currentProductId).toBe(tomi.id);
  });

  it("does not repeat the question on a second price reply in the same chat", async () => {
    const first = await runAiSellerTurn(sharedAd);
    const second = await runAiSellerTurn({
      text: "үнэ хэд вэ",
      catalog: [tomi],
      turns: [
        { role: "customer", text: "Vne xedwe" },
        { role: "bot", text: first.reply },
      ],
      context: first.context,
      complete: complete("TOMI 128,000₮."),
    });
    expect(second.reply).toContain("128,000₮");
    expect(second.reply).not.toContain(MEDIA_OFFER_QUESTION);
  });

  it("skips the question when the product has no catalog media", async () => {
    const answer = await runAiSellerTurn({
      ...sharedAd,
      catalog: [bare],
    });
    expect(answer.reply).toContain("128,000₮");
    expect(answer.reply).not.toContain(MEDIA_OFFER_QUESTION);
    expect(answer.context?.confirmed.mediaOfferAsked).toBeUndefined();
  });

  it("does not add the question to a staff handoff", async () => {
    const answer = await runAiSellerTurn({
      ...sharedAd,
      text: "энэ оригинал уу",
      complete: complete(priceReply),
    });
    expect(answer.handoff).not.toBeNull();
    expect(answer.reply).toBe(STAFF_HANDOFF);
    expect(answer.reply).not.toContain(MEDIA_OFFER_QUESTION);
  });

  it("sends catalog media when the customer says tiim after the question", async () => {
    const first = await runAiSellerTurn(sharedAd);
    const next = await runAiSellerTurn({
      text: "tiim",
      catalog: [tomi],
      turns: [
        { role: "customer", text: "Vne xedwe" },
        { role: "bot", text: first.reply },
      ],
      context: first.context,
      complete: complete("За."),
    });
    expect(next.intent).toBe("pictures");
    expect(next.media).toEqual({
      images: ["https://shop.test/tomi.jpg"],
      videos: ["https://shop.test/tomi.mp4"],
    });
    expect(next.reply).toContain("бодит зураг");
    expect(next.reply).not.toContain(DIRECT_ADDRESS_ASK);
    expect(next.handoff).toBeNull();
  });

  it("asks for the address on an explicit order and does not add the media question", async () => {
    const answer = await runAiSellerTurn({
      text: "авъя",
      catalog: [tomi],
      photoNote: identifiedPhotoNote("TOMI"),
      turns: [{ role: "bot", text: "Сайн байна уу. TOMI 128,000₮." }],
      context: { currentProductId: tomi.id, confirmed: {}, assumptions: {} },
      complete: complete("TOMI 128,000₮."),
    });
    expect(answer.reply).toContain(DIRECT_ADDRESS_ASK);
    expect(answer.reply).not.toContain(MEDIA_OFFER_QUESTION);
    expect(answer.handoff).toBeNull();
  });
});

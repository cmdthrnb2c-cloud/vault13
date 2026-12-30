import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { STAFF_HANDOFF, STAFF_HANDOFF_UNCONFIRMED, replyClaimsHandoff } from "@/lib/instagram/handoff";
import { ensureOpeningGreeting, greetingFor } from "@/lib/instagram/reply-language";
import { GIFT_BUDGET_ASK } from "@/lib/instagram/seller-recommend";
import { MEDIA_OFFER_QUESTION } from "@/lib/instagram/seller-media";
import { DAMAGE_PHOTO_ASK, identifiedPhotoNote, runAiSellerTurn } from "@/lib/instagram/seller-turn";
import { repeatsRecentBotReply, shouldSendBotReply } from "@/lib/instagram/burst";
import { watchOverview } from "@/lib/instagram/watch-overview";

function watch(partial: Pick<BotProduct, "id" | "name" | "price"> & Partial<BotProduct>): BotProduct {
  return {
    category: "WATCHES",
    image: "",
    images: [],
    description: "",
    stock: 2,
    availability: "IN_STOCK",
    listingStatus: "available",
    variants: [],
    ...partial,
  };
}

const pepsi = watch({ id: 1, name: "Rolex GMT-Master II Pepsi", price: 250000 });
const black = watch({ id: 2, name: "Rolex Submariner Black", price: 250000 });
const omega = watch({
  id: 5,
  name: "Omega Seamaster Diver 300M",
  price: 350000,
  image: "https://shop.test/omega.jpg",
  images: ["https://shop.test/omega.jpg"],
});
const casio = watch({ id: 8, name: "Casio MTP", price: 149000 });
const catalog = [pepsi, black, omega, casio];
const complete = (reply: string) => async () => JSON.stringify({ reply, handoff: null, order: null });

describe("owner guide gift, damage, greeting, and handoff rules", () => {
  it("asks the gift budget once when no preference is known, and does not infer budget from age", async () => {
    const first = await runAiSellerTurn({
      text: "22 nastai hund belegleh geed ali ni deer ve",
      catalog,
      complete: complete("Rolex эсвэл Omega?"),
    });
    expect(first.reply).toContain(GIFT_BUDGET_ASK);
    expect(first.reply).toMatch(/^Сайн байна уу 😊/);
    expect(first.reply).not.toMatch(/250,000₮|350,000₮|149,000₮/);
    expect(first.context?.confirmed.giftBudgetAsked).toBe(1);

    const again = await runAiSellerTurn({
      text: "belegtei ali ni deer ve",
      catalog,
      turns: [
        { role: "customer", text: "22 nastai hund belegleh geed ali ni deer ve" },
        { role: "bot", text: first.reply },
      ],
      context: first.context,
      complete: complete("Rolex эсвэл Omega?"),
    });
    expect(again.reply).not.toContain(GIFT_BUDGET_ASK);
    expect(again.reply).toMatch(/₮/);
  });

  it("suggests one in-stock watch when gift color, brand, or budget is already known", async () => {
    const color = await runAiSellerTurn({
      text: "belegleh geed",
      catalog,
      turns: [{ role: "customer", text: "har ungu" }],
      context: { confirmed: { preferredColor: "black" }, assumptions: {} },
      complete: complete("Pepsi эсвэл Black?"),
    });
    expect(color.reply).toContain("Rolex Submariner Black");
    expect(color.reply).toContain("250,000₮");
    expect(color.reply).not.toContain(GIFT_BUDGET_ASK);
    expect(catalog.filter((item) => color.reply.includes(item.name))).toHaveLength(1);

    const brand = await runAiSellerTurn({
      text: "belegend yu avah ve",
      catalog,
      turns: [{ role: "customer", text: "Rolex" }],
      context: { confirmed: { discussedBrand: "rolex" }, assumptions: {} },
      complete: complete("250,000₮-аас эхлэж."),
    });
    expect(brand.reply).toMatch(/Rolex/);
    expect(brand.reply).toContain("250,000₮");
    expect(brand.reply).not.toContain(GIFT_BUDGET_ASK);

    const budget = await runAiSellerTurn({
      text: "200,000",
      catalog,
      turns: [
        { role: "customer", text: "belegend yu avah ve" },
        { role: "bot", text: `Сайн байна уу 😊 ${GIFT_BUDGET_ASK}` },
      ],
      context: { confirmed: { purpose: "gift", giftAdviceAsked: 1, giftBudgetAsked: 1 }, assumptions: {} },
      complete: complete("Casio."),
    });
    expect(budget.reply).toContain("Casio MTP");
    expect(budget.reply).toContain("149,000₮");
    expect(budget.reply).not.toContain("350,000₮");
  });

  it("asks once for a damage photo and still flags staff", async () => {
    const damaged = await runAiSellerTurn({
      text: "Шил нь хагарсан ирлээ",
      catalog,
      complete: complete("Omega 350,000₮."),
    });
    expect(damaged.reply).toContain(DAMAGE_PHOTO_ASK);
    expect(damaged.handoff).not.toBeNull();
    expect(damaged.context?.confirmed.damagePhotoAsked).toBe(1);
    expect(damaged.reply).not.toMatch(/350,000₮|холболоо/);

    const latin = await runAiSellerTurn({
      text: "tsag evdersen gemtelte",
      catalog,
      complete: complete("ok"),
    });
    expect(latin.reply).toContain("Гэмтсэн хэсгийн зургийг");
    expect(latin.handoff).not.toBeNull();
  });

  it("hands off a damage photo without a price or vision reply", async () => {
    const asked = await runAiSellerTurn({
      text: "Шил нь хагарсан ирлээ",
      catalog,
      complete: complete("Omega."),
    });
    const photo = await runAiSellerTurn({
      text: "",
      catalog,
      newMedia: true,
      photoNote: identifiedPhotoNote("Omega Seamaster Diver 300M"),
      turns: [
        { role: "customer", text: "Шил нь хагарсан ирлээ" },
        { role: "bot", text: asked.reply },
      ],
      context: asked.context,
      complete: complete("Omega Seamaster Diver 300M 350,000₮."),
    });
    expect(photo.reply).toBe(STAFF_HANDOFF);
    expect(photo.handoff).not.toBeNull();
    expect(photo.reply).not.toContain(DAMAGE_PHOTO_ASK);
    expect(photo.reply).not.toMatch(/350,000₮|Omega/);
    expect(photo.context?.confirmed.damagePhotoReceived).toBe(1);
  });

  it("still hands other complaints, returns, and staff requests off immediately", async () => {
    for (const text of ["гомдолтой байна", "буцааж болох уу", "ажилтантай ярья", "refund хийж өгөөч"]) {
      const turn = await runAiSellerTurn({
        text,
        catalog,
        complete: complete("Би шийдье."),
      });
      expect(turn.reply).toBe(STAFF_HANDOFF);
      expect(turn.handoff).not.toBeNull();
      expect(turn.reply).not.toContain(DAMAGE_PHOTO_ASK);
    }
  });

  it("greets once with the emoji form and still recognizes the older greeting", async () => {
    expect(greetingFor("mn")).toBe("Сайн байна уу 😊");
    const first = await runAiSellerTurn({
      text: "Omega une",
      catalog: [omega],
      complete: complete("Omega Seamaster Diver 300M 350,000₮."),
    });
    expect(first.reply.startsWith("Сайн байна уу 😊")).toBe(true);
    expect(first.reply.match(/Сайн байна уу/g)).toHaveLength(1);

    const later = await runAiSellerTurn({
      text: "belen uu",
      catalog: [omega],
      turns: [{ role: "bot", text: first.reply }],
      context: first.context,
      complete: complete("Сайн байна уу. Бэлэн байна."),
    });
    expect(later.reply).not.toMatch(/Сайн байна уу/);

    const oldForm = await runAiSellerTurn({
      text: "une hed ve",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу. Omega Seamaster Diver 300M 350,000₮." }],
      context: { currentProductId: omega.id, confirmed: {}, assumptions: {} },
      complete: complete("Сайн байна уу. Үнэ 350,000₮."),
    });
    expect(oldForm.reply).not.toMatch(/Сайн байна уу/);
    expect(ensureOpeningGreeting("Сайн байна уу. Бэлэн.", "mn", [{ role: "bot", text: "Сайн байна уу." }])).toBe("Бэлэн.");
    expect(shouldSendBotReply("Сайн байна уу 😊 Omega.", "Сайн байна уу. Omega.", null, Date.now() - 1000)).toBe(false);
    expect(repeatsRecentBotReply("Сайн байна уу 😊 Omega.", ["Сайн байна уу. Omega."])).toBe(true);
  });

  it("does not claim холболоо in the unconfirmed handoff fallback", () => {
    expect(replyClaimsHandoff(STAFF_HANDOFF)).toBe(true);
    expect(replyClaimsHandoff(STAFF_HANDOFF_UNCONFIRMED)).toBe(false);
    expect(STAFF_HANDOFF_UNCONFIRMED).toBe("Ажилтан удахгүй хариулна, түр хүлээнэ үү.");
  });

  it("keeps the catalog media offer off assortment lists and on a single priced watch", async () => {
    const overview = watchOverview({ text: "Tanaid ymr2 tsag bn", catalog });
    expect(overview?.reply).toContain("Casio MTP");
    expect(overview?.reply).not.toContain(MEDIA_OFFER_QUESTION);

    const price = await runAiSellerTurn({
      text: "Omega une",
      catalog: [omega],
      complete: complete("Omega Seamaster Diver 300M 350,000₮."),
    });
    expect(price.reply).toContain(MEDIA_OFFER_QUESTION);
  });
});

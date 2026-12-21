import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { formatMnt } from "@/lib/instagram/money";
import { planTurn } from "@/lib/instagram/plan";
import { FALLBACK_PRICES, matchFallbackPrice, STORE_FACTS } from "@/lib/instagram/store-facts";
import { runCustomerTurn } from "@/lib/instagram/turn";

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

describe("owner-approved fallback prices", () => {
  it("keeps aliases off the price list and prices off the alias list", () => {
    expect(STORE_FACTS.every((fact) => !("price" in fact) && !("inStock" in fact))).toBe(true);
    expect(FALLBACK_PRICES.map((item) => [item.id, item.price, item.compareAtPrice ?? null])).toEqual([
      ["rolex", 250000, null],
      ["omega", 350000, null],
      ["tissot", 300000, null],
      ["tomi", 128000, null],
      ["casio", 149000, null],
      ["boss", 499000, null],
    ]);
    expect(matchFallbackPrice("atomic")).toBeNull();
    expect(matchFallbackPrice("embossed leather")).toBeNull();
    expect(matchFallbackPrice("patek")).toBeNull();
  });

  it.each([
    ["Pepsi хэд вэ?", "Rolex GMT-Master II Pepsi", 250000],
    ["пепси байгаа юу?", "Rolex GMT-Master II Pepsi", 250000],
    ["Starbucks", "Rolex Submariner Green", 250000],
    ["Submariner Green байна уу?", "Rolex Submariner Green", 250000],
    ["ногоон субмаринер", "Rolex Submariner Green", 250000],
    ["Datejust", "Rolex Datejust", 250000],
    ["GMT", "Rolex GMT-Master II", 250000],
    ["PRX хэд вэ?", "Tissot PRX Powermatic 80", 300000],
    ["Tissot PRX blue", "Tissot PRX Powermatic 80", 300000],
    ["тиссот", "Tissot PRX Powermatic 80", 300000],
    ["босс хэд вэ?", "Boss", 499000],
    ["hugo boss", "Boss", 499000],
    ["касио үнэ", "Casio", 149000],
    ["томи", "TOMI", 128000],
  ] as const)("answers %s from the fallback list", (text, name, price) => {
    const turn = planTurn({ text, draft: {}, catalog: [] });
    expect(turn.reply).toContain(name);
    expect(turn.reply).toContain(formatMnt(price));
    expect(turn.reply).toContain("бэлэн");
    expect(turn.order).toBeNull();
    expect(turn.handoff).toBeNull();
    expect(turn.reply).not.toContain("каталогоос олдсонгүй");
  });

  it("quotes Casio at 149,000 without a discount and does not invent a stock count", () => {
    const turn = planTurn({ text: "Casio хэд вэ?", draft: {}, catalog: [] });
    expect(turn.reply).toContain(`Үнэ ${formatMnt(149000)}.`);
    expect(turn.reply).not.toContain(formatMnt(109000));
    expect(turn.reply).not.toContain("Хямдралын өмнөх үнэ");
    expect(turn.reply).not.toMatch(/\d+\s*ширхэг/);
  });

  it("keeps a Supabase price and stock when the row has them", () => {
    const submariner = watch({ id: 3, name: "ROLEX SUBMARINER", price: 180000, stock: 4 });
    const turn = planTurn({ text: "Submariner хэд вэ?", draft: {}, catalog: [submariner] });
    expect(turn.reply).toContain("ROLEX SUBMARINER");
    expect(turn.reply).toContain(formatMnt(180000));
    expect(turn.reply).not.toContain(formatMnt(250000));
    expect(turn.reply).toContain("4");
  });

  it("fills only the price when the Supabase row has stock but no price", () => {
    const submariner = watch({ id: 3, name: "ROLEX SUBMARINER", price: 0, stock: 4 });
    const turn = planTurn({ text: "Submariner хэд вэ?", draft: {}, catalog: [submariner] });
    expect(turn.reply).toContain("ROLEX SUBMARINER");
    expect(turn.reply).toContain(formatMnt(250000));
    expect(turn.reply).toContain("4");
    expect(turn.reply).not.toContain("зохиохгүй");
  });

  it("keeps Supabase sold-out stock when the row has no price", () => {
    const casio = watch({ id: 8, name: "Casio", price: 0, stock: 0 });
    const turn = planTurn({ text: "Casio байгаа юу?", draft: {}, catalog: [casio] });
    expect(turn.reply).toContain("одоогоор үлдэгдэлгүй");
    expect(turn.reply).toContain(formatMnt(149000));
    expect(turn.reply).not.toContain(formatMnt(109000));
    expect(turn.reply).not.toContain("Хямдралын өмнөх үнэ");
    expect(turn.reply).not.toContain("бэлэн байна");
    expect(turn.handoff?.reason).toBe("out_of_stock");
  });

  it("does not add fallback watches to the in-stock menu", () => {
    const seiko = watch({ id: 1, name: "Seiko 5", price: 180000, stock: 2 });
    const turn = planTurn({ text: "ямар цагнууд байгаа вэ", draft: {}, catalog: [seiko] });
    expect(turn.reply).toContain("Seiko 5");
    expect(turn.reply).not.toMatch(/Rolex|Omega|Tissot|TOMI|Casio|Boss/);
    expect(turn.reply).not.toContain(formatMnt(250000));
  });

  it("quotes a missing Rolex without opening an order", () => {
    const turn = planTurn({ text: "I want to buy a Rolex", draft: {}, catalog: [] });
    expect(turn.reply).toContain("Rolex");
    expect(turn.reply).toContain(formatMnt(250000));
    expect(turn.reply).toContain("Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй");
    expect(turn.reply).not.toMatch(/хэдэн ширхэг|таны нэр|урьдчилгаа/i);
    expect(turn.order).toBeNull();
    expect(turn.handoff).toBeNull();
  });

  it("tells the seller model the fallback price and keeps it if the model drops the number", async () => {
    const kept = await runCustomerTurn({
      text: "Rolex хэд вэ?",
      draft: {},
      catalog: [],
      placeOrder: async () => {
        throw new Error("A price answer must not place an order.");
      },
      compose: async ({ facts }) => {
        expect(facts).toContain("250000");
        expect(facts).toContain("бэлэн");
        return `Rolex бэлэн, үнэ ${formatMnt(250000)}. Өөр загвар үзье юу?`;
      },
    });
    expect(kept.reply).toContain(formatMnt(250000));

    const dropped = await runCustomerTurn({
      text: "Rolex хэд вэ?",
      draft: {},
      catalog: [],
      placeOrder: async () => {
        throw new Error("A price answer must not place an order.");
      },
      compose: async () => "Ролекс байна. Үнийг дараа хэлнэ.",
    });
    expect(dropped.reply).toContain(formatMnt(250000));
    expect(dropped.reply).toContain("бэлэн");
  });

  it("still refuses a brand that is not on the fallback list", () => {
    const turn = planTurn({ text: "Patek хэд вэ?", draft: {}, catalog: [] });
    expect(turn.reply).toContain("каталогоос олдсонгүй");
    expect(turn.reply).not.toContain("₮");
    expect(turn.handoff).toBeNull();
  });
});

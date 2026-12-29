import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { DIRECT_ADDRESS_ASK, SOFT_ORDER_CTA } from "@/lib/instagram/faq";
import { sellerContext } from "@/lib/instagram/seller-context";
import { runAiSellerTurn } from "@/lib/instagram/seller-turn";
import { blankConversationContext } from "@/lib/instagram/types";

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
const green = watch({ id: 3, name: "Rolex Submariner Green", price: 250000 });
const datejust = watch({ id: 4, name: "Rolex Datejust Blue", price: 250000 });
const omega = watch({ id: 5, name: "Omega Seamaster Diver 300M", price: 350000 });
const catalog = [pepsi, black, green, datejust, omega];

const complete = (reply: string) => async () => JSON.stringify({ reply, handoff: null, order: null });

describe("Instagram recommendation and order-pressure fixes", () => {
  it("answers the real 4-message chat with Submariner Black on bnu even if the model says Pepsi", async () => {
    const first = await runAiSellerTurn({
      text: "rolex buh zagwar bas belen bgayu",
      catalog,
      complete: complete("Rolex-ийн бүх загвар бэлэн байгаа."),
    });
    expect(first.reply).toMatch(/Сайн байна уу/);
    expect(first.reply).not.toMatch(/бүх загвар бэлэн байгаа/);
    expect(first.context?.confirmed.discussedBrand).toBe("rolex");

    const gift = await runAiSellerTurn({
      text: "22 nastai hund belegleh geed",
      catalog,
      turns: [
        { role: "customer", text: "rolex buh zagwar bas belen bgayu" },
        { role: "bot", text: first.reply },
      ],
      context: first.context,
      complete: complete("250,000₮-аас эхлэж. Submariner Black эсвэл Pepsi?"),
    });
    expect(gift.reply).toMatch(/Rolex/);
    expect(gift.reply).toContain("250,000₮");
    expect(gift.reply).not.toMatch(/аас эхлэж|эсвэл/);
    expect(gift.context?.confirmed.purpose).toBe("gift");

    const color = await runAiSellerTurn({
      text: "ihewchlen har ungu sonirhdog",
      catalog,
      turns: [
        { role: "customer", text: "rolex buh zagwar bas belen bgayu" },
        { role: "bot", text: first.reply },
        { role: "customer", text: "22 nastai hund belegleh geed" },
        { role: "bot", text: gift.reply },
      ],
      context: gift.context,
      complete: complete("Rolex GMT-Master II Pepsi 250,000₮."),
    });
    expect(color.reply).toContain("Rolex Submariner Black");
    expect(color.reply).not.toContain("Pepsi");
    expect(color.context?.confirmed.preferredColor).toBe("black");
    expect(color.context?.currentProductId).toBe(black.id);

    const follow = await runAiSellerTurn({
      text: "bnu",
      catalog,
      turns: [
        { role: "customer", text: "rolex buh zagwar bas belen bgayu" },
        { role: "bot", text: first.reply },
        { role: "customer", text: "22 nastai hund belegleh geed" },
        { role: "bot", text: gift.reply },
        { role: "customer", text: "ihewchlen har ungu sonirhdog" },
        { role: "bot", text: color.reply },
      ],
      context: color.context,
      complete: complete("Rolex GMT-Master II Pepsi бэлэн байна."),
    });
    expect(follow.reply).toContain("Rolex Submariner Black");
    expect(follow.reply).not.toContain("Pepsi");
  });

  it("uses a color preference from the previous customer message before that turn is saved", async () => {
    const follow = await runAiSellerTurn({
      text: "bnu",
      catalog,
      turns: [
        { role: "customer", text: "rolex buh zagwar bas belen bgayu" },
        { role: "customer", text: "ihewchlen har ungu sonirhdog" },
      ],
      context: blankConversationContext(),
      complete: complete("Rolex GMT-Master II Pepsi бэлэн байна."),
    });
    expect(follow.reply).toContain("Rolex Submariner Black");
    expect(follow.reply).not.toContain("Pepsi");
  });

  it("does not keep a remembered Pepsi after the customer asked for black", async () => {
    const follow = await runAiSellerTurn({
      text: "bnu",
      catalog,
      turns: [{ role: "customer", text: "ihewchlen har ungu sonirhdog" }],
      context: { ...blankConversationContext(), currentProductId: pepsi.id, confirmed: { discussedBrand: "rolex" } },
      complete: complete("Rolex GMT-Master II Pepsi бэлэн байна."),
    });
    expect(follow.reply).toContain("Rolex Submariner Black");
    expect(follow.context?.currentProductId).toBe(black.id);
  });

  it("understands Cyrillic хар өнгө", async () => {
    const answer = await runAiSellerTurn({
      text: "хар өнгө",
      catalog,
      turns: [{ role: "customer", text: "ролекс байна уу" }],
      context: { ...blankConversationContext(), confirmed: { discussedBrand: "rolex" } },
      complete: complete("Pepsi байна."),
    });
    expect(answer.reply).toContain("Rolex Submariner Black");
    expect(answer.context?.confirmed.preferredColor).toBe("black");
  });

  it("matches black Submariner as a product name and as a variant color", async () => {
    const named = await runAiSellerTurn({
      text: "har ungu",
      catalog: [pepsi, black],
      context: { ...blankConversationContext(), confirmed: { discussedBrand: "rolex" } },
      complete: complete("Pepsi"),
    });
    expect(named.reply).toContain("Rolex Submariner Black");

    const variantWatch = watch({
      id: 9,
      name: "Rolex Submariner",
      price: 250000,
      variants: [
        { color: "Black", images: [], availability: "IN_STOCK", sizes: [{ size: "OS", stock: 1 }] },
        { color: "Green", images: [], availability: "IN_STOCK", sizes: [{ size: "OS", stock: 1 }] },
      ],
    });
    const variant = await runAiSellerTurn({
      text: "har ungu",
      catalog: [pepsi, variantWatch],
      context: { ...blankConversationContext(), confirmed: { discussedBrand: "rolex" } },
      complete: complete("Pepsi"),
    });
    expect(variant.reply).toContain("Rolex Submariner");
    expect(variant.reply).toMatch(/Black|хар/i);
    expect(variant.reply).not.toContain("Pepsi");
  });

  it("says black is sold out and offers at most one available alternative", async () => {
    const sold = await runAiSellerTurn({
      text: "har ungu",
      catalog: [pepsi, { ...black, stock: 0 }, green],
      context: { ...blankConversationContext(), confirmed: { discussedBrand: "rolex" } },
      complete: complete("Pepsi бэлэн."),
    });
    expect(sold.reply).toMatch(/бэлэн алга/);
    expect(sold.reply).toContain("Rolex Submariner Black");
    const alternatives = [pepsi, green].filter((item) => sold.reply.includes(item.name));
    expect(alternatives.length).toBeLessThanOrEqual(1);
  });

  it("lets an explicitly named later model override the earlier color", async () => {
    const chosen = await runAiSellerTurn({
      text: "Pepsi авья",
      catalog,
      turns: [{ role: "customer", text: "har ungu" }],
      context: {
        ...blankConversationContext(),
        currentProductId: black.id,
        confirmed: { discussedBrand: "rolex", preferredColor: "black" },
      },
      complete: complete("Rolex GMT-Master II Pepsi 250,000₮."),
    });
    expect(chosen.reply).toContain("Pepsi");
    expect(chosen.context?.currentProductId).toBe(pepsi.id);
  });

  it("answers brand stock from the live catalog", async () => {
    const all = await runAiSellerTurn({
      text: "rolex buh zagwar bas belen bgayu",
      catalog: [pepsi, black, green],
      complete: complete("Rolex-ийн бүх загвар бэлэн байгаа."),
    });
    expect(all.reply).toMatch(/бүх загвар бэлэн/);

    const oneOut = await runAiSellerTurn({
      text: "rolex buh zagwar bas belen bgayu",
      catalog: [pepsi, { ...black, stock: 0 }, green],
      complete: complete("Rolex-ийн бүх загвар бэлэн байгаа."),
    });
    expect(oneOut.reply).not.toMatch(/бүх загвар бэлэн/);
    expect(oneOut.reply).toContain("Rolex GMT-Master II Pepsi");
    expect(oneOut.reply).toContain("Rolex Submariner Green");
    expect(oneOut.reply).not.toContain("Rolex Submariner Black");

    const preorder = await runAiSellerTurn({
      text: "rolex belen uu",
      catalog: [
        { ...pepsi, availability: "PREORDER" },
        { ...black, availability: "PREORDER", stock: 0 },
      ],
      complete: complete("Бүгд бэлэн."),
    });
    expect(preorder.reply).not.toMatch(/бүх загвар бэлэн|бүгд бэлэн/);
    expect(preorder.reply).toMatch(/урьдчилсан|бэлэн алга/i);

    const empty = await runAiSellerTurn({
      text: "rolex buh zagwar bas belen bgayu",
      catalog: [],
      complete: complete("Rolex-ийн бүх загвар бэлэн байгаа."),
    });
    expect(empty.reply).not.toMatch(/бэлэн байгаа|бүх загвар бэлэн/);
    expect(empty.reply).toMatch(/баталж хэлж чадахгүй|жагсаалт/);
  });

  it("recommends one in-stock gift watch at the exact price", async () => {
    const gift = await runAiSellerTurn({
      text: "22 nastai hund belegleh geed",
      catalog,
      turns: [{ role: "customer", text: "rolex" }],
      context: { ...blankConversationContext(), confirmed: { discussedBrand: "rolex" } },
      complete: complete("250,000₮-аас эхлэж. Submariner Black эсвэл Pepsi?"),
    });
    expect(gift.reply).toContain("250,000₮");
    expect(gift.reply).not.toMatch(/аас эхлэж|эсвэл|\?/);
    const named = catalog.filter((item) => gift.reply.includes(item.name));
    expect(named).toHaveLength(1);
  });

  it("does not ask for an address on ordinary price turns or later questions", async () => {
    const first = await runAiSellerTurn({
      text: "Omega une",
      catalog: [omega],
      complete: complete("Omega Seamaster Diver 300M 350,000₮. " + DIRECT_ADDRESS_ASK),
    });
    expect(first.reply).toMatch(/^Сайн байна уу/);
    expect(first.reply.indexOf("350,000₮")).toBeLessThan(first.reply.search(/904L|А бүс/));
    expect(first.reply).not.toMatch(/хаяг|утас|захиал/);
    expect(first.reply).not.toContain(SOFT_ORDER_CTA);

    const next = await runAiSellerTurn({
      text: "бэлэн үү",
      catalog: [omega],
      turns: [{ role: "bot", text: first.reply }],
      context: first.context,
      complete: complete("Бэлэн байна. " + SOFT_ORDER_CTA),
    });
    expect(next.reply).not.toMatch(/хаяг|утас/);
    expect(next.reply).not.toContain(SOFT_ORDER_CTA);
  });

  it("asks only for address and phone when the customer wants to buy", async () => {
    const buy = await runAiSellerTurn({
      text: "авъя",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу. Omega Seamaster Diver 300M 350,000₮." }],
      context: { ...blankConversationContext(), currentProductId: omega.id },
      complete: complete("Omega Seamaster Diver 300M 350,000₮."),
    });
    expect(buy.reply).toContain(DIRECT_ADDRESS_ASK);
    expect(buy.reply).not.toMatch(/нэр|төлбөр|зураг/);
  });

  it("stores brand and color without a selected product, including gift verbs", () => {
    const brand = sellerContext({ text: "rolex buh zagwar", catalog, context: blankConversationContext() });
    expect(brand.product).toBeUndefined();
    expect(brand.current.confirmed.discussedBrand).toBe("rolex");

    const color = sellerContext({
      text: "har ungu",
      catalog,
      context: brand.current,
    });
    expect(color.current.confirmed.preferredColor).toBe("black");

    const gift = sellerContext({ text: "belegleh geed", catalog, context: color.current });
    expect(gift.current.confirmed.purpose).toBe("gift");
    const cyrillic = sellerContext({ text: "бэлэглэе", catalog });
    expect(cyrillic.current.confirmed.purpose).toBe("gift");
  });
});

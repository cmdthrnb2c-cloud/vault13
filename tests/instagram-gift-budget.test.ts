import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { GIFT_BUDGET_ASK, isGiftMessage } from "@/lib/instagram/seller-recommend";
import { runAiSellerTurn } from "@/lib/instagram/seller-turn";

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

const omega = watch({ id: 5, name: "Omega Seamaster Diver 300M", price: 350000 });
const casio = watch({ id: 8, name: "Casio MTP", price: 149000 });
const catalog = [omega, casio];
const complete = (reply: string) => async () => JSON.stringify({ reply, handoff: null, order: null });
const screenshotAsk = "eregtei 25 nastai hund belgend ughud ymr tsag tohiromjtoi we";
const omegaPitch = "Сайн байна уу 😊 Omega Seamaster Diver 300M — 350,000₮. 904L ган, сапфир шил, автомат, хотын А бүсэд үнэгүй хүргэлт. Бодит зураг, видеог нь явуулах уу?";
const modelRepitch = "Omega Seamaster Diver 300M — 350,000₮. 904L ган, сапфир шил, автомат, хар өнгөтэй, 25 настай эрэгтэй хүнд бэлэгт тохиромжтой.";

describe("gift questions ask budget before recommending", () => {
  it.each([
    "belgend",
    "belegt",
    "belegend",
    "belegleh",
    "бэлгэнд",
    "бэлэгт",
    "бэлэг",
    "бэлэглэе",
  ])("treats %s as a gift request", (spelling) => {
    expect(isGiftMessage(`eregtei 25 nastai hund ${spelling} uguh tsag`)).toBe(true);
  });

  it("asks the budget for the live Latin gift question after Omega was already pitched", async () => {
    const first = await runAiSellerTurn({
      text: "Omega une",
      catalog,
      complete: complete("Omega Seamaster Diver 300M 350,000₮."),
    });
    expect(first.context?.currentProductId).toBe(omega.id);

    const gift = await runAiSellerTurn({
      text: screenshotAsk,
      catalog,
      turns: [
        { role: "customer", text: "Omega une" },
        { role: "bot", text: first.reply },
      ],
      context: first.context,
      complete: complete(modelRepitch),
    });
    expect(gift.reply).toBe(GIFT_BUDGET_ASK);
    expect(gift.reply).not.toMatch(/Omega|350,000₮|хар өнгөтэй|25 настай/);
    expect(gift.context?.confirmed.giftBudgetAsked).toBe(1);
    expect(gift.context?.confirmed.purpose).toBe("gift");
  });

  it.each([
    screenshotAsk,
    "эрэгтэй 25 настай хүнд бэлгэнд өгөхөд ямар цаг тохиромжтой вэ",
    "eregtei 25 nastai hund belegt uguh ymr tsag tohiromjtoi we",
    "25 настай эрэгтэй хүнд бэлэгт тохирох цаг юу вэ",
  ])("asks the budget for %s when a prior product is already in context", async (text) => {
    const gift = await runAiSellerTurn({
      text,
      catalog,
      turns: [{ role: "bot", text: omegaPitch }],
      context: { currentProductId: omega.id, confirmed: { discussedBrand: "omega" }, assumptions: {} },
      complete: complete(modelRepitch),
    });
    expect(gift.reply).toContain(GIFT_BUDGET_ASK);
    expect(gift.reply).not.toMatch(/350,000₮|хар өнгөтэй/);
    expect(gift.context?.confirmed.giftBudgetAsked).toBe(1);
  });

  it("suggests one in-budget watch after the customer states 200 myngand", async () => {
    const asked = await runAiSellerTurn({
      text: screenshotAsk,
      catalog,
      turns: [{ role: "bot", text: omegaPitch }],
      context: { currentProductId: omega.id, confirmed: { discussedBrand: "omega" }, assumptions: {} },
      complete: complete(modelRepitch),
    });
    expect(asked.reply).toContain(GIFT_BUDGET_ASK);

    const budget = await runAiSellerTurn({
      text: "200 myngand",
      catalog,
      turns: [
        { role: "bot", text: omegaPitch },
        { role: "customer", text: screenshotAsk },
        { role: "bot", text: asked.reply },
      ],
      context: asked.context,
      complete: complete(modelRepitch),
    });
    expect(budget.reply).toContain("Casio MTP");
    expect(budget.reply).toContain("149,000₮");
    expect(budget.reply).not.toContain("350,000₮");
    expect(budget.reply).not.toContain(GIFT_BUDGET_ASK);
    expect(budget.reply).not.toMatch(/904L|сапфир|автомат|хар өнгөтэй/);
    expect(catalog.filter((item) => budget.reply.includes(item.name))).toHaveLength(1);
  });

  it("does not repeat the budget question on the same gift request", async () => {
    const asked = await runAiSellerTurn({
      text: screenshotAsk,
      catalog,
      turns: [{ role: "bot", text: omegaPitch }],
      context: { currentProductId: omega.id, confirmed: {}, assumptions: {} },
      complete: complete(modelRepitch),
    });
    expect(asked.reply).toContain(GIFT_BUDGET_ASK);

    const again = await runAiSellerTurn({
      text: "tegeed ali ni tohiromjtoi ve",
      catalog,
      turns: [
        { role: "bot", text: omegaPitch },
        { role: "customer", text: screenshotAsk },
        { role: "bot", text: asked.reply },
      ],
      context: asked.context,
      complete: complete(modelRepitch),
    });
    expect(again.reply).not.toContain(GIFT_BUDGET_ASK);
    expect(again.reply).toMatch(/₮/);
    expect(catalog.filter((item) => again.reply.includes(item.name))).toHaveLength(1);
  });
});

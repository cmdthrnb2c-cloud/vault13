import { describe, expect, it, vi } from "vitest";
import { toBotCatalog } from "@/lib/instagram/catalog";
import { identifiedPhotoNote, runAiSellerTurn } from "@/lib/instagram/seller-turn";
import { watchOverview } from "@/lib/instagram/watch-overview";

const pepsi = { id: 1, name: "Rolex GMT-Master II Pepsi", category: "WATCHES", price: 250000, stock: 1 };
const casio = { id: 2, name: "Casio MTP", category: "ACCESSORIES, WATCHES", price: 149000, stock: 3 };
const catalog = toBotCatalog([pepsi, casio]);
const context = {
  currentProductId: 1, selectedColor: "blue", selectedQuantity: 2, budget: 300000,
  confirmed: { discussedBrand: "rolex", preferredColor: "blue", purpose: "gift", mediaOfferPending: 1, mediaOfferProductId: 1 },
  assumptions: {},
};
const text = "Tanaid ymr2 tsag bn";

describe("Instagram watch assortment", () => {
  it("answers the latest question without relying on model output or a previous ad", async () => {
    const complete = vi.fn(async () => JSON.stringify({ reply: pepsi.name, order: null, handoff: null }));
    const first = await runAiSellerTurn({
      text, context, catalog, complete, photoNote: identifiedPhotoNote(pepsi.name), newMedia: true,
      turns: [{ role: "customer", text: "Pepsi" }, { role: "bot", text: pepsi.name + " — 250,000₮." }],
    });
    expect(first.reply).toContain("Casio MTP — 149,000₮");
    expect(first.reply).toContain(pepsi.name + " — 250,000₮");
    expect(first.context?.confirmed).toEqual({ purpose: "gift", overviewIds: "2,1" });
    expect(first.context?.budget).toBe(300000);
    expect(first.context?.currentProductId).toBeUndefined();
    expect(first.context?.selectedQuantity).toBeUndefined();
    expect(first.order).toBeNull();
    expect(first.media).toBeUndefined();
    const next = await runAiSellerTurn({
      text: "авъя", context: first.context, catalog, complete, turns: [{ role: "bot", text: first.reply }],
    });
    expect(next.reply).toMatch(/Аль загвар/);
    expect(next.order).toBeNull();
    expect(complete).not.toHaveBeenCalled();
  });

  it.each(["Танайд ямар ямар цаг байна?", "ymar2 tsag bgaa", "Belen ymr tsag bn",
    "Ямар цагнууд байгаа вэ?", "tanaih yamar2 zagwaruud bna", "Сайн уу, танайд ямар2 цаг байна?"])(
    "greets and shows the live catalog for %s", async message => {
      const result = await runAiSellerTurn({ text: message, catalog, complete: null });
      expect(result.reply).toMatch(/^Сайн байна уу/);
      expect(result.reply).toContain(casio.name);
      expect(result.reply).toContain(pepsi.name);
      expect(result.handoff).toBeNull();
    });

  it("only quotes an in-stock variant, excluding unrelated or unavailable items", () => {
    const variant = (color: string, price: number, stock: number) => ({ color, price, sizes: [{ size: "OS", stock }] });
    const items = toBotCatalog([
      { ...casio, stock: 0, variants: [variant("Хар", 123000, 0), variant("Цагаан", 151000, 3),
        { ...variant("Ногоон", 100000, 5), availability: "PREORDER" }] },
      { ...pepsi, stock: 0 },
      { ...pepsi, id: 3, listing_status: "sold_out" },
      { ...pepsi, id: 4, availability: "PREORDER" },
      { ...pepsi, id: 5, hidden: true },
      { ...pepsi, id: 6, category: "CLOTHING" },
      { ...pepsi, id: 7, variants: [variant("Хар", 250000, 0)] },
    ]);
    const reply = watchOverview({ text, catalog: items })?.reply;
    expect(reply).toContain("Casio MTP · Цагаан — 151,000₮");
    expect(reply).not.toMatch(/Rolex|149,000|123,000|100,000|Ногоон|Хар/);
  });

  it("makes room for different brands, then rechecks stock without repeating earlier options", () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ ...pepsi, id: i + 10, name: "Rolex Model " + i }));
    const first = watchOverview({ text, catalog: toBotCatalog([...items, { ...casio, price: 300000 }, pepsi, pepsi]) })!;
    expect(first.reply.match(/₮/g)).toHaveLength(6);
    expect(first.reply).toContain(casio.name);
    expect(first.reply).toContain("«Өөр»");
    const changed = toBotCatalog([...items, casio, { ...pepsi, price: 248000 }]);
    changed[6].stock = 0;
    const next = watchOverview({ text: "uur", catalog: changed, context: first.context })!;
    expect(next.reply).toContain(pepsi.name + " — 248,000₮");
    expect(next.reply).not.toMatch(/Casio|Rolex Model [0-46]/);
    expect(next.reply.match(/₮/g)).toHaveLength(5);
    const last = watchOverview({ text: "өөр ямар цаг байна?", catalog: changed, context: next.context })!;
    expect(last.reply).toContain("өөр бэлэн загвар");
  });

  it("shows other choices on request and does not guess if inventory is missing", () => {
    const other = watchOverview({ text: "uur ymr tsag bn", catalog, context })!;
    expect(other.reply).toContain(casio.name);
    expect(other.reply).not.toContain(pepsi.name);
    const missing = watchOverview({ text, catalog: [], context })!;
    expect(missing.reply).not.toMatch(/₮|Rolex/);
    expect(missing.handoff?.reason).toBe("unanswered");
    const sold = watchOverview({ text, catalog: toBotCatalog([{ ...casio, stock: 0 }]) })!;
    expect(sold.reply).toContain("олдсонгүй");
    expect(sold.handoff).toBeNull();
  });

  it("leaves specific shopping, identification and delivery questions on their own paths", () => {
    for (const message of ["Энэ ямар цаг вэ?", "Танайд ямар Rolex байна?", "ямар цагт хүргэх вэ?",
      "200k дотор ямар цаг байна", "Хар өнгийн ямар цаг байна?", "цаг авъя", "ямар загвар байгаа вэ?"]) {
      expect(watchOverview({ text: message, catalog, context })).toBeNull();
    }
  });

  it("does not take a repeated yes as a request to start checkout", async () => {
    const complete = vi.fn();
    const result = await runAiSellerTurn({
      text: "tiin2", catalog, context: { ...context, confirmed: {} }, complete,
      turns: [{ role: "bot", text: pepsi.name + " — 250,000₮." }],
    });
    expect(result.reply).toBe("За 😊");
    expect(result.context?.currentProductId).toBe(1);
    expect(result.order).toBeNull();
    expect(complete).not.toHaveBeenCalled();
  });
});

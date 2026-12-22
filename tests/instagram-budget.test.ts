import { describe, expect, it, vi } from "vitest";
import { identifiedPhotoNote, runAiSellerTurn } from "@/lib/instagram/seller-turn";
import { watchBudget } from "@/lib/instagram/watch-budget";
import { toBotCatalog } from "@/lib/instagram/catalog";

const tomi = identifiedPhotoNote("TOMI");
const text = "90-100k tohiroh tsag bnu";
const watch = { id: 1, name: "Test Silver", price: 95000, stock: 1, category: "WATCHES", availability: "IN_STOCK" };

describe("customer question before the ad", () => {
  it.each([text, "90к–100к тохирох цаг байна уу?", "90,000 - 100,000₮ цаг байна уу", "90 мянгаас 100 мянга хүртэлх цаг"])("reads %s", (input) => {
    expect(watchBudget(input)).toEqual({ min: 90000, max: 100000 });
  });
  it("does not pitch the ad or request contact details for an unmet budget", async () => {
    const complete = vi.fn(async () => JSON.stringify({ reply: "TOMI 128,000₮" }));
    const result = await runAiSellerTurn({ text, photoNote: tomi, sharedPost: true, catalog: [],
      turns: [{ role: "bot", text: "TOMI 128,000₮" }], complete });
    expect(result.reply).toContain("90,000₮–100,000₮");
    expect(result.reply).toContain("санал болгох уу?");
    expect(result.reply).not.toMatch(/TOMI|128,000|109,000|хаяг|утас/);
    expect(complete).not.toHaveBeenCalled();
    expect(result.handoff).toBeNull();
  });
  it("filters by category, availability and both ends of the budget", async () => {
    const catalog = toBotCatalog([watch, ...[{ stock: 0 }, { price: 85000 }, { price: 101000 }, { category: "CULTURE" }, { availability: "PREORDER" }]
      .map((change, i) => ({ ...watch, ...change, id: i + 2, name: "Excluded " + i }))]);
    const result = await runAiSellerTurn({ text, catalog, photoNote: tomi, complete: null });
    expect(result.reply).toContain("Test Silver (95,000₮)");
    expect(result.reply).not.toMatch(/Excluded|TOMI/);
  });
  it("keeps the response about warranty even when the ad is identified", async () => {
    const result = await runAiSellerTurn({ text: "Баталгаа хэдэн жил вэ?", catalog: [], photoNote: tomi,
      complete: async ({user}) => {
        expect(user).not.toContain("Answer immediately");
        return JSON.stringify({reply: "Механизм болон зайны баталгаа нэг жил.", handoff: null, order: null});
      } });
    expect(result.reply).toContain("нэг жил");
    expect(result.reply).not.toContain("128,000");
  });
  it("recognizes a ceiling but does not treat measurements as prices", () => {
    expect(watchBudget("100к дотор багтах цаг")).toEqual({min: 0, max: 100000});
    expect(watchBudget("38-42мм цаг")).toBeNull();
  });
});

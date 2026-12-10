import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { formatMnt } from "@/lib/instagram/money";
import {
  handoffNotifyStatus,
  ownerHandoffText,
  outOfStockReply,
  unknownProductReply,
} from "@/lib/instagram/handoff";
import { planTurn } from "@/lib/instagram/plan";
import { STORE_FACTS } from "@/lib/instagram/store-facts";

const dbRolex: BotProduct = {
  id: 4,
  name: "Rolex GMT",
  category: "WATCHES",
  price: 200000,
  image: "https://cdn.example.com/gmt.jpg",
  images: ["https://cdn.example.com/gmt.jpg"],
  description: "",
  stock: 3,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [],
};

const dbTissot: BotProduct = {
  ...dbRolex,
  name: "Tissot",
  stock: 0,
};

describe("owner stock and price facts", () => {
  it("keeps product aliases separate from Supabase price and stock", () => {
    expect(STORE_FACTS.find((item) => item.id === "tissot")?.aliases).toContain("tissot");
    expect(STORE_FACTS.find((item) => item.id === "tomi")?.note).toContain("10м");
    expect(STORE_FACTS[0]).not.toHaveProperty("price");
    expect(STORE_FACTS[0]).not.toHaveProperty("inStock");
  });

  it("uses the approved fallback when Supabase has no row for that watch", () => {
    const missing = planTurn({ text: "How much is the Tissot?", draft: {}, catalog: [] });
    expect(missing.reply).toContain("Tissot PRX Powermatic 80");
    expect(missing.reply).toContain(formatMnt(300000));
    expect(missing.reply).toContain("бэлэн");
    expect(missing.reply).not.toContain("каталогоос олдсонгүй");
    expect(missing.handoff).toBeNull();
  });

  it("uses current database price and stock when the product is present", () => {
    const fromDatabase = planTurn({ text: "How much is the Rolex?", draft: {}, catalog: [dbRolex] });
    expect(fromDatabase.reply).toContain(formatMnt(200000));
    expect(fromDatabase.reply).not.toContain(formatMnt(250000));
    expect(fromDatabase.reply).toContain("3");
    expect(fromDatabase.handoff).toBeNull();
  });

  it("answers availability without promising a preorder or handing off", () => {
    const asked = planTurn({ text: "Do you have a Ferrari watch?", draft: {}, catalog: [dbRolex] });
    expect(asked.reply).toContain("каталогоос олдсонгүй");
    expect(asked.reply).not.toMatch(/\d|₮|захиалгаар ирнэ|эзэн/i);
    expect(asked.handoff).toBeNull();

    const purchase = planTurn({ text: "I want to buy a Ferrari watch", draft: {}, catalog: [dbRolex] });
    expect(purchase.reply).toContain("ажилтантай холболоо");
    expect(purchase.reply).not.toMatch(/эзэн/i);
    expect(purchase.handoff?.reason).toBe("unknown_product");
  });

  it("hands off a known out-of-stock product without claiming preorder availability", () => {
    const asked = planTurn({ text: "Do you have Tissot?", draft: {}, catalog: [dbTissot] });
    expect(asked.reply).toContain("одоогоор үлдэгдэлгүй");
    expect(asked.reply).not.toContain("захиалгаар ирнэ");
    expect(asked.handoff?.reason).toBe("out_of_stock");
  });
});

describe("owner handoff notification", () => {
  it("writes a Mongolian notice and treats a closed window as pending", () => {
    const notice = ownerHandoffText({
      customerLabel: "Болд (1789)",
      question: "Tissot байгаа юу?",
      reason: "out_of_stock",
      adminUrl: "https://vault13.example/admin/instagram?conversation=9",
    });
    expect(notice).toContain("Болд (1789)");
    expect(notice).toContain("Tissot байгаа юу?");
    expect(notice).toContain("дууссан");
    expect(notice).toContain("https://vault13.example/admin/instagram?conversation=9");
    expect(notice).not.toMatch(/\d{5,}/);

    const failed = handoffNotifyStatus({ ok: false, error: "Instagram 10: outside the allowed window" });
    expect(failed).toMatchObject({ notifyStatus: "failed", pending: true });
    const missing = handoffNotifyStatus({ ok: false, error: "OWNER_INSTAGRAM_USER_ID тохируулаагүй." });
    expect(missing.notifyStatus).toBe("skipped");
    expect(missing.pending).toBe(true);
    expect(handoffNotifyStatus({ ok: true }).notifyStatus).toBe("sent");
    expect(outOfStockReply("Tissot", 300000, "Tissot").handoff.reason).toBe("out_of_stock");
    expect(unknownProductReply("Ferrari").reply).not.toMatch(/\d/);
  });
});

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

const phrase = "одоогоор бэлэн байхгүй, захиалгаар ирнэ";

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

describe("owner stock and price facts", () => {
  it("keeps the confirmed watch list easy to read", () => {
    expect(STORE_FACTS.find((item) => item.id === "tissot")).toMatchObject({ price: 300000, inStock: false });
    expect(STORE_FACTS.filter((item) => item.id !== "tissot").every((item) => item.inStock)).toBe(true);
  });

  it("uses a fact when the watch is not in Supabase, and the database when it is", () => {
    const tissot = planTurn({ text: "How much is the Tissot?", draft: {}, catalog: [] });
    expect(tissot.reply).toContain(phrase);
    expect(tissot.reply).toContain(formatMnt(300000));
    expect(tissot.reply).not.toMatch(/хоног|өдөр/);
    expect(tissot.handoff?.reason).toBe("out_of_stock");

    const rolex = planTurn({ text: "Price of the Rolex?", draft: {}, catalog: [] });
    expect(rolex.reply).toContain(formatMnt(250000));
    expect(rolex.reply).toContain("бэлэн");
    expect(rolex.handoff).toBeNull();

    const omega = planTurn({ text: "Omega Seamaster?", draft: {}, catalog: [] });
    expect(omega.reply).toContain(formatMnt(350000));
    const tomi = planTurn({ text: "TOMI үнэ", draft: {}, catalog: [] });
    expect(tomi.reply).toContain(formatMnt(128000));
    expect(tomi.reply).toContain("10м");
    const casio = planTurn({ text: "Casio price", draft: {}, catalog: [] });
    expect(casio.reply).toContain(formatMnt(109000));
    expect(casio.reply).toContain(formatMnt(149000));

    const fromDatabase = planTurn({ text: "How much is the Rolex?", draft: {}, catalog: [dbRolex] });
    expect(fromDatabase.reply).toContain(formatMnt(200000));
    expect(fromDatabase.reply).toContain("3");
    expect(fromDatabase.reply).not.toContain(formatMnt(250000));
    expect(fromDatabase.handoff).toBeNull();
  });

  it("hands off a product the store does not carry and does not invent a price", () => {
    const asked = planTurn({ text: "Do you have a Ferrari watch?", draft: {}, catalog: [dbRolex] });
    expect(asked.reply).toContain("бэлэн байхгүй, захиалгаар ирнэ");
    expect(asked.reply).not.toMatch(/\d/);
    expect(asked.reply).not.toContain("₮");
    expect(asked.handoff).toEqual({ reason: "unknown_product", summary: expect.any(String) });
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

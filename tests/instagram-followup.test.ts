import { describe, expect, it } from "vitest";
import { extractionInput } from "@/lib/instagram/ai";
import type { BotProduct } from "@/lib/instagram/catalog";
import { FAQ } from "@/lib/instagram/faq";
import { normalizeCustomerText } from "@/lib/instagram/latin";
import { formatMnt } from "@/lib/instagram/money";
import { groundedReply, planTurn } from "@/lib/instagram/plan";
import { runCustomerTurn } from "@/lib/instagram/turn";

const omega: BotProduct = {
  id: 10,
  name: "OMEGA SEAMASTER",
  category: "WATCHES",
  price: 350000,
  image: "https://cdn.example.com/omega.jpg",
  images: ["https://cdn.example.com/omega.jpg"],
  description: "300м усны хамгаалалттай дайвер цаг.",
  stock: 5,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [],
};

describe("the live Omega follow-up", () => {
  it("keeps Omega in context and does not call a quality question a missing product", () => {
    expect(normalizeCustomerText("her chanartai we")).toBe("хэр чанартай вэ");

    const first = planTurn({ text: "omega", draft: {}, catalog: [omega] });
    expect(first.reply).toContain("OMEGA SEAMASTER");
    expect(first.reply).toContain(formatMnt(350000));
    expect(first.reply).toContain("бэлэн");
    expect(first.images).toEqual(["https://cdn.example.com/omega.jpg"]);
    expect(first.draft.productId).toBe(omega.id);
    expect(first.handoff).toBeNull();

    const quality = planTurn({ text: "her chanartai we", draft: first.draft, catalog: [omega] });
    expect(quality.reply).toBe("Энийг эзэн тодорхой хэлж өгнө, удахгүй холбогдоно.");
    expect(quality.reply).not.toContain("захиалгаар ирнэ");
    expect(quality.reply).not.toContain("350");
    expect(quality.handoff?.reason).toBe("unanswered");
    expect(quality.draft.productId).toBe(omega.id);

    const repeat = planTurn({
      text: "чанар ямар вэ",
      draft: first.draft,
      catalog: [omega],
      lastReply: quality.reply,
    });
    expect(repeat.skipSend).toBe(true);
    expect(repeat.reply).toBe("");
    expect(repeat.handoff).toBeNull();
  });

  it("treats Latin follow-ups as the same watch", () => {
    const first = planTurn({ text: "omega", draft: {}, catalog: [omega] });

    const color = planTurn({ text: "ungu", draft: first.draft, catalog: [omega] });
    expect(color.reply).toContain("OMEGA SEAMASTER");
    expect(color.reply).not.toContain("захиалгаар ирнэ");
    expect(color.handoff).toBeNull();

    const photo = planTurn({ text: "zurag baina uu", draft: first.draft, catalog: [omega] });
    expect(photo.images).toEqual(["https://cdn.example.com/omega.jpg"]);
    expect(photo.reply).toContain("OMEGA SEAMASTER");

    const buy = planTurn({ text: "avya", draft: first.draft, catalog: [omega] });
    expect(buy.reply).toContain("Хэдэн ширхэг");
    expect(buy.reply).not.toContain("захиалгаар ирнэ");
    expect(buy.draft.productId).toBe(omega.id);

    const delivery = planTurn({ text: "hurgelt", draft: first.draft, catalog: [omega] });
    expect(delivery.reply).toContain("Хот дотор хүргэлт үнэгүй");
    expect(delivery.reply).toContain("15,000₮");
    expect(delivery.reply).toContain("30 минут");
    expect(delivery.reply).toContain("2 цаг");
    expect(delivery.handoff).toBeNull();
  });
});

describe("questions without an approved answer", () => {
  it("hands quality, warranty, and payment to the owner and keeps the delivery answer", () => {
    expect(FAQ.find((entry) => entry.id === "quality")?.answer).toBeNull();
    expect(FAQ.find((entry) => entry.id === "warranty")?.answer).toBeNull();
    expect(FAQ.find((entry) => entry.id === "payment")?.answer).toBeNull();
    expect(FAQ.find((entry) => entry.id === "delivery")?.answer).toContain("үнэгүй");

    for (const text of ["чанар ямар вэ", "баталгаа байна уу", "төлбөр яаж вэ"]) {
      const asked = planTurn({ text, draft: {}, catalog: [omega] });
      expect(asked.reply).toBe("Энийг эзэн тодорхой хэлж өгнө, удахгүй холбогдоно.");
      expect(asked.reply).not.toContain("захиалгаар ирнэ");
      expect(asked.handoff?.reason).toBe("unanswered");
    }
  });

  it("still hands off a brand the shop does not carry", () => {
    const asked = planTurn({ text: "patek bgaa yu", draft: {}, catalog: [omega] });
    expect(asked.reply).toContain("захиалгаар ирнэ");
    expect(asked.handoff?.reason).toBe("unknown_product");
  });
});

describe("optional model polish stays grounded", () => {
  it("drops a rephrase that invents a price and keeps a rephrase that does not", async () => {
    const source = planTurn({ text: "omega", draft: {}, catalog: [omega] }).reply;
    expect(groundedReply(source, "Энэ цаг 999999 төгрөг, маш сайн чанартай.")).toBe(source);
    expect(groundedReply(source, `${source} За.`)).toContain("За.");

    const invented = await runCustomerTurn({
      text: "omega",
      draft: {},
      catalog: [omega],
      placeOrder: async () => ({ ok: true, id: 1, total: 350000, duplicate: false }),
      polish: async () => "Үнэ 999999₮, оригинал.",
    });
    expect(invented.reply).toContain(formatMnt(350000));
    expect(invented.reply).not.toContain("999999");
    expect(invented.reply).not.toContain("оригинал");

    const kept = await runCustomerTurn({
      text: "omega",
      draft: {},
      catalog: [omega],
      placeOrder: async () => ({ ok: true, id: 1, total: 350000, duplicate: false }),
      polish: async (reply) => `${reply} За.`,
    });
    expect(kept.reply.endsWith("За.")).toBe(true);
    expect(kept.reply).toContain(formatMnt(350000));
  });

  it("sends the recent turns into the classifier", () => {
    const payload = extractionInput("her chanartai we", { productId: 10 }, [
      { role: "customer", text: "omega" },
      { role: "bot", text: "«OMEGA SEAMASTER»-ийн үнэ 350,000₮." },
    ]);
    expect(payload.recentTurns.map((turn) => turn.text)).toEqual([
      "omega",
      "«OMEGA SEAMASTER»-ийн үнэ 350,000₮.",
    ]);
    expect(payload.message).toBe("her chanartai we");
  });
});

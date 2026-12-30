import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { ASK_WHICH_PRODUCT } from "@/lib/instagram/handoff-policy";
import { planTurn } from "@/lib/instagram/plan";
import { runAiSellerTurn, STAFF_LINE } from "@/lib/instagram/seller-turn";

const omega: BotProduct = {
  id: 1,
  name: "Omega Seamaster Diver 300M",
  category: "WATCHES",
  price: 350000,
  image: "",
  images: [],
  description: "",
  stock: 2,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [],
};

describe("vague chats do not hand off", () => {
  it("asks which product for Meta ad buttons", async () => {
    for (const text of [
      "Can I learn more about your business?",
      "Can you check the price of a product?",
    ]) {
      const turned = await runAiSellerTurn({
        text,
        catalog: [omega],
        complete: async () => JSON.stringify({
          reply: STAFF_LINE,
          handoff: { reason: "unanswered" },
        }),
      });
      expect(turned.reply).toBe(ASK_WHICH_PRODUCT);
      expect(turned.reply).not.toContain("ажилтантай холболоо");
      expect(turned.handoff).toBeNull();

      const offline = await runAiSellerTurn({ text, catalog: [], complete: null });
      expect(offline.reply).toBe(ASK_WHICH_PRODUCT);
      expect(offline.handoff).toBeNull();

      const planned = planTurn({ text, draft: {}, catalog: [omega] });
      expect(planned.reply).toBe(ASK_WHICH_PRODUCT);
      expect(planned.handoff).toBeNull();
    }
  });

  it("asks which product for a vague or unclear message", async () => {
    const vague = await runAiSellerTurn({
      text: "???",
      catalog: [],
      complete: async () => JSON.stringify({
        reply: STAFF_LINE,
        handoff: { reason: "unanswered" },
      }),
    });
    expect(vague.reply).toBe(ASK_WHICH_PRODUCT);
    expect(vague.handoff).toBeNull();

    const hello = await runAiSellerTurn({ text: "hello", catalog: [], complete: null });
    expect(hello.reply).toBe(ASK_WHICH_PRODUCT);
    expect(hello.handoff).toBeNull();

    const understood = await runAiSellerTurn({
      text: "hi",
      catalog: [],
      complete: async () => JSON.stringify({
        reply: "Сайн байна уу. Аль загвар сонирхож байна?",
        handoff: null,
      }),
    });
    expect(understood.reply).toContain("Сайн байна уу");
    expect(understood.handoff).toBeNull();
  });
});

describe("agreed staff handoffs stay in place", () => {
  it("hands off an explicit request to speak with staff", async () => {
    const asked = await runAiSellerTurn({
      text: "ажилтантай ярья",
      catalog: [],
      complete: async () => JSON.stringify({ reply: "Ямар цаг вэ?", handoff: null }),
    });
    expect(asked.reply).toBe(STAFF_LINE);
    expect(asked.handoff?.reason).toBe("human");
    expect(asked.reply).not.toMatch(/эзэн/i);

    const planned = planTurn({ text: "хүнтэй холбогдъё", draft: {}, catalog: [] });
    expect(planned.reply).toBe(STAFF_LINE);
    expect(planned.handoff?.reason).toBe("human");
  });

  it("hands off an unconfirmed Rolex movement and keeps confirmed movements", async () => {
    const rolex = await runAiSellerTurn({
      text: "Rolex ямар механизмтай вэ?",
      catalog: [],
      complete: async () => JSON.stringify({ reply: "Rolex автомат механизмтай.", handoff: null }),
    });
    expect(rolex.reply).toBe(STAFF_LINE);
    expect(rolex.handoff?.reason).toBe("unanswered");
    expect(rolex.reply).not.toMatch(/автомат|кварц|эзэн/i);

    const planned = planTurn({ text: "Rolex ямар механизмтай вэ?", draft: {}, catalog: [omega] });
    expect(planned.reply).toBe(STAFF_LINE);
    expect(planned.handoff?.reason).toBe("unanswered");

    const confirmed = await runAiSellerTurn({
      text: "Omega ямар механизмтай вэ?",
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M автомат механизмтай.",
        handoff: null,
      }),
    });
    expect(confirmed.handoff).toBeNull();
    expect(confirmed.reply).toMatch(/автомат/);
    expect(confirmed.reply).not.toContain("ажилтантай холболоо");

    const casio = await runAiSellerTurn({
      text: "Casio ямар механизмтай вэ?",
      catalog: [],
      complete: async () => JSON.stringify({ reply: "Casio кварц механизмтай.", handoff: null }),
    });
    expect(casio.handoff).toBeNull();
    expect(casio.reply).toMatch(/кварц/);
  });

  it("hands off authenticity, a damaged item, and a purchase the catalog does not cover", async () => {
    const original = await runAiSellerTurn({
      text: "энэ оригинал уу",
      catalog: [omega],
      complete: async () => JSON.stringify({ reply: "Тийм, оригинал.", handoff: null }),
    });
    expect(original.reply).toBe(STAFF_LINE);
    expect(original.handoff?.reason).toBe("unanswered");

    const damaged = await runAiSellerTurn({
      text: "цаг эвдэрсэн",
      catalog: [omega],
      complete: async () => JSON.stringify({ reply: "Уучлаарай, ойлголоо.", handoff: null }),
    });
    expect(damaged.reply).toContain("Гэмтсэн хэсгийн зургийг");
    expect(damaged.handoff).not.toBeNull();

    const custom = await runAiSellerTurn({
      text: "Ferrari авъя",
      catalog: [omega],
      complete: async () => JSON.stringify({ reply: "За, авчирна.", handoff: null }),
    });
    expect(custom.reply).toBe(STAFF_LINE);
    expect(custom.handoff?.reason).toBe("unknown_product");
    expect(custom.reply).not.toMatch(/эзэн|\d|₮/);
  });
});

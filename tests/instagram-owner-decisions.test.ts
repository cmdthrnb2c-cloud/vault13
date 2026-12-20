import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { SOFT_ORDER_CTA } from "@/lib/instagram/faq";

import { STAFF_HANDOFF } from "@/lib/instagram/handoff";
import {
  detectCustomerLanguage,
  replyLanguageForChat,
} from "@/lib/instagram/reply-language";
import {
  confirmedWatchBlurb,
  directWatchIntro,
  hasConfirmedWatchMaterial,
  loadVaultKnowledge,
  runAiSellerTurn,
  sellerSystemPrompt,
} from "@/lib/instagram/seller-turn";

const omega: BotProduct = {
  id: 1,
  name: "Omega Seamaster Diver 300M",
  category: "WATCHES",
  price: 350000,
  image: "https://cdn.example.com/omega.jpg",
  images: ["https://cdn.example.com/omega.jpg"],
  description: "",
  stock: 2,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [],
};

const seiko: BotProduct = {
  id: 9,
  name: "Seiko 5 Sports",
  category: "WATCHES",
  price: 180000,
  image: "",
  images: [],
  description: "",
  stock: 1,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [],
};

describe("owner decisions for the Instagram reply bot", () => {
  it("keeps Mongolian after one foreign message and switches after two messages in the same foreign language", async () => {
    expect(detectCustomerLanguage("How much is the Omega?")).toBe("en");
    expect(detectCustomerLanguage("ene bnu")).toBe("mn");
    expect(detectCustomerLanguage("une")).toBe("mn");
    expect(replyLanguageForChat("How much is the Omega?", [])).toBe("mn");
    expect(replyLanguageForChat("Do you have it in stock?", [
      { role: "customer", text: "How much is the Omega?" },
      { role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." },
    ])).toBe("en");
    expect(replyLanguageForChat("une hed ve", [
      { role: "customer", text: "ene bnu" },
    ])).toBe("mn");

    const first = await runAiSellerTurn({
      text: "How much is the Omega?",
      catalog: [omega],
      complete: async (request) => {
        expect(request.user).toContain("\"replyLanguage\":\"mn\"");
        return JSON.stringify({
          reply: "Omega Seamaster Diver 300M 350,000₮, бэлэн байна.",
          handoff: null,
        });
      },
    });
    expect(first.reply).toMatch(/[А-Яа-яӨөҮү]/);
    expect(first.reply).toContain("350,000₮");
    expect(first.reply).not.toMatch(/How much|in stock/i);

    const firstEnglishModel = await runAiSellerTurn({
      text: "How much is the Omega?",
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "The Omega is available now.",
        handoff: null,
      }),
    });
    expect(firstEnglishModel.reply).not.toMatch(/available now|The Omega is/i);
    expect(firstEnglishModel.reply).toMatch(/Omega|350,000₮|[А-Яа-яӨөҮү]/);

    const switched = await runAiSellerTurn({
      text: "Do you have it in stock?",
      turns: [
        { role: "customer", text: "How much is the Omega?" },
        { role: "bot", text: first.reply },
      ],
      catalog: [omega],
      complete: async (request) => {
        expect(request.user).toContain("\"replyLanguage\":\"en\"");
        return JSON.stringify({
          reply: "Yes, Omega Seamaster Diver 300M is in stock.",
          handoff: null,
        });
      },
    });
    expect(switched.reply).toMatch(/in stock/i);
    expect(switched.reply).toContain(SOFT_ORDER_CTA);

    const latin = await runAiSellerTurn({
      text: "une",
      catalog: [omega],
      complete: async (request) => {
        expect(request.user).toContain("\"replyLanguage\":\"mn\"");
        return JSON.stringify({
          reply: "Omega Seamaster Diver 300M 350,000₮, бэлэн байна.",
          handoff: null,
        });
      },
    });
    expect(latin.reply).toMatch(/[А-Яа-яӨөҮү]/);
  });

  it("greets once at the start of a chat", async () => {
    const first = await runAiSellerTurn({
      text: "hello",
      catalog: [],
      complete: null,
    });
    expect(first.reply).toMatch(/Сайн байна уу/);

    const second = await runAiSellerTurn({
      text: "hello",
      turns: [
        { role: "customer", text: "hello" },
        { role: "bot", text: first.reply },
      ],
      catalog: [],
      complete: async () => JSON.stringify({
        reply: "Сайн байна уу, та аль загвар сонирхож байна?",
        handoff: null,
      }),
    });
    expect(second.reply).not.toMatch(/Сайн байна уу/);
    expect(second.reply.length).toBeGreaterThan(0);
  });

  it("states 904L and sapphire for confirmed models and not for a new unconfirmed product", async () => {
    expect(hasConfirmedWatchMaterial("Omega Seamaster Diver 300M")).toBe(true);
    expect(hasConfirmedWatchMaterial("Seiko 5 Sports")).toBe(false);
    expect(confirmedWatchBlurb(omega.name)).toContain("904L ган");
    expect(confirmedWatchBlurb(seiko.name)).not.toMatch(/904L|сафир|sapphire/i);
    expect(directWatchIntro(seiko.name, seiko.price)).not.toMatch(/904L|сафир|sapphire/i);

    const confirmed = await runAiSellerTurn({
      text: "материал",
      catalog: [omega],
      context: { currentProductId: omega.id, confirmed: {}, assumptions: {} },
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M 904L ган, сафир шилтэй.",
        handoff: null,
      }),
    });
    expect(confirmed.reply).toMatch(/904L/);
    expect(confirmed.reply).toMatch(/сафир/);

    const unconfirmed = await runAiSellerTurn({
      text: "материал",
      catalog: [seiko],
      context: { currentProductId: seiko.id, confirmed: {}, assumptions: {} },
      complete: async () => JSON.stringify({
        reply: "Seiko 5 Sports 904L ган, сафир шилтэй.",
        handoff: null,
      }),
    });
    expect(unconfirmed.reply).not.toMatch(/904L|сафир|sapphire/i);
    expect(loadVaultKnowledge()).toContain("Do not automatically apply 904L or sapphire to a new or unconfirmed product.");
  });

  it("does not send photos and hands a photo or video request to staff", async () => {
    const photos = await runAiSellerTurn({
      text: "зураг явуулаарай",
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Зураг явууллаа.",
        handoff: null,
      }),
    });
    expect(photos.reply).toBe(STAFF_HANDOFF);
    expect(photos.handoff).not.toBeNull();
    expect(photos.reply).not.toMatch(/явууллаа|зураг илгээлээ/i);

    const video = await runAiSellerTurn({
      text: "send a video please",
      catalog: [omega],
      complete: async () => JSON.stringify({ reply: "Here is the video.", handoff: null }),
    });
    expect(video.reply).toBe(STAFF_HANDOFF);
    expect(sellerSystemPrompt(loadVaultKnowledge())).toContain("The bot never sends photos or videos.");
  });

  it("keeps the address and phone ask, clarifies only unclear model color or quantity, and does not require name or payment choice", async () => {
    const next = await runAiSellerTurn({
      text: "tiim ee",
      turns: [{ role: "bot", text: directWatchIntro(omega.name, omega.price) }],
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M бэлэн байна. Нэрээ үлдээгээрэй. Төлбөрийн сонголтоо хэлээрэй.",
        handoff: null,
      }),
    });
    expect(next.reply).toContain(SOFT_ORDER_CTA);
    expect(next.reply).not.toMatch(/нэрээ|төлбөрийн сонголт|payment choice/i);

    const unclearColor = await runAiSellerTurn({
      text: "Submariner авъя",
      catalog: [],
      complete: async () => JSON.stringify({
        reply: "Rolex Submariner Black уу, Green үү?",
        handoff: null,
      }),
    });
    expect(unclearColor.reply).toMatch(/Black|Green|хар|ногоон/i);
    expect(unclearColor.reply).not.toMatch(/нэрээ|төлбөрийн сонголт/i);

    const prompt = sellerSystemPrompt(loadVaultKnowledge());
    expect(prompt).toContain(SOFT_ORDER_CTA);
    expect(prompt).toContain("Clarify product model, color, or quantity only when those are unclear.");
    expect(prompt).toContain("Do not require the customer's name or a payment choice.");
  });

  it("hands complaints off immediately and does not decide a refund or return", async () => {
    const complaint = await runAiSellerTurn({
      text: "цаг эвдэрсэн, гомдолтой байна",
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Уучлаарай, буцаагаад мөнгө буцааж өгье.",
        handoff: null,
      }),
    });
    expect(complaint.reply).toBe(STAFF_HANDOFF);
    expect(complaint.handoff).not.toBeNull();
    expect(complaint.reply).not.toMatch(/буцаа|refund|мөнгө/i);

    const decided = await runAiSellerTurn({
      text: "энэ загвар ямар вэ",
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "За, буцаалт хийнэ, refund өгнө.",
        handoff: null,
      }),
    });
    expect(decided.reply).toBe(STAFF_HANDOFF);
    expect(decided.handoff).not.toBeNull();
  });

  it("hands off returns, exchanges, payment discrepancies, refunds, and a request to talk to staff", async () => {
    const cases = [
      "буцааж болох уу",
      "сольж болох уу",
      "төлбөр зөрсөн байна",
      "refund хийж өгөөч",
      "ажилтантай ярья",
    ];
    for (const text of cases) {
      const turn = await runAiSellerTurn({
        text,
        catalog: [omega],
        complete: async () => JSON.stringify({
          reply: "Би шийдье.",
          handoff: null,
        }),
      });
      expect(turn.reply).toBe(STAFF_HANDOFF);
      expect(turn.handoff).not.toBeNull();
    }
  });
});

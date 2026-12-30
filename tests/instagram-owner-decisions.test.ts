import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { SOFT_ORDER_CTA } from "@/lib/instagram/faq";

import { STAFF_HANDOFF } from "@/lib/instagram/handoff";
import {
  detectCustomerLanguage,
  preservedFacts,
  replyLanguageForChat,
  replyNeedsTranslation,
  translateReplyDeterministically,
} from "@/lib/instagram/reply-language";
import { convertLatinMongolianReply } from "@/lib/instagram/latin";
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

const TRANSLATIONS: Record<string, string> = {
  "mn::Yes, city delivery is free and arrives the same day.":
    "Тийм, хотын А бүсэд хүргэлт үнэгүй, захиалсан өдөртөө очно.",
  "mn::Yes, Omega Seamaster Diver 300M is in stock for 350,000₮.":
    "Тийм, Omega Seamaster Diver 300M бэлэн, үнэ 350,000₮.",
  "mn::You can pay on delivery by cash or card.":
    "Хүргэлт дээр бэлнээр эсвэл картаар төлж болно.",
  "mn::Delivery in the city is free. For the countryside, the customer pays the cargo fee.":
    "Хотын А бүсэд хүргэлт үнэгүй. Орон нутагт ачааны хөлсийг харилцагч төлнө.",
  "mn::Omega Seamaster Diver 300M comes in black and blue, black is in stock.":
    "Omega Seamaster Diver 300M хар, цэнхэр өнгөтэй, хар нь бэлэн.",
  "mn::Omega Seamaster Diver 300M belen baina, free delivery.":
    "Omega Seamaster Diver 300M бэлэн байна, хүргэлт үнэгүй.",
  "mn::Payment is made on delivery, cash or card.":
    "Төлбөрийг хүргэлт дээр бэлнээр эсвэл картаар төлнө.",
  "mn::Omega Seamaster Diver 300M comes in black, blue and green.":
    "Omega Seamaster Diver 300M хар, цэнхэр, ногоон өнгөтэй.",
  "mn::City delivery is free, countryside delivery is paid by the customer.":
    "Хотын А бүсэд хүргэлт үнэгүй, орон нутгийн хүргэлтийг харилцагч төлнө.",
  "en::Omega Seamaster Diver 300M is available.":
    "Omega Seamaster Diver 300M is available.",
  "ko::Yes, Omega Seamaster Diver 300M is in stock for 350,000₮.":
    "네, Omega Seamaster Diver 300M 재고가 있으며 가격은 350,000₮입니다.",
  "ko::Omega Seamaster Diver 300M бэлэн байна.":
    "Omega Seamaster Diver 300M 재고가 있습니다.",
  "ko::Omega Seamaster Diver 300M has a 1 year warranty.":
    "Omega Seamaster Diver 300M 보증 기간은 1년입니다.",
  "ko::Omega Seamaster Diver 300M 1 жилийн баталгаатай.":
    "Omega Seamaster Diver 300M 보증 기간은 1년입니다.",
  "ru::Yes, Omega Seamaster Diver 300M is in stock for 350,000₮.":
    "Да, Omega Seamaster Diver 300M есть в наличии, цена 350,000₮.",
  "zh::Yes, Omega Seamaster Diver 300M is in stock for 350,000₮.":
    "是的，Omega Seamaster Diver 300M 有货，价格 350,000₮。",
  "ja::Yes, Omega Seamaster Diver 300M is in stock for 350,000₮.":
    "はい、Omega Seamaster Diver 300M は在庫があり、価格は 350,000₮ です。",
};

function sellerComplete(
  reply: string,
  check?: (request: { system: string; user: string }) => void,
) {
  return async (request: { system: string; user: string }) => {
    const payload = JSON.parse(request.user) as { translate?: boolean; language?: string; reply?: string };
    if (payload.translate && payload.reply && payload.language) {
      const translated = TRANSLATIONS[`${payload.language}::${payload.reply}`]
        ?? TRANSLATIONS[`${payload.language}::${payload.reply}`];
      return JSON.stringify({ reply: translated ?? payload.reply });
    }
    check?.(request);
    return JSON.stringify({ reply, handoff: null });
  };
}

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
    expect(first.reply).toMatch(/Сайн байна уу/);
    expect(first.reply).not.toMatch(/How much|in stock/i);

    const firstEnglishModel = await runAiSellerTurn({
      text: "Is city delivery free?",
      catalog: [omega],
      complete: sellerComplete("Yes, city delivery is free and arrives the same day."),
    });
    expect(firstEnglishModel.reply).toMatch(/[А-Яа-яӨөҮү]/);
    expect(firstEnglishModel.reply).toMatch(/хүргэлт|үнэгүй|өдөртөө/);
    expect(firstEnglishModel.reply).not.toBe("Сайн байна уу, та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?");
    expect(firstEnglishModel.reply).not.toMatch(/which model|аль загвар/i);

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
    expect(switched.reply).not.toContain(SOFT_ORDER_CTA);
    expect(switched.reply).not.toMatch(/delivery address and phone number/i);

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
    expect(confirmedWatchBlurb(omega.name)).toContain("хотын А бүсэд үнэгүй хүргэлт");
    expect(confirmedWatchBlurb(omega.name)).not.toContain("хот дотор үнэгүй хүргэлт");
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

    const namedInMessage = await runAiSellerTurn({
      text: "Seiko 5 Sports материал",
      catalog: [seiko],
      complete: async () => JSON.stringify({
        reply: "Энэ цаг 904L ган, сафир шилтэй.",
        handoff: null,
      }),
    });
    expect(namedInMessage.reply).not.toMatch(/904L|сафир|sapphire/i);

    const namedInReply = await runAiSellerTurn({
      text: "материал",
      catalog: [seiko],
      complete: async () => JSON.stringify({
        reply: "Seiko 5 Sports 904L ган, сафир шилтэй.",
        handoff: null,
      }),
    });
    expect(namedInReply.reply).not.toMatch(/904L|сафир|sapphire/i);
    expect(loadVaultKnowledge()).toContain("Do not automatically apply 904L or sapphire to a new or unconfirmed product.");
  });

  it("clarifies the requested model and avoids claiming a file was sent", async () => {
    const photos = await runAiSellerTurn({
      text: "зураг явуулаарай",
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Зураг явууллаа.",
        handoff: null,
      }),
    });
    expect(photos.reply).toContain("Аль загварыг");
    expect(photos.handoff).toBeNull();
    expect(photos.reply).not.toMatch(/явууллаа|зураг илгээлээ/i);

    const video = await runAiSellerTurn({
      text: "send a video please",
      catalog: [omega],
      complete: async () => JSON.stringify({ reply: "Here is the video.", handoff: null }),
    });
    expect(video.reply).toContain("Аль загварыг");
    expect(sellerSystemPrompt(loadVaultKnowledge())).toContain("The server sends requested images or videos");

    const buyingPhoto = await runAiSellerTurn({
      text: "энэ зураг авъя",
      catalog: [omega],
      photoNote: "Customer photo matches the live catalog item Omega Seamaster Diver 300M. This watch is identified. Answer immediately with its full model name, short confirmed specs, and formatted price. Do not ask the customer to confirm.",
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M бэлэн байна.",
        handoff: null,
      }),
    });
    expect(buyingPhoto.reply).not.toBe(STAFF_HANDOFF);
    expect(buyingPhoto.handoff).toBeNull();
    expect(buyingPhoto.reply).toContain("Omega Seamaster Diver 300M");
  });

  it("does not push an acknowledgement into ordering, clarifies only unclear model color or quantity, and does not require name or payment choice", async () => {
    const next = await runAiSellerTurn({
      text: "tiim ee",
      turns: [{ role: "bot", text: directWatchIntro(omega.name, omega.price) }],
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M бэлэн байна. Нэрээ үлдээгээрэй. Төлбөрийн сонголтоо хэлээрэй.",
        handoff: null,
      }),
    });
    expect(next.reply).not.toContain(SOFT_ORDER_CTA);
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
    expect(complaint.reply).toContain("Гэмтсэн хэсгийн зургийг");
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

    const strap = await runAiSellerTurn({
      text: "оосорыг сольж болох уу",
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Оосорын талаар ажилтан хэлнэ.",
        handoff: null,
      }),
    });
    expect(strap.reply).not.toBe(STAFF_HANDOFF);
    expect(strap.handoff).toBeNull();

    const color = await runAiSellerTurn({
      text: "өнгө солих уу",
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M хар өнгөтэй.",
        handoff: null,
      }),
    });
    expect(color.reply).not.toBe(STAFF_HANDOFF);
    expect(color.handoff).toBeNull();
  });

  it("greets on the first product question and does not greet again later", async () => {
    const first = await runAiSellerTurn({
      text: "Omega хэд вэ",
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M 350,000₮.",
        handoff: null,
      }),
    });
    expect(first.reply.startsWith("Сайн байна уу")).toBe(true);
    expect(first.reply).toContain("Omega Seamaster Diver 300M");
    expect(first.reply).toContain("350,000₮");

    const later = await runAiSellerTurn({
      text: "бэлэн үү",
      turns: [
        { role: "customer", text: "Omega хэд вэ" },
        { role: "bot", text: first.reply },
      ],
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Сайн байна уу. Omega Seamaster Diver 300M бэлэн байна.",
        handoff: null,
      }),
    });
    expect(later.reply).not.toMatch(/Сайн байна уу/);
    expect(later.reply).toContain("Omega Seamaster Diver 300M");
  });

  it("rewrites a foreign answer into the chat language without dropping price or stock", async () => {
    const mongolian = await runAiSellerTurn({
      text: "Is the Omega in stock and how much is it?",
      catalog: [omega],
      complete: sellerComplete("Yes, Omega Seamaster Diver 300M is in stock for 350,000₮."),
    });
    expect(mongolian.reply).toMatch(/[А-Яа-яӨөҮү]/);
    expect(mongolian.reply).toContain("Omega Seamaster Diver 300M");
    expect(mongolian.reply).toContain("350,000₮");
    expect(mongolian.reply).toMatch(/бэлэн/);
    expect(mongolian.reply).not.toMatch(/Энэ мэдээлэл|in stock|Yes,/i);

    const korean = await runAiSellerTurn({
      text: "재고 있나요?",
      turns: [
        { role: "customer", text: "가격이 얼마인가요?" },
        { role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." },
      ],
      catalog: [omega],
      complete: sellerComplete("Omega Seamaster Diver 300M бэлэн байна."),
    });
    expect(korean.reply).toMatch(/재고|있습니다/);
    expect(korean.reply).toContain("Omega Seamaster Diver 300M");
    expect(korean.reply).not.toContain(SOFT_ORDER_CTA);
    expect(korean.reply).not.toMatch(/Та захиалах бол|Сайн байна уу/);
  });

  it("does not keep 904L when an unconfirmed product is mentioned with a confirmed brand word", async () => {
    const mixed = await runAiSellerTurn({
      text: "Seiko 5 Sports материал, Omega-тай адил уу?",
      catalog: [seiko, omega],
      complete: async () => JSON.stringify({
        reply: "Seiko 5 Sports 904L ган, сафир шилтэй. Omega-тай харьцуулж болно.",
        handoff: null,
      }),
    });
    expect(mixed.reply).not.toMatch(/904L|сафир|sapphire/i);
    expect(mixed.reply).toContain("Seiko 5 Sports");
  });

  it("does not hand off ordinary photo-purchase, color, or strap questions", async () => {
    for (const text of ["Энэ зураг дээрхийг авъя", "Хар өнгө байгаа юу?", "Оосор нь ямар вэ?"]) {
      const turn = await runAiSellerTurn({
        text,
        catalog: [omega],
        photoNote: text.includes("зураг")
          ? "Customer sent a photo. The watch was not identified; ask for the product name and do not guess."
          : null,
        complete: async () => JSON.stringify({
          reply: "Omega Seamaster Diver 300M хар өнгөтэй, оосортой.",
          handoff: null,
        }),
      });
      expect(turn.reply).not.toBe(STAFF_HANDOFF);
      expect(turn.handoff).toBeNull();
    }

    const unknown = await runAiSellerTurn({
      text: "Ferrari авъя",
      catalog: [omega],
      photoNote: "Customer photo matches the live catalog item Omega Seamaster Diver 300M. This watch is identified. Answer immediately with its full model name, short confirmed specs, and formatted price. Do not ask the customer to confirm.",
      complete: async () => JSON.stringify({ reply: "За, авчирна.", handoff: null }),
    });
    expect(unknown.reply).toBe(STAFF_HANDOFF);
    expect(unknown.handoff?.reason).toBe("unknown_product");
  });

  it("keeps the Mongolian order sentence and uses the switched language after two foreign messages", async () => {
    const mongolian = await runAiSellerTurn({
      text: "Яаж захиалах вэ?",
      turns: [{ role: "bot", text: "Сайн байна уу. Omega Seamaster Diver 300M 350,000₮." }],
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M бэлэн байна.",
        handoff: null,
      }),
    });
    expect(mongolian.reply).toContain(SOFT_ORDER_CTA);

    const english = await runAiSellerTurn({
      text: "I want to order this",
      turns: [
        { role: "customer", text: "How much is the Omega?" },
        { role: "bot", text: "Hello. Omega Seamaster Diver 300M 350,000₮." },
      ],
      catalog: [omega],
      complete: sellerComplete("Omega Seamaster Diver 300M is available."),
    });
    expect(english.reply).not.toContain(SOFT_ORDER_CTA);
    expect(english.reply).toMatch(/delivery address and phone number/i);
  });

  it("keeps payment, color, delivery, and Latin material details when rewriting language", async () => {
    const payment = await runAiSellerTurn({
      text: "яаж төлөх вэ",
      catalog: [omega],
      complete: sellerComplete("Payment is made on delivery, cash or card."),
    });
    expect(payment.reply).toMatch(/хүргэлт|төлбөр/);
    expect(payment.reply).toMatch(/бэлэн|карт/);
    expect(payment.reply).not.toBe("Payment.");
    expect(payment.reply).not.toMatch(/^Сайн байна уу\. Payment\.$/);

    const colors = await runAiSellerTurn({
      text: "ямар өнгөтэй вэ",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу. Omega Seamaster Diver 300M 350,000₮." }],
      complete: sellerComplete("Omega Seamaster Diver 300M comes in black, blue and green."),
    });
    expect(colors.reply).toContain("Omega Seamaster Diver 300M");
    expect(colors.reply).toMatch(/хар/);
    expect(colors.reply).toMatch(/цэнхэр/);
    expect(colors.reply).toMatch(/ногоон/);

    const delivery = await runAiSellerTurn({
      text: "хүргэлт ямар вэ",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: sellerComplete("City delivery is free, countryside delivery is paid by the customer."),
    });
    expect(delivery.reply).toMatch(/хотын А бүсэд хүргэлт үнэгүй/i);
    expect(delivery.reply).toMatch(/орон нутаг|харилцагч/);
    expect(delivery.reply).not.toMatch(/захиалсан өдөртөө/);

    const latin = await runAiSellerTurn({
      text: "материал",
      catalog: [omega],
      context: { currentProductId: omega.id, confirmed: {}, assumptions: {} },
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M 904L gan, sapfir shiltei, avtomat.",
        handoff: null,
      }),
    });
    expect(latin.reply).toContain("Omega Seamaster Diver 300M");
    expect(latin.reply).toMatch(/904L/);
    expect(latin.reply).toMatch(/сафир|сапфир/);
    expect(latin.reply).toMatch(/автомат/);
    expect(latin.reply).toMatch(/ган/);
    expect(latin.reply).not.toMatch(/\bgan\b|sapfir|shiltei|avtomat/);
    expect(latin.reply).not.toContain("350,000₮");
  });

  it("does not treat Mongolian Cyrillic questions as Russian", async () => {
    expect(detectCustomerLanguage("Omega хэд вэ?")).toBe("mn");
    expect(detectCustomerLanguage("хэд вэ")).toBe("mn");
    expect(detectCustomerLanguage("бэлэн байна уу")).toBe("mn");
    expect(detectCustomerLanguage("Tissot PRX хэд вэ?")).toBe("mn");
    expect(detectCustomerLanguage("Сколько стоит?")).toBe("mn");
    expect(detectCustomerLanguage("Привет, сколько стоит?")).toBe("mn");
    expect(detectCustomerLanguage("Спасибо")).toBe("mn");
    expect(detectCustomerLanguage("цена")).toBe("mn");
    expect(detectCustomerLanguage("Сколько стоит Omega?")).toBe("mn");
    expect(detectCustomerLanguage("Энэ цаг бэлэн байгаа юу?")).toBe("mn");
    expect(detectCustomerLanguage("Сайн байна уу?")).toBe("mn");

    const second = await runAiSellerTurn({
      text: "Tissot PRX хэд вэ?",
      turns: [
        { role: "customer", text: "Omega хэд вэ?" },
        { role: "bot", text: "Сайн байна уу. Omega Seamaster Diver 300M 350,000₮." },
      ],
      catalog: [omega],
      complete: async (request) => {
        if (!request.user.includes("\"translate\":true")) {
          expect(request.user).toContain("\"replyLanguage\":\"mn\"");
        }
        return JSON.stringify({
          reply: "Tissot PRX 300,000₮.",
          handoff: null,
        });
      },
    });
    expect(second.reply).toContain("300,000₮");
    expect(second.reply).not.toMatch(/Если хотите заказать|оставьте адрес/);
    expect(second.reply).not.toContain(SOFT_ORDER_CTA);
  });

  it("rewrites an English model reply into the switched language without losing price or stock", async () => {
    const cases = [
      { first: "가격이 얼마인가요?", second: "재고 있나요?", language: "ko", expect: /재고|있습니다/ },
      { first: "多少钱？", second: "有货吗？", language: "zh", expect: /有货/ },
      { first: "いくらですか？", second: "在庫はありますか？", language: "ja", expect: /在庫/ },
    ] as const;
    for (const item of cases) {
      const turn = await runAiSellerTurn({
        text: item.second,
        turns: [
          { role: "customer", text: item.first },
          { role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." },
        ],
        catalog: [omega],
        complete: async (request) => {
          if (!request.user.includes("\"translate\":true")) {
            expect(request.user).toContain(`"replyLanguage":"${item.language}"`);
          }
          return sellerComplete("Yes, Omega Seamaster Diver 300M is in stock for 350,000₮.")(request);
        },
      });
      expect(turn.reply).toContain("Omega Seamaster Diver 300M");
      expect(turn.reply).toContain("350,000₮");
      expect(turn.reply).toMatch(item.expect);
      expect(turn.reply).not.toMatch(/Yes, Omega Seamaster Diver 300M is in stock/);
    }
  });

  it("lets the product named in the current message decide the material claim", async () => {
    const switchedProduct = await runAiSellerTurn({
      text: "Seiko 5 Sports материал юу вэ?",
      catalog: [seiko, omega],
      context: { currentProductId: omega.id, confirmed: {}, assumptions: {} },
      turns: [{ role: "bot", text: "Сайн байна уу. Omega Seamaster Diver 300M 350,000₮." }],
      complete: async () => JSON.stringify({
        reply: "Seiko 5 Sports 904L ган, сафир шилтэй.",
        handoff: null,
      }),
    });
    expect(switchedProduct.reply).not.toMatch(/904L|сафир|sapphire/i);
    expect(switchedProduct.reply).toContain("Seiko");
    expect(switchedProduct.reply).not.toMatch(/тэй/);

    const julius = await runAiSellerTurn({
      text: "Julius материал Omega шиг үү?",
      catalog: [],
      complete: async () => JSON.stringify({
        reply: "Julius 904L ган, сафир шилтэй.",
        handoff: null,
      }),
    });
    expect(julius.reply).not.toMatch(/904L|сафир|sapphire/i);
    expect(julius.reply).toMatch(/Julius/);
    expect(julius.reply).not.toMatch(/Juliusтэй/);

    const followup = await runAiSellerTurn({
      text: "материал нь юу вэ?",
      catalog: [omega],
      context: { currentProductId: omega.id, confirmed: {}, assumptions: {} },
      turns: [{ role: "bot", text: "Сайн байна уу. Omega Seamaster Diver 300M 350,000₮." }],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M 904L ган, сафир шилтэй.",
        handoff: null,
      }),
    });
    expect(followup.reply).toMatch(/904L/);
    expect(followup.reply).toMatch(/сафир/);
  });

  it("hands off an exchange of a purchased watch and a Korean complaint", async () => {
    const exchange = await runAiSellerTurn({
      text: "авсан цагаа солиулмаар байна",
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Сайн байна уу, та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?",
        handoff: null,
      }),
    });
    expect(exchange.reply).toBe(STAFF_HANDOFF);
    expect(exchange.handoff).not.toBeNull();

    const korean = await runAiSellerTurn({
      text: "시계가 고장났어요",
      turns: [
        { role: "customer", text: "가격이 얼마인가요?" },
        { role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." },
      ],
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "확인해 보겠습니다.",
        handoff: null,
      }),
    });
    expect(korean.reply).toBe(STAFF_HANDOFF);
    expect(korean.handoff).not.toBeNull();
  });

  it("translates whole replies without mixed language or lost facts", async () => {
    const pay = await runAiSellerTurn({
      text: "яаж төлөх вэ",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: sellerComplete("You can pay on delivery by cash or card."),
    });
    expect(pay.reply).toBe("Хүргэлт дээр бэлнээр эсвэл картаар төлж болно.");
    expect(pay.reply).not.toMatch(/You can pay|хүргэлт by|бэлэн or/);

    const delivery = await runAiSellerTurn({
      text: "хүргэлт ямар вэ",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: sellerComplete("Delivery in the city is free. For the countryside, the customer pays the cargo fee."),
    });
    expect(delivery.reply).toContain("Хотын А бүсэд хүргэлт үнэгүй");
    expect(delivery.reply).toContain("Орон нутагт ачааны хөлсийг харилцагч төлнө");
    expect(delivery.reply).not.toMatch(/Delivery in the city|For the|pays the cargo/);

    const colors = await runAiSellerTurn({
      text: "өнгө",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: sellerComplete("Omega Seamaster Diver 300M comes in black and blue, black is in stock."),
    });
    expect(colors.reply).toContain("Omega Seamaster Diver 300M");
    expect(colors.reply).toMatch(/хар/);
    expect(colors.reply).toMatch(/цэнхэр/);
    expect(colors.reply).toMatch(/бэлэн/);

    const latin = await runAiSellerTurn({
      text: "бэлэн үү",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: sellerComplete("Omega Seamaster Diver 300M belen baina, free delivery."),
    });
    expect(latin.reply).toContain("Omega Seamaster Diver 300M");
    expect(latin.reply).toMatch(/бэлэн/);
    expect(latin.reply).toMatch(/хүргэлт үнэгүй/);
    expect(latin.reply).not.toMatch(/belen|baina|free delivery/);
    expect(latin.reply).not.toContain("350,000₮");

    const koreanEnglish = await runAiSellerTurn({
      text: "보증 기간이 어떻게 되나요?",
      turns: [
        { role: "customer", text: "가격이 얼마인가요?" },
        { role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." },
      ],
      catalog: [omega],
      complete: sellerComplete("Omega Seamaster Diver 300M has a 1 year warranty."),
    });
    expect(koreanEnglish.reply).toContain("Omega Seamaster Diver 300M");
    expect(koreanEnglish.reply).toMatch(/1년|1 year/);
    expect(koreanEnglish.reply).not.toMatch(/has a 1 year warranty/);

    const koreanMongolian = await runAiSellerTurn({
      text: "보증 기간이 어떻게 되나요?",
      turns: [
        { role: "customer", text: "가격이 얼마인가요?" },
        { role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." },
      ],
      catalog: [omega],
      complete: sellerComplete("Omega Seamaster Diver 300M 1 жилийн баталгаатай."),
    });
    expect(koreanMongolian.reply).toContain("Omega Seamaster Diver 300M");
    expect(koreanMongolian.reply).toMatch(/1년|1 жил/);
    expect(koreanMongolian.reply).not.toMatch(/жилийн баталгаатай/);

    const colorChange = await runAiSellerTurn({
      text: "өнгөө солимоор байна",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: sellerComplete("Ямар өнгөөр солих вэ?"),
    });
    expect(colorChange.reply).not.toBe(STAFF_HANDOFF);
    expect(colorChange.handoff).toBeNull();
    expect(colorChange.reply).toContain("Ямар өнгөөр солих вэ?");
  });

  it("treats every Cyrillic customer message as Mongolian", async () => {
    expect(detectCustomerLanguage("Omega хэд вэ?")).toBe("mn");
    expect(detectCustomerLanguage("Tissot PRX хэд вэ?")).toBe("mn");
    expect(detectCustomerLanguage("Энэ цаг бэлэн байгаа юу?")).toBe("mn");
    expect(detectCustomerLanguage("Сайн байна уу?")).toBe("mn");
    expect(detectCustomerLanguage("Привет, сколько стоит?")).toBe("mn");
    expect(replyLanguageForChat("Tissot PRX хэд вэ?", [
      { role: "customer", text: "Omega хэд вэ?" },
    ])).toBe("mn");
    expect(replyLanguageForChat("Привет, сколько стоит?", [
      { role: "customer", text: "Сколько стоит Омега?" },
      { role: "bot", text: "Сайн байна уу." },
    ])).toBe("mn");
    expect(replyLanguageForChat("Omega хэд вэ?", [
      { role: "customer", text: "가격이 얼마인가요?" },
      { role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." },
      { role: "customer", text: "재고 있나요?" },
      { role: "bot", text: "재고가 있습니다." },
    ])).toBe("mn");

    const russianLooking = await runAiSellerTurn({
      text: "Привет, сколько стоит?",
      turns: [
        { role: "customer", text: "Сколько стоит Омега?" },
        { role: "bot", text: "Сайн байна уу. Omega Seamaster Diver 300M 350,000₮." },
      ],
      catalog: [omega],
      complete: async (request) => {
        if (!request.user.includes("\"translate\":true")) {
          expect(request.user).toContain("\"replyLanguage\":\"mn\"");
        }
        return JSON.stringify({
          reply: "Omega Seamaster Diver 300M 350,000₮.",
          handoff: null,
        });
      },
    });
    expect(russianLooking.reply).toMatch(/[А-Яа-яӨөҮү]/);
    expect(russianLooking.reply).not.toMatch(/Здравствуйте|оставьте адрес|Если хотите заказать/);
    expect(russianLooking.reply).not.toContain(SOFT_ORDER_CTA);
    expect(russianLooking.reply).toContain("350,000₮");
  });

  it("rejects a translation that drops stock and converts Latin Mongolian replies", async () => {
    expect(preservedFacts(
      "Omega Seamaster Diver 300M comes in black and blue, black is in stock.",
      "Omega Seamaster Diver 300M хар, цэнхэр өнгөтэй.",
      [omega.name],
    )).toBe(false);

    const dropped = await runAiSellerTurn({
      text: "өнгө",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: async (request) => {
        const payload = JSON.parse(request.user) as { translate?: boolean };
        if (payload.translate) {
          return JSON.stringify({ reply: "Omega Seamaster Diver 300M хар, цэнхэр өнгөтэй." });
        }
        return JSON.stringify({
          reply: "Omega Seamaster Diver 300M comes in black and blue, black is in stock.",
          handoff: null,
        });
      },
    });
    expect(dropped.reply).not.toBe("Omega Seamaster Diver 300M хар, цэнхэр өнгөтэй.");
    expect(dropped.reply).toMatch(/бэлэн/);
    expect(dropped.reply).toMatch(/хар/);
    expect(dropped.reply).toMatch(/цэнхэр/);
    expect(dropped.reply).not.toMatch(/comes in|in stock/);
    expect(dropped.reply).toContain("Omega Seamaster Diver 300M");

    const latin = await runAiSellerTurn({
      text: "материал",
      catalog: [omega],
      context: { currentProductId: omega.id, confirmed: {}, assumptions: {} },
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M 904L gan, sapfir shiltei, avtomat.",
        handoff: null,
      }),
    });
    expect(latin.reply).toContain("Omega Seamaster Diver 300M");
    expect(latin.reply).toContain("904L");
    expect(latin.reply).toMatch(/ган/);
    expect(latin.reply).toMatch(/сапфир|сафир/);
    expect(latin.reply).toMatch(/шилтэй/);
    expect(latin.reply).toMatch(/автомат/);
    expect(latin.reply).not.toMatch(/\bgan\b|sapfir|shiltei|avtomat/);
  });

  it("falls back to a full-sentence translation when the model translation fails", async () => {
    const failingComplete = (reply: string) => async (request: { system: string; user: string }) => {
      const payload = JSON.parse(request.user) as { translate?: boolean };
      if (payload.translate) return null;
      return JSON.stringify({ reply, handoff: null });
    };

    const pay = await runAiSellerTurn({
      text: "яаж төлөх вэ",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: failingComplete("You can pay on delivery by cash or card."),
    });
    expect(pay.reply).toMatch(/[А-Яа-яӨөҮү]/);
    expect(pay.reply).toMatch(/бэлнээр|карт/);
    expect(pay.reply).toMatch(/хүргэлт/i);
    expect(pay.reply).not.toMatch(/You can pay|хүргэлт by|бэлэн or/);

    const delivery = await runAiSellerTurn({
      text: "хүргэлт ямар вэ",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: failingComplete("Delivery in the city is free. For the countryside, the customer pays the cargo fee."),
    });
    expect(delivery.reply).toMatch(/хотын А бүсэд хүргэлт үнэгүй/i);
    expect(delivery.reply).toMatch(/орон нут/i);
    expect(delivery.reply).toMatch(/харилцагч төлнө|ачаа/);
    expect(delivery.reply).not.toMatch(/Delivery in the city|pays the cargo/);

    const colors = await runAiSellerTurn({
      text: "өнгө",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: failingComplete("Omega Seamaster Diver 300M comes in black, blue and green."),
    });
    expect(colors.reply).toContain("Omega Seamaster Diver 300M");
    expect(colors.reply).toMatch(/хар/);
    expect(colors.reply).toMatch(/цэнхэр/);
    expect(colors.reply).toMatch(/ногоон/);
    expect(colors.reply).not.toMatch(/comes in black/);

    const stockDrop = await runAiSellerTurn({
      text: "өнгө",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: async (request) => {
        const payload = JSON.parse(request.user) as { translate?: boolean };
        if (payload.translate) {
          return JSON.stringify({ reply: "Omega Seamaster Diver 300M хар, цэнхэр өнгөтэй." });
        }
        return JSON.stringify({
          reply: "Omega Seamaster Diver 300M comes in black and blue, black is in stock.",
          handoff: null,
        });
      },
    });
    expect(stockDrop.reply).toMatch(/бэлэн/);
    expect(stockDrop.reply).toMatch(/хар/);
    expect(stockDrop.reply).toMatch(/цэнхэр/);
    expect(stockDrop.reply).not.toMatch(/comes in|in stock/);

    const koreanStock = await runAiSellerTurn({
      text: "재고 있나요?",
      turns: [
        { role: "customer", text: "가격이 얼마인가요?" },
        { role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." },
      ],
      catalog: [omega],
      complete: failingComplete("Yes, Omega Seamaster Diver 300M is in stock for 350,000₮."),
    });
    expect(koreanStock.reply).toContain("Omega Seamaster Diver 300M");
    expect(koreanStock.reply).toContain("350,000₮");
    expect(koreanStock.reply).toMatch(/재고/);
    expect(koreanStock.reply).not.toMatch(/Yes, Omega Seamaster Diver 300M is in stock/);

    const koreanWarranty = await runAiSellerTurn({
      text: "보증 기간이 어떻게 되나요?",
      turns: [
        { role: "customer", text: "가격이 얼마인가요?" },
        { role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." },
      ],
      catalog: [omega],
      complete: failingComplete("Omega Seamaster Diver 300M 1 жилийн баталгаатай."),
    });
    expect(koreanWarranty.reply).toContain("Omega Seamaster Diver 300M");
    expect(koreanWarranty.reply).toMatch(/1년/);
    expect(koreanWarranty.reply).not.toMatch(/жилийн баталгаатай/);
  });

  it("converts mixed Latin Mongolian replies and rejects reversed stock or delivery facts", async () => {
    const mixed = await runAiSellerTurn({
      text: "бэлэн үү",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M belen baina, free delivery.",
        handoff: null,
      }),
    });
    expect(mixed.reply).toContain("Omega Seamaster Diver 300M");
    expect(mixed.reply).toMatch(/бэлэн байна/);
    expect(mixed.reply).toMatch(/хүргэлт үнэгүй/);
    expect(mixed.reply).not.toMatch(/belen|baina|free delivery/);

    const city = await runAiSellerTurn({
      text: "хүргэлт",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: async () => JSON.stringify({
        reply: "Хотын А бүсэд хүргэлт үнэгүй.",
        handoff: null,
      }),
    });
    expect(city.reply).toMatch(/Хотын А бүсэд хүргэлт үнэгүй/);
    expect(city.reply).not.toMatch(/Hot дотор|унэгуй|hurgelt|unegui/);

    expect(preservedFacts(
      "Omega Seamaster Diver 300M is out of stock.",
      "Omega Seamaster Diver 300M бэлэн байна.",
      [omega.name],
    )).toBe(false);
    expect(preservedFacts(
      "City delivery is free, countryside delivery is paid by the customer.",
      "Хотын А бүсэд хүргэлт үнэгүй, орон нутгийн хүргэлт үнэгүй.",
      [],
    )).toBe(false);
  });

  it("asks for the address only once and does not add a period after a question", async () => {
    const order = await runAiSellerTurn({
      text: "авъя",
      catalog: [omega],
      turns: [{ role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." }],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M 350,000₮. Та захиалах бол хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.",
        handoff: null,
      }),
    });
    expect(order.reply).toContain("Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.");
    expect(order.reply.match(/утасны дугаараа үлдээ(?:гэ)?эрэй/g)?.length).toBe(1);
    expect(order.reply).not.toContain("Та захиалах бол хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй. Хүргүүлэх хаяг");

    const colorAsk = await runAiSellerTurn({
      text: "авъя",
      catalog: [omega],
      turns: [{ role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." }],
      complete: async () => JSON.stringify({
        reply: "Ямар өнгөөр авах вэ?",
        handoff: null,
      }),
    });
    expect(colorAsk.reply).toContain("Ямар өнгөөр авах вэ?");
    expect(colorAsk.reply).not.toContain("Ямар өнгөөр авах вэ?.");
  });

  it("keeps the switched-language order sentence after the price was shown", async () => {
    const cases = [
      {
        first: "가격이 얼마인가요?",
        second: "재고 있나요?",
        reply: "Omega Seamaster Diver 300M 재고가 있습니다.",
        ask: "주문하시려면 배송 주소와 전화번호를 남겨 주세요.",
        site: "여기에서 주문할 수도 있습니다:",
      },
      {
        first: "多少钱？",
        second: "有货吗？",
        reply: "Omega Seamaster Diver 300M 有货。",
        ask: "如果要订购，请留下送货地址和电话号码。",
        site: "也可以在这里订购：",
      },
      {
        first: "いくらですか？",
        second: "在庫はありますか？",
        reply: "Omega Seamaster Diver 300M は在庫があります。",
        ask: "注文する場合は、配送先住所と電話番号を残してください。",
        site: "こちらからも注文できます:",
      },
    ] as const;
    for (const item of cases) {
      const turn = await runAiSellerTurn({
        text: item.second,
        turns: [
          { role: "customer", text: item.first },
          { role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." },
        ],
        catalog: [omega],
        complete: async () => JSON.stringify({ reply: item.reply, handoff: null }),
      });
      expect(turn.reply).toContain(item.reply.replace(/[。.?？]$/, "").slice(0, 12));
      expect(turn.reply).not.toContain(item.ask);
      expect(turn.reply).not.toContain(item.site);
      expect(turn.reply).not.toContain("https://vault13-six.vercel.app/watches");
    }
  });

  it("keeps brand names in Latin and translates English warranty replies", async () => {
    expect(convertLatinMongolianReply("Seiko 5 Sports belen baina")).toBe("Seiko 5 Sports бэлэн байна");
    expect(convertLatinMongolianReply("Julius belen baina")).toBe("Julius бэлэн байна");
    expect(convertLatinMongolianReply("Hot dotor hurgelt unegui.")).toBe("Хот дотор хүргэлт үнэгүй.");

    const seikoReply = await runAiSellerTurn({
      text: "Seiko бэлэн үү",
      catalog: [seiko],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: async () => JSON.stringify({ reply: "Seiko 5 Sports belen baina", handoff: null }),
    });
    expect(seikoReply.reply).toContain("Seiko 5 Sports");
    expect(seikoReply.reply).toMatch(/бэлэн байна/);
    expect(seikoReply.reply).not.toMatch(/Сэйко|Спорц/);

    expect(replyNeedsTranslation("Omega Seamaster Diver 300M has a 1 year warranty.", "mn")).toBe(true);
    const warranty = await runAiSellerTurn({
      text: "баталгаа хэд вэ",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: async (request) => {
        const payload = JSON.parse(request.user) as { translate?: boolean };
        if (payload.translate) return null;
        return JSON.stringify({
          reply: "Omega Seamaster Diver 300M has a 1 year warranty.",
          handoff: null,
        });
      },
    });
    expect(warranty.reply).toContain("Omega Seamaster Diver 300M");
    expect(warranty.reply).toMatch(/1 жилийн баталгаатай/);
    expect(warranty.reply).not.toMatch(/has a 1 year warranty/);
  });

  it("keeps payment methods, sold-out colors, and foreign delivery fallbacks exact", async () => {
    const cashOnly = translateReplyDeterministically("Payment is made on delivery in cash.", "mn");
    expect(cashOnly).toMatch(/бэлнээр/);
    expect(cashOnly).not.toMatch(/карт/);

    const cardOnly = translateReplyDeterministically("We accept card payment only.", "mn");
    expect(cardOnly).toMatch(/карт/);
    expect(cardOnly).not.toMatch(/бэлнээр|бэлэн/);

    const soldOut = translateReplyDeterministically(
      "Omega Seamaster Diver 300M comes in black and blue, blue is sold out.",
      "mn",
      [omega.name],
    );
    expect(soldOut).toContain("Omega Seamaster Diver 300M");
    expect(soldOut).toMatch(/хар/);
    expect(soldOut).toMatch(/цэнхэр/);
    expect(soldOut).toMatch(/дууссан|sold out/);
    expect(soldOut).not.toMatch(/Omega Seamaster Diver 300M бэлэн биш/);

    const delivery = "Delivery in the city is free. For the countryside, the customer pays the cargo fee.";
    expect(translateReplyDeterministically(delivery, "ko")).toMatch(/화물|배송/);
    expect(translateReplyDeterministically(delivery, "zh")).toMatch(/运费|配送/);
    expect(translateReplyDeterministically(delivery, "ja")).toMatch(/送料|配送/);
  });

  it("separates an order sentence that has no final period from the site line", async () => {
    const mongolian = await runAiSellerTurn({
      text: "Яаж захиалах вэ?",
      catalog: [omega],
      turns: [{ role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." }],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M бэлэн байна. Та захиалах бол хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй",
        handoff: null,
      }),
    });
    expect(mongolian.reply).toContain("үлдээгээрэй. Сайтаас ч захиалж болно: https://vault13-six.vercel.app/watches");
    expect(mongolian.reply).not.toMatch(/үлдээгээрэй Сайтаас/);

    const withPeriod = await runAiSellerTurn({
      text: "Яаж захиалах вэ?",
      catalog: [omega],
      turns: [{ role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." }],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M бэлэн байна. Та захиалах бол хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.",
        handoff: null,
      }),
    });
    expect(withPeriod.reply).toContain("үлдээгээрэй. Сайтаас ч захиалж болно:");
    expect(withPeriod.reply).not.toContain("үлдээгээрэй..");

    const switched = [
      {
        first: "가격이 얼마인가요?",
        second: "재고 있나요?",
        reply: "Omega Seamaster Diver 300M 재고가 있습니다. 주문하시려면 배송 주소와 전화번호를 남겨 주세요",
        joined: "남겨 주세요. 여기에서 주문할 수도 있습니다:",
      },
      {
        first: "How much is the Omega?",
        second: "Do you have it in stock?",
        reply: "Omega Seamaster Diver 300M is in stock. If you want to order, please leave your delivery address and phone number",
        joined: "phone number. You can also order at",
      },
      {
        first: "多少钱？",
        second: "有货吗？",
        reply: "Omega Seamaster Diver 300M 有货。如果要订购，请留下送货地址和电话号码",
        joined: "电话号码。 也可以在这里订购：",
      },
      {
        first: "いくらですか？",
        second: "在庫はありますか？",
        reply: "Omega Seamaster Diver 300M は在庫があります。注文する場合は、配送先住所と電話番号を残してください",
        joined: "ください。 こちらからも注文できます:",
      },
    ] as const;
    for (const item of switched) {
      const turn = await runAiSellerTurn({
        text: item.second,
        turns: [
          { role: "customer", text: item.first },
          { role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." },
        ],
        catalog: [omega],
        complete: async () => JSON.stringify({ reply: item.reply, handoff: null }),
      });
      expect(turn.reply).not.toContain(item.joined);
      expect(turn.reply).not.toContain("https://vault13-six.vercel.app/watches");
      expect(turn.reply).not.toMatch(/хаяг|address|주소|地址|住所/i);
    }
  });

  it("does not add a Latin period after Chinese or Japanese punctuation", async () => {
    const chinese = await runAiSellerTurn({
      text: "有货吗？",
      turns: [
        { role: "customer", text: "多少钱？" },
        { role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." },
      ],
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M 有货。",
        handoff: null,
      }),
    });
    expect(chinese.reply).toContain("有货。");
    expect(chinese.reply).not.toContain("如果要订购，请留下送货地址和电话号码。");
    expect(chinese.reply).not.toContain("。.");
    expect(chinese.reply).not.toContain("。。");

    const japanese = await runAiSellerTurn({
      text: "在庫はありますか？",
      turns: [
        { role: "customer", text: "いくらですか？" },
        { role: "bot", text: "Omega Seamaster Diver 300M 350,000₮." },
      ],
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M は在庫があります。",
        handoff: null,
      }),
    });
    expect(japanese.reply).toContain("あります。");
    expect(japanese.reply).not.toContain("注文する場合は、配送先住所と電話番号を残してください。");
    expect(japanese.reply).not.toContain("。.");
    expect(japanese.reply).not.toContain("。。");
  });

  it("hands off when an English reply cannot be translated into Mongolian", async () => {
    const turn = await runAiSellerTurn({
      text: "дараагийн бараа хэзээ ирэх вэ",
      catalog: [omega],
      turns: [{ role: "bot", text: "Сайн байна уу." }],
      complete: async (request) => {
        const payload = JSON.parse(request.user) as { translate?: boolean };
        if (payload.translate) return null;
        return JSON.stringify({
          reply: "The next shipment arrives next week.",
          handoff: null,
        });
      },
    });
    expect(turn.reply).toBe(STAFF_HANDOFF);
    expect(turn.reply).toContain("Би таныг ажилтантай холболоо, хариу өгтөл түр хүлээнэ үү");
    expect(turn.handoff).not.toBeNull();
    expect(turn.reply).not.toMatch(/next shipment|next week/i);
  });

  it("translates short English replies in a Mongolian chat and does not replace them with another question", async () => {
    const failingComplete = (reply: string) => async (request: { system: string; user: string }) => {
      const payload = JSON.parse(request.user) as { translate?: boolean };
      if (payload.translate) return null;
      return JSON.stringify({ reply, handoff: null });
    };
    const turns = [{ role: "bot" as const, text: "Сайн байна уу." }];

    const yes = await runAiSellerTurn({
      text: "тийм үү",
      catalog: [omega],
      turns,
      complete: failingComplete("Yes."),
    });
    expect(yes.reply).toBe("Тийм.");
    expect(yes.reply).not.toMatch(/Yes/i);
    expect(yes.handoff).toBeNull();

    const ok = await runAiSellerTurn({
      text: "тийм үү",
      catalog: [omega],
      turns,
      complete: failingComplete("OK"),
    });
    expect(ok.reply).toBe("За.");
    expect(ok.reply).not.toMatch(/\bOK\b/);
    expect(ok.handoff).toBeNull();

    const sure = await runAiSellerTurn({
      text: "тийм үү",
      catalog: [omega],
      turns,
      complete: failingComplete("Sure!"),
    });
    expect(sure.reply).toBe("За.");
    expect(sure.reply).not.toMatch(/Sure|аль загвар/i);
    expect(sure.handoff).toBeNull();

    const price = await runAiSellerTurn({
      text: "тийм үү",
      catalog: [omega],
      turns,
      complete: failingComplete("Omega Seamaster Diver 300M 350,000₮."),
    });
    expect(price.reply).toContain("Omega Seamaster Diver 300M");
    expect(price.reply).toContain("350,000₮");
    expect(price.handoff).toBeNull();

    const brand = await runAiSellerTurn({
      text: "тийм үү",
      catalog: [omega],
      turns,
      complete: failingComplete("Tissot PRX"),
    });
    expect(brand.reply).toContain("Tissot PRX");
    expect(brand.handoff).toBeNull();

    const latin = await runAiSellerTurn({
      text: "тийм үү",
      catalog: [omega],
      turns,
      complete: failingComplete("Omega Seamaster Diver 300M belen baina."),
    });
    expect(latin.reply).toContain("Omega Seamaster Diver 300M");
    expect(latin.reply).toMatch(/бэлэн байна/);
    expect(latin.handoff).toBeNull();

    for (const reply of ["Tiim.", "Za", "Bayrlalaa.", "Bayna", "Zahialah uu", "baina", "bayna", "zahialah", "zahialakh", "bolno", "bgaa", "bn", "bnu", "une", "hed", "sain", "bayrlalaa", "tiim", "Margash", "Odoo", "Buruu", "Zuitei", "Oilgoloo", "Uuchlaarai", "Bayarlalaa", "Mendee", "Bolon", "Hariu", "Medehgui"]) {
      const kept = await runAiSellerTurn({
        text: "тийм үү",
        catalog: [omega],
        turns,
        complete: failingComplete(reply),
      });
      if (reply === "baina") expect(kept.reply).toBe("байна");
      else expect(kept.reply).toBe("Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?");
      expect(kept.handoff).toBeNull();
      expect(kept.reply).not.toBe(STAFF_HANDOFF);
    }

    const englishHandoffs = [
      "Confirm", "confirm", "Unavailable", "Restocked",
      "Understood", "Noted", "Cheers", "Exactly", "Indeed", "Confirmed", "Received",
      "Discontinued", "Pending", "Processing", "Shipped", "Delivered", "Reserved",
      "Approved", "Valid", "Ready", "Wrong", "Genuine", "Original", "Waterproof",
      "Dunno", "Kinda", "Gonna", "Wanna",
      "Alrighty", "Okie", "Thx", "Pls", "BRB", "ASAP", "FYI", "idk", "lol", "K", "Np", "Ty",
    ];
    for (const reply of englishHandoffs) {
      const turn = await runAiSellerTurn({
        text: "тийм үү",
        catalog: [omega],
        turns,
        complete: failingComplete(reply),
      });
      expect(turn.reply).toBe(STAFF_HANDOFF);
      expect(turn.reply).not.toBe(reply);
      expect(turn.reply).not.toBe("Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?");
    }

    const unchangedLatin: [string, string][] = [
      ["Tiim.", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Za", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Bayrlalaa.", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Margash", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Odoo", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Bayarlalaa", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Medehgui", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Medehgui ee", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Tiim ee", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Zugeer ee", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Tiim shuu", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Za aa", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Bolno oo", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Baina uu dee", "Байна уу дээ"],
      ["Ter ni", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Bas baina", "Бас байна"],
      ["Neg ni", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Hun", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Har ungu", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Tsagaan", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Bas", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Sain", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Ene", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Ene baina", "Энэ байна"],
      ["Baina uu", "Байна уу"],
      ["Hurgelt unegui", "Хүргэлт үнэгүй"],
      ["Omega.", "Omega."],
      ["Tissot PRX", "Tissot PRX"],
      ["Seiko 5 Sports", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Julius", "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"],
      ["Rolex Datejust", "Rolex Datejust"],
      ["Hugo Boss", "Hugo Boss"],
      ["Casio", "Casio"],
      ["TOMI", "TOMI"],
      ["PRX bnu", "Tissot PRX Powermatic 80 — 300,000₮."],
      ["Omega 350k", "Omega 350,000₮"],
    ];
    for (const [reply, expected] of unchangedLatin) {
      const turn = await runAiSellerTurn({
        text: "тийм үү",
        catalog: [omega],
        turns,
        complete: failingComplete(reply),
      });
      if (expected.includes("₮")) {
        expect(turn.reply).toBe(expected + " Хотын А бүсэд хүргэлт үнэгүй. А бүсээс гадуур 8,000₮. Хүргэлтийн цагаа тохирч болно.");
      } else expect(turn.reply).toBe(expected);
      expect(turn.reply).not.toBe(STAFF_HANDOFF);
    }

    for (const reply of ["Yep", "Of course", "Cool", "Great", "Alright", "Sorry", "Welcome"]) {
      const turn = await runAiSellerTurn({
        text: "тийм үү",
        catalog: [omega],
        turns,
        complete: failingComplete(reply),
      });
      expect(turn.reply).not.toBe("Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?");
      expect(turn.reply).not.toMatch(new RegExp(reply.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
      expect(
        turn.reply === STAFF_HANDOFF
        || /[А-Яа-яӨөҮү]/.test(turn.reply),
      ).toBe(true);
    }
  });
});

it.each([
  ["Хүргэлт байгаа юу ?", "Хотын А бүсэд хүргэлт үнэгүй"],
  ["hurgelt bga yu", "Хотын А бүсэд хүргэлт үнэгүй"],
  ["Өөр хэмжээтэй нь байдаг уу?", "диаметр"],
  ["Цэвэр ган байна уу?", "904L"],
  ["Баттай цэвэр ган байгаа ээ.", "904L"],
])("answers %s without a guessed model", async (text, expected) => {
  const result = await runAiSellerTurn({ text, catalog: [omega], complete: null });
  expect(result.reply).toContain(expected);
  expect(result.handoff).toBeNull();
});

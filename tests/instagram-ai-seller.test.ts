import { afterEach, describe, expect, it, vi } from "vitest";
import { createShopAi, SELLER_TEMPERATURE } from "@/lib/instagram/ai";
import type { BotProduct } from "@/lib/instagram/catalog";
import { SOFT_ORDER_CTA } from "@/lib/instagram/faq";
import {
  ASK_PHOTO_MODEL,
  ASK_WHICH_WATCH,
  describeCustomerPhoto,
  directWatchIntro,
  guardSellerReply,
  loadVaultKnowledge,
  runAiSellerTurn,
  sellerSystemPrompt,
  sellerUserPayload,
  STAFF_LINE,
} from "@/lib/instagram/seller-turn";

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

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AI seller replies", () => {
  it("puts the knowledge file and the follow-up turns into the prompt", () => {
    const knowledge = loadVaultKnowledge();
    expect(knowledge).toContain("Latest owner-confirmed facts");
    expect(knowledge).toContain("Omega Seamaster Diver 300M");
    const system = sellerSystemPrompt(knowledge);
    expect(system).toContain("Omega Seamaster Diver 300M");
    expect(system).toContain("https://vault13-six.vercel.app/watches");
    expect(system).toContain("Та захиалах бол хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.");
    expect(system).toContain("Do not ask the customer to confirm");
    expect(system).toContain("first reply that introduces a watch");
    expect(knowledge).toContain("Do not ask \"байж магадгүй\"");
    expect(knowledge).toContain("https://vault13-six.vercel.app/watches");
    expect(knowledge).not.toContain("vault13-production.up.railway.app");
    expect(knowledge).toContain("Customer-service guidelines (owner, 2026-12-20)");
    expect(knowledge).toContain("Trust > Short-term Sales");
    expect(knowledge).toContain("Confirmed watch models (Rolex models, Tissot PRX, Omega, Casio, TOMI, BOSS): 904L steel + sapphire glass.");
    expect(knowledge).toContain("Do not automatically apply 904L or sapphire to a new or unconfirmed product.");
    expect(knowledge).toContain("Хотын А бүсэд хүргэлт үнэгүй");
    expect(knowledge).toContain("8,000₮");
    expect(knowledge).not.toContain("Never quote a delivery fee");
    expect(system).toContain("Delivery is free in Ulaanbaatar's A zone and 8,000₮ outside the A zone.");
    expect(system).not.toContain("Never quote a delivery fee number");
    expect(system).toContain("Customer-service guidelines (owner, 2026-12-20)");
    expect(system).toContain("Default language is Mongolian Cyrillic");
    const user = sellerUserPayload({
      text: "Ямар механизмтай вэ?",
      turns: [
        { role: "customer", text: "Rolex Submariner хэд вэ?" },
        { role: "bot", text: "Rolex Submariner Black — 250,000₮." },
      ],
      catalog: [omega],
    });
    expect(user).toContain("Rolex Submariner хэд вэ?");
    expect(user).toContain("Ямар механизмтай вэ?");
    expect(user).toContain("350000");
  });

  it("sends a price question through the model and keeps a known price", async () => {
    const turn = await runAiSellerTurn({
      text: "Omega хэд вэ?",
      catalog: [],
      complete: async (request) => {
        expect(request.system).toContain("Latest owner-confirmed facts");
        expect(request.user).toContain("Omega хэд вэ?");
        return JSON.stringify({
          reply: "Omega Seamaster Diver 300M 350,000₮, бэлэн байна.",
          handoff: null,
          order: null,
        });
      },
    });
    expect(turn.reply).toContain("350,000₮");
    expect(turn.reply).not.toMatch(/эзэн/i);
    expect(turn.handoff).toBeNull();
  });

  it("replaces an invented price, an эзэн line, and a failed or missing model with the staff handoff", async () => {
    const invented = await runAiSellerTurn({
      text: "Omega хэд вэ?",
      catalog: [],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M 999,000₮.",
        handoff: null,
      }),
    });
    expect(invented.reply).toBe(STAFF_LINE);
    expect(invented.handoff?.reason).toBe("unanswered");
    expect(invented.reply).not.toMatch(/эзэн/i);

    const ownerWord = await runAiSellerTurn({
      text: "хэн бэ?",
      catalog: [],
      complete: async () => JSON.stringify({ reply: "Эзэн тантай холбогдоно.", handoff: null }),
    });
    expect(ownerWord.reply).toBe(STAFF_LINE);
    expect(ownerWord.reply).not.toMatch(/эзэн/i);

    const off = await runAiSellerTurn({ text: "Omega хэд вэ?", catalog: [], complete: null });
    expect(off.reply).toBe(STAFF_LINE);
    expect(off.handoff).not.toBeNull();

    const failed = await runAiSellerTurn({
      text: "Omega хэд вэ?",
      catalog: [],
      complete: async () => {
        throw new Error("timeout");
      },
    });
    expect(failed.reply).toBe(STAFF_LINE);
    expect(failed.handoff?.reason).toBe("unanswered");
  });

  it("asks the seller model at temperature 0.4", async () => {
    vi.stubEnv("AI_PROVIDER", "xai");
    vi.stubEnv("AI_API_KEY", "test-key");
    vi.stubEnv("AI_BASE_URL", "https://api.x.ai/v1");
    let temperature = -1;
    vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
      temperature = JSON.parse(String(init?.body)).temperature;
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ reply: "За.", handoff: null }) } }],
      });
    });
    const ai = createShopAi();
    expect(await ai!.sellerReply({ system: "sys", user: "user" })).toContain("За");
    expect(temperature).toBe(SELLER_TEMPERATURE);
    expect(guardSellerReply("За.", new Set(), "q")).toBeNull();
    expect(guardSellerReply("А бүсээс гадуур 8,000₮.", new Set([8000]), "q")).toBeNull();
    expect(guardSellerReply("Хүргэлт 15,000₮.", new Set([15000]), "q")).not.toBeNull();
  });

  it("formats the first price without an order ask", async () => {
    const prx: BotProduct = {
      ...omega,
      id: 4,
      name: "Tissot PRX Powermatic 80 Blue",
      price: 300000,
    };
    const turn = await runAiSellerTurn({
      text: "Mhn",
      turns: [{
        role: "bot",
        text: "Зураг дээр TISSOT PRX POWERMATIC 80 BLUE байж магадгүй байна. Энэ мөн үү?",
      }],
      catalog: [prx],
      complete: async () => JSON.stringify({
        reply: "TISSOT PRX POWERMATIC 80 BLUE — 300000₮. Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.",
        handoff: null,
        order: null,
      }),
    });
    expect(turn.reply).toContain("TISSOT PRX POWERMATIC 80 BLUE");
    expect(turn.reply).toContain("300,000₮");
    expect(turn.reply).not.toContain("300000₮");
    expect(turn.reply).not.toContain(SOFT_ORDER_CTA);
    expect(turn.reply).not.toContain("Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй");
    expect(turn.reply).not.toContain("https://vault13-six.vercel.app/watches");
    expect(turn.handoff).toBeNull();
  });

  it("keeps the first product reply to the price even when the customer says they want to buy", async () => {
    const turn = await runAiSellerTurn({
      text: "авъя",
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M — 350,000₮. Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.",
        handoff: null,
      }),
    });
    expect(turn.reply).toContain("350,000₮");
    expect(turn.reply).not.toContain("Хүргүүлэх хаяг");
    expect(turn.reply).not.toContain("https://vault13-six.vercel.app/watches");
    expect(turn.handoff).toBeNull();
  });

  it("asks for the address on the turn after the price when the customer wants to buy", async () => {
    const turn = await runAiSellerTurn({
      text: "авъя",
      turns: [{ role: "bot", text: "Omega Seamaster Diver 300M — 350,000₮." }],
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M — 350,000₮.",
        handoff: null,
      }),
    });
    expect(turn.reply).toContain("Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.");
    expect(turn.reply).not.toContain("Та захиалах бол");
    expect(turn.reply).toContain("https://vault13-six.vercel.app/watches");
    expect(turn.handoff).toBeNull();
  });

  it("asks which watch instead of handing off an ambiguous ene baigaa yu", async () => {
    const turn = await runAiSellerTurn({
      text: "ene baigaa yu",
      catalog: [],
      complete: async () => JSON.stringify({
        reply: STAFF_LINE,
        handoff: { reason: "unanswered" },
      }),
    });
    expect(turn.reply).toContain(ASK_WHICH_WATCH);
    expect(turn.reply.startsWith("Сайн байна уу")).toBe(true);
    expect(turn.reply).not.toContain("ажилтантай холболоо");
    expect(turn.handoff).toBeNull();
  });

  it("asks for the model instead of handing off an unidentified photo", async () => {
    const turn = await runAiSellerTurn({
      text: "",
      photoNote: "Customer sent a photo. The watch was not identified; ask for the product name and do not guess.",
      catalog: [],
      complete: async () => JSON.stringify({
        reply: STAFF_LINE,
        handoff: { reason: "unanswered" },
      }),
    });
    expect(turn.reply).toContain(ASK_PHOTO_MODEL);
    expect(turn.reply.startsWith("Сайн байна уу")).toBe(true);
    expect(turn.handoff).toBeNull();
  });
});

const pepsi: BotProduct = {
  ...omega,
  id: 8,
  name: "Rolex GMT-Master II Pepsi",
  price: 250000,
};

const pepsiNote = "Customer photo matches the live catalog item Rolex GMT-Master II Pepsi. This watch is identified. Answer immediately with its full model name, short confirmed specs, and formatted price. Do not ask the customer to confirm.";

describe("recognized watch photos", () => {
  it("treats one confident catalog match as identified and a weak or split photo as a question", () => {
    const sure = describeCustomerPhoto({
      modelId: "rolex-gmt-pepsi",
      confidence: 0.91,
      otherWatch: false,
      otherName: null,
    }, [pepsi]);
    expect(sure.identified).toBe(true);
    expect(sure.productId).toBe(pepsi.id);
    expect(sure.note).toContain("This watch is identified");
    expect(sure.note).not.toMatch(/confirm the model|may be that item/i);

    const weak = describeCustomerPhoto({
      modelId: "rolex-gmt-pepsi",
      confidence: 0.42,
      otherWatch: false,
      otherName: null,
    }, [pepsi]);
    expect(weak.identified).toBe(false);
    expect(weak.note).toContain("was not identified");

    const split = describeCustomerPhoto({
      modelId: null,
      confidence: 0.64,
      otherWatch: false,
      otherName: null,
      candidates: ["rolex-submariner-black", "rolex-submariner-green"],
    }, []);
    expect(split.identified).toBe(false);
    expect(split.note).toContain("Rolex Submariner Black");
    expect(split.note).toContain("Rolex Submariner Green");
    expect(split.note).toContain("Ask which model");
  });

  it("answers a recognized photo with specs and price and no confirmation or order ask", async () => {
    const turn = await runAiSellerTurn({
      text: "",
      photoNote: pepsiNote,
      catalog: [pepsi],
      complete: async () => JSON.stringify({
        reply: "Зураг чинь Rolex GMT-Master II Pepsi байж магадгүй юм. Үүнийг баталгаажуулж хэлээч?",
        handoff: null,
        order: null,
      }),
    });
    expect(turn.reply).toContain("Сайн байна уу");
    expect(turn.reply).toContain(directWatchIntro(pepsi.name, pepsi.price));
    expect(turn.reply).toContain("Rolex GMT-Master II Pepsi");
    expect(turn.reply).toContain("904L ган");
    expect(turn.reply).toContain("сафир шил");
    expect(turn.reply).toContain("хотын А бүсэд үнэгүй хүргэлт");
    expect(turn.reply).toContain("250,000₮");
    expect(turn.reply).not.toMatch(/байж магадгүй|баталгаажуул|автомат|кварц|эзэн/i);
    expect(turn.reply).not.toContain(SOFT_ORDER_CTA);
    expect(turn.reply).not.toContain("Хүргүүлэх хаяг");
    expect(turn.reply).not.toContain("https://vault13-six.vercel.app/watches");
    expect(turn.handoff).toBeNull();
  });

  it("keeps a grounded photo reply and still withholds the order ask", async () => {
    const turn = await runAiSellerTurn({
      text: "",
      photoNote: pepsiNote,
      catalog: [pepsi],
      complete: async () => JSON.stringify({
        reply: "Rolex GMT-Master II Pepsi — 904L ган, сафир шилтэй, хотын А бүсэд үнэгүй хүргэлт. 250,000₮. Та захиалах бол хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй. Сайтаас ч захиалж болно: https://vault13-six.vercel.app/watches",
        handoff: null,
      }),
    });
    expect(turn.reply).toContain("Rolex GMT-Master II Pepsi");
    expect(turn.reply).toContain("904L ган");
    expect(turn.reply).toContain("250,000₮");
    expect(turn.reply).not.toContain(SOFT_ORDER_CTA);
    expect(turn.reply).not.toContain("https://vault13-six.vercel.app/watches");
    expect(turn.handoff).toBeNull();
  });

  it("does not ask for contacts or push a link on a simple acknowledgement", async () => {
    const turn = await runAiSellerTurn({
      text: "tiim ee",
      turns: [{ role: "bot", text: directWatchIntro(pepsi.name, pepsi.price) }],
      catalog: [pepsi],
      context: {
        currentProductId: pepsi.id,
        lastIntent: "availability",
        mediaEvidence: {
          attachmentTypes: ["image"],
          observations: [pepsiNote],
          candidateProductIds: [pepsi.id],
          confidence: 0.91,
        },
        confirmed: {},
        assumptions: {},
      },
      complete: async (request) => {
        expect(request.user).toContain(`"currentProductId":${pepsi.id}`);
        return JSON.stringify({
          reply: "Rolex GMT-Master II Pepsi бэлэн байна.",
          handoff: null,
        });
      },
    });
    expect(turn.reply).toContain("Rolex GMT-Master II Pepsi");
    expect(turn.reply).not.toContain(SOFT_ORDER_CTA);
    expect(turn.reply).not.toContain("https://vault13-six.vercel.app/watches");
    expect(turn.reply.replaceAll(SOFT_ORDER_CTA, "")).not.toContain("Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй");
    expect(turn.handoff).toBeNull();
  });
});

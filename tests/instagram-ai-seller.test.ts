import { afterEach, describe, expect, it, vi } from "vitest";
import { createShopAi, SELLER_TEMPERATURE } from "@/lib/instagram/ai";
import type { BotProduct } from "@/lib/instagram/catalog";
import {
  ASK_PHOTO_MODEL,
  ASK_WHICH_WATCH,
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
    expect(knowledge).toContain("https://vault13-six.vercel.app/watches");
    expect(knowledge).not.toContain("vault13-production.up.railway.app");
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
  });

  it("softens a model confirmation and formats the price", async () => {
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
    expect(turn.reply).toContain("Та захиалах бол хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.");
    expect(turn.reply).toContain("https://vault13-six.vercel.app/watches");
    expect(turn.reply.replaceAll("Та захиалах бол хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.", ""))
      .not.toContain("Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй");
    expect(turn.handoff).toBeNull();
  });

  it("keeps a direct address ask after the customer says they want to buy", async () => {
    const turn = await runAiSellerTurn({
      text: "авъя",
      catalog: [omega],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M — 350,000₮. Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.",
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
    expect(turn.reply).toBe(ASK_WHICH_WATCH);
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
    expect(turn.reply).toBe(ASK_PHOTO_MODEL);
    expect(turn.handoff).toBeNull();
  });
});

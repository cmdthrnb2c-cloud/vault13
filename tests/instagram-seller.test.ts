import { afterEach, describe, expect, it, vi } from "vitest";
import { createShopAi } from "@/lib/instagram/ai";
import type { BotProduct } from "@/lib/instagram/catalog";
import { aiReplyRejection, LOCATION_ANSWER, sellerFactSheet } from "@/lib/instagram/faq";
import { planTurn } from "@/lib/instagram/plan";
import { runCustomerTurn } from "@/lib/instagram/turn";

const omega: BotProduct = {
  id: 10,
  name: "OMEGA SEAMASTER",
  category: "WATCHES",
  price: 350000,
  image: "",
  images: [],
  description: "300м усны хамгаалалттай дайвер цаг.",
  stock: 5,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [],
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("owner follow-ups stay human", () => {
  it("answers where to look without adding an owner handoff line", () => {
    const turn = planTurn({
      text: "ochij uzwel haana we",
      draft: {},
      catalog: [omega],
      alreadyHandedOff: true,
    });
    expect(turn.reply).toBe(LOCATION_ANSWER);
    expect(turn.reply).toContain("97078707");
    expect(turn.reply).not.toContain("Эзэн тантай холбогдоно");
  });

  it("lists black watches instead of a stray word, and does not add the owner line", () => {
    const black: BotProduct = {
      ...omega,
      id: 11,
      name: "TOMI BLACK",
      variants: [{
        color: "Black",
        images: [],
        availability: "IN_STOCK",
        sizes: [{ size: "OS", stock: 2 }],
      }],
    };
    const white: BotProduct = { ...omega, id: 12, name: "TOMI WHITE", description: "цагаан" };
    const turn = planTurn({
      text: "tanaid har ungiin tsag baina uu",
      draft: {},
      catalog: [black, white],
      alreadyHandedOff: true,
    });
    expect(turn.reply).toContain("TOMI BLACK");
    expect(turn.reply).not.toContain("TOMI WHITE");
    expect(turn.reply).not.toContain("«унгийн»");
    expect(turn.reply).not.toContain("олдсонгүй");
    expect(turn.reply).not.toContain("Эзэн тантай холбогдоно");
  });

  it("does not answer a complaint about the word owner with another owner line", () => {
    const turn = planTurn({
      text: "bi chamaas ezen gedeg tsag asuugaagushd",
      draft: {},
      catalog: [omega],
      alreadyHandedOff: true,
    });
    expect(turn.reply).toContain("цагны нэр биш");
    expect(turn.reply).not.toContain("олдсонгүй");
    expect(turn.reply).not.toContain("97078707");
    expect(turn.reply).not.toContain("Эзэн тантай холбогдоно");
  });

  it("answers a visit-time question with the location and the phone, not a catalog", () => {
    for (const text of ["margaash hedees neeh", "margaash hedees ochij uzej boloh we"]) {
      const turn = planTurn({ text, draft: {}, catalog: [omega] });
      expect(turn.reply).toBe(LOCATION_ANSWER);
      expect(turn.reply).toContain("97078707");
      expect(turn.reply).not.toContain("OMEGA");
      expect(turn.reply).not.toMatch(/\d{1,2}:\d{2}/);
    }
  });

  it("does not treat which owner as a missing product", () => {
    const turn = planTurn({
      text: "ymr ezen",
      draft: {},
      catalog: [omega],
      lastReply: LOCATION_ANSWER,
    });
    expect(turn.reply).toContain("97078707");
    expect(turn.reply).not.toContain("олдсонгүй");
    expect(turn.reply).not.toContain("«эзэн»");
  });
});

describe("a recommendation is answered as a whole message", () => {
  const watches: BotProduct[] = [1, 2, 3, 4].map((id) => ({
    ...omega,
    id,
    name: `WATCH ${id}`,
    price: 250000 + id * 1000,
    stock: id,
  }));

  it("does not send the location script when the customer also asks for a model", async () => {
    const written = "23 настай офисын хүнд WATCH 1 251000₮ зүгээр шүү. Ямар хэв маяг таалагддаг вэ?";
    const turn = await runCustomerTurn({
      text: "Zaa bayrlalaa margaash holbgdy 23 nastai office in ajiltand ymr zagwar zugeer we",
      draft: {},
      catalog: watches,
      placeOrder: async () => {
        throw new Error("A recommendation must not place an order.");
      },
      compose: async () => written,
    });
    expect(turn.reply).toBe(written);
    expect(turn.reply).not.toContain("биет дэлгүүргүй");
  });

  it("allows an age and does not dump the catalog when the fact check passes", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const written = "23 настай хүнд WATCH 2 252000₮ таарна. Ямар хэв маяг вэ?";
    const turn = await runCustomerTurn({
      text: "23n nastaj hund ymar zagwar tohiroh we",
      draft: {},
      catalog: watches,
      placeOrder: async () => {
        throw new Error("A recommendation must not place an order.");
      },
      compose: async () => written,
    });
    expect(turn.reply).toBe(written);
    expect(turn.reply).not.toContain("WATCH 4");
    expect(warn.mock.calls.flat().join(" ")).not.toContain("rewrite_failed_fact_check");
  });

  it("retries once naming the bad price, then suggests only a few real models", async () => {
    const feedback: Array<string | null> = [];
    const turn = await runCustomerTurn({
      text: "23n nastaj hund ymar zagwar tohiroh we",
      draft: {},
      catalog: watches,
      placeOrder: async () => {
        throw new Error("A rejected reply must not place an order.");
      },
      compose: async (input) => {
        feedback.push(input.feedback);
        return "Энэ цаг 999999₮.";
      },
    });
    expect(feedback).toHaveLength(2);
    expect(feedback[1]).toContain("price:999999");
    expect(turn.reply).toContain("WATCH 1");
    expect(turn.reply).toContain("251,000");
    expect(turn.reply).toContain("Ямар хэв маяг");
    expect(turn.reply).not.toContain("WATCH 4");
    expect(turn.reply).not.toContain("999999");
    expect(turn.reply).not.toContain("биет дэлгүүргүй");
  });

  it("rejects only a wrong price, stock, phone, account, or forbidden claim", () => {
    const allowed = {
      prices: [350000],
      stocks: [5],
      phones: ["97078707"],
      accounts: ["340005005048408917"],
    };
    expect(aiReplyRejection("23 настай, POWERMATIC 80 зүгээр.", allowed)).toBeNull();
    expect(aiReplyRejection("Үнэ 350000₮, 5 ширхэг бэлэн. 97078707.", allowed)).toBeNull();
    expect(aiReplyRejection("А бүсээс гадуур 8,000₮.", { ...allowed, prices: [350000, 8000] })).toBeNull();
    expect(aiReplyRejection("Үнэ 999999₮.", allowed)).toBe("price:999999");
    expect(aiReplyRejection("12 ширхэг үлдсэн.", allowed)).toBe("stock:12");
    expect(aiReplyRejection("Утас 99112233.", allowed)).toBe("phone:99112233");
    expect(aiReplyRejection("Данс 1111222233334444.", allowed)).toBe("account:1111222233334444");
    expect(aiReplyRejection("Албан ёсны оригинал.", allowed)).toBe("forbidden_claim");
  });
});

describe("the seller model writes the reply from facts", () => {
  it("keeps a quality answer and a real catalog price, and drops an invented price", async () => {
    const quality = await runCustomerTurn({
      text: "her chanartai we",
      draft: {},
      catalog: [omega],
      placeOrder: async () => {
        throw new Error("A quality question must not place an order.");
      },
      compose: async () => "Манай цагнууд 904L зэвэрдэггүй ган их биетэй. Sapphire шилтэй. Механик уу, зайтай юу?",
    });
    expect(quality.reply).toContain("904L");
    expect(quality.reply).toContain("Sapphire");
    expect(quality.reply).not.toContain("хөлс, чийгэнд");

    const price = await runCustomerTurn({
      text: "omega",
      draft: {},
      catalog: [omega],
      placeOrder: async () => {
        throw new Error("A price question must not place an order.");
      },
      compose: async ({ facts }) => {
        expect(facts).toContain("350000");
        expect(facts).toContain("97078707");
        return "OMEGA SEAMASTER 350000 төгрөг, 5 ширхэг бэлэн. Өөр загвар үзье юу?";
      },
    });
    expect(price.reply).toContain("350000");
    expect(price.reply).toContain("5");

    let attempts = 0;
    const invented = await runCustomerTurn({
      text: "patek bgaa yu",
      draft: {},
      catalog: [omega],
      placeOrder: async () => {
        throw new Error("An unknown brand must not place an order.");
      },
      compose: async () => {
        attempts += 1;
        return "Энэ цаг 999999 төгрөг.";
      },
    });
    expect(attempts).toBe(2);
    expect(invented.reply).toContain("олдсонгүй");
    expect(invented.reply).not.toContain("999999");
  });

  it("uses the canned reply when the model is down", async () => {
    const turn = await runCustomerTurn({
      text: "omega",
      draft: {},
      catalog: [omega],
      placeOrder: async () => {
        throw new Error("A fallback must not place an order.");
      },
      compose: async () => {
        throw new Error("timeout");
      },
    });
    expect(turn.reply).toContain("350");
    expect(turn.reply).not.toContain("999999");
  });
});

describe("xAI slot extraction", () => {
  function grokEnv() {
    vi.stubEnv("AI_PROVIDER", "xai");
    vi.stubEnv("AI_API_KEY", "test-key");
    vi.stubEnv("AI_MODEL", "grok-4.20-non-reasoning");
  }

  it("reads JSON from a text part wrapped in a fence", async () => {
    grokEnv();
    vi.stubGlobal("fetch", async () => Response.json({
      choices: [{
        message: {
          content: [{ type: "text", text: "```json\n{\"intent\":\"greet\"}\n```" }],
        },
      }],
    }));
    const ai = createShopAi();
    expect((await ai!.extractSlots("sain uu", {}, [omega]))?.intent).toBe("greet");
  });

  it("asks for JSON with no tools after a catalog tool call", async () => {
    grokEnv();
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      bodies.push(body);
      if (bodies.length === 1) {
        return Response.json({
          choices: [{
            message: {
              content: null,
              tool_calls: [{
                id: "call-1",
                type: "function",
                function: { name: "search_catalog", arguments: JSON.stringify({ query: "omega" }) },
              }],
            },
          }],
        });
      }
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ intent: "price", productQuery: "OMEGA SEAMASTER" }) } }],
      });
    });
    const ai = createShopAi();
    const priced = await ai!.extractSlots("omega", {}, [omega]);
    expect(bodies[1]?.tool_choice).toBeUndefined();
    expect(bodies[1]?.tools).toBeUndefined();
    expect(bodies[1]?.response_format).toEqual({ type: "json_object" });
    for (const body of bodies) {
      if ("tool_choice" in body) expect(Array.isArray(body.tools) && (body.tools as unknown[]).length > 0).toBe(true);
    }
    expect(priced?.intent).toBe("price");
    for (const body of bodies) {
      if ("tool_choice" in body) {
        expect(Array.isArray(body.tools) && (body.tools as unknown[]).length > 0).toBe(true);
      }
    }
  });

  it("retries a 400 without response_format or tool_choice and logs the error body", async () => {
    grokEnv();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      bodies.push(body);
      if (bodies.length === 1) {
        return new Response("tool_choice is only allowed when tools are specified", { status: 400 });
      }
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ reply: "Сайн байна уу?" }) } }],
      });
    });
    const ai = createShopAi();
    expect(await ai!.composeReply({
      customerText: "sain uu",
      turns: [],
      facts: "97078707",
      feedback: null,
    })).toContain("Сайн");
    expect(bodies[0]?.response_format).toEqual({ type: "json_object" });
    expect(bodies[0]?.tool_choice).toBeUndefined();
    expect(bodies[0]?.tools).toBeUndefined();
    expect(bodies[1]?.response_format).toBeUndefined();
    expect(bodies[1]?.tool_choice).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      "[instagram] AI request failed: 400 tool_choice is only allowed when tools are specified",
    );
  });

  it("logs plain text as no JSON content", async () => {
    grokEnv();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", async () => Response.json({
      choices: [{ message: { content: "I am not sure what they want" } }],
    }));
    const ai = createShopAi();
    expect(await ai!.extractSlots("???", {}, [omega])).toBeNull();
    expect(warn).toHaveBeenCalledWith("[instagram] AI fallback", expect.objectContaining({
      reason: "no_usable_result",
      detail: "no_json_content",
      content: "I am not sure what they want",
    }));
    expect(sellerFactSheet([{ name: omega.name, price: omega.price, stock: omega.stock }])).toContain("350000");
  });
});

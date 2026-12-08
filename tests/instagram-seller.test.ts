import { afterEach, describe, expect, it, vi } from "vitest";
import { createShopAi } from "@/lib/instagram/ai";
import type { BotProduct } from "@/lib/instagram/catalog";
import { LOCATION_ANSWER, sellerFactSheet } from "@/lib/instagram/faq";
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
    expect(bodies[1]?.tool_choice).toBe("none");
    expect(bodies[1]?.response_format).toEqual({ type: "json_object" });
    expect(priced?.intent).toBe("price");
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

import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { aiFailureLogContext, createShopAi } from "@/lib/instagram/ai";
import type { BotProduct } from "@/lib/instagram/catalog";
import { formatMnt } from "@/lib/instagram/money";
import { parseCustomerMessage, parseModelSlots, type ModelSlots } from "@/lib/instagram/intent";
import { readInboundMessages } from "@/lib/instagram/payload";
import { instagramIdempotencyKey, planTurn } from "@/lib/instagram/plan";
import { verifyMetaSignature } from "@/lib/instagram/signature";
import { runCustomerTurn } from "@/lib/instagram/turn";
import { botMayReply, outboundWindow } from "@/lib/instagram/window";
import type { Draft } from "@/lib/instagram/types";

const jacket: BotProduct = {
  id: 7,
  name: "Washed Black Jacket",
  category: "JACKETS",
  price: 180000,
  image: "https://cdn.example.com/jacket.jpg",
  images: ["https://cdn.example.com/jacket.jpg", "https://cdn.example.com/jacket-2.jpg"],
  description: "Өвлийн хүрэм",
  stock: 3,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [
    {
      color: "Washed Black",
      images: ["https://cdn.example.com/jacket-black.jpg"],
      availability: "IN_STOCK",
      sizes: [
        { size: "M", stock: 2 },
        { size: "L", stock: 1 },
      ],
    },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function assertMongolian(reply: string) {
  expect(reply).toMatch(/[А-Яа-яӨөҮү]/);
  expect(reply).not.toMatch(/\b(hello|the price|available in|send me)\b/i);
}

function turnWithModel(text: string, draft: Draft, model: ModelSlots | null) {
  return runCustomerTurn({
    text,
    draft,
    catalog: [jacket],
    interpret: async () => model
      ? { ...model, confidence: model.confidence ?? 0.9 }
      : null,
    placeOrder: async () => {
      throw new Error("Model interpretation must not place an order.");
    },
  });
}

describe("the bot answers in Mongolian from the catalog", () => {
  it("understands English questions and does not invent a price", () => {
    expect(parseCustomerMessage("Hi").intent).toBe("greet");
    expect(parseCustomerMessage("How much?").intent).toBe("price");
    expect(parseCustomerMessage("Do you have black?").color).toBe("black");
    expect(parseCustomerMessage("What sizes are available?").intent).toBe("sizes");
    expect(parseCustomerMessage("Send me pictures").intent).toBe("pictures");
    expect(parseCustomerMessage("I want to buy this").intent).toBe("buy");

    const price = planTurn({ text: "How much?", draft: {}, catalog: [jacket] });
    assertMongolian(price.reply);
    expect(price.reply).toContain(formatMnt(180000));
    expect(price.reply).not.toContain("999");
    expect(price.order).toBeNull();

    const unknown = planTurn({ text: "How much is the ferrari?", draft: {}, catalog: [jacket] });
    assertMongolian(unknown.reply);
    expect(unknown.reply).toContain("каталогоос олдсонгүй");
    expect(unknown.reply).not.toMatch(/\d|эзэн/i);
    expect(unknown.handoff).toBeNull();

    const sizes = planTurn({ text: "What sizes are available?", draft: {}, catalog: [jacket] });
    expect(sizes.reply).toContain("M");
    expect(sizes.reply).toContain("2");
    expect(sizes.reply).toContain("L");
    expect(sizes.reply).toContain("1");

    const pictures = planTurn({ text: "Send me pictures", draft: {}, catalog: [jacket] });
    expect(pictures.images).toEqual([
      "https://cdn.example.com/jacket.jpg",
      "https://cdn.example.com/jacket-2.jpg",
    ]);
    expect(pictures.images.every((url) => url.startsWith("https://"))).toBe(true);
  });

  it("collects an order and keeps one idempotency key for a repeated yes", async () => {
    let draft: Draft = {};
    for (const text of ["I want to buy this", "black", "M", "1", "Болд", "99112233", "БЗД 5-р хороо", "энгийн"]) {
      const step = planTurn({ text, draft, catalog: [jacket] });
      expect(step.order).toBeNull();
      draft = step.draft;
    }
    expect(draft.awaiting).toBe("confirm");

    const calls: string[] = [];
    const placedOrderKeys = new Set<string>();
    let interpretations = 0;
    const placeOrder = async (order: { idempotencyKey: string }) => {
      calls.push(order.idempotencyKey);
      const duplicate = placedOrderKeys.has(order.idempotencyKey);
      placedOrderKeys.add(order.idempotencyKey);
      return { ok: true as const, id: 41, total: 180000, duplicate };
    };
    const interpret = async () => {
      interpretations += 1;
      return { intent: "decline" as const };
    };
    const first = await runCustomerTurn({
      text: "yes",
      draft,
      catalog: [jacket],
      placeOrder,
      interpret,
    });
    const retry = await runCustomerTurn({
      text: "yes",
      draft,
      catalog: [jacket],
      placeOrder,
      interpret,
    });
    expect(first.reply).toContain(formatMnt(180000));
    expect(first.reply).toContain("#41");
    expect(first.reply).toContain("Хүргэлт дээр төлнө");
    expect(first.reply).not.toContain("урьдчилгаа");
    expect(first.reply).not.toContain("хүргэсний дараа");
    expect(retry.reply).toContain("Дахиж үлдэгдэл хасаагүй");
    expect(interpretations).toBe(0);
    expect(calls[0]).toBe(instagramIdempotencyKey(draft.id!));
    expect(calls[1]).toBe(calls[0]);
    expect(placedOrderKeys.size).toBe(1);
    assertMongolian(first.reply);
  });

  it("passes recent turns to the classifier when deterministic intent parsing is unclear", async () => {
    vi.stubEnv("AI_PROVIDER", "grok");
    vi.stubEnv("AI_API_KEY", "test-key");
    vi.stubEnv("AI_BASE_URL", "https://api.x.ai/v1");
    vi.stubEnv("AI_MODEL", "grok-test");

    let requestBody = "";
    vi.stubGlobal("fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
      requestBody = String(init?.body ?? "");
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ intent: "buy", quantity: 1 }) } }],
      });
    });

    const history = [
      { role: "customer" as const, text: "Hi" },
      { role: "bot" as const, text: "Сайн байна уу?" },
      { role: "customer" as const, text: "?" },
    ];
    const ai = createShopAi();
    expect(ai).not.toBeNull();
    await ai!.extractSlots("?", {}, [jacket], history);

    const request = JSON.parse(requestBody) as {
      messages: { role: string; content: string }[];
    };
    const context = JSON.parse(request.messages[1].content) as {
      message: string;
      awaiting: string | null;
      recentTurns: typeof history;
    };
    expect(context).toEqual({
      message: "?",
      awaiting: null,
      recentTurns: history,
    });

    let interpretations = 0;
    const turn = await runCustomerTurn({
      text: "?",
      draft: {},
      catalog: [jacket],
      recentTurns: history,
      placeOrder: async () => {
        throw new Error("An unclear support message must not place an order.");
      },
      interpret: async (_text, _draft, _catalog, recentTurns) => {
        interpretations += 1;
        expect(recentTurns).toEqual(history);
        return { intent: "buy", quantity: 1 };
      },
    });
    expect(interpretations).toBe(1);
    expect(turn.intent).toBe("unknown");
    expect(turn.order).toBeNull();
  });

  it("completes the xAI catalog-tool round trip with Supabase-backed results", async () => {
    vi.stubEnv("AI_PROVIDER", "grok");
    vi.stubEnv("AI_API_KEY", "test-key");
    vi.stubEnv("AI_MODEL", "grok-test-model");

    const requests: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = {
        url: String(input),
        headers: new Headers(init?.headers),
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      };
      requests.push(request);
      if (requests.length === 1) {
        return Response.json({
          choices: [{
            message: {
              content: null,
              tool_calls: [{
                id: "catalog-call-1",
                type: "function",
                function: {
                  name: "search_catalog",
                  arguments: JSON.stringify({
                    query: "Washed Black Jacket",
                    category: "JACKETS",
                    color: "Washed Black",
                  }),
                },
              }],
            },
          }],
        });
      }
      return Response.json({
        choices: [{
          message: {
            content: JSON.stringify({
              intent: "price",
              productQuery: "Washed Black Jacket",
              category: "JACKETS",
              color: "Washed Black",
            }),
          },
        }],
      });
    });

    const ai = createShopAi();
    const slots = await ai!.extractSlots("Washed Black Jacket хэд вэ?", {}, [jacket]);

    expect(requests).toHaveLength(2);
    expect(requests[0].url).toBe("https://api.x.ai/v1/chat/completions");
    expect(requests[0].headers.get("authorization")).toBe("Bearer test-key");
    expect(requests[0].body.model).toBe("grok-test-model");
    expect(requests[0].body.tools).toMatchObject([{
      type: "function",
      function: {
        name: "search_catalog",
        parameters: {
          properties: {
            category: {
              type: ["string", "null"],
              enum: ["WATCHES", "CLOTHING", "FOOTWEAR", "JACKETS", "ACCESSORIES", null],
            },
          },
        },
      },
    }]);

    const messages = requests[1].body.messages as {
      role: string;
      content: string | null;
      tool_call_id?: string;
    }[];
    expect(messages.map((message) => message.role)).toEqual(["system", "user", "assistant", "tool"]);
    const toolResult = messages[3];
    expect(toolResult.tool_call_id).toBe("catalog-call-1");
    const catalogResults = JSON.parse(toolResult.content ?? "[]") as Record<string, unknown>[];
    expect(catalogResults).toEqual([{
      id: jacket.id,
      name: jacket.name,
      category: jacket.category,
      variants: [{ color: "Washed Black", sizes: ["M", "L"] }],
    }]);
    expect(catalogResults[0]).not.toHaveProperty("price");
    expect(catalogResults[0]).not.toHaveProperty("stock");
    expect(catalogResults[0]).not.toHaveProperty("images");
    expect(slots).toMatchObject({
      intent: "price",
      productQuery: jacket.name,
      category: "JACKETS",
    });
  });

  it("retries one transient xAI response and accepts the successful retry", async () => {
    vi.stubEnv("AI_PROVIDER", "grok");
    vi.stubEnv("AI_API_KEY", "test-key");
    vi.stubEnv("AI_MODEL", "grok-test-model");
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls += 1;
      if (calls === 1) return new Response("busy", { status: 503, headers: { "retry-after": "0" } });
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ intent: "price", productQuery: jacket.name }) } }],
      });
    });

    const ai = createShopAi();
    const slots = await ai!.extractSlots(`${jacket.name} une?`, {}, [jacket]);

    expect(calls).toBe(2);
    expect(slots).toMatchObject({ intent: "price", productQuery: jacket.name });
  });

  it("polishes only the grounded reply without sending conversation history", async () => {
    vi.stubEnv("AI_PROVIDER", "grok");
    vi.stubEnv("AI_API_KEY", "test-key");
    let requestBody = "";
    vi.stubGlobal("fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
      requestBody = String(init?.body ?? "");
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ reply: "«Washed Black Jacket»-ийн үнэ 180,000₮." }) } }],
      });
    });

    const ai = createShopAi();
    const reply = "«Washed Black Jacket»-ийн үнэ 180,000₮.";
    await ai!.polishReply(reply);

    const request = JSON.parse(requestBody) as {
      messages: { role: string; content: string }[];
    };
    expect(JSON.parse(request.messages[1].content)).toEqual({ reply });
  });

  it("grounds tool-skipped model selections against the loaded catalog", async () => {
    vi.stubEnv("AI_PROVIDER", "grok");
    vi.stubEnv("AI_API_KEY", "test-key");
    vi.stubGlobal("fetch", async () => Response.json({
      choices: [{
        message: {
          content: JSON.stringify({
            intent: "price",
            productQuery: jacket.name,
            category: "JACKETS",
            color: "black",
            size: "M",
            quantity: 2,
            confidence: 0.9,
            normalizedText: "Washed Black Jacket хэд вэ?",
          }),
        },
      }],
    }));

    const ai = createShopAi();
    const grounded = await ai!.extractSlots("?", {}, [jacket]);
    expect(grounded).toMatchObject({
      productQuery: jacket.name,
      category: "JACKETS",
      color: "black",
      size: "M",
    });

    const ungrounded = await ai!.extractSlots("?", {}, []);
    expect(ungrounded).toMatchObject({
      intent: "price",
      productQuery: null,
      category: null,
      color: null,
      size: null,
      quantity: null,
      normalizedText: null,
    });

    const turn = await runCustomerTurn({
      text: "??",
      draft: {},
      catalog: [],
      interpret: (_text, draft, catalog, turns) => ai!.extractSlots("??", draft, catalog, turns),
      placeOrder: async () => {
        throw new Error("An ungrounded model response must not place an order.");
      },
    });
    expect(turn.reply).toContain("Би таамаглахгүй.");
    expect(turn.reply).not.toContain(jacket.name);
    expect(turn.reply).not.toMatch(/\d|₮/);
    expect(turn.order).toBeNull();
  });

  it.each([
    {
      label: "invalid JSON",
      response: () => new Response("{ invalid", { headers: { "Content-Type": "application/json" } }),
      reason: "invalid_response",
    },
    { label: "null payload", response: () => Response.json(null), reason: "invalid_response" },
    { label: "invalid choices", response: () => Response.json({ choices: {} }), reason: "invalid_response" },
    { label: "empty choices", response: () => Response.json({ choices: [] }), reason: "empty_model_response" },
    { label: "empty message", response: () => Response.json({ choices: [{ message: null }] }), reason: "empty_model_response" },
    {
      label: "empty content",
      response: () => Response.json({ choices: [{ message: { content: "  " } }] }),
      reason: "empty_model_response",
    },
  ])("classifies $label AI responses", async ({ response, reason }) => {
    vi.stubEnv("AI_PROVIDER", "grok");
    vi.stubEnv("AI_API_KEY", "test-key");
    vi.stubGlobal("fetch", async () => response());

    const ai = createShopAi();
    let errorContext: ReturnType<typeof aiFailureLogContext> | null = null;
    try {
      await ai!.extractSlots("?", {}, [jacket]);
    } catch (error) {
      errorContext = aiFailureLogContext(error);
    }
    expect(errorContext?.reason).toBe(reason);
  });

  it("classifies a response-body timeout as a timeout", async () => {
    vi.stubEnv("AI_PROVIDER", "grok");
    vi.stubEnv("AI_API_KEY", "test-key");
    const response = Response.json({});
    vi.spyOn(response, "json").mockRejectedValue(
      Object.assign(new Error("test-secret-key"), { name: "TimeoutError" }),
    );
    vi.stubGlobal("fetch", async () => response);

    const ai = createShopAi();
    let errorContext: ReturnType<typeof aiFailureLogContext> | null = null;
    try {
      await ai!.extractSlots("?", {}, [jacket]);
    } catch (error) {
      errorContext = aiFailureLogContext(error);
    }
    expect(errorContext?.reason).toBe("timeout");
    expect(JSON.stringify(errorContext)).not.toContain("test-secret-key");
  });

  it("logs Grok timeout and model failures without exposing API secrets", async () => {
    vi.stubEnv("AI_PROVIDER", "grok");
    vi.stubEnv("AI_API_KEY", "test-secret-key");
    vi.stubEnv("AI_MODEL", "grok-test-model");
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const ai = createShopAi();

    vi.stubGlobal("fetch", async () => {
      throw Object.assign(new Error("test-secret-key"), { name: "TimeoutError" });
    });
    const timeout = await runCustomerTurn({
      text: "?",
      draft: { productId: jacket.id },
      catalog: [jacket],
      interpret: (text, draft, catalog) => ai!.extractSlots(text, draft, catalog),
      placeOrder: async () => {
        throw new Error("A support fallback must not place an order.");
      },
    });
    expect(timeout.reply).toContain(formatMnt(jacket.price));

    vi.stubGlobal("fetch", async () => Response.json(
      { error: "test-secret-key" },
      { status: 404 }
    ));
    const modelError = await runCustomerTurn({
      text: "?",
      draft: { productId: jacket.id },
      catalog: [jacket],
      interpret: (text, draft, catalog) => ai!.extractSlots(text, draft, catalog),
      placeOrder: async () => {
        throw new Error("A support fallback must not place an order.");
      },
    });
    expect(modelError.reply).toContain(formatMnt(jacket.price));

    const serializedWarnings = JSON.stringify(warning.mock.calls);
    expect(serializedWarnings).toContain('"reason":"timeout"');
    expect(serializedWarnings).toContain('"reason":"model_error"');
    expect(serializedWarnings).toContain('"provider":"grok"');
    expect(serializedWarnings).toContain('"model":"grok-test-model"');
    expect(serializedWarnings).toContain('"status":404');
    expect(serializedWarnings).not.toContain("test-secret-key");
    warning.mockRestore();
  });

  it("uses validated model color, size, and quantity while checkout is active", async () => {
    const colorDraft: Draft = { id: "color-draft", productId: jacket.id, awaiting: "color" };
    const colorModel = parseModelSlots({ intent: "buy", color: "har" });
    const color = await turnWithModel("?", colorDraft, colorModel);
    expect(color.draft).toMatchObject({
      productId: jacket.id,
      color: "Washed Black",
      awaiting: "size",
    });

    const sizeDraft: Draft = {
      id: "size-draft",
      productId: jacket.id,
      color: "Washed Black",
      awaiting: "size",
    };
    const sizeModel = parseModelSlots({ intent: "buy", size: "dund" });
    const size = await turnWithModel("?", sizeDraft, sizeModel);
    expect(size.draft).toMatchObject({
      productId: jacket.id,
      color: "Washed Black",
      size: "M",
      awaiting: "quantity",
    });

    const quantityDraft: Draft = {
      id: "quantity-draft",
      productId: jacket.id,
      color: "Washed Black",
      size: "M",
      awaiting: "quantity",
    };
    const quantityModel = parseModelSlots({ intent: "buy", quantity: "2" });
    const quantity = await turnWithModel("?", quantityDraft, quantityModel);
    expect(quantity.draft).toMatchObject({
      productId: jacket.id,
      quantity: 2,
      awaiting: "name",
    });
  });

  it("advances on a validated awaited value before a model question intent", async () => {
    const colorDraft: Draft = { id: "color-intent-draft", productId: jacket.id, awaiting: "color" };
    const color = await turnWithModel(
      "?",
      colorDraft,
      parseModelSlots({ intent: "colors", color: "black" })
    );
    expect(color.draft).toMatchObject({ color: "Washed Black", awaiting: "size" });

    const sizeDraft: Draft = {
      id: "size-intent-draft",
      productId: jacket.id,
      color: "Washed Black",
      awaiting: "size",
    };
    const size = await turnWithModel(
      "?",
      sizeDraft,
      parseModelSlots({ intent: "sizes", size: "M" })
    );
    expect(size.draft).toMatchObject({ size: "M", awaiting: "quantity" });

    const price = await turnWithModel(
      "How much?",
      sizeDraft,
      parseModelSlots({ intent: "sizes", size: "M" })
    );
    expect(price.intent).toBe("price");
    expect(price.draft).toEqual(sizeDraft);
    expect(price.order).toBeNull();

    const storedSizeDraft = { ...sizeDraft, size: "M" };
    const storedOnly = await turnWithModel("thanks", storedSizeDraft, { intent: "sizes" });
    expect(storedOnly.draft).toEqual(storedSizeDraft);
    expect(storedOnly.draft.awaiting).toBe("size");
  });

  it("accepts model product references only when they resolve to catalog products", async () => {
    expect(parseModelSlots({ quantity: true })?.quantity).toBeNull();
    expect(parseModelSlots({ quantity: 100 })?.quantity).toBeNull();

    const model = parseModelSlots({
      intent: "buy",
      productQuery: "Washed Black Jacket",
      productId: 999,
      price: 1,
      stock: 99,
      customerName: "Injected Name",
      phone: "99112233",
      address: "Injected address",
    });
    expect(model).toMatchObject({ productQuery: "Washed Black Jacket" });
    expect(model).not.toHaveProperty("productId");
    expect(model).not.toHaveProperty("price");
    expect(model).not.toHaveProperty("stock");
    expect(model).not.toHaveProperty("customerName");
    expect(model).not.toHaveProperty("phone");
    expect(model).not.toHaveProperty("address");

    const valid = await turnWithModel("?", {}, model);
    expect(valid.draft).toMatchObject({ productId: jacket.id });
    expect(valid.reply).toContain(jacket.name);

    const invalid = await turnWithModel("?", {}, {
      intent: "buy",
      productQuery: "Imaginary Dragon Coat",
    });
    expect(invalid.draft).toEqual({});
    expect(invalid.order).toBeNull();
    expect(invalid.handoff).toBeNull();
  });

  it("answers a price question without advancing the current checkout", async () => {
    const draft: Draft = {
      id: "price-draft",
      productId: jacket.id,
      color: "Washed Black",
      size: "M",
      awaiting: "quantity",
    };
    const result = await turnWithModel("How much?", draft, {
      intent: "buy",
      quantity: 2,
    });
    expect(result.intent).toBe("price");
    expect(result.reply).toContain(formatMnt(180000));
    expect(result.draft).toEqual(draft);
    expect(result.order).toBeNull();
  });

  it("ignores model confirmation, cancellation, and handoff decisions", async () => {
    const modelBuy = await turnWithModel("?", {}, { intent: "buy" });
    expect(modelBuy.intent).toBe("unknown");
    expect(modelBuy.order).toBeNull();

    const confirmationDraft: Draft = {
      id: "confirm-draft",
      productId: jacket.id,
      color: "Washed Black",
      size: "M",
      quantity: 1,
      customerName: "Болд",
      phone: "99112233",
      address: "БЗД 5-р хороо",
      awaiting: "confirm",
    };

    const modelConfirm = await turnWithModel("maybe", confirmationDraft, { intent: "confirm" });
    expect(modelConfirm.order).toBeNull();
    expect(modelConfirm.clearDraft).toBe(false);
    expect(modelConfirm.draft).toEqual(confirmationDraft);

    const modelDecline = await turnWithModel("maybe", confirmationDraft, { intent: "decline" });
    expect(modelDecline.order).toBeNull();
    expect(modelDecline.clearDraft).toBe(false);
    expect(modelDecline.draft).toEqual(confirmationDraft);

    const deterministicDecline = await turnWithModel("no", confirmationDraft, { intent: "confirm" });
    expect(deterministicDecline.intent).toBe("decline");
    expect(deterministicDecline.clearDraft).toBe(true);

    const questionDraft: Draft = {
      id: "handoff-draft",
      productId: jacket.id,
      color: "Washed Black",
      awaiting: "size",
    };
    const modelHandoff = await turnWithModel("How much?", questionDraft, { intent: "handoff" });
    expect(modelHandoff.intent).toBe("price");
    expect(modelHandoff.draft).toEqual(questionDraft);
    expect(modelHandoff.handoff).toBeNull();

    const deterministicHandoff = await turnWithModel("operator", {}, { intent: "price" });
    expect(deterministicHandoff.intent).toBe("handoff");
  });

  it("does not place an order for a yes unless the draft awaits confirmation", async () => {
    const result = await turnWithModel("yes", {}, { intent: "confirm" });
    expect(result.intent).toBe("confirm");
    expect(result.order).toBeNull();
    expect(result.orderId).toBeNull();
  });
});

describe("webhook safety", () => {
  it("checks Meta's signature, marks echoes for webhook suppression, and respects the messaging window", () => {
    const body = "{\"ok\":true}";
    const secret = "app-secret";
    const signature = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
    expect(verifyMetaSignature(body, signature, secret)).toBe(true);
    expect(verifyMetaSignature(body, signature, "other")).toBe(false);

    const messages = readInboundMessages({
      object: "instagram",
      entry: [{
        messaging: [
          { sender: { id: "1" }, recipient: { id: "2" }, timestamp: 10, message: { mid: "m1", text: "Hi", reply_to: { mid: "bot-omega" } } },
          { sender: { id: "2" }, recipient: { id: "1" }, message: { mid: "m2", text: "echo", is_echo: true } },
          { sender: { id: "1" }, recipient: { id: "2" }, message: { mid: "m1", text: "Hi again" } },
        ],
      }],
    });
    expect(messages).toHaveLength(2);
    expect(messages[0]?.replyToMid).toBe("bot-omega");
    expect(messages[1]?.isEcho).toBe(true);

    const now = Date.parse("2026-12-05T00:00:00Z");
    expect(botMayReply(new Date(now - 60 * 60 * 1000).toISOString(), now)).toBe(true);
    expect(outboundWindow(new Date(now - 30 * 60 * 60 * 1000).toISOString(), now)).toBe("human_agent");
    expect(botMayReply(new Date(now - 30 * 60 * 60 * 1000).toISOString(), now)).toBe(false);
  });
});

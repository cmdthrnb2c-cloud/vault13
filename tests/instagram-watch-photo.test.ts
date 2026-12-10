import { afterEach, describe, expect, it, vi } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { normalizeCustomerText } from "@/lib/instagram/latin";
import { formatMnt } from "@/lib/instagram/money";
import { PHOTO_CLARIFY_REPLY, planTurn, planWatchPhoto } from "@/lib/instagram/plan";
import { createWatchVision, modelAcceptsImages, parseWatchVision } from "@/lib/instagram/vision";

function watch(partial: Pick<BotProduct, "id" | "name" | "price"> & Partial<BotProduct>): BotProduct {
  return {
    category: "WATCHES",
    image: "",
    images: [],
    description: "",
    stock: 2,
    availability: "IN_STOCK",
    listingStatus: "available",
    variants: [],
    ...partial,
  };
}

const STAFF = "ажилтантай холболоо";

function expectPreorder(reply: string, name?: string) {
  if (name) expect(reply.startsWith(`${name} захиалгаар авчирч өгөх боломжтой.`)).toBe(true);
  else expect(reply.startsWith("Захиалгаар авчирч өгөх боломжтой.")).toBe(true);
  expect(reply).toContain(STAFF);
  expect(reply).toContain("хариу өгтөл түр хүлээнэ үү");
  expect(reply).not.toContain("эзэн");
  expect(reply).not.toContain("₮");
  expect(reply).not.toMatch(/\d/);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("in-stock text and preorder handoff", () => {
  it("maps a latin preorder phrase before matching", () => {
    expect(normalizeCustomerText("urdchilsan zahialga")).toBe("урьдчилсан захиалга");
  });

  it("quotes an in-stock text ask", () => {
    const role = planTurn({ text: "Rolex хэд вэ?", draft: {}, catalog: [] });
    expect(role.reply).toContain("Rolex");
    expect(role.reply).toContain(formatMnt(250000));
    expect(role.reply).toContain("бэлэн");
    expect(role.handoff).toBeNull();
    expect(role.order).toBeNull();

    const green = planTurn({ text: "Submariner Green байна уу?", draft: {}, catalog: [] });
    expect(green.reply).toContain("Rolex Submariner Green");
    expect(green.reply).toContain(formatMnt(250000));
    expect(green.handoff).toBeNull();

    const prx = planTurn({ text: "PRX хэд вэ?", draft: {}, catalog: [] });
    expect(prx.reply).toContain("Tissot PRX Powermatic 80");
    expect(prx.reply).toContain(formatMnt(300000));
    expect(prx.handoff).toBeNull();
  });

  it("hands Yacht-Master and a preorder phrase to staff without a price", () => {
    const yacht = planTurn({ text: "Yacht-Master хэд вэ?", draft: {}, catalog: [] });
    expectPreorder(yacht.reply, "Rolex Yacht-Master");
    expect(yacht.handoff).toEqual({ reason: "unknown_product", summary: "Yacht-Master хэд вэ?" });
    expect(yacht.order).toBeNull();

    const latin = planTurn({ text: "urdchilsan zahialga", draft: {}, catalog: [] });
    expectPreorder(latin.reply);
    expect(latin.handoff?.reason).toBe("unknown_product");
    expect(latin.order).toBeNull();

    const cyrillic = planTurn({ text: "урьдчилсан захиалга", draft: {}, catalog: [] });
    expectPreorder(cyrillic.reply);
    expect(cyrillic.handoff).not.toBeNull();
  });

  it("does not give a rose-gold or quartz PRX the steel Powermatic price", () => {
    const rose = planTurn({ text: "Tissot PRX rose gold quartz хэд вэ?", draft: {}, catalog: [] });
    expectPreorder(rose.reply, "Tissot PRX rose gold");
    expect(rose.reply).not.toContain(formatMnt(300000));
    expect(rose.handoff?.reason).toBe("unknown_product");

    const steel = watch({ id: 4, name: "TISSOT PRX", price: 300000, stock: 3 });
    const asked = planTurn({ text: "Tissot PRX rose gold", draft: {}, catalog: [steel] });
    expectPreorder(asked.reply, "Tissot PRX rose gold");
    expect(asked.reply).not.toContain("TISSOT PRX");
    expect(asked.reply).not.toContain(formatMnt(300000));
  });

  it("keeps a Supabase Yacht-Master that is actually in stock", () => {
    const yacht = watch({ id: 9, name: "ROLEX YACHT-MASTER", price: 400000, stock: 2 });
    const turn = planTurn({ text: "Yacht-Master хэд вэ?", draft: {}, catalog: [yacht] });
    expect(turn.reply).toContain("ROLEX YACHT-MASTER");
    expect(turn.reply).toContain(formatMnt(400000));
    expect(turn.reply).not.toContain(STAFF);
    expect(turn.handoff).toBeNull();
  });
});

describe("watch photos", () => {
  it("accepts image input on gpt-4o-mini and not on grok-3-mini", () => {
    expect(modelAcceptsImages("gpt-4o-mini")).toBe(true);
    expect(modelAcceptsImages("grok-2-vision-1212")).toBe(true);
    expect(modelAcceptsImages("grok-3-mini")).toBe(false);
  });

  it("prices a confident in-stock photo from the approved list", () => {
    const turn = planWatchPhoto({
      match: { modelId: "rolex-submariner-green", confidence: 0.91, otherWatch: false, otherName: null },
      catalog: [],
      draft: {},
    });
    expect(turn.reply.startsWith("«Rolex Submariner Green»")).toBe(true);
    expect(turn.reply).toContain(formatMnt(250000));
    expect(turn.reply).toContain("бэлэн");
    expect(turn.handoff).toBeNull();
    expect(turn.order).toBeNull();
  });

  it("uses the Supabase price when that model is in stock", () => {
    const green = watch({ id: 3, name: "ROLEX SUBMARINER GREEN", price: 180000, stock: 4 });
    const turn = planWatchPhoto({
      match: { modelId: "rolex-submariner-green", confidence: 0.88, otherWatch: false, otherName: null },
      catalog: [green],
      draft: {},
    });
    expect(turn.reply.startsWith("«Rolex Submariner Green»")).toBe(true);
    expect(turn.reply).toContain(formatMnt(180000));
    expect(turn.reply).not.toContain(formatMnt(250000));
    expect(turn.handoff).toBeNull();
  });

  it("asks which model when the photo match is not confident", () => {
    const parsed = parseWatchVision(JSON.stringify({
      modelId: "rolex-submariner-green",
      confidence: 0.42,
      otherWatch: false,
      otherName: null,
    }));
    const turn = planWatchPhoto({ match: parsed, catalog: [], draft: {} });
    expect(turn.reply).toBe(PHOTO_CLARIFY_REPLY);
    expect(turn.reply).not.toContain("₮");
    expect(turn.reply).not.toContain("эзэн");
    expect(turn.handoff).toBeNull();
    expect(turn.order).toBeNull();
  });

  it("hands off a photo that is clearly a different watch", () => {
    const turn = planWatchPhoto({
      match: {
        modelId: null,
        confidence: 0.86,
        otherWatch: true,
        otherName: "Rolex Yacht-Master 250000",
      },
      catalog: [],
      draft: {},
    });
    expectPreorder(turn.reply, "Rolex Yacht-Master");
    expect(turn.handoff?.reason).toBe("unknown_product");
  });

  it("sends the image URL and in-stock list to a vision model", async () => {
    vi.stubEnv("AI_PROVIDER", "openai");
    vi.stubEnv("AI_MODEL", "gpt-4o-mini");
    vi.stubEnv("AI_API_KEY", "test-key");
    const imageUrl = "https://cdn.example.com/customer-watch.jpg";
    let requestBody = "";
    vi.stubGlobal("fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
      requestBody = String(init?.body ?? "");
      return Response.json({
        choices: [{
          message: {
            content: JSON.stringify({
              modelId: "rolex-submariner-green",
              confidence: 0.93,
              otherWatch: false,
              otherName: null,
            }),
          },
        }],
      });
    });

    const vision = createWatchVision();
    const match = await vision!.identify(imageUrl);
    const body = JSON.parse(requestBody) as {
      model: string;
      messages: { role: string; content: unknown }[];
    };
    expect(body.model).toBe("gpt-4o-mini");
    expect(JSON.stringify(body.messages)).toContain(imageUrl);
    expect(JSON.stringify(body.messages)).toContain("Rolex Submariner Green");
    expect(JSON.stringify(body.messages)).toContain("image_url");
    const turn = planWatchPhoto({ match, catalog: [], draft: {} });
    expect(turn.reply.startsWith("«Rolex Submariner Green»")).toBe(true);
    expect(turn.reply).toContain(formatMnt(250000));
  });

  it("requires a vision model env when the chat model cannot see images", async () => {
    vi.stubEnv("AI_PROVIDER", "grok");
    vi.stubEnv("AI_MODEL", "grok-3-mini");
    vi.stubEnv("AI_API_KEY", "chat-key");
    expect(createWatchVision()).toBeNull();

    vi.stubEnv("AI_VISION_MODEL", "gpt-4o-mini");
    vi.stubEnv("AI_VISION_BASE_URL", "https://api.openai.com/v1");
    vi.stubEnv("AI_VISION_API_KEY", "vision-key");
    let authorization = "";
    let model = "";
    vi.stubGlobal("fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
      authorization = new Headers(init?.headers).get("authorization") ?? "";
      model = JSON.parse(String(init?.body ?? "{}")).model;
      return Response.json({
        choices: [{
          message: {
            content: JSON.stringify({
              modelId: null,
              confidence: 0.2,
              otherWatch: false,
              otherName: null,
            }),
          },
        }],
      });
    });

    const match = await createWatchVision()!.identify("https://cdn.example.com/blur.jpg");
    expect(model).toBe("gpt-4o-mini");
    expect(authorization).toBe("Bearer vision-key");
    const turn = planWatchPhoto({ match, catalog: [], draft: {} });
    expect(turn.reply).toBe(PHOTO_CLARIFY_REPLY);
  });
});

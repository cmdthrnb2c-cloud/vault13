import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { formatMnt } from "@/lib/commerce";
import { searchCatalog, type BotProduct } from "@/lib/instagram/catalog";
import { mergeSlots, parseCustomerMessage, parseModelSlots } from "@/lib/instagram/intent";
import { readInboundMessages } from "@/lib/instagram/payload";
import { instagramIdempotencyKey, planTurn, replyKeepsFacts } from "@/lib/instagram/plan";
import { verifyMetaSignature, verifyToken } from "@/lib/instagram/signature";
import { runCustomerTurn } from "@/lib/instagram/turn";
import { botMayReply, outboundWindow } from "@/lib/instagram/window";
import { resolveOrderItems } from "@/lib/order-items";
import type { Draft } from "@/lib/instagram/types";

const jacket: BotProduct = {
  id: 7,
  name: "Washed Black Jacket",
  category: "JACKETS",
  price: 180000,
  image: "https://cdn.example.com/jacket.jpg",
  images: ["https://cdn.example.com/jacket.jpg", "https://cdn.example.com/jacket-2.jpg"],
  description: "Өвлийн хүрэм",
  stock: 2,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [
    {
      color: "Washed Black",
      images: ["https://cdn.example.com/jacket-black.jpg"],
      availability: "IN_STOCK",
      sizes: [
        { size: "S", stock: 0 },
        { size: "M", stock: 2 },
        { size: "L", stock: 1 },
      ],
    },
    {
      color: "Cream",
      images: ["https://cdn.example.com/jacket-cream.jpg"],
      availability: "IN_STOCK",
      sizes: [{ size: "M", stock: 0 }],
    },
  ],
};

const soldOutWatch: BotProduct = {
  id: 3,
  name: "Vault GMT",
  category: "WATCHES",
  price: 250000,
  image: "https://cdn.example.com/gmt.jpg",
  images: ["https://cdn.example.com/gmt.jpg"],
  description: "",
  stock: 4,
  availability: "IN_STOCK",
  listingStatus: "sold_out",
  variants: [],
};

function walk(text: string, draft: Draft, catalog: BotProduct[] = [jacket]) {
  return planTurn({ text, draft, catalog });
}

describe("customer intent", () => {
  it("understands the shop's example questions", () => {
    expect(parseCustomerMessage("Hi").intent).toBe("greet");
    expect(parseCustomerMessage("Price?").intent).toBe("price");
    expect(parseCustomerMessage("How much?").intent).toBe("price");
    expect(parseCustomerMessage("Available?").intent).toBe("availability");
    expect(parseCustomerMessage("Do you have black?").intent).toBe("availability");
    expect(parseCustomerMessage("Do you have black?").color).toBe("black");
    expect(parseCustomerMessage("What sizes are available?").intent).toBe("sizes");
    expect(parseCustomerMessage("Send me pictures").intent).toBe("pictures");
    expect(parseCustomerMessage("I want to buy this").intent).toBe("buy");
    expect(parseCustomerMessage("Үнэ хэд вэ?").intent).toBe("price");
  });
});

describe("grounded Mongolian replies", () => {
  it("answers price, stock, color, size, and pictures from the catalog only", () => {
    const price = walk("How much?", {});
    expect(price.reply).toContain(formatMnt(180000));
    expect(price.reply).not.toContain("999");
    expect(price.reply).toMatch(/[А-Яа-яӨөҮү]/);
    expect(price.order).toBeNull();

    const stock = walk("Available?", {});
    expect(stock.reply).toContain("3");
    expect(stock.reply).not.toContain("9 ш");

    const black = planTurn({
      text: "Do you have black?",
      draft: {},
      catalog: [jacket, { ...jacket, id: 8, name: "Cream Coat", variants: [jacket.variants[1]] }],
    });
    expect(black.reply).toContain("Washed Black Jacket");
    expect(black.reply).toContain("2");
    expect(black.reply).not.toContain("Cream Coat");

    const sizes = walk("What sizes are available?", {});
    expect(sizes.reply).toContain("M");
    expect(sizes.reply).toContain("2");
    expect(sizes.reply).toContain("L");
    expect(sizes.reply).toContain("1");

    const pictures = walk("Send me pictures", {});
    expect(pictures.images).toEqual([
      "https://cdn.example.com/jacket.jpg",
      "https://cdn.example.com/jacket-2.jpg",
    ]);
    expect(pictures.reply).toMatch(/зураг/i);
  });

  it("does not invent a price for an unknown product", () => {
    const plan = walk("How much is the ferrari?", {});
    expect(plan.reply).toContain("олдсонгүй");
    expect(plan.reply).not.toContain("₮");
    expect(plan.order).toBeNull();
    expect(plan.needsFollowup).toBe(true);
  });

  it("says a sold-out product is finished and will not order it", () => {
    const plan = planTurn({
      text: "I want to buy this",
      draft: {},
      catalog: [soldOutWatch],
    });
    expect(plan.reply).toContain("дууссан");
    expect(plan.reply).toContain(formatMnt(250000));
    expect(plan.order).toBeNull();
  });

  it("collects an order and reuses one idempotency key", () => {
    let draft: Draft = {};
    const steps = [
      "I want to buy this",
      "black",
      "M",
      "1",
      "Болд",
      "99112233",
      "БЗД 5-р хороо",
    ];
    let plan = walk(steps[0], draft);
    for (const text of steps.slice(1)) {
      expect(plan.order).toBeNull();
      draft = plan.draft;
      plan = walk(text, draft);
    }
    expect(plan.order).toBeNull();
    expect(plan.draft.awaiting).toBe("confirm");
    expect(plan.reply).toContain(formatMnt(180000));
    expect(plan.reply).toContain("Болд");

    draft = plan.draft;
    const confirmed = walk("yes", draft);
    const again = walk("yes", draft);
    expect(confirmed.order?.idempotencyKey).toBe(instagramIdempotencyKey(draft.id!));
    expect(again.order?.idempotencyKey).toBe(confirmed.order?.idempotencyKey);
    expect(confirmed.order?.items).toEqual([
      { id: 7, quantity: 1, variantColor: "Washed Black", variantSize: "M" },
    ]);
    expect(confirmed.order?.customerPhone).toBe("99112233");
  });
});

describe("order idempotency", () => {
  it("places one order when yes is repeated", async () => {
    let draft: Draft = {};
    for (const text of ["I want to buy this", "black", "M", "1", "Болд", "99112233", "БЗД 5"]) {
      const plan = walk(text, draft);
      draft = plan.draft;
    }
    const calls: string[] = [];
    const placeOrder = async (order: { idempotencyKey: string }) => {
      calls.push(order.idempotencyKey);
      return {
        ok: true as const,
        id: 41,
        total: 180000,
        duplicate: calls.length > 1,
      };
    };

    const first = await runCustomerTurn({
      text: "yes",
      draft,
      catalog: [jacket],
      placeOrder,
    });
    const retry = await runCustomerTurn({
      text: "yes",
      draft,
      catalog: [jacket],
      placeOrder,
    });
    const later = await runCustomerTurn({
      text: "yes",
      draft: {},
      catalog: [jacket],
      placeOrder,
      recentOrderId: first.orderId,
    });

    expect(first.reply).toContain("нэг удаа");
    expect(first.reply).toContain("#41");
    expect(first.reply).toContain(formatMnt(180000));
    expect(retry.reply).toContain("Дахиж үлдэгдэл хасаагүй");
    expect(later.reply).toContain("Дахиж үлдэгдэл хасаагүй");
    expect(later.order).toBeNull();
    expect(calls).toEqual([calls[0], calls[0]]);
  });

  it("rejects a second website sale of a sold-out product before stock moves", () => {
    const result = resolveOrderItems(
      [{
        id: 3,
        name: "Vault GMT",
        category: "WATCHES",
        price: 250000,
        image: "https://cdn.example.com/gmt.jpg",
        stock: 4,
        availability: "IN_STOCK",
        listing_status: "sold_out",
        variants: [],
      }],
      [{ id: 3, quantity: 1 }]
    );
    expect(result).toMatchObject({ status: 409 });
    if ("error" in result) expect(result.error).toContain("дууссан");
  });
});

describe("instagram safety", () => {
  it("verifies Meta's signature and the webhook token", () => {
    const body = JSON.stringify({ object: "instagram" });
    const secret = "app-secret";
    const signature = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
    expect(verifyMetaSignature(body, signature, secret)).toBe(true);
    expect(verifyMetaSignature(body, signature, "other")).toBe(false);
    expect(verifyMetaSignature(body, null, secret)).toBe(false);
    expect(verifyToken("vault-check", "vault-check")).toBe(true);
    expect(verifyToken("vault-check", "nope")).toBe(false);
  });

  it("ignores echoes and duplicate message ids", () => {
    const messages = readInboundMessages({
      object: "instagram",
      entry: [{
        messaging: [
          { sender: { id: "1" }, recipient: { id: "2" }, timestamp: 10, message: { mid: "m1", text: "Hi" } },
          { sender: { id: "2" }, recipient: { id: "1" }, timestamp: 11, message: { mid: "m2", text: "echo", is_echo: true } },
          { sender: { id: "1" }, recipient: { id: "2" }, timestamp: 12, message: { mid: "m1", text: "Hi again" } },
        ],
      }],
    });
    expect(messages).toHaveLength(1);
    expect(messages[0].text).toBe("Hi");
  });

  it("keeps the bot inside 24 hours and allows a human reply for 7 days", () => {
    const now = Date.parse("2026-12-05T00:00:00Z");
    const recent = new Date(now - 60 * 60 * 1000).toISOString();
    const yesterday = new Date(now - 25 * 60 * 60 * 1000).toISOString();
    const lastWeek = new Date(now - 8 * 24 * 60 * 60 * 1000).toISOString();
    expect(botMayReply(recent, now)).toBe(true);
    expect(outboundWindow(yesterday, now)).toBe("human_agent");
    expect(botMayReply(yesterday, now)).toBe(false);
    expect(outboundWindow(lastWeek, now)).toBe("closed");
  });

  it("drops a polished reply that adds a price", () => {
    const source = "«Washed Black Jacket»-ийн үнэ 180,000₮. Одоо 2 ширхэг бэлэн.";
    expect(replyKeepsFacts(source, "За, үнэ нь 180,000₮, 2 ширхэг байна.")).toBe(true);
    expect(replyKeepsFacts(source, "За, үнэ нь 999,000₮.")).toBe(false);
    expect(replyKeepsFacts(source, "The price is 180000.")).toBe(false);
  });

  it("merges a mocked model only when the words were unclear, and ignores invented prices", () => {
    const deterministic = parseCustomerMessage("тэр хүрмийг авъя");
    const model = parseModelSlots({
      intent: "buy",
      productQuery: "Washed Black Jacket",
      category: "JACKETS",
      price: 1,
    });
    const merged = mergeSlots({ ...deterministic, intent: "unknown", productQuery: null }, model);
    expect(merged.productQuery).toBe("Washed Black Jacket");
    expect(merged).not.toHaveProperty("price");
    expect(searchCatalog([jacket], { query: "jacket", color: "black" })[0]?.price).toBe(180000);
  });
});

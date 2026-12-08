import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { formatMnt } from "@/lib/instagram/money";
import { parseCustomerMessage } from "@/lib/instagram/intent";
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

function assertMongolian(reply: string) {
  expect(reply).toMatch(/[А-Яа-яӨөҮү]/);
  expect(reply).not.toMatch(/\b(hello|the price|available in|send me)\b/i);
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
    expect(unknown.reply).toContain("бэлэн байхгүй, захиалгаар ирнэ");
    expect(unknown.reply).not.toMatch(/\d/);
    expect(unknown.handoff?.reason).toBe("unknown_product");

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
    const placeOrder = async (order: { idempotencyKey: string }) => {
      calls.push(order.idempotencyKey);
      return { ok: true as const, id: 41, total: 180000, duplicate: calls.length > 1 };
    };
    const first = await runCustomerTurn({ text: "yes", draft, catalog: [jacket], placeOrder });
    const retry = await runCustomerTurn({ text: "yes", draft, catalog: [jacket], placeOrder });
    expect(first.reply).toContain(formatMnt(180000));
    expect(first.reply).toContain("#41");
    expect(first.reply).toContain("урьдчилгаа");
    expect(first.reply).not.toContain("хүргэсний дараа");
    expect(retry.reply).toContain("Дахиж үлдэгдэл хасаагүй");
    expect(calls[0]).toBe(instagramIdempotencyKey(draft.id!));
    expect(calls[1]).toBe(calls[0]);
    assertMongolian(first.reply);
  });
});

describe("webhook safety", () => {
  it("checks Meta's signature, skips echoes, and respects the messaging window", () => {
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
    expect(messages).toHaveLength(1);
    expect(messages[0]?.replyToMid).toBe("bot-omega");

    const now = Date.parse("2026-12-05T00:00:00Z");
    expect(botMayReply(new Date(now - 60 * 60 * 1000).toISOString(), now)).toBe(true);
    expect(outboundWindow(new Date(now - 30 * 60 * 60 * 1000).toISOString(), now)).toBe("human_agent");
    expect(botMayReply(new Date(now - 30 * 60 * 60 * 1000).toISOString(), now)).toBe(false);
  });
});

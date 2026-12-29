import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { ORDER_WEBSITE, SOFT_ORDER_CTA } from "@/lib/instagram/faq";
import {
  replyContainsWebsiteLink,
  stripWebsiteLink,
  ulaanbaatarDayKey,
  websiteAlreadySentToday,
} from "@/lib/instagram/order-site";
import { runAiSellerTurn, STAFF_LINE } from "@/lib/instagram/seller-turn";
import { conversationWebsiteLinkSentToday } from "@/lib/instagram/store";
import type { SupabaseClient } from "@supabase/supabase-js";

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

const PRICE_TURN = {
  role: "bot" as const,
  text: "Omega Seamaster Diver 300M — 350,000₮.",
  createdAt: "2026-12-22T04:00:00.000Z",
};

const SITE_TURN = {
  role: "bot" as const,
  text: `Omega Seamaster Diver 300M бэлэн байна. ${SOFT_ORDER_CTA} Сайтаас ч захиалж болно: ${ORDER_WEBSITE}`,
  createdAt: "2026-12-22T05:00:00.000Z",
};

const SAME_DAY = Date.parse("2026-12-22T10:00:00.000Z");
const NEXT_DAY = Date.parse("2026-12-22T16:30:00.000Z");

function sellerComplete(reply: string) {
  return async () => JSON.stringify({ reply, handoff: null, order: null });
}

describe("website link once per Ulaanbaatar day", () => {
  it("uses the Asia/Ulaanbaatar calendar day", () => {
    expect(ulaanbaatarDayKey("2026-12-22T15:59:59.000Z")).toBe("2026-12-22");
    expect(ulaanbaatarDayKey("2026-12-22T16:00:00.000Z")).toBe("2026-12-23");
  });

  it("strips the site sentence cleanly in Mongolian and translated replies", () => {
    expect(stripWebsiteLink(`Бэлэн байна. ${SOFT_ORDER_CTA} Сайтаас ч захиалж болно: ${ORDER_WEBSITE}`))
      .toBe(`Бэлэн байна. ${SOFT_ORDER_CTA}`);
    expect(stripWebsiteLink(`In stock. If you want to order, please leave your delivery address and phone number. You can also order at ${ORDER_WEBSITE}`))
      .toBe("In stock. If you want to order, please leave your delivery address and phone number.");
    expect(stripWebsiteLink(`Сайтаас ч захиалж болно: ${ORDER_WEBSITE}`)).toBe("");
    expect(replyContainsWebsiteLink(SITE_TURN.text)).toBe(true);
  });

  it("includes the website on the first qualifying reply of the day", async () => {
    const turn = await runAiSellerTurn({
      text: "Яаж захиалах вэ?",
      catalog: [omega],
      turns: [PRICE_TURN],
      now: SAME_DAY,
      complete: sellerComplete("Omega Seamaster Diver 300M бэлэн байна."),
    });
    expect(turn.reply).toContain(SOFT_ORDER_CTA);
    expect(turn.reply).toContain(ORDER_WEBSITE);
    expect(turn.reply).toContain("Сайтаас ч захиалж болно:");
  });

  it("omits a code-appended website on later replies the same day", async () => {
    const turn = await runAiSellerTurn({
      text: "өнгө нь юу вэ",
      catalog: [omega],
      turns: [PRICE_TURN, SITE_TURN],
      now: SAME_DAY,
      complete: sellerComplete("Omega Seamaster Diver 300M хар өнгөтэй."),
    });
    expect(turn.reply).toContain("Omega Seamaster Diver 300M");
    expect(turn.reply).not.toContain(SOFT_ORDER_CTA);
    expect(turn.reply).not.toContain(ORDER_WEBSITE);
    expect(turn.reply).not.toContain("Сайтаас ч захиалж болно");
    expect(turn.reply).not.toMatch(/:\s*$/);
    expect(turn.reply).not.toMatch(/\s{2,}/);
    expect(turn.reply.trim()).not.toBe("");
  });

  it("strips an AI-generated website on later replies the same day", async () => {
    const turn = await runAiSellerTurn({
      text: "баталгаа бий юу",
      catalog: [omega],
      turns: [PRICE_TURN, SITE_TURN],
      now: SAME_DAY,
      complete: sellerComplete(
        `Механизм дээр 1 жил, батарей дээр 1 жилийн баталгаатай. ${SOFT_ORDER_CTA} Сайтаас ч захиалж болно: ${ORDER_WEBSITE}`,
      ),
    });
    expect(turn.reply).toContain("баталгаатай");
    expect(turn.reply).not.toContain(ORDER_WEBSITE);
    expect(turn.reply).not.toContain("Сайтаас ч захиалж болно");
    expect(turn.reply).not.toMatch(/\s{2,}/);
  });

  it("strips a translated website line on later replies the same day", async () => {
    const turn = await runAiSellerTurn({
      text: "Do you have it in stock?",
      catalog: [omega],
      turns: [
        { role: "customer", text: "How much is the Omega?", createdAt: "2026-12-22T03:00:00.000Z" },
        PRICE_TURN,
        { role: "customer", text: "Is it available?", createdAt: "2026-12-22T04:30:00.000Z" },
        {
          role: "bot",
          text: `Omega Seamaster Diver 300M is in stock. If you want to order, please leave your delivery address and phone number. You can also order at ${ORDER_WEBSITE}`,
          createdAt: "2026-12-22T05:00:00.000Z",
        },
      ],
      now: SAME_DAY,
      websiteAlreadySentToday: true,
      complete: sellerComplete(
        `Omega Seamaster Diver 300M is in stock. If you want to order, please leave your delivery address and phone number. You can also order at ${ORDER_WEBSITE}`,
      ),
    });
    expect(turn.reply).toMatch(/in stock|бэлэн/i);
    expect(turn.reply).not.toContain(ORDER_WEBSITE);
    expect(turn.reply).not.toMatch(/You can also order at/i);
    expect(turn.reply).not.toContain("Сайтаас ч захиалж болно");
    expect(turn.reply).not.toMatch(/\s{2,}/);
  });

  it("allows the website again after midnight in Ulaanbaatar", async () => {
    expect(websiteAlreadySentToday([SITE_TURN], NEXT_DAY)).toBe(false);
    const turn = await runAiSellerTurn({
      text: "Яаж захиалах вэ?",
      catalog: [omega],
      turns: [PRICE_TURN, SITE_TURN],
      now: NEXT_DAY,
      complete: sellerComplete("Omega Seamaster Diver 300M бэлэн байна."),
    });
    expect(turn.reply).toContain(ORDER_WEBSITE);
    expect(turn.reply).toContain("Сайтаас ч захиалж болно:");
  });

  it("still sends the website once in a different conversation the same day", async () => {
    const turn = await runAiSellerTurn({
      text: "Яаж захиалах вэ?",
      catalog: [omega],
      turns: [PRICE_TURN],
      now: SAME_DAY,
      complete: sellerComplete("Omega Seamaster Diver 300M бэлэн байна."),
    });
    expect(turn.reply).toContain(ORDER_WEBSITE);
  });

  it("does not add the order ask or website to a staff handoff reply", async () => {
    const turn = await runAiSellerTurn({
      text: "баталгаа хэдэн жил вэ?",
      catalog: [omega],
      turns: [PRICE_TURN],
      now: SAME_DAY,
      complete: async () => JSON.stringify({
        reply: `Хүлээлгэсэнд уучлаарай, ${STAFF_LINE} ${SOFT_ORDER_CTA} Сайтаас ч захиалж болно: ${ORDER_WEBSITE}`,
        handoff: { reason: "human" },
        order: null,
      }),
    });
    expect(turn.reply).toContain(STAFF_LINE);
    expect(turn.reply).not.toContain(SOFT_ORDER_CTA);
    expect(turn.reply).not.toContain(ORDER_WEBSITE);
    expect(turn.handoff?.reason).toBe("human");
  });

  it("reads persisted bot messages from today instead of only recent turns", async () => {
    const rows = [
      { body: SITE_TURN.text, send_status: "sent" },
    ];
    const query = {
      select() { return query; },
      eq() { return query; },
      gte() { return query; },
      then(resolve: (value: { data: typeof rows; error: null }) => void) {
        resolve({ data: rows, error: null });
      },
    };
    const client = { from: () => query } as unknown as SupabaseClient;
    await expect(conversationWebsiteLinkSentToday(client, 7, SAME_DAY)).resolves.toBe(true);

    const empty = {
      select() { return empty; },
      eq() { return empty; },
      gte() { return empty; },
      then(resolve: (value: { data: { body: string; send_status: string }[]; error: null }) => void) {
        resolve({ data: [{ body: PRICE_TURN.text, send_status: "sent" }], error: null });
      },
    };
    await expect(conversationWebsiteLinkSentToday({ from: () => empty } as unknown as SupabaseClient, 8, SAME_DAY))
      .resolves.toBe(false);
  });
});

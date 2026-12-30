import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { closingKind, restatesShopText, THANKS_REPLY } from "@/lib/instagram/closing";
import { runAiSellerTurn } from "@/lib/instagram/seller-turn";
import type { ConversationTurn } from "@/lib/instagram/types";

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

const OWNER_LATIN = "1sariin 1nd tsag hurgeh,gargaj ugeh bolomjgui bolson shvv";
const OWNER_CYRILLIC = "1-р сарын 1-нд хүргэх боломжгүй болсон шүү 😔";
const PRICE_CYRILLIC = "Omega Seamaster Diver 300M 350,000₮. Хотын А бүсэд хүргэлт үнэгүй.";
const PRICE_LATIN = "Omega Seamaster Diver 300M 350000 tugrug. Hotiin A bused hurgelt unegui.";

const screenshotTurns: ConversationTurn[] = [
  { role: "customer", text: "Zaa bayrlla" },
  { role: "customer", text: "Xaanaas gargax bilee xayg n" },
  { role: "customer", text: "Zam daguu bwl ocd awsn c yxu gj bodd" },
  { role: "bot", text: "5r surguulin zamiin urd" },
  { role: "admin", text: OWNER_LATIN },
];

const restatingComplete = async () => JSON.stringify({
  reply: OWNER_CYRILLIC,
  handoff: null,
  order: null,
});

function assertNoOwnerRepeat(reply: string) {
  expect(reply).not.toContain("хүргэх боломжгүй");
  expect(reply).not.toContain("1-р сарын 1");
  expect(reply).not.toMatch(/bolomjgui|hurg/i);
  expect(reply).not.toBe(OWNER_CYRILLIC);
}

describe("thanks, closing, and shop-side restatement", () => {
  it("recognizes the screenshot thanks and filler lines", () => {
    expect(closingKind("Ooooo")).toBe("filler");
    expect(closingKind("Zaa bayrllaa")).toBe("thanks");
    expect(closingKind("Ooooo\nZaa bayrllaa")).toBe("thanks");
    expect(closingKind("баярлалаа")).toBe("thanks");
    expect(closingKind("за ойлголоо")).toBe("ack");
    expect(closingKind("ok")).toBe("ack");
    expect(closingKind("👍")).toBe("ack");
    expect(closingKind("баярлалаа, үнэ хэд вэ?")).toBeNull();
  });

  it("treats the Latin owner line and the Cyrillic bot copy as the same shop message", () => {
    expect(restatesShopText(OWNER_CYRILLIC, OWNER_LATIN)).toBe(true);
    expect(restatesShopText(PRICE_LATIN, PRICE_CYRILLIC)).toBe(true);
    expect(restatesShopText(THANKS_REPLY, OWNER_LATIN)).toBe(false);
  });

  it("does not repeat the owner after the 4-hour pause when the customer says Ooooo then Zaa bayrllaa", async () => {
    const afterFiller = await runAiSellerTurn({
      text: "Ooooo",
      catalog: [omega],
      turns: screenshotTurns,
      complete: restatingComplete,
    });
    expect(afterFiller.skipSend).toBe(true);
    expect(afterFiller.reply).toBe("");
    assertNoOwnerRepeat(afterFiller.reply);

    const afterThanks = await runAiSellerTurn({
      text: "Zaa bayrllaa",
      catalog: [omega],
      turns: [...screenshotTurns, { role: "customer", text: "Ooooo" }],
      complete: restatingComplete,
    });
    expect(afterThanks.skipSend).not.toBe(true);
    expect(afterThanks.handoff).toBeNull();
    assertNoOwnerRepeat(afterThanks.reply);
    expect(afterThanks.reply === "" || afterThanks.reply.includes("баярлалаа")).toBe(true);
    expect(afterThanks.reply).not.toMatch(/үнэ|₮|https|зураг|хаяг|утас/i);
    if (afterThanks.reply) expect(afterThanks.reply).toContain(THANKS_REPLY);

    const combined = await runAiSellerTurn({
      text: "Ooooo\nZaa bayrllaa",
      catalog: [omega],
      turns: screenshotTurns,
      complete: restatingComplete,
    });
    expect(combined.handoff).toBeNull();
    assertNoOwnerRepeat(combined.reply);
    expect(combined.reply === "" || combined.reply.includes("баярлалаа")).toBe(true);
    expect(combined.reply).not.toMatch(/үнэ|₮|https|зураг|хаяг|утас/i);
  });

  it("still answers the question when thanks also asks something", async () => {
    const answer = await runAiSellerTurn({
      text: "Bayrllaa, Omega une hed ve?",
      catalog: [omega],
      turns: [
        { role: "bot", text: "Сайн байна уу 😊" },
        { role: "admin", text: OWNER_LATIN },
      ],
      complete: async () => JSON.stringify({
        reply: "Omega Seamaster Diver 300M 350,000₮.",
        handoff: null,
        order: null,
      }),
    });
    expect(answer.skipSend).not.toBe(true);
    expect(answer.reply).toContain("350,000₮");
    expect(answer.reply).toContain("Omega Seamaster Diver 300M");
    assertNoOwnerRepeat(answer.reply);
  });

  it("suppresses a draft that restates a recent bot or owner turn in the other script", async () => {
    const ownerRepeat = await runAiSellerTurn({
      text: "tegeed",
      catalog: [omega],
      turns: screenshotTurns,
      complete: restatingComplete,
    });
    expect(ownerRepeat.skipSend).toBe(true);
    assertNoOwnerRepeat(ownerRepeat.reply);

    const botRepeat = await runAiSellerTurn({
      text: "tegeed",
      catalog: [omega],
      turns: [
        { role: "customer", text: "Omega une" },
        { role: "bot", text: PRICE_CYRILLIC },
      ],
      complete: async () => JSON.stringify({
        reply: PRICE_LATIN,
        handoff: null,
        order: null,
      }),
    });
    expect(botRepeat.skipSend).toBe(true);
    expect(botRepeat.reply).not.toContain("350,000₮");
    expect(botRepeat.reply).not.toMatch(/350000/);
  });
});

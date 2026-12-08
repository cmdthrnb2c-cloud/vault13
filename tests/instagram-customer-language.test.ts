import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { normalizeCustomerText } from "@/lib/instagram/latin";
import { formatMnt } from "@/lib/instagram/money";
import { planTurn } from "@/lib/instagram/plan";

const HUMAN_REPLY = "За, би эзэнд дамжууллаа. Тантай удахгүй холбогдоно.";

function product(partial: Pick<BotProduct, "id" | "name" | "category" | "price"> & Partial<BotProduct>): BotProduct {
  return {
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

const catalog: BotProduct[] = [
  product({ id: 90, name: "EX сахиус", category: "ACCESSORIES", price: 45000 }),
  product({ id: 77, name: "Seiko 5", category: "WATCHES", price: 180000, stock: 2 }),
];

function expectWatchMenu(reply: string) {
  expect(reply).toContain("Бэлэн цагнууд");
  expect(reply).toContain("Rolex");
  expect(reply).toContain(formatMnt(250000));
  expect(reply).toContain("Omega");
  expect(reply).toContain(formatMnt(350000));
  expect(reply).toContain("TOMI");
  expect(reply).toContain(formatMnt(128000));
  expect(reply).toContain("Seiko 5");
  expect(reply).toContain(formatMnt(180000));
  expect(reply).toContain("Бас 1 загвар байна.");
  expect(reply).toContain("Нэрийг нь хэлбэл дэлгэрүүлнэ.");
  expect(reply.length).toBeLessThan(400);
  expect(reply).not.toMatch(/сахиус|бөгж|бугуйвч|Tissot/);
  expect(reply).not.toContain("захиалгаар ирнэ");
}

describe("Mongolian written in Latin letters", () => {
  it("rewrites the live messages before matching", () => {
    expect(normalizeCustomerText("...huntei holbogdmoor bn")).toBe("хүнтэй холбогдмоор байна");
    expect(normalizeCustomerText("namaig huntei holboochee")).toBe("намайг хүнтэй холбооч");
    expect(normalizeCustomerText("Belen ymr tsag bn")).toBe("бэлэн ямар цаг байна");
    expect(normalizeCustomerText("rolex hed ve")).toBe("rolex хэд вэ");
    expect(normalizeCustomerText("omega bgaa yu")).toBe("omega байгаа юу");
    expect(normalizeCustomerText("hurgelt bga yu")).toBe("хүргэлт байгаа юу");
  });

  it("hands a person request to the owner once, in a short reply", () => {
    for (const text of ["...huntei holbogdmoor bn", "namaig huntei holboochee", "Эзэнтэй холбож өгөөч"]) {
      const turn = planTurn({ text, draft: {}, catalog });
      expect(turn.reply).toBe(HUMAN_REPLY);
      expect(turn.reply).not.toMatch(/размер|өнгө|нэр/);
      expect(turn.handoff).toEqual({ reason: "human", summary: expect.any(String) });
      expect(turn.skipSend).toBe(false);
    }
  });

  it("does not send that handoff text again, then answers a stock question", () => {
    const first = planTurn({ text: "...huntei holbogdmoor bn", draft: {}, catalog });
    const second = planTurn({
      text: "namaig huntei holboochee",
      draft: {},
      catalog,
      lastReply: first.reply,
      alreadyHandedOff: true,
    });
    expect(second.skipSend).toBe(true);
    expect(second.reply).toBe("");
    expect(second.handoff).toBeNull();

    const third = planTurn({
      text: "Эзэнтэй холбож өгөөч",
      draft: {},
      catalog,
      lastReply: first.reply,
      alreadyHandedOff: true,
    });
    expect(third.skipSend).toBe(true);
    expect(third.reply).toBe("");

    const stock = planTurn({
      text: "Belen ymr tsag bn",
      draft: {},
      catalog,
      lastReply: first.reply,
      alreadyHandedOff: true,
    });
    expectWatchMenu(stock.reply);
    expect(stock.reply).toContain("Эзэн тантай холбогдоно.");
    expect(stock.handoff).toBeNull();
    expect(stock.skipSend).toBe(false);
    expect(stock.reply).not.toBe(first.reply);
  });
});

describe("which watches are in stock", () => {
  it("lists in-stock watches for Cyrillic and Latin, and does not hand off", () => {
    for (const text of ["Belen ymr tsag bn", "бэлэн ямар цаг байна", "ямар цагнууд байгаа вэ", "цаг байгаа юу"]) {
      const turn = planTurn({ text, draft: {}, catalog });
      expectWatchMenu(turn.reply);
      expect(turn.handoff).toBeNull();
      expect(turn.reply).not.toContain("Эзэн тантай холбогдоно.");
    }
  });

  it("answers a named watch and a delivery question from Latin", () => {
    const rolex = planTurn({ text: "rolex hed ve", draft: {}, catalog });
    expect(rolex.reply).toContain("Rolex");
    expect(rolex.reply).toContain(formatMnt(250000));
    expect(rolex.reply).toContain("бэлэн");
    expect(rolex.reply).not.toMatch(/сахиус|Seiko/);
    expect(rolex.handoff).toBeNull();

    const omega = planTurn({ text: "omega bgaa yu", draft: {}, catalog });
    expect(omega.reply).toContain(formatMnt(350000));
    expect(omega.reply).toContain("бэлэн");
    expect(omega.handoff).toBeNull();

    const delivery = planTurn({ text: "hurgelt bga yu", draft: {}, catalog });
    expect(delivery.reply).toContain("Улаанбаатар дотор үнэгүй");
    expect(delivery.reply).toContain("урьдчилгаатай");
    expect(delivery.reply).toContain("15,000₮");
    expect(delivery.reply).toContain("хүргэсний дараа төлнө");
    expect(delivery.reply).toContain("30 минутаас 2 цаг");
    expect(delivery.reply).toContain("Орон нутгийн унаанд");
    expect(delivery.reply).not.toContain("захиалгаар ирнэ");
    expect(delivery.handoff).toBeNull();
  });

  it("still hands off a brand the store does not carry", () => {
    const asked = planTurn({ text: "patek bgaa yu", draft: {}, catalog });
    expect(asked.reply).toContain("бэлэн байхгүй, захиалгаар ирнэ");
    expect(asked.reply).not.toMatch(/\d/);
    expect(asked.handoff?.reason).toBe("unknown_product");
  });
});

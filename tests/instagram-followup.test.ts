import { describe, expect, it, vi } from "vitest";
import { AI_TIMEOUT_MS, createShopAi, extractionInput, POLISH_SYSTEM } from "@/lib/instagram/ai";
import type { BotProduct } from "@/lib/instagram/catalog";
import { FAQ, LOCATION_ANSWER, paymentReply, QUALITY_GENERAL, WARRANTY_ANSWER } from "@/lib/instagram/faq";
import { normalizeCustomerText } from "@/lib/instagram/latin";
import { formatMnt } from "@/lib/instagram/money";
import { groundedReply, orderSavedReply, planTurn } from "@/lib/instagram/plan";
import { runCustomerTurn } from "@/lib/instagram/turn";
import type { Draft } from "@/lib/instagram/types";

const omega: BotProduct = {
  id: 10,
  name: "OMEGA SEAMASTER",
  category: "WATCHES",
  price: 350000,
  image: "https://cdn.example.com/omega.jpg",
  images: ["https://cdn.example.com/omega.jpg"],
  description: "300м усны хамгаалалттай дайвер цаг.",
  stock: 5,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [],
};

describe("the live Omega follow-up", () => {
  it("keeps Omega in context and does not call a quality question a missing product", () => {
    expect(normalizeCustomerText("her chanartai we")).toBe("хэр чанартай вэ");

    const first = planTurn({ text: "omega", draft: {}, catalog: [omega] });
    expect(first.reply).toContain("OMEGA SEAMASTER");
    expect(first.reply).toContain(formatMnt(350000));
    expect(first.reply).toContain("бэлэн");
    expect(first.images).toEqual(["https://cdn.example.com/omega.jpg"]);
    expect(first.draft.productId).toBe(omega.id);
    expect(first.handoff).toBeNull();

    const quality = planTurn({ text: "her chanartai we", draft: first.draft, catalog: [omega] });
    expect(quality.reply.startsWith("«OMEGA SEAMASTER»")).toBe(true);
    expect(quality.reply).toContain("904L зэвэрдэггүй ган");
    expect(quality.reply).toContain("Sapphire шилтэй");
    expect(quality.reply).toContain("Захиалах уу, хүргэлтээр авах уу?");
    expect(quality.reply).not.toContain("Автомат");
    expect(quality.reply).not.toContain("Кварц");
    expect(quality.reply).not.toContain("хөлс, чийгэнд");
    expect(quality.reply).not.toContain("хагарч");
    expect(quality.reply).not.toContain("захиалгаар ирнэ");
    expect(quality.reply).not.toContain("350");
    expect(quality.reply).not.toMatch(/хагардаггүй|оригинал|баталгаа/);
    expect(quality.handoff).toBeNull();
    expect(quality.reply.length).toBeLessThan(400);
    expect(quality.draft.productId).toBe(omega.id);

    const repeat = planTurn({
      text: "чанар ямар вэ",
      draft: first.draft,
      catalog: [omega],
      lastReply: quality.reply,
    });
    expect(repeat.skipSend).toBe(true);
    expect(repeat.reply).toBe("");
    expect(repeat.handoff).toBeNull();
  });

  it("treats Latin follow-ups as the same watch", () => {
    const first = planTurn({ text: "omega", draft: {}, catalog: [omega] });

    const color = planTurn({ text: "ungu", draft: first.draft, catalog: [omega] });
    expect(color.reply).toContain("OMEGA SEAMASTER");
    expect(color.reply).not.toContain("захиалгаар ирнэ");
    expect(color.handoff).toBeNull();

    const photo = planTurn({ text: "zurag baina uu", draft: first.draft, catalog: [omega] });
    expect(photo.images).toEqual(["https://cdn.example.com/omega.jpg"]);
    expect(photo.reply).toContain("OMEGA SEAMASTER");

    const buy = planTurn({ text: "avya", draft: first.draft, catalog: [omega] });
    expect(buy.reply).toContain("OMEGA SEAMASTER");
    expect(buy.reply).toContain(formatMnt(350000));
    expect(buy.reply).toContain("Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй");
    expect(buy.reply).not.toMatch(/хэдэн ширхэг|таны нэр|урьдчилгаа|механизм/i);
    expect(buy.reply).not.toContain("захиалгаар ирнэ");
    expect(buy.draft.productId).toBe(omega.id);
    expect(buy.draft.awaiting).toBe("details");

    const delivery = planTurn({ text: "hurgelt", draft: first.draft, catalog: [omega] });
    expect(delivery.reply).toContain("Улаанбаатар дотор үнэгүй");
    expect(delivery.reply).toContain("урьдчилгаатай");
    expect(delivery.reply).toContain("15,000₮");
    expect(delivery.reply).toContain("хүргэсний дараа төлнө");
    expect(delivery.reply).toContain("30 минутаас 2 цаг");
    expect(delivery.reply).toContain("Орон нутгийн унаанд");
    expect(delivery.handoff).toBeNull();
  });
});

describe("questions without an approved answer", () => {
  it("answers material, movement, and warranty from the approved facts, and hands authenticity to the owner", () => {
    expect(FAQ.find((entry) => entry.id === "warranty")?.answer).toBe(WARRANTY_ANSWER);
    expect(FAQ.find((entry) => entry.id === "authenticity")?.answer).toBeNull();
    expect(FAQ.find((entry) => entry.id === "payment")?.answer).toBeTruthy();
    expect(FAQ.find((entry) => entry.id === "delivery")?.answer).toContain("үнэгүй");

    const material = planTurn({ text: "ymar materialtai", draft: {}, catalog: [omega] });
    expect(material.reply).toBe(QUALITY_GENERAL);
    expect(material.handoff).toBeNull();

    const asked = planTurn({ text: "чанар ямар вэ", draft: {}, catalog: [omega] });
    expect(asked.reply).toBe(QUALITY_GENERAL);

    const automatic = {
      ...omega,
      description: "Автомат механизм. 300м усны хамгаалалттай.",
    };
    const namedQuality = planTurn({ text: "чанар ямар вэ", draft: { productId: automatic.id }, catalog: [automatic] });
    expect(namedQuality.reply).toContain("«OMEGA SEAMASTER»");
    expect(namedQuality.reply).toContain("Автомат механизмтай");
    expect(namedQuality.reply).not.toContain("Кварц механизмтай");
    expect(namedQuality.reply).toContain("Захиалах уу");
    expect(namedQuality.reply.length).toBeLessThan(400);

    const compared = planTurn({ text: "автомат кварц ялгаа", draft: {}, catalog: [omega] });
    expect(compared.reply).toContain("Автомат");
    expect(compared.reply).toContain("Кварц");
    expect(compared.reply).toContain("батарей");
    expect(compared.reply).not.toContain("OMEGA SEAMASTER");
    expect(compared.handoff).toBeNull();

    const named = planTurn({ text: "механизм нь ямар вэ", draft: { productId: automatic.id }, catalog: [automatic] });
    expect(named.reply).toContain("OMEGA SEAMASTER");
    expect(named.reply).toContain("автомат");
    expect(named.reply).not.toContain("кварц цаг");

    const water = planTurn({ text: "усны хамгаалалт", draft: { productId: omega.id }, catalog: [omega] });
    expect(water.reply).toContain("300м");
    expect(water.reply).not.toMatch(/бүрэн ус|waterproof/i);
    expect(water.handoff).toBeNull();

    const unknownWater = planTurn({
      text: "water resistance",
      draft: { productId: 11 },
      catalog: [{ ...omega, id: 11, description: "Дайвер цаг." }],
    });
    expect(unknownWater.reply).toContain("усны хамгаалалтын үзүүлэлт каталогт алга");
    expect(unknownWater.reply).not.toMatch(/эзэн|холбогдоно/i);
    expect(unknownWater.handoff).toBeNull();

    expect(normalizeCustomerText("batalgaa")).toBe("баталгаа");
    expect(normalizeCustomerText("butsaaj bolhu")).toBe("буцааж болхуу");
    expect(normalizeCustomerText("solij bolhu")).toBe("сольж болхуу");
    expect(normalizeCustomerText("garantee")).toBe("баталгаа");
    for (const text of ["баталгаа байна уу", "batalgaa", "butsaaj bolhu", "solij bolhu", "garantee", "лац"]) {
      const warranty = planTurn({ text, draft: { productId: omega.id }, catalog: [omega] });
      expect(warranty.reply).toBe(WARRANTY_ANSWER);
      expect(warranty.handoff).toBeNull();
      expect(warranty.reply.length).toBeLessThan(400);
    }

    const original = planTurn({ text: "оригинал уу", draft: { productId: omega.id }, catalog: [omega] });
    expect(original.reply).toBe("Энийг эзэн тодорхой хэлж өгнө, удахгүй холбогдоно.");
    expect(original.handoff?.reason).toBe("unanswered");
  });

  it("does not invent availability or hand off for a brand absent from the catalog", () => {
    const asked = planTurn({ text: "patek bgaa yu", draft: {}, catalog: [omega] });
    expect(asked.reply).toContain("каталогоос олдсонгүй");
    expect(asked.reply).not.toMatch(/захиалгаар ирнэ|эзэн тантай холбогдоно/i);
    expect(asked.handoff).toBeNull();
  });
});

describe("replying to the Omega message", () => {
  it("restates that Omega is in stock instead of calling it missing", () => {
    expect(normalizeCustomerText("belen baina gesen shvvdee")).toBe("бэлэн байна гэсэн шүү дээ");
    expect(normalizeCustomerText("belen baina gesen shuu dee")).toBe("бэлэн байна гэсэн шүү дээ");

    const first = planTurn({ text: "omega", draft: {}, catalog: [omega] });
    const quality = planTurn({ text: "her chanartai we", draft: first.draft, catalog: [omega] });
    const complaint = planTurn({
      text: "belen baina gesen shvvdee",
      draft: quality.draft,
      catalog: [omega],
      contextProductId: omega.id,
      alreadyHandedOff: true,
    });
    expect(complaint.reply).toBe(`Уучлаарай, «OMEGA SEAMASTER» бэлэн байгаа, ${formatMnt(350000)}.\nЭзэн тантай холбогдоно.`);
    expect(complaint.reply).not.toContain("захиалгаар ирнэ");
    const lines = complaint.reply.split("\n").map((line) => line.trim()).filter(Boolean);
    expect(new Set(lines).size).toBe(lines.length);

    for (const text of ["та бэлэн гэсэн", "yag ali ni ve", "belen baina gesen shuu dee"]) {
      const again = planTurn({
        text,
        draft: {},
        catalog: [omega],
        contextProductId: omega.id,
      });
      expect(again.reply).toContain("Уучлаарай");
      expect(again.reply).toContain("OMEGA SEAMASTER");
      expect(again.reply).toContain("бэлэн байгаа");
      expect(again.reply).toContain(formatMnt(350000));
      expect(again.reply).not.toContain("захиалгаар ирнэ");
    }
  });
});

describe("payment", () => {
  it("offers QPay and the bank account, and puts the account on a chat order", () => {
    expect(normalizeCustomerText("yaj tuluh ve")).toBe("яаж төлөх вэ");
    for (const text of ["yaj tuluh ve", "данс", "qpay", "төлбөр"]) {
      const asked = planTurn({ text, draft: {}, catalog: [omega] });
      expect(asked.reply).toContain("QPay");
      expect(asked.reply).toContain("https://vault13-six.vercel.app/watches");
      expect(asked.reply).toContain("340005005048408917");
      expect(asked.reply).toContain("Мөнх-Очир Санж");
      expect(asked.reply).toContain("Хаан банк");
      expect(asked.reply).toContain("Энгийн хүргэлтэд урьдчилгаа");
      expect(asked.reply).toContain("Шуурхай хүргэлтийг хүргэсний дараа төлнө");
      expect(asked.handoff).toBeNull();
      expect(asked.reply.length).toBeLessThan(400);
    }

    const saved = orderSavedReply({ id: 12, total: 350000 }, false);
    expect(saved).toContain("340005005048408917");
    expect(saved).toContain("Мөнх-Очир Санж");
    expect(saved).toContain("Хаан банк");
    expect(saved).toContain("Энгийн хүргэлтэд урьдчилгаа");
    expect(saved).not.toContain("тохирно");
    expect(saved).not.toContain("Шуурхай");

    const express = orderSavedReply({ id: 13, total: 350000 }, false, "express");
    expect(express).toContain("Шуурхай хүргэлтийг хүргэсний дараа төлнө");
    expect(express).not.toContain("340005005048408917");
    expect(express).not.toContain("урьдчилгаа");

    const previousBank = process.env.PAYMENT_BANK_NAME;
    const previousNumber = process.env.PAYMENT_ACCOUNT_NUMBER;
    process.env.PAYMENT_BANK_NAME = "Голомт банк";
    process.env.PAYMENT_ACCOUNT_NUMBER = "999";
    expect(paymentReply()).toContain("Голомт банк");
    expect(paymentReply()).toContain("999");
    if (previousBank === undefined) delete process.env.PAYMENT_BANK_NAME;
    else process.env.PAYMENT_BANK_NAME = previousBank;
    if (previousNumber === undefined) delete process.env.PAYMENT_ACCOUNT_NUMBER;
    else process.env.PAYMENT_ACCOUNT_NUMBER = previousNumber;
    expect(paymentReply()).toContain("Хаан банк");
    expect(paymentReply()).not.toContain("Голомт");
    expect(paymentReply()).toContain("340005005048408917");
  });

  it("tells an express chat order to pay after delivery and does not ask for prepayment", async () => {
    const scarf: BotProduct = { ...omega, id: 8, name: "Шарф", category: "ACCESSORIES" };
    let draft: Draft = {};
    for (const text of ["авья", "1", "Болд", "99112233", "БЗД 5-р хороо", "shuurhai"]) {
      const step = planTurn({ text, draft, catalog: [scarf] });
      expect(step.order).toBeNull();
      draft = step.draft;
    }
    expect(draft.delivery).toBe("express");
    expect(draft.awaiting).toBe("confirm");

    const placed = await runCustomerTurn({
      text: "тийм",
      draft,
      catalog: [scarf],
      placeOrder: async (order) => {
        expect(order.notes).toContain("хүргэсний дараа");
        return { ok: true, id: 13, total: 350000, duplicate: false };
      },
    });
    expect(placed.reply).toContain("Шуурхай хүргэлтийг хүргэсний дараа төлнө");
    expect(placed.reply).not.toContain("340005005048408917");
    expect(placed.reply).not.toContain("урьдчилгаа");
    expect(normalizeCustomerText("express")).toBe("шуурхай");
  });
});

describe("where the shop is", () => {
  it("says there is no shop and where to look, without handing off", () => {
    expect(normalizeCustomerText("delguur hana bdg")).toBe("дэлгүүр хаана байдаг");
    expect(normalizeCustomerText("ochij uzej bolhu")).toBe("очиж үзэж болхуу");
    expect(normalizeCustomerText("irj awj bolhu")).toBe("ирж авч болхуу");

    for (const text of ["хаана байдаг", "delguur hana bdg", "ochij uzej bolhu", "irj awj bolhu", "pickup"]) {
      const asked = planTurn({ text, draft: {}, catalog: [omega] });
      expect(asked.reply).toBe(LOCATION_ANSWER);
      expect(asked.handoff).toBeNull();
      expect(asked.reply).not.toContain("Эзэн тантай холбогдоно");
      expect(asked.reply.length).toBeLessThan(400);
    }
  });
});

describe("optional model polish stays grounded", () => {
  it("drops a rephrase that invents a price and keeps a rephrase that does not", async () => {
    const source = planTurn({ text: "omega", draft: {}, catalog: [omega] }).reply;
    expect(groundedReply(source, "Энэ цаг 999999 төгрөг, маш сайн чанартай.")).toBe(source);
    expect(groundedReply(source, `${source} Хэзээ ч зэвэрдэггүй, шил хагардаггүй, оригинал баталгаатай.`)).toBe(source);
    expect(groundedReply(source, `${source} За.`)).toContain("За.");
    expect(groundedReply(QUALITY_GENERAL, `${QUALITY_GENERAL} За.`)).toMatch(/зэвэрдэггүй ган[\s\S]*За\.$/);
    expect(groundedReply(QUALITY_GENERAL, "Энэ цаг зэвэрдэггүй.")).toBe(QUALITY_GENERAL);
    expect(groundedReply(source, `${source} Баталгаатай.`)).toBe(source);
    const keptPolicy = "Механизм дээр 1 жил, батарей дээр 1 жил. 7 хоногийн дотор буцааж болно.";
    expect(groundedReply(WARRANTY_ANSWER, keptPolicy)).toBe(keptPolicy);
    expect(groundedReply(WARRANTY_ANSWER, "Механизм дээр 2 жилийн баталгаатай.")).toBe(WARRANTY_ANSWER);
    expect(groundedReply(WARRANTY_ANSWER, "30 хоногийн дотор буцаалттай.")).toBe(WARRANTY_ANSWER);

    const invented = await runCustomerTurn({
      text: "omega",
      draft: {},
      catalog: [omega],
      placeOrder: async () => ({ ok: true, id: 1, total: 350000, duplicate: false }),
      polish: async () => "Үнэ 999999₮, оригинал.",
    });
    expect(invented.reply).toContain(formatMnt(350000));
    expect(invented.reply).not.toContain("999999");
    expect(invented.reply).not.toContain("оригинал");

    const kept = await runCustomerTurn({
      text: "omega",
      draft: {},
      catalog: [omega],
      placeOrder: async () => ({ ok: true, id: 1, total: 350000, duplicate: false }),
      polish: async (reply) => `${reply} За.`,
    });
    expect(kept.reply.endsWith("За.")).toBe(true);
    expect(kept.reply).toContain(formatMnt(350000));
  });

  it("asks the model for a warm rewrite and logs the status when it fails", async () => {
    expect(AI_TIMEOUT_MS).toBe(15000);
    expect(POLISH_SYSTEM).toContain(QUALITY_GENERAL);
    expect(POLISH_SYSTEM).toContain("warm, natural");
    expect(POLISH_SYSTEM).toContain("Do not add a number");

    const previousKey = process.env.AI_API_KEY;
    const previousProvider = process.env.AI_PROVIDER;
    process.env.AI_API_KEY = "test-key";
    process.env.AI_PROVIDER = "xai";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("no", { status: 503 }));
    try {
      const ai = createShopAi();
      await expect(ai?.polishReply("Сайн байна уу.")).rejects.toThrow(/AI provider/);
      expect(warn).toHaveBeenCalledWith("[instagram] AI request failed: 503 no");
    } finally {
      fetchMock.mockRestore();
      warn.mockRestore();
      if (previousKey === undefined) delete process.env.AI_API_KEY;
      else process.env.AI_API_KEY = previousKey;
      if (previousProvider === undefined) delete process.env.AI_PROVIDER;
      else process.env.AI_PROVIDER = previousProvider;
    }
  });

  it("sends the recent turns into the classifier", () => {
    const payload = extractionInput("her chanartai we", { productId: 10 }, [
      { role: "customer", text: "omega" },
      { role: "bot", text: "«OMEGA SEAMASTER»-ийн үнэ 350,000₮." },
    ]);
    expect(payload.recentTurns.map((turn) => turn.text)).toEqual([
      "omega",
      "«OMEGA SEAMASTER»-ийн үнэ 350,000₮.",
    ]);
    expect(payload.message).toBe("her chanartai we");
  });
});

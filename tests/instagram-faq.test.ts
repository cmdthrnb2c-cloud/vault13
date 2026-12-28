import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { parseCustomerMessage } from "@/lib/instagram/intent";
import { formatMnt } from "@/lib/instagram/money";
import { planTurn } from "@/lib/instagram/plan";

const omega: BotProduct = {
  id: 21,
  name: "Omega Seamaster Diver 300",
  category: "WATCHES",
  price: 350000,
  image: "",
  images: [],
  description: "Автомат механизмтэй",
  stock: 2,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [],
};

const tissot: BotProduct = {
  ...omega,
  id: 22,
  name: "Tissot PRX",
  price: 280000,
  description: "",
  variants: [{
    color: "Black",
    images: [],
    availability: "IN_STOCK",
    sizes: [{ size: "OS", stock: 2 }],
  }],
};

const catalog = [omega, tissot];
const noOwnerHandoff = (reply: string) =>
  expect(reply).not.toMatch(/эзэн тантай холбогдоно|эзэн тодорхой|удахгүй холбогдоно/i);

describe("Instagram FAQ and catalog responses", () => {
  it("classifies warranty questions separately from stock questions", () => {
    expect(parseCustomerMessage("Танай цаг баталгаатай юу?").intent).toBe("warranty");
    expect(parseCustomerMessage("Баталгаат хугацаа хэд вэ?").intent).toBe("warranty");
    expect(parseCustomerMessage("Танай цаг хэр чанартай вэ?").intent).toBe("quality");
    expect(parseCustomerMessage("Хүргэлт байгаа юу?").intent).toBe("delivery");
    expect(parseCustomerMessage("Усанд зүүж болох уу?").intent).toBe("water_resistance");
  });

  it.each([
    ["Танай цаг баталгаатай юу?", "warranty"],
    ["Танай цаг хэр чанартай вэ?", "quality"],
    ["Хүргэлт байгаа юу?", "delivery"],
    ["Omega Seamaster хэд вэ?", "price"],
    ["Tissot blue байна уу?", "availability"],
    ["Automatic цаг байна уу?", "availability"],
    ["Усанд зүүж болох уу?", "water_resistance"],
    ["Баталгаат хугацаа хэд вэ?", "warranty"],
  ] as const)("answers %s from verified FAQ/catalog facts", (text, intent) => {
    const result = planTurn({ text, draft: {}, catalog });

    expect(result.intent).toBe(intent);
    expect(result.reply).toMatch(/[А-Яа-яӨөҮү]/);
    expect(result.handoff).toBeNull();
    noOwnerHandoff(result.reply);

    if (text === "Танай цаг баталгаатай юу?") {
      expect(result.reply).toContain("1 жил");
      expect(result.reply).toContain("7 хоногийн");
      expect(result.reply).not.toContain("₮");
    }
    if (text === "Танай цаг хэр чанартай вэ?") {
      expect(result.reply).toContain("904L зэвэрдэггүй ган");
      expect(result.reply).toContain("Sapphire");
      expect(result.reply).not.toContain("₮");
    }
    if (text === "Хүргэлт байгаа юу?") {
      expect(result.reply).toContain("Хотын А бүсэд хүргэлт үнэгүй");
      expect(result.reply).toContain("8,000₮");
      expect(result.reply).toContain("унаагаар");
      expect(result.reply).not.toMatch(/урьдчилгаа|15,000|10,000/);
    }
    if (text === "Omega Seamaster хэд вэ?") {
      expect(result.reply).toContain("Omega Seamaster Diver 300");
      expect(result.reply).toContain(formatMnt(omega.price));
    }
    if (text === "Tissot blue байна уу?") {
      expect(result.reply).toContain("өнгө алга");
      expect(result.reply).toContain("Black");
    }
    if (text === "Automatic цаг байна уу?") {
      expect(result.reply).toContain("Omega Seamaster Diver 300");
      expect(result.reply).toContain("Автомат механизмтэй");
    }
    if (text === "Усанд зүүж болох уу?") {
      expect(result.reply).toContain("Ямар загварын цаг вэ?");
      expect(result.reply).not.toMatch(/усанд сэлж|усанд сэлэхэд тохирно/i);
    }
    if (text === "Баталгаат хугацаа хэд вэ?") {
      expect(result.reply).toContain("1 жил");
      expect(result.reply).toContain("7 хоногийн");
      expect(result.reply).not.toContain("₮");
    }
  });

  it("answers delivery from the verified store policy, regardless of catalog contents", () => {
    const preorder = { ...omega, availability: "PREORDER" as const };
    const result = planTurn({
      text: "Хүргэлт байгаа юу?",
      draft: {},
      catalog: [preorder],
    });

    expect(result.reply).toContain("Хотын А бүсэд хүргэлт үнэгүй");
    expect(result.reply).toContain("8,000₮");
    expect(result.reply).toContain("унаагаар");
    noOwnerHandoff(result.reply);
  });

  it("does not append a previous owner handoff to an unrelated FAQ answer", () => {
    const result = planTurn({
      text: "Хүргэлт байгаа юу?",
      draft: {},
      catalog,
      alreadyHandedOff: true,
    });

    expect(result.reply).toContain("Хотын А бүсэд хүргэлт үнэгүй");
    expect(result.reply).toContain("8,000₮");
    noOwnerHandoff(result.reply);
  });

  it("answers a delivery question during checkout without advancing the order", () => {
    const draft = { id: "delivery-question", productId: omega.id, awaiting: "delivery" as const };
    const result = planTurn({
      text: "Хүргэлт байгаа юу?",
      draft,
      catalog,
    });

    expect(result.reply).toContain("Хотын А бүсэд хүргэлт үнэгүй");
    expect(result.reply).toContain("8,000₮");
    expect(result.draft).toEqual(draft);
    expect(result.order).toBeNull();
    expect(result.handoff).toBeNull();
  });

  it("uses the approved fallback price when Supabase has no product row", () => {
    const result = planTurn({ text: "Omega Seamaster хэд вэ?", draft: {}, catalog: [] });

    expect(result.reply).toContain("Omega Seamaster Diver 300M");
    expect(result.reply).toContain(formatMnt(350000));
    expect(result.reply).toContain("бэлэн");
    expect(result.reply).not.toContain("каталогоос олдсонгүй");
    expect(result.handoff).toBeNull();
  });
});

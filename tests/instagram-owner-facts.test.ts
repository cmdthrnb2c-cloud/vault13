import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { formatMnt } from "@/lib/instagram/money";
import { ORDER_ADDRESS_CYRILLIC, planTurn } from "@/lib/instagram/plan";
import { STAFF_HANDOFF } from "@/lib/instagram/handoff";

const rolex: BotProduct = {
  id: 1,
  name: "ROLEX GOLD",
  category: "WATCHES",
  price: 250000,
  image: "",
  images: [],
  description: "Автомат механизм.",
  stock: 2,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [],
};

const prx: BotProduct = {
  id: 2,
  name: "Tissot PRX",
  category: "WATCHES",
  price: 300000,
  image: "",
  images: [],
  description: "Кварц механизм.",
  stock: 2,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [],
};

describe("owner-confirmed watch facts", () => {
  it("names the Omega Seamaster Diver 300M at 350,000 and keeps the PRX at 300,000", () => {
    for (const text of ["omega", "seamaster", "diver", "300m"]) {
      const turn = planTurn({ text, draft: {}, catalog: [] });
      expect(turn.reply).toContain("Omega Seamaster Diver 300M");
      expect(turn.reply).toContain(formatMnt(350000));
      expect(turn.reply).not.toContain("350k");
    }
    const tissot = planTurn({ text: "Tissot PRX хэд вэ?", draft: {}, catalog: [] });
    expect(tissot.reply).toContain("Tissot PRX");
    expect(tissot.reply).toContain(formatMnt(300000));
    expect(tissot.reply).not.toContain(formatMnt(350000));

    const gold = planTurn({ text: "ROLEX GOLD", draft: {}, catalog: [rolex] });
    expect(gold.reply).toContain("ROLEX GOLD");
    const datejust = planTurn({ text: "Rolex Datejust", draft: {}, catalog: [] });
    expect(datejust.reply).toContain("Rolex Datejust");
    expect(datejust.reply).toContain(formatMnt(250000));
  });

  it("states A-zone free delivery, 8,000₮ outside A zone, and countryside delivery only when asked", () => {
    const asked = planTurn({ text: "hurgelt", draft: {}, catalog: [] });
    expect(asked.reply).toContain("Хотын А бүсэд хүргэлт үнэгүй");
    expect(asked.reply).toContain("8,000₮");
    expect(asked.reply).toContain("захиалсан өдөртөө");
    expect(asked.reply).toContain("унаагаар");
    expect(asked.reply).not.toMatch(/урьдчилгаа|10,000|15,000|20,000|эзэн/i);

    const order = planTurn({ text: "omega awya", draft: {}, catalog: [] });
    expect(order.reply).toContain(ORDER_ADDRESS_CYRILLIC);
    expect(order.reply).not.toContain("унаагаар");
    expect(order.reply).not.toMatch(/урьдчилгаа|10,000|20,000/);
  });

  it("states 904L and sapphire, confirms only the Omega movement, and does not say эзэн", () => {
    const material = planTurn({ text: "материал", draft: { productId: prx.id }, catalog: [prx] });
    expect(material.reply).toContain("904L");
    expect(material.reply).toContain("Sapphire");
    expect(material.reply).not.toMatch(/кварц|автомат|эзэн/i);

    const omega = { ...prx, id: 3, name: "Omega Seamaster Diver 300M", description: "" };
    const omegaMove = planTurn({ text: "механизм", draft: { productId: omega.id }, catalog: [omega] });
    expect(omegaMove.reply).toContain("автомат");
    expect(omegaMove.handoff).toBeNull();

    const otherMove = planTurn({ text: "механизм", draft: { productId: prx.id }, catalog: [prx] });
    expect(otherMove.reply).toBe(STAFF_HANDOFF);
    expect(otherMove.reply).not.toMatch(/кварц|автомат|эзэн/i);
    expect(otherMove.handoff?.reason).toBe("unanswered");
  });
});

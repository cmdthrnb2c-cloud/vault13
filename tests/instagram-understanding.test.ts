import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { normalizeCustomerText } from "@/lib/instagram/latin";
import { parseCustomerMessage, parseModelSlots } from "@/lib/instagram/intent";
import { planTurn } from "@/lib/instagram/plan";
import { runCustomerTurn } from "@/lib/instagram/turn";

const omega: BotProduct = {
  id: 10,
  name: "OMEGA SEAMASTER",
  category: "WATCHES",
  price: 350000,
  image: "",
  images: [],
  description: "Автомат механизмтэй",
  stock: 5,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [],
};

const rolex: BotProduct = {
  ...omega,
  id: 11,
  name: "ROLEX GMT-MASTER",
  price: 250000,
  description: "Автомат механизмтэй",
};

describe("Mongolian customer understanding", () => {
  it.each([
    ["une?", "price"],
    ["bga yu?", "availability"],
    ["ter ni?", "followup"],
    ["nuguu", "followup"],
    ["bas neg", "followup"],
    ["har ungutei ni", "unknown"],
    ["Omega ba Rolex haritsuul", "compare"],
    ["buruu baraa irsen", "complaint"],
    ["zahialgaa solih", "change_order"],
    ["yasaan be", "general"],
    ["huntei holbogdmoor bn", "handoff"],
  ] as const)("classifies %s as %s", (text, intent) => {
    expect(parseCustomerMessage(normalizeCustomerText(text)).intent).toBe(intent);
  });

  it("normalizes common Latin Mongolian short forms and misspellings", () => {
    expect(normalizeCustomerText("une?")).toBe("үнэ");
    expect(normalizeCustomerText("bga yu?")).toBe("байгаа юу");
    expect(normalizeCustomerText("ter ni?")).toBe("тэр нь");
    expect(normalizeCustomerText("har ungutei ni")).toBe("хар өнгөтэй нь");
    expect(normalizeCustomerText("nuguu")).toBe("нөгөө");
    expect(normalizeCustomerText("bas neg")).toBe("бас нэг");
  });

  it("keeps a product conversation coherent across follow-up messages", () => {
    const first = planTurn({ text: "omega", draft: {}, catalog: [omega] });
    expect(first.draft.productId).toBe(omega.id);

    const price = planTurn({
      text: "une?",
      draft: first.draft,
      catalog: [omega],
    });

    expect(price.intent).toBe("price");
    expect(price.reply).toContain("OMEGA SEAMASTER");
    expect(price.reply).toContain("350,000");

    const availability = planTurn({
      text: "bga yu?",
      draft: first.draft,
      catalog: [omega],
    });
    expect(availability.intent).toBe("availability");
    expect(availability.reply).toContain("бэлэн");
    expect(availability.reply).toContain("5 ширхэг");

    const reference = planTurn({
      text: "ter ni une?",
      draft: first.draft,
      catalog: [omega],
    });
    expect(reference.intent).toBe("price");
    expect(reference.reply).toContain("OMEGA SEAMASTER");
  });

  it("plans compare, complaint, change, general, and follow-up intents safely", () => {
    const compare = planTurn({
      text: "Omega ba Rolex haritsuul",
      draft: {},
      catalog: [omega, rolex],
    });
    expect(compare.intent).toBe("compare");
    expect(compare.reply).toContain("OMEGA SEAMASTER");
    expect(compare.reply).toContain("ROLEX GMT-MASTER");
    expect(compare.order).toBeNull();
    expect(compare.handoff).toBeNull();

    const complaint = planTurn({
      text: "buruu baraa irsen",
      draft: { productId: omega.id },
      catalog: [omega],
    });
    expect(complaint.intent).toBe("complaint");
    expect(complaint.reply).toContain("OMEGA SEAMASTER");
    expect(complaint.handoff).toBeNull();

    const change = planTurn({
      text: "zahialgaa solih",
      draft: { productId: omega.id, awaiting: "quantity" },
      catalog: [omega],
    });
    expect(change.intent).toBe("change_order");
    expect(change.draft).toMatchObject({ productId: omega.id, awaiting: "quantity" });
    expect(change.order).toBeNull();

    const general = planTurn({ text: "yasaan be", draft: {}, catalog: [omega] });
    expect(general.intent).toBe("general");
    expect(general.reply).toContain("Юу сонирхож байна?");

    const followup = planTurn({
      text: "ter ni",
      draft: { productId: omega.id },
      catalog: [omega],
    });
    expect(followup.intent).toBe("followup");
    expect(followup.reply).toContain("OMEGA SEAMASTER");
  });

  it("handles image requests, ambiguous references, and context switches in sequence", () => {
    const first = planTurn({ text: "omega", draft: {}, catalog: [omega, rolex] });
    const image = planTurn({
      text: "zurag baina uu",
      draft: first.draft,
      catalog: [omega, rolex],
    });
    expect(image.intent).toBe("pictures");
    expect(image.reply).toContain("OMEGA SEAMASTER");

    const ambiguous = planTurn({
      text: "ter ni",
      draft: {},
      catalog: [omega, rolex],
    });
    expect(ambiguous.intent).toBe("followup");
    expect(ambiguous.reply).toContain("Аль барааны талаар");
    expect(ambiguous.reply).not.toContain("TOMI");

    const switched = planTurn({
      text: "rolex",
      draft: first.draft,
      catalog: [omega, rolex],
    });
    expect(switched.draft.productId).toBe(rolex.id);
    expect(switched.reply).toContain("ROLEX GMT-MASTER");

    const rolexPrice = planTurn({
      text: "une?",
      draft: switched.draft,
      catalog: [omega, rolex],
    });
    expect(rolexPrice.intent).toBe("price");
    expect(rolexPrice.reply).toContain("ROLEX GMT-MASTER");
    expect(rolexPrice.reply).not.toContain("OMEGA SEAMASTER");
  });

  it("uses checkout fields only when the customer supplies a valid answer", () => {
    const color = parseCustomerMessage(
      normalizeCustomerText("har ungutei ni"),
      { productId: omega.id, awaiting: "color" },
    );
    expect(color.intent).toBe("buy");
    expect(color.color).toBe("black");

    const quantity = parseCustomerMessage(
      normalizeCustomerText("bas neg"),
      { productId: omega.id, awaiting: "quantity" },
    );
    expect(quantity.intent).toBe("buy");
    expect(quantity.quantity).toBe(1);
  });

  it("allows new deterministic intents through model-slot parsing", () => {
    expect(parseModelSlots({ intent: "compare" })?.intent).toBe("compare");
    expect(parseModelSlots({ intent: "complaint" })?.intent).toBe("complaint");
    expect(parseModelSlots({ intent: "change_order" })?.intent).toBe("change_order");
    expect(parseModelSlots({ intent: "followup" })?.intent).toBe("followup");
    expect(parseModelSlots({ intent: "general" })?.intent).toBe("general");
  });

});

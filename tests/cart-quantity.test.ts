import { describe, expect, it } from "vitest";
import { cartLineQuantity, cartTotal } from "@/lib/cart";

describe("cart quantity", () => {
  it("keeps a line without a quantity at one", () => {
    expect(cartLineQuantity(undefined)).toBe(1);
    expect(cartTotal([{ price: "250,000₮" }, { price: "350,000₮" }])).toBe(600000);
  });

  it("multiplies the unit price by the selected quantity", () => {
    expect(cartLineQuantity(3)).toBe(3);
    expect(
      cartTotal([
        { price: "250,000₮", quantity: 2 },
        { price: "10,000₮", quantity: 1 },
      ])
    ).toBe(510000);
  });

  it("does not treat an out-of-range quantity as a valid count", () => {
    expect(cartLineQuantity(0)).toBe(1);
    expect(cartLineQuantity(100)).toBe(1);
    expect(cartLineQuantity(1.5)).toBe(1);
  });
});

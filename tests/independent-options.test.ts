import { it, expect } from "vitest";
import { colorOnly, oneSize, updateSizes } from "@/lib/product-options";

it("supports colors without a size selector", () => {
  const sizes = updateSizes([{ size: "M", stock: 2 }], ["M"], true);
  expect(colorOnly({ sizes })).toBe(true);
  expect(sizes).toEqual([{ size: oneSize, stock: 0 }]);
});
it("supports adding sizes without duplicating inventory", () => {
  const rows = [{ size: "M", stock: 4 }];
  const sizes = updateSizes(rows, ["M", "L", "XL"], false);
  expect(sizes).toEqual([
    ...rows,
    { size: "L", stock: 0 },
    { size: "XL", stock: 0 },
  ]);
  expect(colorOnly({ sizes })).toBe(false);
  expect(
    updateSizes([{ size: oneSize, stock: 4 }], ["38", "39"], false),
  ).toEqual([
    { size: "38", stock: 0 },
    { size: "39", stock: 0 },
  ]);
});

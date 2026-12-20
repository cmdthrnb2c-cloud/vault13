import { expect, it } from "vitest";
import { sales } from "@/app/admin/merchandising";
import { matches } from "@/app/ShopTools";
import { toBotCatalog } from "@/lib/instagram/catalog";

const item = {
  id: 1,
  name: "Band Hoodie",
  category: "CLOTHING, MUSIC_MERCH",
  price: "89000",
  stock: 0,
  variants: [
    {
      color: "Black",
      availability: "IN_STOCK",
      sizes: [
        { size: "M", stock: 2 },
        { size: "L", stock: 0 },
      ],
    },
    {
      color: "White",
      availability: "PREORDER",
      price: 99000,
      sizes: [{ size: "L", stock: 0 }],
    },
  ],
};
const filters = {
  query: "band",
  min: "",
  max: "90000",
  size: "M",
  color: "Black",
  status: "IN_STOCK",
  saved: true,
};

it("requires a single matching color, price, stock and size", () => {
  expect(matches(item, filters, [1])).toBe(true);
  expect(matches(item, filters, [])).toBe(false);
  expect(matches(item, { ...filters, size: "L" }, [1])).toBe(false);
  const preorder = {
    ...filters,
    status: "PREORDER",
    size: "L",
    color: "White",
  };
  expect(matches(item, preorder, [1])).toBe(false);
  expect(matches(item, { ...preorder, max: "" }, [1])).toBe(true);
});

it("excludes hidden catalog entries", () => {
  expect(toBotCatalog([{ ...item, hidden: true }])).toEqual([]);
});

it("counts only paid, non-cancelled items and leaves profit unknown without costs", () => {
  const paid = {
    payment_status: "PAID",
    total: 178000,
    items: [{ product_id: 1, quantity: 2, name: item.name }],
  };
  const orders = [
    paid,
    { ...paid, payment_status: "PENDING" },
    { ...paid, order_status: "Цуцлагдсан" },
  ];
  expect(sales(orders, [])).toMatchObject({
    revenue: 178000,
    count: 1,
    missing: 1,
    profit: null,
  });
  expect(sales(orders, [{ product_id: 1, unit_cost: 50000 }])).toMatchObject({
    revenue: 178000,
    profit: 78000,
    best: [{ name: item.name, count: 2 }],
  });
});

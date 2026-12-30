import { describe, expect, it } from "vitest";
import { toBotCatalog } from "@/lib/instagram/catalog";
import {
  INSTAGRAM_NEW_ORDER_STATUS,
  instagramOrderKey,
  readyInstagramOrder,
  recordedOrderFollowup,
  validDeliveryAddress,
  validMongolianPhone,
} from "@/lib/instagram/auto-order";

const catalog = toBotCatalog([
  { id: 17, name: "Omega Seamaster", category: "WATCHES", price: 350000, stock: 3 },
  { id: 18, name: "Tissot PRX Powermatic 80 Blue", category: "WATCHES", price: 300000, stock: 2 },
]);
const context = { currentProductId: 17, confirmed: {}, assumptions: {} };
const draft = { productId: 17, phone: "99112233", address: "БЗД 3-р байр", quantity: 1 };
const order = { model: "Omega Seamaster", name: null, phone: "99112233", address: "БЗД 3-р байр", price: 350000 };

describe("automatic Instagram order readiness", () => {
  it("accepts one in-stock watch with a Mongolian phone and address", () => {
    expect(validMongolianPhone("99112233")).toBe(true);
    expect(validMongolianPhone("12345678")).toBe(false);
    expect(validDeliveryAddress("БЗД 3-р байр")).toBe(true);
    expect(readyInstagramOrder({
      draft, order, catalog, context, text: "Хаяг БЗД 3-р байр", turns: [],
    })).toMatchObject({ productId: 17, phone: "99112233", address: "БЗД 3-р байр", quantity: 1 });
    expect(INSTAGRAM_NEW_ORDER_STATUS).toBe("Төлбөр хүлээгдэж байна");
  });

  it("does not prepare a row when phone or address is missing", () => {
    expect(readyInstagramOrder({
      draft: { productId: 17, address: "БЗД 3-р байр" },
      order: { ...order, phone: null },
      catalog, context, text: "Хаяг БЗД 3-р байр", turns: [],
    })).toBeNull();
    expect(readyInstagramOrder({
      draft: { productId: 17, phone: "99112233" },
      order: { ...order, address: null },
      catalog, context, text: "99112233", turns: [],
    })).toBeNull();
  });

  it("keeps the chosen model when the address contains a color or building name", () => {
    const ready = readyInstagramOrder({
      draft: { ...draft, address: "СБД Blue sky 12-р байр" },
      order: { ...order, address: "СБД Blue sky 12-р байр" },
      catalog, context, text: "Хаяг СБД Blue sky 12-р байр", turns: [],
    });
    expect(ready?.productId).toBe(17);
    expect(ready?.model).toBe("Omega Seamaster");
  });

  it("uses one stable key for the same conversation details", () => {
    const first = instagramOrderKey(7, 17, "99112233", "БЗД 3-р байр");
    const again = instagramOrderKey(7, 17, "99112233", "БЗД  3-р байр");
    expect(first).toBe(again);
    expect(first.length).toBeGreaterThanOrEqual(8);
    expect(first.length).toBeLessThanOrEqual(200);
  });

  it("hands a later cancel or product change to staff", () => {
    expect(recordedOrderFollowup({ recentOrderId: 44, recordedProductId: 17, text: "болих", nextProductId: 17 })).toBe("staff");
    expect(recordedOrderFollowup({ recentOrderId: 44, recordedProductId: 17, text: "PRX авъя", nextProductId: 18 })).toBe("staff");
    expect(recordedOrderFollowup({ recentOrderId: 44, recordedProductId: 17, text: "Хаяг БЗД 3-р байр", nextProductId: 17 })).toBe("already");
    expect(recordedOrderFollowup({ recentOrderId: null, text: "Хаяг БЗД 3-р байр" })).toBeNull();
  });
});

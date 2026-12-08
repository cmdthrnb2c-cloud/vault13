import { describe, expect, it } from "vitest";
import { findProducts, type BotProduct } from "@/lib/instagram/catalog";
import { formatMnt } from "@/lib/instagram/money";
import { runCustomerTurn } from "@/lib/instagram/turn";

const products: BotProduct[] = [
  {
    id: 101,
    name: "ROLEX GMT-MASTER II PEPSI",
    category: "WATCHES",
    price: 250000,
    image: "",
    images: [],
    description: "Автомат цаг.",
    stock: 1,
    availability: "IN_STOCK",
    listingStatus: "available",
    variants: [],
  },
  {
    id: 102,
    name: "ROLEX SUBMARINER GREEN",
    category: "WATCHES",
    price: 281000,
    image: "",
    images: [],
    description: "Усанд тэсвэртэй загвар.",
    stock: 2,
    availability: "IN_STOCK",
    listingStatus: "available",
    variants: [],
  },
  {
    id: 103,
    name: "ROLEX DATEJUST BLUE",
    category: "WATCHES",
    price: 312000,
    image: "",
    images: [],
    description: "Сонгодог загвар.",
    stock: 3,
    availability: "IN_STOCK",
    listingStatus: "available",
    variants: [],
  },
  {
    id: 104,
    name: "OMEGA SEAMASTER DIVER 300",
    category: "WATCHES",
    price: 343000,
    image: "",
    images: [],
    description: "Усанд тэсвэртэй загвар.",
    stock: 4,
    availability: "IN_STOCK",
    listingStatus: "available",
    variants: [],
  },
  {
    id: 105,
    name: "TISSOT PRX BLUE",
    category: "WATCHES",
    price: 374000,
    image: "",
    images: [],
    description: "Швейцар цаг.",
    stock: 5,
    availability: "IN_STOCK",
    listingStatus: "available",
    variants: [],
  },
  {
    id: 106,
    name: "CASIO G-SHOCK BLACK",
    category: "WATCHES",
    price: 405000,
    image: "",
    images: [],
    description: "Дижитал цаг.",
    stock: 6,
    availability: "IN_STOCK",
    listingStatus: "available",
    variants: [],
  },
  {
    id: 107,
    name: "SEIKO 5 AUTOMATIC",
    category: "WATCHES",
    price: 436000,
    image: "",
    images: [],
    description: "Автомат механизмтай.",
    stock: 7,
    availability: "IN_STOCK",
    listingStatus: "available",
    variants: [],
  },
  {
    id: 108,
    name: "CITIZEN ECO-DRIVE",
    category: "WATCHES",
    price: 467000,
    image: "",
    images: [],
    description: "Гэрлээр цэнэглэгддэг.",
    stock: 8,
    availability: "IN_STOCK",
    listingStatus: "available",
    variants: [],
  },
  {
    id: 109,
    name: "ORIENT BAMBINO",
    category: "WATCHES",
    price: 498000,
    image: "",
    images: [],
    description: "Сонгодог загвар.",
    stock: 9,
    availability: "IN_STOCK",
    listingStatus: "available",
    variants: [],
  },
  {
    id: 110,
    name: "LONGINES CONQUEST",
    category: "WATCHES",
    price: 529000,
    image: "",
    images: [],
    description: "Өдөр тутмын загвар.",
    stock: 10,
    availability: "IN_STOCK",
    listingStatus: "available",
    variants: [],
  },
];

describe("specific product price and stock answers", () => {
  it("does not let matching descriptions broaden an exact model query", () => {
    const withRepeatedDescription = products.map((product) =>
      product.id === products[0].id
        ? product
        : { ...product, description: products[0].name },
    );

    expect(findProducts(withRepeatedDescription, {
      productQuery: products[0].name,
      category: null,
      color: null,
    }).map((product) => product.name)).toEqual([products[0].name]);
  });

  it.each(products.map((product, index) => ({ product, index })))(
    "answers only the requested model in question $index",
    async ({ product, index }) => {
      const asksPrice = index % 2 === 0;
      const text = asksPrice
        ? `${product.name} хэд вэ?`
        : `Tanai ${product.name} belen uu?`;
      const turn = await runCustomerTurn({
        text,
        draft: {},
        catalog: products,
        placeOrder: async () => ({ ok: false, error: "Unexpected order request." }),
      });

      expect(turn.intent).toBe(asksPrice ? "price" : "availability");
      expect(turn.reply).toContain(product.name);
      expect(turn.reply).toContain(formatMnt(product.price));
      expect(turn.reply).toContain(`${product.stock} ширхэг`);
      for (const other of products) {
        if (other.id !== product.id) expect(turn.reply).not.toContain(other.name);
      }
    },
  );
});

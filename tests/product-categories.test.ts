import { expect, it, vi } from "vitest";
import { categories, sizeCategory, toggleCategory, validCategories } from "@/lib/product-categories";
import { POST, PATCH } from "@/app/api/admin/products/route";

vi.mock("@/lib/admin-auth", () => ({ hasAdminSession: () => true }));
vi.mock("@/lib/supabase-server", () => ({
  createSupabaseAdminClient: () => ({
    from: () => {
      const result = (data: unknown) => ({ select: () => ({ single: () => ({ data }) }) });
      return { insert: result, update: (data: unknown) => ({ eq: () => result(data) }) };
    },
  }),
}));

it("keeps a single record when adding and editing multiple categories", async () => {
  const category = toggleCategory("MUSIC_MERCH", "CLOTHING");
  const product = { name: "Hoodie", category, store: "culture", price: 89000, stock: 1,
    image: "https://example.org/hoodie.jpg", variants: [{ color: "Black", images: [],
      availability: "IN_STOCK", sizes: [{ size: "M", stock: 1 }] }] };
  const request = (body: unknown) => new Request("https://example.org", { method: "POST", body: JSON.stringify(body) });
  const saved = await (await POST(request(product))).json();
  expect(saved.product).toMatchObject(product);
  const three = toggleCategory(saved.product.category, "FILM_CINEMA");
  const edited = await (await PATCH(request({ ...product, id: 1, category: three }))).json();
  expect(categories(edited.product.category)).toEqual(["MUSIC_MERCH", "CLOTHING", "FILM_CINEMA"]);
  expect(sizeCategory(three)).toBe("CLOTHING");
  expect(toggleCategory(three, "ACCESSORIES")).toBe(three);
  expect(toggleCategory(category, "MUSIC_MERCH")).toBe("CLOTHING");
});

it("validates category counts, duplicates and store boundaries", () => {
  expect(validCategories("HOODIE", "culture")).toBe(true);
  expect(validCategories("WATCHES, ACCESSORIES", "watches")).toBe(true);
  for (const value of ["", "CLOTHING, CLOTHING", "WATCHES, CLOTHING", "CLOTHING, MUSIC_MERCH, FILM_CINEMA, ACCESSORIES"]) {
    expect(validCategories(value, "culture")).toBe(false);
  }
});

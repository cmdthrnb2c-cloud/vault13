import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { loadCatalog } from "@/lib/instagram/store";

function clientWithProducts(data: unknown, error: Error | null = null) {
  const order = vi.fn().mockResolvedValue({ data, error });
  const select = vi.fn().mockReturnValue({ order });
  const from = vi.fn().mockReturnValue({ select });
  return {
    client: { from } as unknown as SupabaseClient,
    from,
    select,
    order,
  };
}

describe("Instagram catalog loading", () => {
  it("uses Supabase product price, inventory, description, and variants", async () => {
    const query = clientWithProducts([{
      id: 21,
      name: "Omega Seamaster Diver 300",
      category: "WATCHES",
      price: "350000",
      image: "https://cdn.example.com/omega.jpg",
      images: ["https://cdn.example.com/omega.jpg"],
      description: "Автомат механизмтэй",
      stock: 2,
      availability: "IN_STOCK",
      variants: [],
    }]);

    const catalog = await loadCatalog(query.client);

    expect(query.from).toHaveBeenCalledWith("products");
    expect(query.select).toHaveBeenCalledWith("*");
    expect(query.order).toHaveBeenCalledWith("id", { ascending: true });
    expect(catalog).toMatchObject([{
      name: "Omega Seamaster Diver 300",
      price: 350000,
      stock: 2,
      description: "Автомат механизмтэй",
    }]);
  });

  it("surfaces Supabase errors instead of returning an empty catalog", async () => {
    const error = new Error("product query failed");
    const query = clientWithProducts(null, error);

    await expect(loadCatalog(query.client)).rejects.toBe(error);
  });
});

"use client";

import { useMemo, useState } from "react";
import { adminFetch } from "@/lib/admin-browser";
import { formatMnt, listedSoldOut, SHOP_CATEGORIES } from "@/lib/commerce";
import { lowStockLines, sellableStock, type InventoryProduct } from "@/lib/inventory";

export function ProductBrowser({
  products,
  onEdit,
  onUpdated,
}: {
  products: InventoryProduct[];
  onEdit: (product: InventoryProduct) => void;
  onUpdated: (product: InventoryProduct) => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [message, setMessage] = useState("");
  const lowIds = useMemo(
    () => new Set(lowStockLines(products).map((line) => line.productId)),
    [products]
  );

  const categories = useMemo(() => {
    const values = new Set<string>(SHOP_CATEGORIES.map((item) => item.value));
    for (const product of products) {
      if (product.category) values.add(String(product.category));
    }
    return ["ALL", ...values];
  }, [products]);

  const visible = products.filter((product) => {
    const haystack = `${product.name} ${product.category} ${product.description ?? ""}`.toLowerCase();
    if (query.trim() && !haystack.includes(query.trim().toLowerCase())) return false;
    if (category !== "ALL" && String(product.category).toUpperCase() !== category.toUpperCase()) return false;
    const soldOut = listedSoldOut(product);
    if (status === "sold_out" && !soldOut) return false;
    if (status === "available" && (soldOut || sellableStock(product) <= 0)) return false;
    if (status === "low" && !lowIds.has(product.id)) return false;
    return true;
  });

  const toggleSoldOut = async (product: InventoryProduct) => {
    setMessage("");
    const listingStatus = listedSoldOut(product) ? "available" : "sold_out";
    const response = await adminFetch("/api/admin/products", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: product.id, listing_status: listingStatus }),
    });
    const result = await response.json();
    if (!response.ok) {
      setMessage(result.error || "Төлөв солигдсонгүй.");
      return;
    }
    onUpdated(result.product);
    setMessage(listingStatus === "sold_out" ? "Дууссан гэж тэмдэглэлээ." : "Борлуулалтад буцаалаа.");
  };

  return (
    <div className="mt-6 border border-white/20 p-4 sm:p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs tracking-[0.2em] text-gray-500">КАТАЛОГ</p>
          <h2 className="mt-2 text-xl font-bold">Бараа хайх</h2>
        </div>
        <p className="text-sm text-gray-400">{visible.length} / {products.length}</p>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="block text-sm text-gray-300">
          <span>Нэр, тайлбар</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Жишээ: PRX, хүрэм"
            className="mt-2 min-h-11 w-full border border-white/20 bg-black px-3 text-base"
          />
        </label>
        <label className="block text-sm text-gray-300">
          <span>Ангилал</span>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="mt-2 min-h-11 w-full border border-white/20 bg-black px-3 text-base"
          >
            {categories.map((item) => (
              <option key={item} value={item}>
                {item === "ALL"
                  ? "Бүгд"
                  : SHOP_CATEGORIES.find((entry) => entry.value === item)?.label ?? item}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-gray-300">
          <span>Төлөв</span>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="mt-2 min-h-11 w-full border border-white/20 bg-black px-3 text-base"
          >
            <option value="ALL">Бүгд</option>
            <option value="available">Бэлэн</option>
            <option value="sold_out">Дууссан</option>
            <option value="low">Бага нөөц</option>
          </select>
        </label>
      </div>

      <div className="mt-4 space-y-3">
        {visible.length === 0 && (
          <p className="text-sm text-gray-500">Хайлтад таарах бараа алга.</p>
        )}
        {visible.map((product) => {
          const soldOut = listedSoldOut(product);
          const units = sellableStock(product);
          return (
            <article key={product.id} className="border border-white/15 p-3 sm:p-4">
              <div className="flex gap-3">
                <div className="h-16 w-16 shrink-0 bg-white/5 sm:h-20 sm:w-20">
                  {product.image ? (
                    <img src={product.image} alt="" className="h-full w-full object-cover" />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="break-words font-semibold">{product.name}</h3>
                  <p className="mt-1 text-xs tracking-wider text-gray-500">
                    {SHOP_CATEGORIES.find((item) => item.value === product.category)?.label ?? product.category}
                  </p>
                  <p className="mt-2 text-sm">{formatMnt(product.price)}</p>
                  <p className={`text-sm ${soldOut || units <= 0 ? "text-red-300" : "text-gray-300"}`}>
                    {soldOut ? "Дууссан" : `${units} ш бэлэн`}
                  </p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onEdit(product)}
                  className="min-h-11 border border-white/30 text-sm"
                >
                  Засах
                </button>
                <button
                  type="button"
                  onClick={() => void toggleSoldOut(product)}
                  className="min-h-11 border border-white/30 text-sm"
                >
                  {soldOut ? "Бэлэн болгох" : "Дууссан"}
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {message && <p className="mt-4 text-sm text-amber-200" role="status">{message}</p>}
    </div>
  );
}

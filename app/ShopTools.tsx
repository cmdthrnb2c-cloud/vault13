import {defaultColor} from "@/lib/product-options";
import { useEffect, useState } from "react";

type Item = {
  id?: number;
  name: string;
  category: string;
  price: string;
  stock: number;
  availability?: string;
  variants?: {
    price?: number;
    color: string;
    availability: string;
    sizes: { size: string; stock: number }[];
  }[];
};
const blank = {
  query: "",
  min: "",
  max: "",
  size: "",
  color: "",
  status: "",
  saved: false,
};
type Filters = typeof blank;
const key = "vault13:favorites";
export function useCatalog() {
  const [filters, setFilters] = useState(blank);
  const [favorites, setFavorites] = useState<number[]>([]);
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const ids = JSON.parse(localStorage.getItem(key) || "[]");
        if (Array.isArray(ids)) setFavorites(ids.filter(Number.isSafeInteger));
      } catch {
        /* Storage is optional. */
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  function toggle(id: number) {
    const ids = favorites.includes(id)
      ? favorites.filter((x) => x !== id)
      : [...favorites, id];
    setFavorites(ids);
    try {
      localStorage.setItem(key, JSON.stringify(ids));
    } catch {
      /* Session only. */
    }
  }
  return {
    filters,
    setFilters,
    favorites,
    toggle,
    toggleSaved: () => setFilters({ ...blank, saved: !filters.saved }),
  };
}

export function matches(item: Item, filters: Filters, ids: number[]) {
  const { query, min, max, color, size, status, saved } = filters;
  if (saved && !ids.includes(Number(item.id))) return false;
  if (
    !(item.name + " " + item.category.replaceAll("_", " "))
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  )
    return false;
  const options = item.variants?.length ? item.variants : [null];
  return options.some((v) => {
    const price = Number(
      String(v?.price ?? item.price).replace(/[^0-9.]/g, ""),
    );
    if ((min && price < Number(min)) || (max && price > Number(max)))
      return false;
    if (color && v?.color !== color) return false;
    const preorder = ["PREORDER", "ЗАХИАЛГААР"].includes(
      v?.availability ?? item.availability ?? "",
    );
    if (status && (status === "PREORDER") !== preorder) return false;
    if (!size && !status) return true;
    return v
      ? v.sizes.some(
          (s) => (!size || size === s.size) && (preorder || s.stock > 0),
        )
      : !size && (preorder || item.stock > 0);
  });
}

export function Heart({
  filled = false,
  size = 18,
}: {
  filled?: boolean;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    >
      <path d="M12 21 3.8 13C-2.1 6.6 6.4-1.4 12 5.5 17.6-1.4 26.1 6.6 20.2 13Z" />
    </svg>
  );
}

export function SearchBar({
  items,
  catalog,
  count,
  reset,
}: {
  items: Item[];
  catalog: ReturnType<typeof useCatalog>;
  count: number;
  reset: () => void;
}) {
  const { filters: f, setFilters: set } = catalog;
  const variants = items.flatMap((p) => p.variants ?? []);
  const choices = {
    color: [...new Set(variants.map((v) => v.color).filter(color=>color!==defaultColor))],
    size: [...new Set(variants.flatMap((v) => v.sizes.map((s) => s.size)))],
    status: ["IN_STOCK", "PREORDER"],
  };
  const fields = ["color", "size", "status"] as const;
  const [open, setOpen] = useState(false);
  const input =
    "h-10 min-w-0 w-full rounded-lg border border-white/10 bg-[#191414] px-2 text-sm text-white/85 placeholder:text-white/55 focus:border-[#d7bd8d] focus:outline-none";
  const active = [f.min, f.max, f.color, f.size, f.status].filter(
    Boolean,
  ).length;
  return (
    <div className="mb-5">
      <div className="flex items-center gap-3 border-b border-white/20 focus-within:border-[#d7bd8d]">
        <svg
          aria-hidden="true"
          className="shrink-0 text-white/60"
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        >
          <circle cx="10" cy="10" r="7" />
          <path d="m15 15 6 6" />
        </svg>
        <input
          type="search"
          aria-label="Бараа хайх"
          placeholder="Бараа хайх"
          value={f.query}
          onChange={(e) => set({ ...f, query: e.target.value })}
          className="h-11 min-w-0 flex-1 appearance-none border-0 bg-transparent text-base text-white outline-none placeholder:text-sm placeholder:text-white/50"
        />
        <button
          aria-controls="shop-filters"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex h-11 shrink-0 items-center gap-2 text-xs text-[#d7bd8d]"
        >
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          >
            <path d="M2 7h4m5 0h11M2 17h11m5 0h4" />
            <circle cx="8.5" cy="7" r="2.5" />
            <circle cx="15.5" cy="17" r="2.5" />
          </svg>
          Шүүлтүүр {active ? "(" + active + ")" : ""}
        </button>
      </div>
      <div id="shop-filters" hidden={!open}>
        <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-5">
          {(["min", "max"] as const).map((k) => (
            <input
              key={k}
              className={input}
              type="number" inputMode="numeric" pattern="[0-9]*"
              min="0"
              aria-label={k === "min" ? "Доод үнэ" : "Дээд үнэ"}
              placeholder={k === "min" ? "Доод үнэ ₮" : "Дээд үнэ ₮"}
              value={f[k]}
              onChange={(e) => set({ ...f, [k]: e.target.value })}
            />
          ))}
          {fields.map(
            (k, i) =>
              choices[k].length > 0 && (
                <select
                  key={k}
                  className={input}
                  aria-label={["Өнгө", "Размер", "Төлөв"][i]}
                  value={f[k]}
                  onChange={(e) => set({ ...f, [k]: e.target.value })}
                >
                  <option value="">
                    {["Бүх өнгө", "Бүх размер", "Бүх төлөв"][i]}
                  </option>
                  {choices[k].map((x) => (
                    <option value={x} key={x}>
                      {x === "IN_STOCK"
                        ? "Бэлэн"
                        : x === "PREORDER"
                          ? "Захиалгаар"
                          : x}
                    </option>
                  ))}
                </select>
              ),
          )}
        </div>
      </div>
      {(active > 0 || f.query || f.saved || !count) && (
        <div className="mt-2 flex justify-between text-xs text-white/65">
          <span aria-live="polite">
            {count ? count + " бараа" : "Тохирох бараа алга"}
          </span>
          <button
            className="underline"
            onClick={() => {
              set(blank);
              reset();
              setOpen(false);
            }}
          >
            Бүгдийг харах
          </button>
        </div>
      )}
    </div>
  );
}

export function Sale({
  before,
  now,
}: {
  before?: number | null;
  now: string | number;
}) {
  const price = Number(String(now).replace(/[^0-9.]/g, ""));
  if (!before || before <= price || !price) return null;
  return (
    <span className="block text-xs leading-6">
      <s className="text-white/55">{before.toLocaleString("en-US")}₮</s>{" "}
      <span className="rounded bg-[#802635] px-1.5 py-0.5 text-white">
        −{Number(((1 - price / before) * 100).toFixed(1))}%
      </span>
    </span>
  );
}

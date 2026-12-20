import { useEffect, useRef, useState } from "react";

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
    color: [...new Set(variants.map((v) => v.color))],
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
              type="number"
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

export function Gallery({
  images,
  active,
  choose,
  name,
}: {
  images: string[];
  active: string;
  choose: (url: string) => void;
  name: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const index = Math.max(0, images.indexOf(active));
  const step = (by: number) =>
    choose(images[(index + by + images.length) % images.length]);
  const [zoom, setZoom] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = strip.current;
    const thumb = box?.children[index] as HTMLElement | undefined;
    if (box && thumb)
      box.scrollLeft =
        thumb.offsetLeft - (box.clientWidth - thumb.clientWidth) / 2;
  }, [index]);
  return (
    <>
      <div className="relative m-3 h-[42dvh] min-h-[270px] max-h-[430px] overflow-hidden rounded-[2rem_3rem_2rem_2.5rem] bg-white sm:h-[48dvh] sm:max-h-[520px] md:h-[min(65vh,660px)] md:max-h-none">
        <button
          aria-label="Зураг томруулах"
          className="h-full w-full touch-pan-y cursor-zoom-in"
          onTouchStart={(e) => {
            swiped.current = false;
            start.current = {
              x: e.touches[0].clientX,
              y: e.touches[0].clientY,
            };
          }}
          onTouchEnd={(e) => {
            if (!start.current) return;
            const dx = e.changedTouches[0].clientX - start.current.x;
            const dy = e.changedTouches[0].clientY - start.current.y;
            if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy)) {
              swiped.current = true;
              window.setTimeout(() => {
                swiped.current = false;
              }, 0);
              step(dx > 0 ? -1 : 1);
            }
            start.current = null;
          }}
          onClick={(e) => {
            if (swiped.current && e.detail) {
              swiped.current = false;
              return;
            }
            setZoom(false);
            dialog.current?.showModal();
          }}
        >
          <img
            src={active}
            alt={name}
            className="h-full w-full object-contain"
          />
          <span className="absolute right-4 top-4 rounded-full bg-black/65 px-3 py-1 text-xs text-white">
            ＋ Томруулах
          </span>
        </button>
        {images.length > 1 && (
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center rounded-full bg-black/70 text-xs text-white">
            <button
              className="p-3"
              aria-label="Өмнөх зураг"
              onClick={() => step(-1)}
            >
              ←
            </button>
            {index + 1} / {images.length}
            <button
              className="p-3"
              aria-label="Дараах зураг"
              onClick={() => step(1)}
            >
              →
            </button>
          </div>
        )}
      </div>
      {images.length > 1 && (
        <div
          ref={strip}
          className="relative flex gap-2 overflow-x-auto overscroll-x-contain p-3"
        >
          {images.map((url, i) => (
            <button
              key={url}
              onClick={() => choose(url)}
              aria-label={"Зураг " + (i + 1)}
              aria-pressed={active === url}
              className={
                "h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 bg-white " +
                (active === url
                  ? "border-[#d7bd8d]"
                  : "border-transparent opacity-65")
              }
            >
              <img src={url} alt="" className="h-full w-full object-contain" />
            </button>
          ))}
        </div>
      )}
      <dialog
        ref={dialog}
        aria-label="Томруулсан зураг"
        className="m-auto h-dvh max-h-dvh w-screen max-w-full overflow-hidden bg-black text-white backdrop:bg-black"
      >
        <div className="flex h-14 items-center justify-between px-5">
          <button onClick={() => setZoom(!zoom)}>
            {zoom ? "1×" : "2×"} {zoom ? "Жижигрүүлэх" : "Томруулах"}
          </button>
          <button onClick={() => dialog.current?.close()}>Хаах ×</button>
        </div>
        <div className="h-[calc(100dvh-3.5rem)] overflow-auto overscroll-contain">
          <img
            src={active}
            alt={name}
            onClick={() => setZoom(!zoom)}
            className={
              zoom
                ? "h-[200%] w-[200%] max-w-none object-contain"
                : "h-full w-full object-contain"
            }
          />
        </div>
      </dialog>
    </>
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

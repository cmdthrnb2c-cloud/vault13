// Confirmed by the owner. Edit this list when a price or stock fact changes.
// A matching product row in Supabase is used instead of these facts.
// Tissot is out of stock. Every other watch the shop carries is in stock.

export type StoreFact = {
  id: string;
  name: string;
  aliases: string[];
  price: number;
  compareAtPrice?: number;
  inStock: boolean;
  note?: string;
  category: "WATCHES";
};

export const STORE_FACTS: StoreFact[] = [
  {
    id: "tissot",
    name: "Tissot",
    aliases: ["tissot", "тиссо", "тиссот"],
    price: 300000,
    inStock: false,
    category: "WATCHES",
  },
  {
    id: "rolex",
    name: "Rolex",
    aliases: ["rolex", "ролекс", "ролкс"],
    price: 250000,
    inStock: true,
    category: "WATCHES",
  },
  {
    id: "omega",
    name: "Omega Seamaster Diver 300",
    aliases: ["omega", "seamaster", "омега", "симастер"],
    price: 350000,
    inStock: true,
    category: "WATCHES",
  },
  {
    id: "tomi",
    name: "TOMI",
    aliases: ["tomi", "томи"],
    price: 128000,
    inStock: true,
    note: "10м усны хамгаалалттай",
    category: "WATCHES",
  },
  {
    id: "casio",
    name: "Casio",
    aliases: ["casio", "касио"],
    price: 109000,
    compareAtPrice: 149000,
    inStock: true,
    category: "WATCHES",
  },
];

export function matchStoreFact(query: string | null) {
  const text = (query ?? "").toLowerCase();
  if (!text.trim()) return null;
  return STORE_FACTS.find((fact) => fact.aliases.some((alias) => text.includes(alias))) ?? null;
}

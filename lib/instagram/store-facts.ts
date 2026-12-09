export type StoreFact = {
  id: string;
  name: string;
  aliases: string[];
  note?: string;
  category: "WATCHES";
};

export const STORE_FACTS: StoreFact[] = [
  {
    id: "tissot",
    name: "Tissot",
    aliases: ["tissot", "тиссо", "тиссот"],
    category: "WATCHES",
  },
  {
    id: "rolex",
    name: "Rolex",
    aliases: ["rolex", "ролекс", "ролкс"],
    category: "WATCHES",
  },
  {
    id: "omega",
    name: "Omega Seamaster Diver 300",
    aliases: ["omega", "seamaster", "омега", "симастер"],
    category: "WATCHES",
  },
  {
    id: "tomi",
    name: "TOMI",
    aliases: ["tomi", "томи"],
    note: "10м усны хамгаалалттай",
    category: "WATCHES",
  },
  {
    id: "casio",
    name: "Casio",
    aliases: ["casio", "касио"],
    category: "WATCHES",
  },
  {
    id: "boss",
    name: "Boss",
    aliases: ["boss", "босс", "hugo"],
    category: "WATCHES",
  },
];

export type FallbackAlias = {
  text: string;
  label: string;
};

// Owner-approved prices, in Mongolian tugrik. Every watch here is in stock.
// Use these only when the asked watch is missing from Supabase or that row has
// no price. A price stored in Supabase always wins.
export type FallbackPrice = {
  id: string;
  name: string;
  aliases: FallbackAlias[];
  price: number;
  compareAtPrice?: number;
};

export const FALLBACK_PRICES: FallbackPrice[] = [
  {
    id: "rolex",
    name: "Rolex",
    price: 250000,
    aliases: [
      { text: "pepsi", label: "Rolex GMT-Master II Pepsi" },
      { text: "пепси", label: "Rolex GMT-Master II Pepsi" },
      { text: "пэпси", label: "Rolex GMT-Master II Pepsi" },
      { text: "starbucks", label: "Rolex Submariner Green" },
      { text: "старбакс", label: "Rolex Submariner Green" },
      { text: "submariner green", label: "Rolex Submariner Green" },
      { text: "green submariner", label: "Rolex Submariner Green" },
      { text: "ногоон субмаринер", label: "Rolex Submariner Green" },
      { text: "субмаринер ногоон", label: "Rolex Submariner Green" },
      { text: "datejust", label: "Rolex Datejust" },
      { text: "дейтжаст", label: "Rolex Datejust" },
      { text: "дэйтжаст", label: "Rolex Datejust" },
      { text: "yacht master", label: "Rolex Yacht-Master" },
      { text: "yachtmaster", label: "Rolex Yacht-Master" },
      { text: "яхт мастер", label: "Rolex Yacht-Master" },
      { text: "яхтмастер", label: "Rolex Yacht-Master" },
      { text: "yacht", label: "Rolex Yacht-Master" },
      { text: "яхт", label: "Rolex Yacht-Master" },
      { text: "submariner", label: "Rolex Submariner" },
      { text: "субмаринер", label: "Rolex Submariner" },
      { text: "сабмаринер", label: "Rolex Submariner" },
      { text: "gmt master", label: "Rolex GMT-Master II" },
      { text: "gmt", label: "Rolex GMT-Master II" },
      { text: "гмт", label: "Rolex GMT-Master II" },
      { text: "ролекс", label: "Rolex" },
      { text: "ролкс", label: "Rolex" },
      { text: "rolex", label: "Rolex" },
    ],
  },
  {
    id: "omega",
    name: "Omega Seamaster 300",
    price: 350000,
    aliases: [
      { text: "seamaster", label: "Omega Seamaster 300" },
      { text: "симастер", label: "Omega Seamaster 300" },
      { text: "сиамастер", label: "Omega Seamaster 300" },
      { text: "омега", label: "Omega Seamaster 300" },
      { text: "omega", label: "Omega Seamaster 300" },
    ],
  },
  {
    id: "tissot",
    name: "Tissot PRX Powermatic 80",
    price: 300000,
    aliases: [
      { text: "powermatic", label: "Tissot PRX Powermatic 80" },
      { text: "поверматик", label: "Tissot PRX Powermatic 80" },
      { text: "прх", label: "Tissot PRX Powermatic 80" },
      { text: "пркс", label: "Tissot PRX Powermatic 80" },
      { text: "prx", label: "Tissot PRX Powermatic 80" },
      { text: "тиссот", label: "Tissot PRX Powermatic 80" },
      { text: "тиссо", label: "Tissot PRX Powermatic 80" },
      { text: "tissot", label: "Tissot PRX Powermatic 80" },
    ],
  },
  {
    id: "tomi",
    name: "TOMI",
    price: 128000,
    aliases: [
      { text: "tomi", label: "TOMI" },
      { text: "томи", label: "TOMI" },
    ],
  },
  {
    id: "casio",
    name: "Casio",
    price: 109000,
    compareAtPrice: 149000,
    aliases: [
      { text: "casio", label: "Casio" },
      { text: "касио", label: "Casio" },
    ],
  },
  {
    id: "boss",
    name: "Boss",
    price: 499000,
    aliases: [
      { text: "hugo boss", label: "Boss" },
      { text: "hugo", label: "Boss" },
      { text: "босс", label: "Boss" },
      { text: "boss", label: "Boss" },
    ],
  },
];

export type MatchedFallback = FallbackPrice & { label: string };

function fold(value: string) {
  return value
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[?？!！.,/\\#"“”()[\]:+\-–—]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function mentionsAlias(text: string, alias: string) {
  const needle = fold(alias);
  const haystack = fold(text);
  if (!needle || !haystack) return false;
  if (needle.includes(" ")) return haystack.includes(needle);
  return haystack.split(" ").includes(needle);
}

export function matchFallbackPrice(query: string | null): MatchedFallback | null {
  const text = query ?? "";
  if (!fold(text)) return null;
  for (const item of FALLBACK_PRICES) {
    for (const alias of item.aliases) {
      if (mentionsAlias(text, alias.text)) return { ...item, label: alias.label };
    }
  }
  return null;
}

export function matchStoreFact(query: string | null) {
  const text = (query ?? "").toLowerCase();
  if (!text.trim()) return null;
  return STORE_FACTS.find((fact) => fact.aliases.some((alias) => text.includes(alias))) ?? null;
}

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
];

export function matchStoreFact(query: string | null) {
  const text = (query ?? "").toLowerCase();
  if (!text.trim()) return null;
  return STORE_FACTS.find((fact) => fact.aliases.some((alias) => text.includes(alias))) ?? null;
}

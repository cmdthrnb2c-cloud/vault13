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
    name: "Omega Seamaster Diver 300M",
    aliases: ["omega", "seamaster", "омега", "симастер", "diver", "дайвер", "300m"],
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

// Owner-approved prices, in Mongolian tugrik. These brands are in stock only
// for the variants listed in IN_STOCK_WATCHES. Use a price here when the asked
// watch is one of those variants and Supabase has no row, or the row has no
// price. A Supabase row with stock and a price always wins. Yacht-Master,
// a rose-gold or quartz PRX, and other colors are not priced from this list.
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
      { text: "datejust blue", label: "Rolex Datejust Blue" },
      { text: "blue datejust", label: "Rolex Datejust Blue" },
      { text: "datejust gold", label: "Rolex Datejust" },
      { text: "gold datejust", label: "Rolex Datejust" },
      { text: "rolex gold", label: "Rolex Datejust" },
      { text: "ролекс голд", label: "Rolex Datejust" },
      { text: "datejust", label: "Rolex Datejust" },
      { text: "дейтжаст", label: "Rolex Datejust" },
      { text: "дэйтжаст", label: "Rolex Datejust" },
      { text: "submariner black", label: "Rolex Submariner Black" },
      { text: "black submariner", label: "Rolex Submariner Black" },
      { text: "хар субмаринер", label: "Rolex Submariner Black" },
      { text: "субмаринер хар", label: "Rolex Submariner Black" },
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
    name: "Omega Seamaster Diver 300M",
    price: 350000,
    aliases: [
      { text: "seamaster diver", label: "Omega Seamaster Diver 300M" },
      { text: "diver 300", label: "Omega Seamaster Diver 300M" },
      { text: "seamaster", label: "Omega Seamaster Diver 300M" },
      { text: "симастер", label: "Omega Seamaster Diver 300M" },
      { text: "сиамастер", label: "Omega Seamaster Diver 300M" },
      { text: "дайвер", label: "Omega Seamaster Diver 300M" },
      { text: "diver", label: "Omega Seamaster Diver 300M" },
      { text: "300m", label: "Omega Seamaster Diver 300M" },
      { text: "300м", label: "Omega Seamaster Diver 300M" },
      { text: "омега", label: "Omega Seamaster Diver 300M" },
      { text: "omega", label: "Omega Seamaster Diver 300M" },
    ],
  },
  {
    id: "tissot",
    name: "Tissot PRX Powermatic 80",
    price: 300000,
    aliases: [
      { text: "prx blue", label: "Tissot PRX Powermatic 80 Blue" },
      { text: "blue prx", label: "Tissot PRX Powermatic 80 Blue" },
      { text: "prx black", label: "Tissot PRX Powermatic 80 Black" },
      { text: "black prx", label: "Tissot PRX Powermatic 80 Black" },
      { text: "prx ice", label: "Tissot PRX Powermatic 80 Ice Blue" },
      { text: "ice blue prx", label: "Tissot PRX Powermatic 80 Ice Blue" },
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

export type InStockWatch = {
  id: string;
  name: string;
  price: number;
  compareAtPrice?: number;
  visual: string;
  family: string[];
  specific: string[];
};

// Visual cues for photo matching. Prices match the owner-approved list.
export const IN_STOCK_WATCHES: InStockWatch[] = [
  {
    id: "rolex-submariner-green",
    name: "Rolex Submariner Green",
    price: 250000,
    visual: "Rolex Submariner Green, also called Starbucks. Green dial and green rotating dive bezel, Oyster bracelet. Not a Datejust: the bezel rotates and is not fluted, and the bracelet is not Jubilee.",
    family: ["submariner", "субмаринер", "сабмаринер", "starbucks", "старбакс"],
    specific: ["green", "ногоон", "starbucks", "старбакс"],
  },
  {
    id: "rolex-submariner-black",
    name: "Rolex Submariner Black",
    price: 250000,
    visual: "Rolex Submariner Black. Black dial and black rotating dive bezel with a light minute track, Oyster bracelet. A green presentation box does not make this the green Submariner. Not the Pepsi: the bezel is one color, not red and blue.",
    family: ["submariner", "субмаринер", "сабмаринер"],
    specific: ["black", "хар"],
  },
  {
    id: "rolex-gmt-pepsi",
    name: "Rolex GMT-Master II Pepsi",
    price: 250000,
    visual: "Rolex GMT-Master II Pepsi. Black dial and a bezel split red on the top half and blue on the bottom half, with 24-hour numerals. Oyster bracelet. Not a Submariner.",
    family: ["gmt", "гмт", "pepsi", "пепси", "пэпси"],
    specific: ["pepsi", "пепси", "пэпси"],
  },
  {
    id: "rolex-datejust-blue",
    name: "Rolex Datejust Blue",
    price: 250000,
    visual: "Rolex Datejust Blue. Blue dial, fluted ridged bezel, Jubilee five-piece bracelet. No rotating dive bezel.",
    family: ["datejust", "дейтжаст", "дэйтжаст"],
    specific: ["blue", "цэнхэр", "хөх"],
  },
  {
    id: "rolex-datejust-gold",
    name: "Rolex Datejust",
    price: 250000,
    visual: "Rolex Datejust, also called Rolex Gold. Gold or two-tone case, fluted bezel, Jubilee bracelet.",
    family: ["datejust", "дейтжаст", "дэйтжаст", "gold", "голд"],
    specific: ["gold", "голд", "алт", "алтан"],
  },
  {
    id: "omega-seamaster-300-black",
    name: "Omega Seamaster Diver 300M",
    price: 350000,
    visual: "Omega Seamaster Diver 300M. Black dial with a wave pattern, black dive bezel, Omega name on the dial. Not a Rolex.",
    family: ["seamaster", "симастер", "сиамастер", "omega", "омега", "diver", "дайвер", "300m", "300м"],
    specific: ["black", "хар"],
  },
  {
    id: "tissot-prx-blue",
    name: "Tissot PRX Powermatic 80 Blue",
    price: 300000,
    visual: "Tissot PRX Powermatic 80 Blue. Integrated steel bracelet and a blue waffle-textured dial. TISSOT and PRX are printed on the dial. Not rose gold and not a quartz PRX.",
    family: ["prx", "прх", "tissot", "тиссот", "тиссо", "powermatic"],
    specific: ["blue", "цэнхэр", "хөх"],
  },
  {
    id: "tissot-prx-black",
    name: "Tissot PRX Powermatic 80 Black",
    price: 300000,
    visual: "Tissot PRX Powermatic 80 Black. Integrated steel bracelet and a black waffle-textured dial. Not rose gold and not a quartz PRX.",
    family: ["prx", "прх", "tissot", "тиссот", "тиссо", "powermatic"],
    specific: ["black", "хар"],
  },
  {
    id: "tissot-prx-ice",
    name: "Tissot PRX Powermatic 80 Ice Blue",
    price: 300000,
    visual: "Tissot PRX Powermatic 80 Ice Blue. Integrated steel bracelet and a light blue or ice blue waffle-textured dial. Not the darker blue PRX.",
    family: ["prx", "прх", "tissot", "тиссот", "тиссо", "powermatic"],
    specific: ["ice", "цайвар"],
  },
  {
    id: "tomi-silver-white",
    name: "TOMI Silver White",
    price: 128000,
    visual: "TOMI quartz. The dial text says TOMI, not Rolex or Tissot. Silver or white dial.",
    family: ["tomi", "томи"],
    specific: ["silver", "white", "мөнгө", "цагаан"],
  },
  {
    id: "tomi-orange",
    name: "TOMI Orange",
    price: 128000,
    visual: "TOMI quartz. The dial text says TOMI. Orange dial.",
    family: ["tomi", "томи"],
    specific: ["orange", "улбар", "шар"],
  },
  {
    id: "tomi-blue",
    name: "TOMI Blue",
    price: 128000,
    visual: "TOMI quartz. The dial text says TOMI. Blue dial.",
    family: ["tomi", "томи"],
    specific: ["blue", "цэнхэр", "хөх"],
  },
  {
    id: "tomi-silver",
    name: "TOMI Silver",
    price: 128000,
    visual: "TOMI quartz. The dial text says TOMI. Silver dial, not the white-dial TOMI.",
    family: ["tomi", "томи"],
    specific: ["silver", "мөнгө"],
  },
  {
    id: "tomi-grey-bezel",
    name: "TOMI Grey",
    price: 128000,
    visual: "TOMI quartz. The dial text says TOMI. Grey dial with a decorative bezel.",
    family: ["tomi", "томи"],
    specific: ["grey", "gray", "саарал"],
  },
  {
    id: "tomi-black-roman",
    name: "TOMI Black Roman",
    price: 128000,
    visual: "TOMI quartz. The dial text says TOMI. Black dial with Roman numeral markers.",
    family: ["tomi", "томи"],
    specific: ["black", "хар", "roman"],
  },
  {
    id: "casio-mtp-e735-green",
    name: "Casio MTP-E735 Green",
    price: 109000,
    compareAtPrice: 149000,
    visual: "Casio MTP-E735, including MTP-E735G. Octagonal case and a horizontally striped dial. This one has a green dial and a black case. Quartz, CASIO on the dial.",
    family: ["casio", "касио", "mtp"],
    specific: ["green", "ногоон"],
  },
  {
    id: "casio-mtp-e735-silver",
    name: "Casio MTP-E735 Silver",
    price: 109000,
    compareAtPrice: 149000,
    visual: "Casio MTP-E735, including MTP-E735G. Octagonal case, horizontally striped silver or white dial, steel case.",
    family: ["casio", "касио", "mtp"],
    specific: ["silver", "white", "мөнгө", "цагаан"],
  },
  {
    id: "casio-mtp-e735-teal",
    name: "Casio MTP-E735 Teal",
    price: 109000,
    compareAtPrice: 149000,
    visual: "Casio MTP-E735. Octagonal case, horizontally striped teal or mint dial, steel case.",
    family: ["casio", "касио", "mtp"],
    specific: ["teal", "mint", "мент"],
  },
  {
    id: "casio-mtp-e735-black",
    name: "Casio MTP-E735 Black",
    price: 109000,
    compareAtPrice: 149000,
    visual: "Casio MTP-E735. Octagonal case, horizontally striped black dial, steel case.",
    family: ["casio", "касио", "mtp"],
    specific: ["black", "хар"],
  },
  {
    id: "boss-black-gunmetal",
    name: "Boss Chronograph Black Gunmetal",
    price: 499000,
    visual: "Boss chronograph. Three subdials on a black dial, BOSS on the dial, gunmetal bracelet.",
    family: ["boss", "босс", "hugo"],
    specific: ["gunmetal"],
  },
  {
    id: "boss-black-steel",
    name: "Boss Chronograph Black Steel",
    price: 499000,
    visual: "Boss chronograph. Three subdials on a black dial, BOSS on the dial, steel or silver bracelet.",
    family: ["boss", "босс", "hugo"],
    specific: ["black", "хар"],
  },
  {
    id: "boss-blue-steel",
    name: "Boss Chronograph Blue Steel",
    price: 499000,
    visual: "Boss chronograph. Three subdials on a blue dial, BOSS on the dial, steel or silver bracelet.",
    family: ["boss", "босс", "hugo"],
    specific: ["blue", "цэнхэр", "хөх"],
  },
];

export const PREORDER_WATCHES: { name: string; aliases: string[]; markers: string[][] }[] = [
  {
    name: "Rolex Yacht-Master",
    aliases: ["yacht-master", "yachtmaster", "yacht master", "яхт мастер", "яхтмастер", "яхт", "yacht"],
    markers: [["yacht", "yachtmaster", "яхт", "яхтмастер"]],
  },
];

export const KEEP_LATIN_WORDS = [
  "master", "rose", "gold", "ice", "shock", "gshock", "daytona", "explorer",
  "milgauss", "skydweller", "seadweller", "airking", "cellini", "edifice", "gunmetal",
];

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

function matchListedAlias(text: string): MatchedFallback | null {
  if (!fold(text)) return null;
  for (const item of FALLBACK_PRICES) {
    for (const alias of item.aliases) {
      if (mentionsAlias(text, alias.text)) return { ...item, label: alias.label };
    }
  }
  return null;
}

const COLOR_GROUPS: { id: string; tokens: string[] }[] = [
  { id: "black", tokens: ["black", "хар"] },
  { id: "white", tokens: ["white", "цагаан", "silver", "мөнгө"] },
  { id: "blue", tokens: ["blue", "цэнхэр", "хөх"] },
  { id: "red", tokens: ["red", "улаан"] },
  { id: "green", tokens: ["green", "ногоон"] },
  { id: "grey", tokens: ["grey", "gray", "саарал"] },
  { id: "gold", tokens: ["gold", "голд", "алт", "алтан"] },
  { id: "orange", tokens: ["orange", "улбар", "шар"] },
  { id: "pink", tokens: ["pink", "ягаан"] },
  { id: "teal", tokens: ["teal", "mint", "мент"] },
  { id: "ice", tokens: ["ice"] },
];

const ALLOWED_COLORS: Record<string, string[]> = {
  rolex: ["black", "green", "blue", "red", "gold"],
  omega: ["black"],
  tissot: ["black", "blue", "ice"],
  tomi: ["black", "white", "blue", "grey", "orange"],
  casio: ["black", "white", "green", "teal"],
  boss: ["black", "blue"],
};

const BRAND_MARKERS: Record<string, string[]> = {
  rolex: ["rolex", "ролекс", "ролкс", "submariner", "субмаринер", "datejust", "gmt", "pepsi"],
  omega: ["omega", "омега", "seamaster", "симастер", "сиамастер"],
  tissot: ["tissot", "тиссот", "тиссо", "prx", "прх", "пркс"],
  tomi: ["tomi", "томи"],
  casio: ["casio", "касио"],
  boss: ["boss", "босс", "hugo"],
};

const TISSOT_MARKERS = BRAND_MARKERS.tissot;

const MODEL_BLOCKS: { tokens: string[]; markers: string[][]; name: string; brand?: string }[] = [
  { tokens: ["daytona"], markers: [["daytona"]], name: "Rolex Daytona", brand: "rolex" },
  { tokens: ["daydate", "day date"], markers: [["daydate", "day date"]], name: "Rolex Day-Date", brand: "rolex" },
  { tokens: ["explorer"], markers: [["explorer"]], name: "Rolex Explorer", brand: "rolex" },
  { tokens: ["milgauss"], markers: [["milgauss"]], name: "Rolex Milgauss", brand: "rolex" },
  { tokens: ["skydweller", "sky dweller"], markers: [["skydweller", "sky dweller"]], name: "Rolex Sky-Dweller", brand: "rolex" },
  { tokens: ["seadweller", "sea dweller"], markers: [["seadweller", "sea dweller"]], name: "Rolex Sea-Dweller", brand: "rolex" },
  { tokens: ["airking", "air king"], markers: [["airking", "air king"]], name: "Rolex Air-King", brand: "rolex" },
  { tokens: ["cellini"], markers: [["cellini"]], name: "Rolex Cellini", brand: "rolex" },
  { tokens: ["gshock", "g shock", "shock"], markers: [["shock", "gshock"]], name: "Casio G-Shock", brand: "casio" },
  { tokens: ["edifice"], markers: [["edifice"]], name: "Casio Edifice", brand: "casio" },
  { tokens: ["rose", "роуз"], markers: [["rose", "роуз"]], name: "rose" },
];

export type OutOfStockMatch = {
  name: string;
  markers: string[][];
};

function mentionsFamily(text: string) {
  return ["prx", "прх", "пркс", "tissot", "тиссот", "тиссо"].some((token) => mentionsAlias(text, token));
}

function tissotOutOfStock(text: string): OutOfStockMatch | null {
  if (!mentionsFamily(text)) return null;
  const quartz = mentionsAlias(text, "quartz") || mentionsAlias(text, "кварц");
  const rose = mentionsAlias(text, "rose") || mentionsAlias(text, "роуз") || mentionsAlias(text, "ягаан");
  const gold = mentionsAlias(text, "gold") || mentionsAlias(text, "голд") || mentionsAlias(text, "алт") || mentionsAlias(text, "алтан");
  const powermatic = mentionsAlias(text, "powermatic") || mentionsAlias(text, "поверматик");
  if (rose || (gold && !powermatic)) {
    return {
      name: "Tissot PRX rose gold",
      markers: [TISSOT_MARKERS, ["rose", "роуз", "gold", "голд", "алт", "алтан", "ягаан"]],
    };
  }
  if (quartz && !powermatic) {
    return { name: "Tissot PRX quartz", markers: [TISSOT_MARKERS, ["quartz", "кварц"]] };
  }
  return null;
}

function blockedModel(text: string, listed: MatchedFallback): OutOfStockMatch | null {
  const brandMarkers = BRAND_MARKERS[listed.id] ?? [listed.id];
  for (const block of MODEL_BLOCKS) {
    if (block.brand && block.brand !== listed.id) continue;
    if (!block.tokens.some((token) => mentionsAlias(text, token))) continue;
    const name = block.name === "rose" ? `${listed.label} rose` : block.name;
    return { name, markers: [brandMarkers, ...block.markers] };
  }
  const allowed = new Set(ALLOWED_COLORS[listed.id] ?? []);
  for (const color of COLOR_GROUPS) {
    if (!color.tokens.some((token) => mentionsAlias(text, token))) continue;
    if (allowed.has(color.id)) continue;
    return {
      name: `${listed.label} ${color.id}`,
      markers: [brandMarkers, color.tokens],
    };
  }
  return null;
}

export function matchOutOfStockWatch(query: string | null): OutOfStockMatch | null {
  const text = query ?? "";
  if (!fold(text)) return null;
  for (const model of PREORDER_WATCHES) {
    if (model.aliases.some((alias) => mentionsAlias(text, alias))) {
      return { name: model.name, markers: model.markers };
    }
  }
  const tissot = tissotOutOfStock(text);
  if (tissot) return tissot;
  const listed = matchListedAlias(text);
  if (!listed) return null;
  return blockedModel(text, listed);
}

export function matchFallbackPrice(query: string | null): MatchedFallback | null {
  const text = query ?? "";
  if (!fold(text)) return null;
  if (matchOutOfStockWatch(text)) return null;
  return matchListedAlias(text);
}

export function coversWatchMarkers(text: string, markers: string[][]) {
  if (markers.length === 0) return false;
  const folded = fold(text);
  return markers.every((group) => group.some((token) => mentionsAlias(folded, token)));
}

export function matchStoreFact(query: string | null) {
  const text = (query ?? "").toLowerCase();
  if (!text.trim()) return null;
  return STORE_FACTS.find((fact) => fact.aliases.some((alias) => text.includes(alias))) ?? null;
}

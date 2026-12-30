import { FALLBACK_PRICES, KEEP_LATIN_WORDS, PREORDER_WATCHES, STORE_FACTS } from "@/lib/instagram/store-facts";

// Whole-word exceptions. A character map turns "bgaa" into "бгаа" and "huntei" into "хунтэй".
const WORD_MAP: Record<string, string> = {
  gan: "ган",
  sapfir: "сапфир",
  shiltei: "шилтэй",
  shil: "шил",
  avtomat: "автомат",
  kvarts: "кварц",
  hot: "хот",
  dotor: "дотор",
  unegui: "үнэгүй",
  unequi: "үнэгүй",
  uldeegeerei: "үлдээгээрэй",
  uldegeerei: "үлдээгээрэй",
  utasaa: "утасаа",
  utas: "утас",
  hayag: "хаяг",
  hayaq: "хаяг",
  hurgvvleh: "хүргүүлэх",
  hurgvvlekh: "хүргүүлэх",
  oron: "орон",
  nutag: "нутаг",
  hariultsagch: "харилцагч",
  hariltsagch: "харилцагч",
  tulnu: "төлнө",
  tulna: "төлнө",
  belen: "бэлэн",
  beleng: "бэлэн",
  ymr: "ямар",
  ymar: "ямар",
  yamar: "ямар",
  ymr2: "ямар ямар",
  ymar2: "ямар ямар",
  yamar2: "ямар ямар",
  ямар2: "ямар ямар",
  tanaid: "танайд",
  tanaih: "танайх",
  zagwar: "загвар",
  zagwaruud: "загварууд",
  oor: "өөр",
  uur: "өөр",
  bn: "байна",
  bna: "байна",
  baina: "байна",
  bayna: "байна",
  bolno: "болно",
  uu: "уу",
  zahialakh: "захиалах",
  bainaa: "байна",
  bnu: "байна уу",
  hed: "хэд",
  hede: "хэд",
  heden: "хэдэн",
  hedve: "хэд вэ",
  hedbe: "хэд бэ",
  une: "үнэ",
  vne: "үнэ",
  unii: "үнээ",
  bga: "байгаа",
  bgaa: "байгаа",
  baigaa: "байгаа",
  baih: "байгаа",
  yu: "юу",
  yuu: "юу",
  ve: "вэ",
  we: "вэ",
  be: "бэ",
  hun: "хүн",
  huntei: "хүнтэй",
  huntey: "хүнтэй",
  khuntei: "хүнтэй",
  hunheer: "хүнээр",
  ezen: "эзэн",
  ezentei: "эзэнтэй",
  ezentey: "эзэнтэй",
  hurgelt: "хүргэлт",
  hurgeltei: "хүргэлттэй",
  khurgelt: "хүргэлт",
  ungu: "өнгө",
  unguu: "өнгө",
  ungiin: "өнгийн",
  har: "хар",
  margaash: "маргааш",
  hedees: "хэдээс",
  neeh: "нээх",
  boloh: "болох",
  ter: "тэр",
  nuguu: "нөгөө",
  nugoo: "нөгөө",
  ene: "энэ",
  bas: "бас",
  neg: "нэг",
  yasaan: "яасан",
  haritsuul: "харьцуул",
  ungutei: "өнгөтэй",
  unguutei: "өнгөтэй",
  khar: "хар",
  avya: "авья",
  aviya: "авья",
  awy: "авья",
  awya: "авья",
  awii: "авья",
  tiim: "тийм",
  tiin2: "тийм",
  tiim2: "тийм",
  тийн2: "тийм",
  тийм2: "тийм",
  tiime: "тийм",
  tiimee: "тиймээ",
  mhn: "мөн",
  zahialy: "захиалъя",
  zahialna: "захиална",
  zahialii: "захиалъя",
  chanar: "чанар",
  chanartai: "чанартай",
  material: "материал",
  materialtai: "материалатай",
  water: "усны",
  resistance: "хамгаалалт",
  automatic: "автомат",
  quartz: "кварц",
  gesen: "гэсэн",
  shvvdee: "шүү дээ",
  shuudee: "шүү дээ",
  shuu: "шүү",
  dee: "дээ",
  yag: "яг",
  ali: "аль",
  yaj: "яаж",
  tuluh: "төлөх",
  tulbur: "төлбөр",
  dans: "данс",
  qpay: "qpay",
  shuurhai: "шуурхай",
  shuurgai: "шуурхай",
  express: "шуурхай",
  batalgaa: "баталгаа",
  batalgaatai: "баталгаатай",
  butsaaj: "буцааж",
  butsaah: "буцаах",
  butsaalt: "буцаалт",
  solij: "сольж",
  solih: "солих",
  lats: "лац",
  burhuul: "бүрхүүл",
  evdersen: "эвдэрсэн",
  evder: "эвдэр",
  gemtsen: "гэмтсэн",
  gemteltei: "гэмтэлтэй",
  gemtelte: "гэмтэлтэй",
  hagarsan: "хагарсан",
  hagar: "хагар",
  warranty: "баталгаа",
  guarantee: "баталгаа",
  garantee: "баталгаа",
  engiin: "энгийн",
  regular: "энгийн",
  delguur: "дэлгүүр",
  delguurt: "дэлгүүрт",
  hana: "хаана",
  haana: "хаана",
  bdg: "байдаг",
  baidag: "байдаг",
  uzej: "үзэж",
  uzezh: "үзэж",
  bolhu: "болхуу",
  awj: "авч",
  avj: "авч",
  ni: "нь",
  namaig: "намайг",
  namais: "намайг",
  ogooch: "өгөөч",
  ogoochh: "өгөөч",
  ogch: "өгөөч",
  ugch: "өгөөч",
  holboochee: "холбооч",
  holbooch: "холбооч",
  holboochoo: "холбооч",
  holboj: "холбож",
  holbogdmoor: "холбогдмоор",
  holbogdoh: "холбогдох",
  holboh: "холбох",
  tsag: "цаг",
  tsaguud: "цагууд",
  tsagnuud: "цагнууд",
  zahialga: "захиалга",
  zahialgaar: "захиалгаар",
  zahialah: "захиалах",
  urdchilsan: "урьдчилсан",
  urdchilsun: "урьдчилсан",
  uridchilsan: "урьдчилсан",
  uridchilsun: "урьдчилсан",
};

const PRESERVE = new Set([
  "hi", "hello", "hey", "yo", "please", "send", "me", "the", "a", "an", "is", "are", "of", "for",
  "do", "you", "have", "what", "how", "much", "price", "available", "this", "that", "it",
  "i", "want", "to", "buy", "in", "stock", "picture", "pictures", "photo", "photos", "image",
  "images", "size", "sizes", "color", "colors", "and", "yes", "ok", "okay", "no", "nope",
  "confirm", "cancel", "operator", "person", "real", "watch", "watches", "clothing", "clothes",
  "shoe", "shoes", "footwear", "jacket", "jackets", "accessory", "accessories", "delivery",
  "shipping", "pickup", "location", "pcs", "pc", "one", "two", "three", "small", "medium", "large",
  "black", "white", "blue", "red", "green", "grey", "gray", "brown", "beige", "cream", "gold",
  "silver", "pink", "navy", "xs", "s", "m", "l", "xl", "xxl", "os",
  ...STORE_FACTS.flatMap((fact) => fact.aliases.filter((alias) => /^[a-z0-9]+$/i.test(alias))),
  ...FALLBACK_PRICES.flatMap((item) => item.aliases.map((alias) => alias.text).filter((alias) => /^[a-z0-9]+$/i.test(alias))),
  ...PREORDER_WATCHES.flatMap((item) => item.aliases.filter((alias) => /^[a-z0-9]+$/i.test(alias))),
  ...KEEP_LATIN_WORDS,
]);

const DIGRAPHS: [string, string][] = [
  ["kh", "х"],
  ["ts", "ц"],
  ["sh", "ш"],
  ["ch", "ч"],
  ["ye", "е"],
  ["yo", "ё"],
  ["yu", "ю"],
  ["ya", "я"],
  ["ai", "ай"],
  ["ei", "эй"],
  ["oi", "ой"],
  ["ui", "уй"],
  ["uu", "уу"],
  ["oo", "оо"],
  ["ee", "ээ"],
  ["aa", "аа"],
  ["ii", "ий"],
];

const LETTERS: Record<string, string> = {
  a: "а", b: "б", c: "к", d: "д", e: "э", f: "ф", g: "г", h: "х",
  i: "и", j: "ж", k: "к", l: "л", m: "м", n: "н", o: "о", p: "п",
  q: "к", r: "р", s: "с", t: "т", u: "у", v: "в", w: "в", x: "кс",
  y: "й", z: "з",
};

function transliterate(token: string) {
  let index = 0;
  let out = "";
  while (index < token.length) {
    const pair = token.slice(index, index + 2);
    const digraph = DIGRAPHS.find(([latin]) => latin === pair);
    if (digraph) {
      out += digraph[1];
      index += 2;
      continue;
    }
    out += LETTERS[token[index]] ?? token[index];
    index += 1;
  }
  return out;
}

function mapToken(token: string) {
  const key = token.toLowerCase();
  if (WORD_MAP[key]) return WORD_MAP[key];
  if (PRESERVE.has(key)) return key;
  if (/^[a-z]+$/.test(key)) return transliterate(key);
  return token;
}

export function knownLatinMongolian(token: string) {
  return WORD_MAP[token.toLowerCase()] ?? null;
}

const BRAND_LATIN = new Set([
  ...STORE_FACTS.flatMap((fact) => fact.aliases.filter((alias) => /^[a-z0-9]+$/i.test(alias))),
  ...FALLBACK_PRICES.flatMap((item) => item.aliases.map((alias) => alias.text).filter((alias) => /^[a-z0-9]+$/i.test(alias))),
  ...PREORDER_WATCHES.flatMap((item) => item.aliases.filter((alias) => /^[a-z0-9]+$/i.test(alias))),
  ...KEEP_LATIN_WORDS,
  "seiko", "sports", "julius", "omega", "seamaster", "diver", "tissot", "prx", "rolex", "casio", "tomi", "boss",
]);

export function isBrandLatinToken(token: string) {
  return BRAND_LATIN.has(token.toLowerCase());
}

export function convertLatinMongolianReply(reply: string) {
  return reply.replace(/\b[A-Za-z]+\b/g, (word) => {
    const key = word.toLowerCase();
    if (WORD_MAP[key]) {
      const mapped = WORD_MAP[key];
      return /^[A-Z]/.test(word) ? mapped.charAt(0).toUpperCase() + mapped.slice(1) : mapped;
    }
    if (PRESERVE.has(key) || /^[A-Z]/.test(word)) return word;
    if (/^[a-z]+$/.test(key)) return transliterate(key);
    return word;
  });
}

export function customerWroteLatin(value: string) {
  if (/[А-Яа-яЁёӨөҮү]/.test(value)) return false;
  return /[А-Яа-яЁёӨөҮү]/.test(normalizeCustomerText(value));
}

export function normalizeCustomerText(value: string) {
  const pieces = value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map(mapToken);
  return pieces.join(" ").replace(/\s+/g, " ").trim();
}

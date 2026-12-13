import { colorKey, hasToken, normalizeText, textTokens } from "@/lib/instagram/catalog";
import { deliveryChoice } from "@/lib/instagram/faq";
import { customerExplicitlyWantsStaff } from "@/lib/instagram/handoff-policy";
import { normalizeCustomerText } from "@/lib/instagram/latin";
import type { Draft } from "@/lib/instagram/types";

export type IntentName =
  | "greet"
  | "price"
  | "availability"
  | "colors"
  | "sizes"
  | "pictures"
  | "compare"
  | "complaint"
  | "change_order"
  | "followup"
  | "general"
  | "warranty"
  | "quality"
  | "delivery"
  | "water_resistance"
  | "buy"
  | "confirm"
  | "decline"
  | "handoff"
  | "unknown";

export type Slots = {
  intent: IntentName;
  productQuery: string | null;
  category: string | null;
  color: string | null;
  size: string | null;
  quantity: number | null;
  budget: number | null;
  compareQueries: string[];
  customerName: string | null;
  phone: string | null;
  address: string | null;
};

const CATEGORIES: { category: string; words: string[] }[] = [
  { category: "WATCHES", words: ["watch", "watches", "цаг", "цагууд", "цагнууд"] },
  { category: "CLOTHING", words: ["clothing", "clothes", "хувцас", "цамц", "өмд"] },
  { category: "FOOTWEAR", words: ["shoe", "shoes", "footwear", "гутал", "пүүз"] },
  { category: "JACKETS", words: ["jacket", "jackets", "хүрэм", "куртка"] },
  { category: "ACCESSORIES", words: ["accessory", "accessories", "аксессуар"] },
];

const NUMBER_WORDS: Record<string, number> = {
  нэг: 1,
  нэгийг: 1,
  хоёр: 2,
  хоёрыг: 2,
  гурав: 3,
  гурвыг: 3,
  дөрөв: 4,
  тав: 5,
  one: 1,
  two: 2,
  three: 3,
};

const STOPWORDS = new Set([
  "hi", "hello", "hey", "please", "send", "me", "the", "a", "an", "is", "are", "of", "for",
  "do", "you", "have", "what", "how", "much", "price", "available", "this", "that", "it",
  "i", "want", "to", "buy", "in", "stock", "picture", "pictures", "photo", "photos", "image",
  "images", "size", "sizes", "color", "colors", "and",
  "сайн", "байна", "уу", "мэнд", "зураг", "явуул", "явуулаарай", "үнэ", "хэд", "хэдэн",
  "вэ", "байгаа", "юу", "размер", "размера", "өнгө", "авъя", "авья", "захиалга", "захиалах",
  "би", "энэ", "бараа", "байна", "бэ", "шийд", "ширхэг", "ш", "please",
  "танай", "хэр", "чанартай", "чанар", "баталгаатай", "баталгаат", "баталгааны", "баталгаа",
  "өнгийн", "өнгө", "гэдэг", "чамаас", "асуу", "маргааш", "нээх", "хэдээс",
  "хугацаа", "хүргэлт", "хүргэлтийн", "хүргэж", "хүргэх", "усанд", "усны", "зүүж", "болох",
  "бэлэн", "ямар", "аль", "одоо", "танайд", "танайх", "хүргэлт", "хүргэлттэй",
  "шуурхай", "энгийн", "компани",
  "хэр", "чанар", "чанартай", "чанарын", "нь", "баталгаа", "гарант", "жинхэнэ", "төлбөр",
  "буцааж", "буцаалт", "сольж", "лац", "бүрхүүл",
  "материал", "материалатай", "кварц", "механизм", "усны",
  "тэр", "нөгөө", "энэ", "бас", "нэг",
]);

const SIZE_WORDS: Record<string, string> = {
  xs: "XS",
  s: "S",
  small: "S",
  жижиг: "S",
  m: "M",
  medium: "M",
  дунд: "M",
  l: "L",
  large: "L",
  том: "L",
  xl: "XL",
  xxl: "XXL",
  os: "OS",
};

const MONGOLIAN_LATIN_COLORS: Record<string, string> = {
  har: "black",
  khar: "black",
  tsagaan: "white",
  tsenher: "blue",
  huh: "blue",
  khuh: "blue",
  ulaan: "red",
  nogoon: "green",
  saaral: "grey",
  bor: "brown",
  sharbal: "beige",
  alt: "gold",
  mongo: "silver",
  ygaan: "pink",
};

const MONGOLIAN_LATIN_SIZES: Record<string, string> = {
  jijig: "S",
  dund: "M",
  tom: "L",
};

function emptySlots(): Slots {
  return {
    intent: "unknown",
    productQuery: null,
    category: null,
    color: null,
    size: null,
    quantity: null,
    budget: null,
    compareQueries: [],
    customerName: null,
    phone: null,
    address: null,
  };
}

export function extractPhone(text: string) {
  const compact = text.replace(/[^\d+]/g, "");
  const match = compact.match(/(?:\+?976)?(\d{8})(?!\d)/);
  return match?.[1] ?? null;
}

export function extractColor(text: string) {
  const normalized = normalizeText(text);
  for (const word of ["black", "white", "blue", "red", "green", "grey", "gray", "brown", "beige", "cream", "gold", "silver", "pink", "navy", "хар", "цагаан", "цэнхэр", "хөх", "улаан", "ногоон", "саарал", "бор", "шаргал", "алт", "мөнгө", "ягаан"]) {
    if (hasToken(normalized, word)) return colorKey(word) ?? word;
  }
  return colorKey(normalized);
}

function extractCategory(text: string) {
  for (const entry of CATEGORIES) {
    if (entry.words.some((word) => hasToken(text, word))) return entry.category;
  }
  return null;
}

function extractSize(text: string, awaitingSize: boolean) {
  const tokens = textTokens(text);
  for (const token of tokens) {
    if (SIZE_WORDS[token]) return SIZE_WORDS[token];
  }
  const asksForSize = awaitingSize || hasToken(text, "size") || hasToken(text, "размер") || hasToken(text, "хэмжээ");
  if (!asksForSize) return null;
  const euro = tokens.find((token) => /^\d{2}$/.test(token));
  return euro ?? null;
}

function extractQuantity(text: string, awaitingQuantity: boolean) {
  const withoutPhone = text.replace(/(?:\+?\s*976[\s-]?)?\b\d{8}\b/g, " ");
  const normalized = normalizeText(withoutPhone);
  for (const [word, value] of Object.entries(NUMBER_WORDS)) {
    if (hasToken(normalized, word)) return value;
  }

  const explicit = withoutPhone.match(/(\d{1,2})\s*(?:ширхэг|ш\b|pcs\b|pc\b)/i);
  if (explicit) {
    const value = Number(explicit[1]);
    if (value >= 1 && value <= 99) return value;
  }

  if (!awaitingQuantity) return null;
  const bare = textTokens(normalized).find((token) => /^\d{1,2}$/.test(token));
  if (!bare) return null;
  const value = Number(bare);
  return value >= 1 && value <= 99 ? value : null;
}

function extractQuery(text: string, slots: Pick<Slots, "category" | "color" | "size">) {
  const categoryWords = new Set(CATEGORIES.flatMap((entry) => entry.words));
  const kept = normalizeText(text).split(" ").filter(Boolean).filter((token) => {
    if (STOPWORDS.has(token)) return false;
    if (categoryWords.has(token)) return false;
    if (slots.color && colorKey(token)) return false;
    if (SIZE_WORDS[token]) return false;
    if (slots.size && token === slots.size.toLowerCase()) return false;
    if (/^\d+$/.test(token)) return false;
    return true;
  });
  const query = kept.join(" ").trim();
  return query.length > 1 ? query : null;
}

function extractCompareQueries(text: string): string[] {
  const pieces = text
    .split(/\s+(?:ба|vs|versus|эсвэл|хамтаа)\s+/i)
    .map((piece) =>
      piece
        .replace(/\b(?:харьцуул|харьцууулах|ялагч|ялуугаа|compare|versus|vs)\b/gi, "")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter((piece) => piece.length > 1);
  return pieces.length >= 2 ? pieces.slice(0, 2) : [];
}

function isAffirmation(text: string) {
  return /^(тийм|тиймээ|за|za|yes|ok|ок|okay|зөв|confirm|аваая|мөн)$/.test(text);
}

function isNegation(text: string) {
  return /^(үгүй|үгүи|ugui|no|nope|боли|болий|цуцал|цуцлах|cancel)$/.test(text);
}

function isHandoff(text: string) {
  return customerExplicitlyWantsStaff(text);
}

function isGreet(text: string) {
  return /^(hi|hello|hey|yo|сайн|сайн уу|сайн байна уу|sain|sain uu|мэнд|менд)$/.test(text);
}

function hasBuy(text: string) {
  return /(buy|авъя|авья|захиал|авах|авмаар)/.test(text);
}

function hasPictures(text: string) {
  return /(зураг|picture|photo|image)/.test(text);
}

function hasSizes(text: string) {
  return /(sizes|ямар размер|размер байгаа|what size|хэмжээ)/.test(text) ||
    (hasToken(text, "размер") && !extractSize(text, false));
}

function hasPrice(text: string) {
  if (/(үнэ|price|how much|төгрөг)/.test(text)) return true;
  return (hasToken(text, "хэд") || hasToken(text, "хэдэн")) && !/ширхэг/.test(text);
}

function hasAvailability(text: string) {
  return /(байгаа|бэлэн|available|in stock|байна уу|do you have|have you got)/.test(text);
}

function hasColorQuestion(text: string) {
  return hasToken(text, "өнгө") || hasToken(text, "color") || hasToken(text, "colors");
}

function hasCompare(text: string) {
  return /(харьцу|ялагч|ялуугаа|compare|versus|vs|ямар нь сайн)/.test(text);
}

function hasComplaint(text: string) {
  return /(гомдол|буруу|алдаа|муу|чанаргүй|хариу өгөөгүй|complaint|wrong|bad|damaged|эвдэрсэн|not working)/.test(text);
}

function hasOrderChange(text: string) {
  return (
    /(захиалгаа? (солих|өөрчлөх)|солих.*захиалга|өөрчлөх.*захиалга|change.*order|modify.*order|replace.*order)/.test(text) ||
    /(өнгө.*солих|размер.*солих|хэмжээ.*солих|тоо.*солих)/.test(text)
  );
}

function hasFollowup(text: string) {
  return /^(тэр|тэр нь|нөгөө|нөгөө нь|энэ|энэ нь|бас нэг|бас нэгийг|тухайн|дараагийн)$/.test(text);
}

function hasGeneralConversation(text: string) {
  return /^(яасан|яасан бэ|чи хэн|хэн бэ|haha|lol|okay|ok|за)$/i.test(text);
}

function hasWarrantyQuestion(text: string) {
  return /(баталгаат|баталгаатай|баталгааны|баталгаа|warranty|guarantee)/.test(text);
}

function hasQualityQuestion(text: string) {
  return /(чанар|чанартай|quality|durable|найдвартай)/.test(text);
}

function hasDeliveryQuestion(text: string) {
  return /(хүргэлт|хүргэж|хүргэх|delivery|shipping)/.test(text);
}

function hasWaterResistanceQuestion(text: string) {
  return /(усанд|усны хамгаал|water resistant|waterproof|swimming)/.test(text);
}

function looksLikeName(text: string) {
  const trimmed = text.trim();
  return trimmed.length >= 2 &&
    trimmed.length <= 80 &&
    !/[?？]/.test(trimmed) &&
    /[A-Za-zА-Яа-яӨөҮү]/.test(trimmed) &&
    !extractPhone(trimmed);
}

export function parseCustomerMessage(text: string, draft: Draft | null = null): Slots {
  const raw = text.trim();
  const spoken = normalizeCustomerText(raw);
  const normalized = normalizeText(spoken);
  const slots = emptySlots();
  slots.phone = extractPhone(raw);
  slots.color = extractColor(normalized);
  slots.size = extractSize(normalized, draft?.awaiting === "size");
  slots.quantity = extractQuantity(raw, draft?.awaiting === "quantity");
  slots.compareQueries = extractCompareQueries(normalized);
  slots.category = extractCategory(normalized);
  slots.productQuery = extractQuery(normalized, slots);

  if (draft?.awaiting === "confirm" && isAffirmation(normalized)) {
    slots.intent = "confirm";
    return slots;
  }
  if (!draft?.awaiting && isAffirmation(normalized)) {
    slots.intent = "confirm";
    return slots;
  }
  if (draft?.awaiting === "confirm" && isNegation(normalized)) {
    slots.intent = "decline";
    return slots;
  }
  if (isHandoff(normalized)) {
    slots.intent = "handoff";
    return slots;
  }

  if (hasComplaint(normalized)) slots.intent = "complaint";
  else if (hasOrderChange(normalized)) slots.intent = "change_order";
  else if (hasCompare(normalized)) slots.intent = "compare";
  else if (hasWarrantyQuestion(normalized)) slots.intent = "warranty";
  else if (hasQualityQuestion(normalized)) slots.intent = "quality";
  else if (hasDeliveryQuestion(normalized)) slots.intent = "delivery";
  else if (hasWaterResistanceQuestion(normalized)) slots.intent = "water_resistance";
  else if (hasBuy(normalized)) slots.intent = "buy";
  else if (hasPictures(normalized)) slots.intent = "pictures";
  else if (hasSizes(normalized) && !(draft?.awaiting === "size" && slots.size)) slots.intent = "sizes";
  else if (hasPrice(normalized)) slots.intent = "price";
  else if (hasColorQuestion(normalized)) slots.intent = "colors";
  else if (slots.color && hasAvailability(normalized)) slots.intent = "availability";
  else if (hasAvailability(normalized)) slots.intent = "availability";
  else if (isGreet(normalized)) slots.intent = "greet";
  else if (hasGeneralConversation(normalized)) slots.intent = "general";
  else if (hasFollowup(normalized)) slots.intent = "followup";

  if (draft?.awaiting === "name" && slots.intent === "unknown") {
    if (looksLikeName(raw)) {
      slots.customerName = raw;
      slots.intent = "buy";
    }
  }
  if (draft?.awaiting === "phone" && slots.phone) slots.intent = "buy";
  if (draft?.awaiting === "address" && slots.intent === "unknown" && raw.length >= 4) {
    slots.address = raw;
    slots.intent = "buy";
  }
  if (draft?.awaiting === "delivery" && deliveryChoice(raw)) {
    slots.intent = "buy";
    slots.productQuery = null;
  }
  if (draft?.awaiting === "quantity" && slots.quantity) slots.intent = "buy";
  if (draft?.awaiting === "size" && slots.size) slots.intent = "buy";
  if (draft?.awaiting === "color" && slots.color) slots.intent = "buy";
  if (draft?.awaiting === "product" && slots.intent === "unknown" && (slots.productQuery || slots.category)) {
    slots.intent = "buy";
  }

  return slots;
}

export function allowedIntents(value: unknown): IntentName | null {
  const intents: IntentName[] = [
    "greet", "price", "availability", "colors", "sizes", "pictures", "compare", "complaint",
    "change_order", "followup", "general", "warranty", "quality", "delivery", "water_resistance",
    "buy", "confirm", "decline", "handoff", "unknown",
  ];
  return typeof value === "string" && intents.includes(value as IntentName)
    ? value as IntentName
    : null;
}

export type ModelSlots = Partial<Slots> & {
  normalizedText?: string | null;
  confidence?: number | null;
  evidence?: string | null;
};

export function parseModelSlots(value: unknown): ModelSlots | null {
  const record = value && typeof value === "object" ? value as Record<string, unknown> : null;
  if (!record) return null;
  const intent = allowedIntents(record.intent);
  const rawQuantity = record.quantity;
  const quantity = typeof rawQuantity === "number"
    ? rawQuantity
    : typeof rawQuantity === "string" && /^\d{1,2}$/.test(rawQuantity.trim())
      ? Number(rawQuantity)
      : Number.NaN;
  const rawBudget = record.budget;
  const budget = typeof rawBudget === "number"
    ? rawBudget
    : typeof rawBudget === "string" && /^\d{1,9}$/.test(rawBudget.trim())
      ? Number(rawBudget)
      : Number.NaN;
  const rawConfidence = record.confidence;
  const confidence = typeof rawConfidence === "number"
    ? rawConfidence
    : typeof rawConfidence === "string" && /^(?:0(?:\.\d+)?|1(?:\.0+)?)$/.test(rawConfidence.trim())
      ? Number(rawConfidence)
      : Number.NaN;
  const category = typeof record.category === "string" ? record.category.toUpperCase() : null;
  const rawColor = typeof record.color === "string" ? record.color.trim() : "";
  const normalizedColor = normalizeText(rawColor);
  const rawSize = typeof record.size === "string" ? record.size.trim() : "";
  const normalizedSize = normalizeText(rawSize);
  return {
    ...(intent ? { intent } : {}),
    productQuery: typeof record.productQuery === "string" && record.productQuery.trim()
      ? record.productQuery.trim().slice(0, 120)
      : null,
    category: category && ["WATCHES", "CLOTHING", "FOOTWEAR", "JACKETS", "ACCESSORIES"].includes(category)
      ? category
      : null,
    color: rawColor
      ? (colorKey(normalizedColor) ?? MONGOLIAN_LATIN_COLORS[normalizedColor] ?? rawColor.slice(0, 80))
      : null,
    size: rawSize
      ? (SIZE_WORDS[normalizedSize] ?? MONGOLIAN_LATIN_SIZES[normalizedSize] ?? rawSize.slice(0, 40))
      : null,
    quantity: Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= 99 ? quantity : null,
    budget: Number.isSafeInteger(budget) && budget >= 1 && budget <= 999999999 ? budget : null,
    compareQueries: Array.isArray(record.compareQueries)
      ? record.compareQueries
          .filter((query): query is string => typeof query === "string")
          .map((query) => query.trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 2)
      : [],
    confidence: Number.isFinite(confidence) && confidence >= 0 && confidence <= 1
      ? confidence
      : null,
    evidence: typeof record.evidence === "string" && record.evidence.trim()
      ? record.evidence.trim().slice(0, 240)
      : null,
    normalizedText: typeof record.normalizedText === "string" && record.normalizedText.trim()
      ? record.normalizedText.trim()
      : null,
  };
}

export function mergeSlots(deterministic: Slots, model: Partial<Slots> | null): Slots {
  if (!model) return deterministic;
  return {
    ...deterministic,
    productQuery: deterministic.productQuery ?? model.productQuery ?? null,
    category: deterministic.category ?? model.category ?? null,
    color: deterministic.color ?? model.color ?? null,
    size: deterministic.size ?? model.size ?? null,
    quantity: deterministic.quantity ?? model.quantity ?? null,
    budget: deterministic.budget ?? model.budget ?? null,
    compareQueries: deterministic.compareQueries.length > 0
      ? deterministic.compareQueries
      : model.compareQueries ?? [],
  };
}

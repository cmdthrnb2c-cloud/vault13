import {
  colorKey,
  linePrice,
  normalizeText,
  textTokens,
  type BotProduct,
} from "./catalog";
import { isDanglingWatchReference } from "./burst";
import { formatMnt } from "./money";
import { normalizeCustomerText } from "./latin";
import { matchStoreFact } from "./store-facts";
import type { ConversationContext, ConversationTurn } from "./types";

const COLOR_ALIASES: Record<string, string> = {
  har: "black", khar: "black", huh: "blue", tsenher: "blue", nogoon: "green",
  tsagaan: "white", saaral: "grey", altlag: "gold",
};

const BRAND_LABEL: Record<string, string> = {
  rolex: "Rolex", omega: "Omega", tissot: "Tissot", casio: "Casio", tomi: "TOMI", boss: "BOSS",
};

const MODEL_WORDS = [
  "submariner", "субмаринер", "сабмаринер", "gmt", "гмт", "pepsi", "пепси", "пэпси",
  "datejust", "дейтжаст", "дэйтжаст", "starbucks", "старбакс", "yacht", "яхт",
  "seamaster", "симастер", "prx", "прх", "daytona",
];

export type ColorMatch = {
  product: BotProduct;
  variantColor?: string;
  inStock: boolean;
};

function tokensOf(value: string) {
  return textTokens(`${normalizeCustomerText(value)} ${value}`).map((token) => COLOR_ALIASES[token] ?? colorKey(token) ?? token);
}

export function colorsInText(value: string) {
  return [...new Set(tokensOf(value).filter((token) => colorKey(token) || Object.values(COLOR_ALIASES).includes(token)))];
}

export function brandInText(value: string) {
  return matchStoreFact(value)?.id ?? matchStoreFact(normalizeCustomerText(value))?.id ?? null;
}

export function namedModelInText(value: string) {
  const spoken = `${normalizeText(value)} ${normalizeCustomerText(value)}`;
  return MODEL_WORDS.some((word) => spoken.includes(word));
}

export function isGiftMessage(value: string) {
  const spoken = `${normalizeText(value)} ${normalizeCustomerText(value)}`;
  return /бэлгэнд|бэлэгт|бэлэг болгож|бэлэглэ|бэлэг|belgend|belegt|belegend|beleglej|belegleh|beleg|as a gift|for a gift/.test(spoken);
}

export function asksWhichIsBetter(value: string) {
  const spoken = `${normalizeText(value)} ${normalizeCustomerText(value)}`;
  return /аль нь (?:дээр|илүү|сайн)|ali ni (?:deer|iluu|sain)|which (?:is|one is) better|which is better/.test(spoken);
}

export const GIFT_BUDGET_ASK = "Хэд орчим төгрөгт багтааж сонгох вэ?";

function productBrand(product: BotProduct) {
  return matchStoreFact(product.name)?.id ?? null;
}

function nameHasColor(name: string, color: string) {
  return tokensOf(name).includes(color) || colorKey(name) === color;
}

function variantHasColor(colorName: string, color: string) {
  return colorKey(colorName) === color || tokensOf(colorName).includes(color);
}

export function productMatchesColor(product: BotProduct, color: string) {
  if (nameHasColor(product.name, color)) return true;
  return product.variants.some((variant) => variantHasColor(variant.color, color));
}

function variantInStock(product: BotProduct, color: string) {
  const variants = product.variants.filter((variant) => variantHasColor(variant.color, color));
  if (variants.length) {
    return variants.some((variant) =>
      variant.availability === "IN_STOCK" && variant.sizes.some((size) => size.stock > 0));
  }
  return product.listingStatus === "available"
    && product.availability === "IN_STOCK"
    && product.stock > 0;
}

export function productReady(product: BotProduct) {
  if (product.listingStatus === "sold_out") return false;
  if (product.variants.length > 0) {
    return product.variants.some((variant) =>
      variant.availability === "IN_STOCK" && variant.sizes.some((size) => size.stock > 0));
  }
  return product.availability === "IN_STOCK" && product.stock > 0;
}

export function productPreorderOnly(product: BotProduct) {
  if (productReady(product) || product.listingStatus === "sold_out") return false;
  if (product.availability === "PREORDER") return true;
  return product.variants.some((variant) => variant.availability === "PREORDER");
}

function brandProducts(catalog: BotProduct[], brand: string | null) {
  if (!brand) return catalog.filter((product) => product.category === "WATCHES" || !product.category);
  return catalog.filter((product) => productBrand(product) === brand);
}

function rankColorMatch(product: BotProduct, color: string) {
  let score = 0;
  if (nameHasColor(product.name, color)) score += 4;
  if (/submariner|субмаринер/i.test(product.name) && color === "black") score += 3;
  if (productReady(product)) score += 2;
  return score;
}

export function matchColorProducts(catalog: BotProduct[], color: string, brand: string | null): ColorMatch[] {
  return brandProducts(catalog, brand)
    .filter((product) => productMatchesColor(product, color))
    .map((product) => {
      const variant = product.variants.find((item) => variantHasColor(item.color, color));
      return {
        product,
        variantColor: variant?.color,
        inStock: variant ? variantInStock(product, color) : productReady(product) && (product.variants.length === 0 || nameHasColor(product.name, color)),
      };
    })
    .sort((left, right) => rankColorMatch(right.product, color) - rankColorMatch(left.product, color) || left.product.id - right.product.id);
}

export function pickColorProduct(catalog: BotProduct[], color: string, brand: string | null) {
  const matches = matchColorProducts(catalog, color, brand);
  return matches.find((item) => item.inStock) ?? matches[0] ?? null;
}

export function oneAvailableAlternative(catalog: BotProduct[], brand: string | null, excludeId?: number) {
  return brandProducts(catalog, brand).find((product) => product.id !== excludeId && productReady(product))
    ?? catalog.find((product) => product.id !== excludeId && productReady(product))
    ?? null;
}

export function pickOneInStockWatch(catalog: BotProduct[], brand: string | null, color: string | null) {
  if (color) {
    const colored = pickColorProduct(catalog, color, brand);
    if (colored?.inStock) return colored.product;
  }
  return brandProducts(catalog, brand).find((product) => productReady(product))
    ?? catalog.find((product) => productReady(product))
    ?? null;
}

function customerMessages(text: string, turns: ConversationTurn[] = []) {
  return [...turns.filter((turn) => turn.role === "customer").map((turn) => turn.text), text];
}

export function discussedPreferences(input: {
  text: string;
  turns?: ConversationTurn[];
  context?: ConversationContext;
}) {
  const previous = input.context;
  let brand = typeof previous?.confirmed.discussedBrand === "string" ? previous.confirmed.discussedBrand : null;
  let color = typeof previous?.confirmed.preferredColor === "string" ? previous.confirmed.preferredColor : null;
  let colorAt = color ? 0 : -1;
  let modelAt = -1;
  const messages = customerMessages(input.text, input.turns);
  messages.forEach((message, index) => {
    const nextBrand = brandInText(message);
    if (nextBrand) brand = nextBrand;
    const colors = colorsInText(message);
    if (colors.length === 1) {
      color = colors[0];
      colorAt = index;
    }
    if (namedModelInText(message)) modelAt = index;
  });
  return {
    brand,
    color,
    explicitModelAfterColor: modelAt > colorAt,
    gift: previous?.confirmed.purpose === "gift"
      || previous?.confirmed.giftAdviceAsked === 1
      || messages.some((message) => isGiftMessage(message) || asksWhichIsBetter(message)),
  };
}

export function asksBrandWideStock(text: string, catalog: BotProduct[] = []) {
  const spoken = `${normalizeCustomerText(text)} ${text.toLowerCase()}`;
  const brand = brandInText(text);
  if (!brand || namedModelInText(text)) return false;
  const all = /бүх|buh|бүгд|bugd|all(?:\s+models)?|загвар|zagwar/.test(spoken);
  const stock = /бэлэн|байгаа|байна|belen|bga|bnu|stock|available|бий/.test(spoken);
  if (all) return true;
  if (!stock) return false;
  const brandCount = catalog.filter((product) => matchStoreFact(product.name)?.id === brand).length;
  return catalog.length === 0 || brandCount !== 1;
}

function variantRows(product: BotProduct) {
  if (product.variants.length === 0) {
    return [{ name: product.name, ready: productReady(product), preorder: productPreorderOnly(product) }];
  }
  return product.variants.map((variant) => ({
    name: `${product.name} · ${variant.color}`,
    ready: product.listingStatus !== "sold_out"
      && variant.availability === "IN_STOCK"
      && variant.sizes.some((size) => size.stock > 0),
    preorder: product.listingStatus !== "sold_out" && variant.availability === "PREORDER",
  }));
}

export function brandStockReply(brand: string, catalog: BotProduct[]) {
  const label = BRAND_LABEL[brand] ?? brand;
  if (catalog.length === 0) {
    return `${label}-ийн үлдэгдлийг одоогийн жагсаалтаас баталж хэлж чадахгүй байна.`;
  }
  const rows = brandProducts(catalog, brand).flatMap(variantRows);
  if (rows.length === 0) {
    return `${label} одоогийн жагсаалтад алга байна.`;
  }
  const ready = rows.filter((row) => row.ready);
  if (ready.length === rows.length) {
    return `${label}-ийн бүх загвар бэлэн байна.`;
  }
  if (ready.length === 0) {
    const preorder = rows.filter((row) => row.preorder).map((row) => row.name);
    if (preorder.length) {
      return `${label}-ийн бэлэн загвар алга. Урьдчилсан захиалгаар: ${preorder.join(", ")}.`;
    }
    return `${label} одоогоор бэлэн алга байна.`;
  }
  return `${label}-аас одоо бэлэн байгаа нь: ${ready.map((row) => row.name).join(", ")}.`;
}

export function colorFollowUp(input: {
  text: string;
  catalog: BotProduct[];
  turns?: ConversationTurn[];
  context?: ConversationContext;
}) {
  const prefs = discussedPreferences(input);
  if (!prefs.color || prefs.explicitModelAfterColor) return null;
  const followUp = isDanglingWatchReference(input.text) || colorsInText(input.text).length === 1
    || /өнгө|ungu|ongi/i.test(input.text);
  if (!followUp) return null;
  const match = pickColorProduct(input.catalog, prefs.color, prefs.brand);
  if (!match) {
    const alternative = oneAvailableAlternative(input.catalog, prefs.brand);
    return {
      product: null as BotProduct | null,
      reply: alternative
        ? `${colorLabel(prefs.color)} өнгөтэй тохирох загвар одоогоор бэлэн алга. ${alternative.name} ${formatMnt(linePrice(alternative) ?? alternative.price)}.`
        : `${colorLabel(prefs.color)} өнгөтэй загвар одоогоор бэлэн алга байна.`,
      inStock: false,
    };
  }
  if (!match.inStock) {
    const alternative = oneAvailableAlternative(input.catalog, prefs.brand, match.product.id);
    const price = linePrice(match.product, match.variantColor) ?? match.product.price;
    return {
      product: match.product,
      variantColor: match.variantColor,
      inStock: false,
      reply: alternative
        ? `${match.product.name} одоогоор бэлэн алга байна. ${alternative.name} ${formatMnt(linePrice(alternative) ?? alternative.price)}.`
        : `${match.product.name}${price ? " " + formatMnt(price) : ""} одоогоор бэлэн алга байна.`,
    };
  }
  return { product: match.product, variantColor: match.variantColor, inStock: true, reply: null as string | null };
}

function colorLabel(color: string) {
  if (color === "black") return "Хар";
  if (color === "green") return "Ногоон";
  if (color === "blue") return "Цэнхэр";
  if (color === "white") return "Цагаан";
  if (color === "grey") return "Саарал";
  if (color === "gold") return "Алтлаг";
  return color;
}

export function giftRecommendation(input: {
  catalog: BotProduct[];
  brand: string | null;
  color: string | null;
  budgetMax?: number | null;
}) {
  if (input.catalog.length === 0) return null;
  const budgetMax = input.budgetMax && input.budgetMax > 0 ? input.budgetMax : null;
  const inBudget = (product: BotProduct) => {
    const price = linePrice(product) ?? product.price;
    return !budgetMax || (price > 0 && price <= budgetMax);
  };
  const preferred = pickOneInStockWatch(input.catalog, input.brand, input.color);
  const product = preferred && inBudget(preferred)
    ? preferred
    : input.catalog.find((item) => productReady(item) && inBudget(item)
      && (!input.brand || matchStoreFact(item.name)?.id === input.brand)
      && (!input.color || productMatchesColor(item, input.color)))
      ?? (budgetMax ? null : preferred);
  if (!product) {
    if (!budgetMax) return "Одоогоор бэлэн цаг алга байна.";
    const pool = input.catalog.filter((item) => productReady(item)
      && (!input.brand || matchStoreFact(item.name)?.id === input.brand)
      && (!input.color || productMatchesColor(item, input.color)));
    const closest = (pool.length ? pool : input.catalog.filter(productReady))
      .map((item) => ({ item, price: linePrice(item) ?? item.price }))
      .filter((row) => row.price > 0)
      .sort((left, right) => Math.abs(left.price - budgetMax) - Math.abs(right.price - budgetMax) || left.price - right.price)[0];
    return closest
      ? `Энэ төсөвт багтах бэлэн цаг одоогоор алга. ${closest.item.name} ${formatMnt(closest.price)}.`
      : "Энэ төсөвт багтах бэлэн цаг одоогоор алга байна.";
  }
  const price = linePrice(product) ?? product.price;
  if (!price) return `${product.name}.`;
  return `${product.name} ${formatMnt(price)}. Бэлгэнд тохиромжтой.`;
}

export function replyContradictsColor(reply: string, color: string, catalog: BotProduct[], brand: string | null) {
  const match = pickColorProduct(catalog, color, brand);
  if (!match?.inStock) return false;
  const named = catalog.filter((product) => normalizeText(reply).includes(normalizeText(product.name)));
  if (named.length === 0) {
    if (color === "black" && /pepsi|пепси|green|ногоон|starbucks/i.test(reply) && !/black|хар/i.test(reply)) return true;
    return false;
  }
  return named.every((product) => !productMatchesColor(product, color));
}

export function blanketStockClaim(reply: string) {
  return /бүх загвар.{0,24}бэлэн|бүгд бэлэн|all (?:models|watches).{0,20}(?:in stock|available)|бүх .{0,12}бэлэн байгаа/i.test(reply);
}

export function startingFromPrice(reply: string) {
  return /аас эхлэж|ээс эхлэж|from \d/i.test(reply);
}

export function menuQuestion(reply: string) {
  return /(?:эсвэл|\bor\b)/i.test(reply)
    && /[?]/.test(reply)
    && /(submariner|pepsi|datejust|starbucks|black|green|rolex|omega|tissot|casio|хар|ногоон|цэнхэр)/i.test(reply)
    && !/диаметр|бугуйвч|уртыг/i.test(reply);
}

export function truthfulStockReply(reply: string, catalog: BotProduct[], brand: string | null) {
  if (!blanketStockClaim(reply)) return null;
  if (!brand) {
    if (catalog.length === 0) return "Үлдэгдлийг одоогийн жагсаалтаас баталж хэлж чадахгүй байна.";
    const watches = catalog.filter((product) => product.category === "WATCHES" || productBrand(product));
    if (watches.length && watches.every(productReady) && watches.every((product) => variantRows(product).every((row) => row.ready))) {
      return null;
    }
    const ready = watches.filter(productReady);
    return ready.length
      ? `Одоо бэлэн байгаа нь: ${ready.map((product) => product.name).join(", ")}.`
      : "Одоогоор бэлэн цаг алга байна.";
  }
  const expected = brandStockReply(brand, catalog);
  if (expected.includes("бүх загвар бэлэн")) return null;
  return expected;
}


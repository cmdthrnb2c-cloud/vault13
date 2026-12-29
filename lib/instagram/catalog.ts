import { categories } from "../product-categories";
import { normalizeAvailability, parsePrice } from "@/lib/commerce";
import { normalizeCustomerText } from "@/lib/instagram/latin";
import { matchStoreFact, type StoreFact } from "@/lib/instagram/store-facts";

export type BotSize = { size: string; stock: number };
export type BotVariant = {
  color: string;
  price?: number;
  images: string[];
  availability: "IN_STOCK" | "PREORDER";
  sizes: BotSize[];
};

export type BotProduct = {
  id: number;
  name: string;
  category: string;
  price: number;
  image: string;
  images: string[];
  videos?: string[];
  description: string;
  stock: number;
  availability: "IN_STOCK" | "PREORDER";
  listingStatus: "available" | "sold_out";
  variants: BotVariant[];
};

const COLOR_GROUPS = [
  { key: "black", words: ["black", "хар"] },
  { key: "white", words: ["white", "цагаан"] },
  { key: "blue", words: ["blue", "цэнхэр", "хөх"] },
  { key: "red", words: ["red", "улаан"] },
  { key: "green", words: ["green", "ногоон"] },
  { key: "grey", words: ["grey", "gray", "саарал"] },
  { key: "brown", words: ["brown", "бор"] },
  { key: "beige", words: ["beige", "cream", "шаргал"] },
  { key: "gold", words: ["gold", "алт"] },
  { key: "silver", words: ["silver", "мөнгө"] },
  { key: "pink", words: ["pink", "ягаан"] },
  { key: "navy", words: ["navy"] },
] as const;

export function normalizeText(value: string) {
  return value
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[?？!！.,/\\#"“”()[\]:+\-–—]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function textTokens(value: string) {
  return normalizeText(value).split(" ").filter(Boolean);
}

export function hasToken(text: string, word: string) {
  const tokens = textTokens(text);
  const needle = normalizeText(word);
  if (!needle) return false;
  if (needle.includes(" ")) return normalizeText(text).includes(needle);
  return tokens.includes(needle);
}

export function colorKey(value: string) {
  const text = normalizeText(value);
  for (const group of COLOR_GROUPS) {
    if (group.words.some((word) => hasToken(text, word) || text === word)) return group.key;
  }
  return null;
}

export function colorsMatch(variantColor: string, asked: string) {
  const askedKey = colorKey(asked);
  const variantKey = colorKey(variantColor);
  if (askedKey && variantKey) return askedKey === variantKey;
  const left = normalizeText(asked);
  const right = normalizeText(variantColor);
  if (!left || !right) return false;
  return right.includes(left) || left.includes(right);
}

export function productHasColor(product: BotProduct, asked: string) {
  return product.variants.some((variant) => colorsMatch(variant.color, asked));
}

export function matchVariant(product: BotProduct, asked: string) {
  return product.variants.find((variant) => colorsMatch(variant.color, asked)) ?? null;
}

const SIZE_ALIASES: Record<string, string> = {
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
  onesize: "OS",
};

export function canonicalSize(value: string) {
  const token = normalizeText(value).replace(/\s+/g, "");
  return SIZE_ALIASES[token] ?? value.trim();
}

export function sizesMatch(stored: string, asked: string) {
  return canonicalSize(stored).toUpperCase() === canonicalSize(asked).toUpperCase();
}

export function matchSize(variant: BotVariant, asked: string) {
  return variant.sizes.find((entry) => sizesMatch(entry.size, asked)) ?? null;
}

export function isPurchasable(product: BotProduct) {
  if (product.listingStatus === "sold_out") return false;
  if (product.variants.length > 0) {
    return product.variants.some((variant) =>
      variant.availability === "PREORDER" || variant.sizes.some((size) => size.stock > 0)
    );
  }
  if (product.availability === "PREORDER") return true;
  return product.stock > 0;
}

export function variantPurchasable(variant: BotVariant) {
  if (variant.availability === "PREORDER") return true;
  return variant.sizes.some((size) => size.stock > 0);
}

export function linePrice(product: BotProduct, color?: string | null) {
  if (color) {
    const variant = matchVariant(product, color);
    if (variant?.price && variant.price > 0) return variant.price;
  }
  return product.price > 0 ? product.price : null;
}

export function productImages(product: BotProduct, color?: string | null) {
  const urls: string[] = [];
  if (color) {
    const variant = matchVariant(product, color);
    if (variant) urls.push(...variant.images);
  }
  urls.push(...product.images, product.image);

  const unique: string[] = [];
  for (const url of urls) {
    const trimmed = url.trim();
    if (!/^https:\/\/\S+$/i.test(trimmed)) continue;
    if (!unique.includes(trimmed)) unique.push(trimmed);
  }
  return unique.slice(0, 3);
}

export type ColorChoice = {
  color: string;
  stock: number;
  preorder: boolean;
};

export function availableColors(product: BotProduct): ColorChoice[] {
  return product.variants.map((variant) => ({
    color: variant.color,
    preorder: variant.availability === "PREORDER",
    stock: variant.availability === "PREORDER"
      ? 0
      : variant.sizes.reduce((sum, size) => sum + Math.max(0, size.stock), 0),
  }));
}

export function similarAvailable(catalog: BotProduct[], product: BotProduct, limit = 3) {
  return catalog
    .filter((item) => item.id !== product.id
      && isPurchasable(item)
      && categories(item.category).some(x => categories(product.category).includes(x)))
    .slice(0, limit);
}

// A catalog word counts only when it is the asked word, or starts with an asked
// word of at least 3 letters. "tomi" must not match "to", and "rolex" must not match "ex".
function tokensAlign(queryToken: string, nameToken: string) {
  if (queryToken === nameToken) return true;
  return queryToken.length >= 3 && nameToken.startsWith(queryToken);
}

function scoreNormalizedName(normalizedName: string, normalizedQuery: string) {
  if (!normalizedQuery) return 0;
  if (normalizedName === normalizedQuery) return 100;

  const queryTokens = textTokens(normalizedQuery);
  const nameTokens = textTokens(normalizedName);
  if (queryTokens.length === 0 || nameTokens.length === 0) return 0;
  if (queryTokens.length === 1 && nameTokens.includes(queryTokens[0])) return 80;
  if (queryTokens.length > 1 && normalizedName.includes(normalizedQuery)) return 80;

  const significant = queryTokens.filter((token) => token.length >= 3);
  const primary = significant.reduce((best, token) => (token.length > best.length ? token : best), "");
  if (!primary || !nameTokens.some((nameToken) => tokensAlign(primary, nameToken))) return 0;

  const hits = significant.filter((token) => nameTokens.some((nameToken) => tokensAlign(token, nameToken)));
  if (hits.length === 0) return 0;
  if (hits.length === significant.length) return 60 + hits.length;
  return hits.length;
}

function catalogTextForms(value: string) {
  return [...new Set([
    normalizeText(value),
    normalizeText(normalizeCustomerText(value)),
  ].filter(Boolean))];
}

function scoreName(name: string, query: string) {
  return Math.max(
    ...catalogTextForms(name).flatMap((nameForm) =>
      catalogTextForms(query).map((queryForm) => scoreNormalizedName(nameForm, queryForm))
    ),
    0,
  );
}

export function productMatchesFact(product: BotProduct, fact: Pick<StoreFact, "aliases">) {
  const tokens = new Set(textTokens(product.name));
  return fact.aliases.some((alias) => {
    const aliasTokens = textTokens(alias);
    return aliasTokens.length > 0 && aliasTokens.every((token) => token.length >= 3 && tokens.has(token));
  });
}

function rankByName(pool: BotProduct[], query: string) {
  const rank = (searchText: (product: BotProduct) => string) => {
    const scored = pool
      .map((product) => ({ product, score: scoreName(searchText(product), query) }))
      .filter((entry) => entry.score > 0)
      .sort((left, right) => right.score - left.score || left.product.id - right.product.id);

    if (scored.length === 0) return [];
    const top = scored[0].score;
    return scored
      .filter((entry) => entry.score === top || entry.score >= top - 1)
      .slice(0, 8)
      .map((entry) => entry.product);
  };

  const named = rank((product) => product.name);
  if (named.length > 0) return named;

  return rank((product) => {
    const details = `${product.name} ${product.description}`;
    return /автомат/i.test(details)
      ? `${details} automatic`
      : /automatic/i.test(details)
        ? `${details} автомат`
        : details;
  });
}

export function findProducts(
  catalog: BotProduct[],
  slots: { productQuery: string | null; category: string | null; color: string | null }
) {
  const byCategory = slots.category
    ? catalog.filter((product) => categories(product.category).includes(slots.category ?? ""))
    : catalog.slice();
  if (slots.category && byCategory.length === 0) return [];

  const byColor = slots.color
    ? byCategory.filter((product) => productHasColor(product, slots.color!))
    : byCategory;

  if (!slots.productQuery) {
    return (slots.color ? byColor : byCategory).slice(0, 8);
  }

  const queryForms = catalogTextForms(slots.productQuery);
  const exactNames = byCategory.filter((product) =>
    catalogTextForms(product.name).some((nameForm) => queryForms.includes(nameForm))
  );
  if (exactNames.length > 0) {
    const exactColorMatches = slots.color
      ? exactNames.filter((product) => productHasColor(product, slots.color!))
      : [];
    return (exactColorMatches.length > 0 ? exactColorMatches : exactNames).slice(0, 8);
  }

  const fact = matchStoreFact(slots.productQuery);
  if (fact) {
    let branded = byCategory.filter((product) => productMatchesFact(product, fact));
    if (slots.color) {
      const colored = branded.filter((product) => productHasColor(product, slots.color!));
      if (colored.length > 0) branded = colored;
    }
    const ranked = rankByName(branded, slots.productQuery);
    return (ranked.length > 0 ? ranked : branded).slice(0, 8);
  }

  const preferred = slots.color && byColor.length > 0 ? byColor : byCategory;
  const named = rankByName(preferred, slots.productQuery);
  if (named.length > 0) return named;
  if (slots.color && byColor.length > 0 && colorKey(slots.productQuery) === colorKey(slots.color)) {
    return byColor.slice(0, 8);
  }
  if (slots.color) return rankByName(byCategory, slots.productQuery);
  return [];
}

export function searchCatalog(
  catalog: BotProduct[],
  args: { query?: string | null; category?: string | null; color?: string | null }
) {
  return findProducts(catalog, {
    productQuery: args.query?.trim() || null,
    category: args.category?.trim().toUpperCase() || null,
    color: args.color?.trim() || null,
  }).slice(0, 4).map((product) => ({
    id: product.id,
    name: product.name,
    category: product.category,
    variants: product.variants.map((variant) => ({
      color: variant.color,
      sizes: variant.sizes.map((size) => size.size),
    })),
  }));
}

function stringList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function readVariants(value: unknown): BotVariant[] {
  if (!Array.isArray(value)) return [];
  const variants: BotVariant[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as {
      color?: string;
      price?: unknown;
      images?: unknown;
      availability?: string;
      sizes?: { size?: string; stock?: number }[];
    };
    const color = typeof row.color === "string" ? row.color.trim() : "";
    if (!color || !Array.isArray(row.sizes)) continue;
    const sizes = row.sizes.flatMap((size) => {
      if (!size || typeof size !== "object") return [];
      const label = typeof size.size === "string" ? size.size.trim() : "";
      const stock = Number(size.stock);
      if (!label || !Number.isSafeInteger(stock) || stock < 0) return [];
      return [{ size: label, stock }];
    });
    const variantPrice = parsePrice(row.price);
    variants.push({
      color,
      ...(variantPrice ? { price: variantPrice } : {}),
      images: stringList(row.images),
      availability: normalizeAvailability(row.availability),
      sizes,
    });
  }
  return variants;
}

export function toBotProduct(row: Record<string, unknown>): BotProduct | null {
  const id = Number(row.id);
  const name = typeof row.name === "string" ? row.name.trim() : "";
  if (!Number.isSafeInteger(id) || id <= 0 || !name) return null;

  return {
    id,
    name,
    category: typeof row.category === "string" ? row.category : "",
    price: parsePrice(row.price) ?? 0,
    image: typeof row.image === "string" ? row.image : "",
    images: stringList(row.images),
    ...(Array.isArray(row.videos) ? { videos: stringList(row.videos) } : {}),
    description: typeof row.description === "string" ? row.description.trim() : "",
    stock: Number.isSafeInteger(Number(row.stock)) ? Math.max(0, Number(row.stock)) : 0,
    availability: normalizeAvailability(row.availability),
    listingStatus: row.listing_status === "sold_out" || row.listingStatus === "sold_out" ? "sold_out" : "available",
    variants: readVariants(row.variants),
  };
}

export function toBotCatalog(rows: unknown) {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    if (!row || typeof row !== "object" || row.hidden === true) return [];
    const product = toBotProduct(row as Record<string, unknown>);
    return product ? [product] : [];
  });
}

import { colorKey, normalizeText, textTokens, type BotProduct } from "./catalog";
import { normalizeCustomerText } from "./latin";
import { brandInText, colorsInText, discussedPreferences, isGiftMessage } from "./seller-recommend";
import { watchBudget } from "./watch-budget";
import { blankConversationContext, type ConversationContext, type ConversationTurn } from "./types";

// A description, a static price list or an AI suggestion is not a media match.
const aliases: Record<string, string> = {
  ролекс: "rolex", омега: "omega", симастер: "seamaster", касио: "casio",
  томи: "tomi", тиссот: "tissot", тиссо: "tissot", босс: "boss",
  субмаринер: "submariner", пепси: "pepsi", прх: "prx", sub: "submariner",
  har: "black", khar: "black", huh: "blue", tsenher: "blue", nogoon: "green",
  tsagaan: "white", saaral: "grey", altlag: "gold", алтлаг: "gold", мөнгөлөг: "silver",
};
const skip = new Set(["watch", "watches", "цаг", "эрэгтэй", "эмэгтэй", "men", "women", "new", "the", "for", "and", "steel", "automatic", "quartz"]);
const watchWords = new Set(["rolex", "omega", "casio", "tissot", "boss", "tomi", "submariner", "gmt", "pepsi", "datejust", "seamaster", "prx", "speedmaster", "armani", "seiko", "julius", "yacht", "daytona", "patek"]);

const mediaWords = new Set([
  "энэ", "тэр", "нөгөө", "энэний", "үүний", "үүнийг", "надад", "бас", "бодит", "нэмэлт", "өөр", "дахин",
  "нэг", "илүү", "харъя", "харж", "үзье", "үзэж", "болох", "болно", "байна", "байгаа", "бий", "болов",
  "please", "send", "show", "can", "could", "see", "have", "you", "more", "the", "and", "this", "that",
  "photos", "pictures", "images", "videos", "photo", "picture", "image", "video", "ene", "ter", "nuguu",
  "bnu", "bodit", "nemelt", "bas", "boloh", "bna", "bgaa", "uu", "ni", "baina", "bolhu", "bolhuu",
]);
const mediaStem = /^(?:зураг|зург|бичлэг|видео|явуул|үзүүл|илгээ|өг|zurag|zurg|bichleg|y[waouv]+l|ilge|uzuul|ugooch)/;

function words(value: string) {
  return textTokens(value).map((token) => aliases[token] ?? colorKey(token) ?? token);
}

function hasColor(value: string, color: string) {
  return words(value).includes(colorKey(color) ?? normalizeText(color));
}

export function sellerContext(input: {
  text: string;
  catalog: BotProduct[];
  context?: ConversationContext;
  photoName?: string | null;
  newMedia?: boolean;
  turns?: ConversationTurn[];
}) {
  const previous = input.context ?? blankConversationContext();
  const current = { ...previous, confirmed: { ...previous.confirmed } };
  const tokens = words(input.text.replace(/https?:\/\/\S+/gi, ""));
  const colors = [...new Set([
    ...tokens.filter((token) => colorKey(token)),
    ...colorsInText(input.text),
  ])];
  const prefs = discussedPreferences({ text: input.text, turns: input.turns, context: previous });
  if (prefs.brand) current.confirmed.discussedBrand = prefs.brand;
  if (prefs.color) current.confirmed.preferredColor = prefs.color;
  const brandNow = brandInText(input.text);
  if (brandNow) current.confirmed.discussedBrand = brandNow;
  const rows = input.catalog.map((product) => ({ product, name: words(product.name) }));
  const keys = tokens.filter((token) => watchWords.has(token) || (
    token.length >= 3 && /\p{L}/u.test(token) && !skip.has(token) && !colorKey(token)
    && rows.some((row) => row.name.includes(token))
  ));
  const matches = keys.length
    ? rows.filter(({ name }) => keys.every((key) => name.includes(key)))
    : [];
  const filtered = colors.length === 1 && matches.length > 1
    ? matches.filter(({ product, name }) => name.includes(colors[0]) || product.variants.some(v => hasColor(v.color, colors[0])))
    : matches;
  const photoName = normalizeText(input.photoName ?? "");
  const photo = photoName ? input.catalog.filter(p => normalizeText(p.name) === photoName) : [];
  const product = keys.length ? (filtered.length === 1 ? filtered[0].product : undefined)
    : input.newMedia || input.photoName ? (photo.length === 1 ? photo[0] : undefined)
    : input.catalog.find(p => p.id === previous.currentProductId);
  if (product?.id !== previous.currentProductId || input.newMedia) {
    delete current.selectedColor;
    delete current.selectedSize;
    delete current.selectedQuantity;
    delete current.mediaEvidence;
  }
  if (product) current.currentProductId = product.id;
  else delete current.currentProductId;
  if (colors.length) {
    delete current.selectedColor;
    if (colors.length === 1 && product) current.selectedColor = colors[0];
    if (colors.length === 1) current.confirmed.preferredColor = colors[0];
  }
  const spoken = normalizeText(input.text);
  if (isGiftMessage(input.text) || prefs.gift) current.confirmed.purpose = "gift";
  if (/өөртөө|uurtuu|oortoo|for myself/.test(spoken)) current.confirmed.purpose = "self";
  const budget = watchBudget(input.text);
  if (budget && !/\d{8}/.test(input.text)) {
    current.budget = budget.max;
    current.confirmed.minBudget = budget.min;
  }
  const color = current.selectedColor;
  const variants = product?.variants.filter(v => !color || hasColor(v.color, color)) ?? [];
  const matchesColor = !color || (product?.variants.length ? variants.length === 1 : hasColor(product?.name ?? "", color));
  const ambiguousColor = colors.length > 1 || !matchesColor || variants.length > 1;
  // An unfamiliar model name must never fall back to the previous watch
  // when the customer asks for its picture. Require an exact match or a
  // short, clearly referential follow-up.
  const unexplained = tokens.some(t => t.length >= 3 && !mediaWords.has(t) && !mediaStem.test(t) && !colorKey(t)
    && !keys.includes(t) && !skip.has(t) && !/^\d+$/.test(t));
  return { current, product, unexplained, variant: variants.length === 1 ? variants[0] : undefined,
    ambiguousColor, specified: keys.length > 0 || colors.length > 0 || Boolean(input.photoName) };
}

export function orderInstructionsRequested(text: string) {
  const question = normalizeCustomerText(text);
  return /(?:яаж|хэрхэн).{0,20}захиал|захиал(?:ах|га).{0,16}(?:яаж|хэрхэн|болох|болдог)|how (?:do|can) i (?:order|buy)|how to order|захиалгын заавар/.test(question + " " + text.toLowerCase());
}

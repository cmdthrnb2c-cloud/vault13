import { categories } from "@/lib/product-categories";
import type { BotProduct } from "./catalog";
import { normalizeCustomerText } from "./latin";
import { formatMnt } from "./money";
import { ensureOpeningGreeting } from "./reply-language";
import { brandInText, productReady } from "./seller-recommend";
import type { SellerResult } from "./seller-turn";
import type { ConversationContext, ConversationTurn } from "./types";

// Accept a whole, unqualified shopping question. A brand, colour, budget,
// delivery time or "энэ ямар цаг вэ" must keep its more specific route.
function browseQuestion(text: string, afterList: boolean) {
  const words = normalizeCustomerText(text)
    .replace(/^(?:сайн байна уу(?:\s*😊)?|сайн уу|сну|hi|hello) /, "")
    .split(" ");
  if (!words.every(word => /^(?:танай|танайд|танайх|танайхаас|одоо|өөр|бэлэн|ямар|цаг|цагууд|цагнууд|загвар|загварууд|байна|байгаа|байдаг|бий|уу|юу|вэ|бэ)$/.test(word))) return null;
  if (afterList && words.includes("өөр")) return { alternatives: true };
  const watch = words.some(word => ["цаг", "цагнууд", "цагууд"].includes(word));
  const models = words.some(word => ["загвар", "загварууд"].includes(word));
  if (!watch && !(models && words.some(word => word.startsWith("танай")))) return null;
  if (!words.includes("ямар") || !words.some(word => /^(?:бий|байна|байгаа|байдаг|бэлэн)$/.test(word))) return null;
  return { alternatives: words.includes("өөр") };
}

function readyOption(product: BotProduct) {
  if (!categories(product.category).includes("WATCHES")
    || product.availability !== "IN_STOCK" || !productReady(product)) return null;
  const variants = product.variants.filter(v =>
    v.availability === "IN_STOCK" && v.sizes.some(size => size.stock > 0));
  const option = variants.sort((a, b) => (a.price ?? product.price) - (b.price ?? product.price))[0];
  const price = option?.price ?? product.price;
  const name = product.name.replace(/\s+/g, " ").trim();
  const label = option && !name.toLowerCase().includes(option.color.toLowerCase())
    ? name + " · " + option.color : name;
  const brand = brandInText(name) ?? name.toLowerCase().split(" ")[0];
  return { id: product.id, name: name.toLowerCase(), brand, label, price };
}

export function watchOverview(input: {
  text: string;
  catalog: BotProduct[];
  context?: ConversationContext;
  turns?: ConversationTurn[];
}): SellerResult | null {
  const afterList = input.context?.lastIntent === "watch_overview";
  const query = browseQuestion(input.text, afterList);
  if (!query) return null;
  // Remember IDs only. Always recheck price and availability on a new request.
  const seen = new Set<number>();
  if (query.alternatives && afterList && typeof input.context?.confirmed.overviewIds === "string") {
    for (const id of input.context.confirmed.overviewIds.split(",")) seen.add(Number(id));
  }
  if (query.alternatives && input.context?.currentProductId) seen.add(input.context.currentProductId);
  const options = input.catalog
    .map(readyOption).filter(item => item !== null)
    .sort((a, b) => a.price - b.price);

  // Show one example per brand first, then fill spare space with other models.
  const brands = new Set<string>();
  const names = new Set(options.filter(item => seen.has(item.id)).map(item => item.name));
  const primary: typeof options = [];
  const other: typeof options = [];
  for (const item of options) {
    if (names.has(item.name)) continue;
    names.add(item.name);
    if (brands.has(item.brand)) other.push(item);
    else primary.push(item);
    brands.add(item.brand);
  }
  const shown = [...primary, ...other].slice(0, 6).sort((a, b) => a.price - b.price);
  const confirmed = { ...input.context?.confirmed };
  for (const item of shown) seen.add(item.id);
  if (seen.size) confirmed.overviewIds = [...seen].join(",");
  else delete confirmed.overviewIds;
  for (const key of ["discussedBrand", "preferredColor", "mediaOfferPending", "mediaOfferProductId"]) {
    delete confirmed[key];
  }
  const context: ConversationContext = {
    confirmed, assumptions: {}, budget: input.context?.budget, lastIntent: "watch_overview",
  };
  const missing = !input.catalog.some(product => categories(product.category).includes("WATCHES"));
  const more = primary.length + other.length > shown.length;
  const reply = shown.length ? [
    more ? "Бэлэн байгаа цагнуудаас танилцуулъя 😊" : shown.length === 1 ? "Энэ загвар бэлэн байна 😊" : "Эдгээр загвар бэлэн байна 😊",
    ...shown.map(item => item.price > 0 ? item.label + " — " + formatMnt(item.price) : item.label),
    more ? "«Өөр» гэж бичвэл дараагийн загваруудыг харуулъя." : "Сонирхсон загварынхаа нэрийг хэлбэл дэлгэрэнгүй танилцуулъя.",
  ].join("\n") : missing ? "Одоогоор цагны үлдэгдлийг баттай хэлж чадахгүй байна. Ажилтан шалгах шаардлагатай байна."
    : query.alternatives ? "Одоогоор өөр бэлэн загвар каталогоос олдсонгүй."
    : "Одоогоор бэлэн цаг каталогоос олдсонгүй.";
  return {
    intent: "watch_overview", context, order: null,
    reply: ensureOpeningGreeting(reply, "mn", input.turns),
    handoff: missing ? { reason: "unanswered", summary: input.text.slice(0, 300) } : null,
  };
}

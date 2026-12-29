import { randomInt, randomUUID } from "node:crypto";
import { categories } from "@/lib/product-categories";
import { normalizeCustomerText } from "./latin";
import type { BotProduct } from "./catalog";
import { formatMnt } from "./money";
import { activeGift } from "./seller-offer";
import { changedOrder } from "./seller-order";
import type { ConversationContext, ConversationTurn, Draft } from "./types";
import { MESSAGING_WINDOW_MS } from "./window";

// Roll out to shop-controlled Instagram IDs first. No setting means the
// existing staff review path, including when this feature is rolled back.
export function checkoutEnabled(sender: string) {
  const setting = process.env.INSTAGRAM_ORDER_CONFIRMATION?.trim();
  return /^\d+$/.test(sender) && Boolean(setting === "all" || setting?.split(",").map(id => id.trim()).includes(sender));
}

export type Review = Draft & Required<Pick<Draft,
  "id" | "productId" | "quantity" | "watchLabel" | "watchPrice" | "phone" | "address" | "review"
>> & { awaiting: "confirm" };

const quantityPattern = /(?:^|\s)(\d+)\s*(?:ширхэг|ш|sh|shirheg|pcs?)(?=$|[\s,.!?])/gi;

export function requestedQuantity(text: string, previous: ConversationTurn[], now = Date.now()) {
  // A number in a street address, phone number or model name is never a count.
  const turns: ConversationTurn[] = [{ text, role: "customer" }, ...previous.slice(-5).reverse()];
  for (const turn of turns) {
    if (turn.createdAt != null) {
      const age = now - new Date(turn.createdAt).getTime();
      if (!Number.isFinite(age) || age < 0 || age >= MESSAGING_WINDOW_MS) break;
    }
    const message = turn.text;
    if (turn.role !== "customer") {
      if (turn.role === "admin" || /Захиалга #|Захиалгын мэдээллийг шалгуулахаар|хүсэлтийг цуцаллаа/i.test(message)) break;
      continue;
    }
    if (changedOrder(message) || /^(болих|bolih|батлах |batla)/i.test(message)) break;
    const amounts = [...message.matchAll(quantityPattern)];
    if (amounts.length > 1) return 0;
    if (amounts.length === 1) return Number(amounts[0][1]);
  }
  return 1;
}

function validAddress(address: string) {
  return address.length >= 6 && address.length <= 240 && /\p{L}/u.test(address)
    && !/[\r\n?？]|https?:|батлах|batlah|\d{8}|өөрчил|цуцал|хэрэггүй/i.test(address);
}

export function prepareReview(draft: Draft, catalog: BotProduct[], context: ConversationContext, now = Date.now()): Review | null {
  const { productId, phone, address, color } = draft;
  const quantity = draft.quantity ?? 1;
  const product = catalog.find(p => p.id === productId);
  if (!product || product.id !== context.currentProductId || !categories(product.category).includes("WATCHES")
    || product.availability !== "IN_STOCK" || product.listingStatus !== "available"
    || !phone || !/^[5-9]\d{7}$/.test(phone) || !address || !validAddress(address)
    || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) return null;

  // The inventory transaction doesn't reserve a gift. Keep these orders with staff.
  const { lastGift, lastGiftProductId } = context.confirmed;
  if (activeGift(catalog, product.id, now) || (lastGift && (!lastGiftProductId || lastGiftProductId === product.id))) return null;
  const matches = product.variants.filter(v => v.color === color);
  if (product.variants.length && matches.length !== 1) return null;
  if (!product.variants.length && color) return null;
  const variant = matches[0];
  if (variant && (variant.availability !== "IN_STOCK" || variant.sizes.length !== 1)) return null;
  const size = variant?.sizes[0];
  if ((size?.stock ?? product.stock) < quantity) return null;
  const price = variant?.price ?? product.price;
  if (!Number.isSafeInteger(price * quantity) || price < 1) return null;
  let code = String(randomInt(1000, 10000));
  while (code === draft.review?.code) code = String(randomInt(1000, 10000));
  const review: Review = {
    id: randomUUID(), awaiting: "confirm", productId: product.id,
    watchLabel: product.name, watchPrice: price, quantity,
    ...(variant ? { color: variant.color, size: size.size } : {}),
    phone, address, review: { code, issuedAt: now },
  };
  // Leave space for a greeting or price update within the DM character limit.
  return reviewText(review).length <= 920 ? review : null;
}

export function reviewText(review: Review) {
  const label = [review.watchLabel, review.color, review.size === "OS" ? null : review.size].filter(Boolean).join(" · ");
  const total = formatMnt(review.quantity * review.watchPrice);
  return [
    "Захиалгын мэдээллээ шалгаарай 😊",
    label + " × " + review.quantity + " ширхэг",
    "Барааны дүн " + total,
    "Утас ••••" + review.phone.slice(-4) + " · " + review.address,
    "Хотын А бүсэд хүргэлт үнэгүй. А бүсээс гадуур 8,000₮ нэмэгдэнэ. Орон нутгийн тээврийн хөлс тусдаа.",
    "Зөв бол «Батлах " + review.review.code + "» гэж бичээрэй.",
    "Засах бол «Утас …», «Хаяг …» эсвэл «2 ширхэг» гэж бичнэ үү. Болих бол «Болих».",
  ].join("\n");
}

type Control =
  | { kind: "review"; draft: Review; reply: string }
  | { kind: "submit"; id: string; reply: string }
  | { kind: "stop" | "staff"; reply: string };

// Only this path is allowed to request a write. Model-generated intents,
// confirmations quoted in a post, ordinary yeses and photos cannot enter it.
export function reviewControl(input: {
  draft: Draft;
  text: string;
  catalog: BotProduct[];
  context: ConversationContext;
  now?: number;
}): Control | null {
  const { draft, catalog, context } = input;
  // A short yes can repeat the review, but never substitutes for the exact code.
  const text = normalizeCustomerText(input.text) === "тийм" ? "тийм" : input.text.trim();
  const token = text.match(/^(?:батлах|batlah|batlakh) +(\d{4})$/i);
  const now = input.now ?? Date.now();
  const expired: Control = { kind: "stop", reply: "Хүчинтэй захиалгын хүсэлт алга байна. Шинээр бүртгээгүй. Авах загвараа дахин хэлээрэй." };
  if ((draft.awaiting === "details" || draft.review) && /^(?:болих|болилоо|цуцлах|цуцалъя|үгүй|ugui|bolih|bolio|cancel)[.!]?$/i.test(text)) {
    return { kind: "stop", reply: "За, хүсэлтийг цуцаллаа. Захиалга бүртгээгүй." };
  }
  if (draft.awaiting !== "confirm" || !draft.review || !draft.id) return token ? expired : null;
  const review = draft.review;
  if (!Number.isFinite(review.issuedAt) || now < review.issuedAt || now - review.issuedAt > MESSAGING_WINDOW_MS) {
    return token ? expired : null;
  }
  const phone = text.match(/^(?:(?:утас|utas|phone)\s*[:\-]?\s*)?(?:\+?976[ -]?)?([5-9]\d{3}[ -]?\d{4})$/i);
  const address = text.match(/^(?:хаяг|hayag|hayg|address)(?:\s*[:\-]\s*|\s+)(.+)$/i);
  const quantity = text.match(/^(\d{1,2})\s*(?:ширхэг|ш|sh|shirheg|pcs?)$/i);
  const editing = Boolean(phone || address || quantity);
  if (address && /[?？]/.test(text)) return null;
  const uncertain = /^(?:за|za|тийм|tiim|зөв|ok|okay|баталъя|батлах|batlah|batlakh|yes)[.!]?$/i.test(text);
  if (!editing && !token && !uncertain) return null;

  const next = prepareReview({
    ...draft,
    ...(phone ? { phone: phone[1].replace(/\D/g, "") } : {}),
    ...(address ? { address: address[1].trim() } : {}),
    ...(quantity ? { quantity: Number(quantity[1]) } : {}),
  }, catalog, context, now);
  if (!next || next.watchLabel !== draft.watchLabel || next.size !== draft.size) {
    return { kind: "staff", reply: "Захиалгыг бүртгээгүй. Загвар, үлдэгдэл болон мэдээллийг ажилтан шалгах шаардлагатай байна." };
  }
  const priceChanged = next.watchPrice !== draft.watchPrice;
  if (editing || priceChanged || !review.promptId) {
    return { kind: "review", draft: next, reply: (priceChanged ? "Үнэ өөрчлөгдсөн тул дахин шалгаарай.\n" : "") + reviewText(next) };
  }
  if (token && token[1] === review.code && review.promptId) {
    return { kind: "submit", id: draft.id, reply: "Захиалгын мэдээллийг шалгаж байна." };
  }
  return {
    kind: "review", draft: { ...next, id: draft.id, review },
    reply: "Одоогоор бүртгээгүй байна. Зөв бол «Батлах " + review.code + "» гэж бүтнээр нь бичээрэй. Болих бол «Болих».",
  };
}

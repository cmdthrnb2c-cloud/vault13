import { normalizeText } from "./catalog";
import type { Draft } from "./types";
import type { SellerOrder, SellerResult } from "./seller-turn";
import type { sellerContext } from "./seller-context";

type Selection = ReturnType<typeof sellerContext>;

function phoneIn(text: string) {
  const matches = [...text.matchAll(/(?<!\d)(?:\+?976[ -]?)?([5-9]\d{3}[ -]?\d{4})(?!\d)/g)];
  return matches.length === 1 ? matches[0][1].replace(/\D/g, "") : null;
}

export function explicitOrderAddress(text: string) {
  return text.match(/(?:^|\s)(?:хаяг|hayag|hayg|address)(?:\s*[:-]\s*|\s+)(.+)/i)?.[1];
}

// Only the current inbound text can supply a new contact. Never accept
// generated contact data, a guessed price or contact fields from another DM.
export function collectOrderDetails(
  text: string, selection: Selection, draft: Draft | undefined, proposed: SellerOrder | null,
  orderStarted: boolean,
): SellerResult | null {
  const { product, variant, ambiguousColor } = selection;
  const active = draft?.awaiting === "details" && (draft.productId == null || draft.productId === product?.id)
    && (draft.color == null || draft.color === variant?.color);
  const phone = phoneIn(text);
  const quoted = proposed?.address?.trim() ?? "";
  const explicit = explicitOrderAddress(text);
  const candidate = explicit ?? (quoted && text.includes(quoted) ? quoted : "");
  const address = candidate.replace(/(?:\+?976[ -]?)?[5-9]\d{3}[ -]?\d{4}/g, "").replace(/[,\s]*(?:утас|utas|phone)?[:\s,]*$/i, "").trim();
  const newAddress = address.length >= 4 && /\p{L}/u.test(address) && !/[?？]|https?:|(?:үлдээ|яаж|хаана|өөрчлөх|болих|хэрэггүй)/i.test(address) ? address : null;
  const completingSelection = active && selection.specified && product &&
    (draft.productId == null || (variant && draft.color == null));
  if (!(active || orderStarted || (phone && newAddress && explicit)) || (!phone && !newAddress && !completingSelection)) return null;
  const order: SellerOrder = {
    phone: phone ?? (active ? draft?.phone : null) ?? null,
    address: newAddress ?? (active ? draft?.address : null) ?? null,
    name: null,
    color: variant?.color,
    price: product ? variant?.price ?? product.price : null,
    model: product ? [product.name, variant?.color].filter(Boolean).join(" · ") : null,
  };
  const partial = (reply: string): SellerResult => ({ reply, order, handoff: null, intent: "order_details" });
  if (!product) return partial("Авах загварынхаа зураг эсвэл нэрийг явуулаарай.");
  if (ambiguousColor) return partial("Аль өнгийг нь авахаар сонгосон бэ?");
  if (!order.phone) return partial("Холбогдох утасны дугаараа үлдээгээрэй.");
  if (!order.address) return partial("Хүргүүлэх хаягаа үлдээгээрэй.");
  const summary = [order.model, order.price ? order.price + "₮" : null, order.phone, order.address].filter(Boolean).join(". ");
  return {
    reply: "Баярлалаа 😊 " + order.model + " загварын захиалгын мэдээллийг авлаа. Хүргэлтийн цагийг ажилтан тантай тохирно.",
    order, intent: "handoff", handoff: { reason: "manual_order", summary: summary.slice(0, 300) },
  };
}

export function changedOrder(text: string) {
  return /^(?:болих|bolih|bolio)$|(?:захиалгаа цуц|болилоо|авахаа бол|авахгүй|цуцал|boliloo|avahgui|awahgui|cancel)/.test(normalizeText(text));
}

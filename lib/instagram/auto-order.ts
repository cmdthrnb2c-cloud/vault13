import { createHash } from "node:crypto";
import { categories } from "@/lib/product-categories";
import type { BotProduct } from "./catalog";
import { linePrice } from "./catalog";
import { formatMnt } from "./money";
import { requestedQuantity } from "./order-review";
import { activeGift } from "./seller-offer";
import { changedOrder } from "./seller-order";
import type { SellerOrder } from "./seller-turn";
import type { ConversationContext, ConversationTurn, Draft } from "./types";

// Production create_vault13_instagram_order writes this open status.
// Admin treats only Хүргэгдсэн and Цуцлагдсан as closed.
export const INSTAGRAM_NEW_ORDER_STATUS = "Төлбөр хүлээгдэж байна";

export const ORDER_SAVE_FAILED_REPLY =
  "Захиалгыг бүртгэж чадсангүй. Ажилтан мэдээллийг шалгаж, тантай холбогдоно.";
export const ORDER_CHANGE_STAFF_REPLY =
  "Өмнөх захиалгыг өөрчлөх эсвэл цуцлах хүсэлтийг ажилтан шалгана. Түр хүлээнэ үү.";
export const ORDER_ALREADY_SAVED_REPLY =
  "Захиалга аль хэдийн бүртгэгдсэн. Хүргэлтийн цагийг ажилтан тантай тохирно.";

export function validMongolianPhone(phone: string | null | undefined) {
  return Boolean(phone && /^[5-9]\d{7}$/.test(phone));
}

export function validDeliveryAddress(address: string | null | undefined) {
  const value = address?.trim() ?? "";
  return value.length >= 4 && value.length <= 240 && /\p{L}/u.test(value)
    && !/[\r\n?？]|https?:/i.test(value);
}

export function instagramOrderKey(
  conversationId: number,
  productId: number,
  phone: string,
  address: string,
) {
  const normalized = address.trim().replace(/\s+/g, " ").toLowerCase();
  const digest = createHash("sha256").update(normalized).digest("hex").slice(0, 16);
  return `ig-auto:${conversationId}:${productId}:${phone}:${digest}`;
}

export function orderReceivedReply(orderId: number, model: string, total: number) {
  return "Баярлалаа 😊 " + model + " захиалга #" + orderId + " бүртгэгдлээ. Барааны дүн "
    + formatMnt(total) + ". Хүргэлтийн цагийг ажилтан тантай тохирно.";
}

export type ReadyInstagramOrder = {
  product: BotProduct;
  productId: number;
  color?: string;
  size?: string;
  quantity: number;
  phone: string;
  address: string;
  price: number;
  model: string;
  customerName: string;
};

function inStockWatch(product: BotProduct, color: string | undefined, quantity: number) {
  if (!categories(product.category).includes("WATCHES")
    || product.availability !== "IN_STOCK"
    || product.listingStatus !== "available") return null;
  const matches = product.variants.filter((variant) => variant.color === color);
  if (product.variants.length && matches.length !== 1) return null;
  if (!product.variants.length && color) return null;
  const variant = matches[0];
  if (variant && (variant.availability !== "IN_STOCK" || variant.sizes.length !== 1)) return null;
  const size = variant?.sizes[0];
  if ((size?.stock ?? product.stock) < quantity) return null;
  const price = linePrice(product, variant?.color) ?? variant?.price ?? product.price;
  if (!Number.isSafeInteger(price) || price < 1 || !Number.isSafeInteger(price * quantity)) return null;
  return { variant, size: size?.size, price };
}

export function readyInstagramOrder(input: {
  draft: Draft;
  order: SellerOrder | null;
  catalog: BotProduct[];
  context: ConversationContext;
  text: string;
  turns: ConversationTurn[];
  customerName?: string | null;
  now?: number;
}): ReadyInstagramOrder | null {
  const phone = input.order?.phone ?? input.draft.phone ?? null;
  const address = input.order?.address ?? input.draft.address ?? null;
  const productId = input.draft.productId ?? input.context.currentProductId;
  if (!validMongolianPhone(phone) || !validDeliveryAddress(address) || !productId) return null;
  if (input.context.currentProductId && input.context.currentProductId !== productId) return null;

  const product = input.catalog.find((item) => item.id === productId);
  if (!product) return null;
  const quantity = input.draft.quantity ?? requestedQuantity(input.text, input.turns, input.now);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) return null;

  const now = input.now ?? Date.now();
  const { lastGift, lastGiftProductId } = input.context.confirmed;
  if (activeGift(input.catalog, product.id, now) || (lastGift && (!lastGiftProductId || lastGiftProductId === product.id))) {
    return null;
  }

  const color = input.order?.color ?? input.draft.color ?? input.context.selectedColor;
  const stocked = inStockWatch(product, color, quantity);
  if (!stocked) return null;
  const model = [product.name, stocked.variant?.color].filter(Boolean).join(" · ");
  return {
    product,
    productId: product.id,
    ...(stocked.variant ? { color: stocked.variant.color, size: stocked.size } : {}),
    quantity,
    phone: phone!,
    address: address!.trim(),
    price: stocked.price,
    model,
    customerName: (input.customerName || input.draft.customerName || "Instagram").slice(0, 120),
  };
}

export function recordedOrderFollowup(input: {
  recentOrderId: number | null;
  recordedProductId?: number;
  text: string;
  nextProductId?: number;
}) {
  if (!input.recentOrderId) return null;
  if (changedOrder(input.text)) return "staff" as const;
  if (
    input.recordedProductId
    && input.nextProductId
    && input.recordedProductId !== input.nextProductId
  ) {
    return "staff" as const;
  }
  return "already" as const;
}

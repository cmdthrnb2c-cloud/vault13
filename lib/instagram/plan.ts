import { categories } from "../product-categories";
import { PREORDER_ARRIVAL_DAYS } from "@/lib/commerce";
import { formatMnt } from "@/lib/instagram/money";
import {
  availableColors,
  colorKey,
  findProducts,
  isPurchasable,
  linePrice,
  productHasColor,
  matchSize,
  matchVariant,
  normalizeText,
  productImages,
  textTokens,
  variantPurchasable,
  type BotProduct,
  type BotVariant,
} from "@/lib/instagram/catalog";
import {
  outOfStockReply,
  preorderStaffReply,
  STAFF_HANDOFF,
  unknownProductReply,
  unknownProductPurchaseReply,
  type Handoff,
} from "@/lib/instagram/handoff";
import { ASK_WHICH_PRODUCT, isGenericAdPrompt } from "@/lib/instagram/handoff-policy";
import {
  coversWatchMarkers,
  IN_STOCK_WATCHES,
  matchFallbackPrice,
  matchOutOfStockWatch,
  matchStoreFact,
  type InStockWatch,
} from "@/lib/instagram/store-facts";
import {
  WATCH_VISION_CANDIDATE_MIN,
  WATCH_VISION_MIN_CONFIDENCE,
  type WatchVisionMatch,
} from "@/lib/instagram/vision";
import {
  chatPaymentLine,
  deliveryChoice,
  expressPaymentLine,
  ORDER_SITE_LINE,
  SOFT_ORDER_CTA,
  DELIVERY_ANSWER,
  LOCATION_ANSWER,
  WARRANTY_ANSWER,
  hasForbiddenClaim,
  matchTopic,
  movementReply,
  OWNER_WILL_ANSWER,
  paymentReply,
  qualityReply,
  waterReply,
} from "@/lib/instagram/faq";
import { extractPhone, parseCustomerMessage, type IntentName, type Slots } from "@/lib/instagram/intent";
import { customerWroteLatin, normalizeCustomerText } from "@/lib/instagram/latin";
import type { Draft, WatchChoice } from "@/lib/instagram/types";

export type IgOrderItem = {
  id: number;
  quantity: number;
  variantColor?: string;
  variantSize?: string;
};

export type IgOrderRequest = {
  idempotencyKey: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  notes: string;
  items: IgOrderItem[];
};

export type TurnPlan = {
  reply: string;
  images: string[];
  draft: Draft;
  clearDraft: boolean;
  order: IgOrderRequest | null;
  intent: IntentName;
  needsFollowup: boolean;
  handoff: Handoff | null;
  skipSend: boolean;
};

type Selection =
  | { kind: "none" }
  | { kind: "many"; products: BotProduct[] }
  | { kind: "one"; product: BotProduct };

const QUESTION_INTENTS = new Set<IntentName>([
  "greet", "price", "availability", "colors", "sizes", "pictures",
  "warranty", "quality", "delivery", "water_resistance",
  "compare", "complaint", "change_order", "followup", "general",
]);

export function instagramIdempotencyKey(draftId: string) {
  return `ig-draft:${draftId}`;
}

export function orderSavedReply(
  order: { id: number; total: number },
  duplicate: boolean,
  delivery: "regular" | "express" = "regular",
) {
  const total = formatMnt(order.total);
  if (duplicate) {
    return `Энэ захиалга аль хэдийн бүртгэгдсэн. Дугаар #${order.id}, нийт ${total}. Дахиж үлдэгдэл хасаагүй.`;
  }
  const payment = delivery === "express" ? expressPaymentLine() : chatPaymentLine();
  return `Захиалга бүртгэгдлээ. Дугаар #${order.id}, нийт ${total}. Үлдэгдлийг нэг удаа хаслаа. ${payment}`;
}

export function groundedReply(source: string, polished: string | null) {
  const next = polished?.trim() ?? "";
  if (!next || next.length > REPLY_MAX || hasForbiddenClaim(next) || !replyKeepsFacts(source, next)) return source;
  return next;
}

function mentionsWarranty(text: string) {
  return /баталгаа|буцаалт|буцааж|сольж|лац|бүрхүүл|warranty|guarantee/i.test(text);
}

export function replyKeepsFacts(source: string, polished: string) {
  const next = polished.trim();
  if (!next || next.length > 1500) return false;
  const sourceHasCyrillic = /[А-Яа-яЁёӨөҮү]/.test(source);
  if (sourceHasCyrillic && !/[А-Яа-яЁёӨөҮү]/.test(next)) return false;

  const sourceNumbers = new Set(source.match(/\d+/g) ?? []);
  const polishedNumbers: string[] = next.match(/\d+/g) ?? [];
  if (polishedNumbers.some((value) => !sourceNumbers.has(value))) return false;
  if ([...sourceNumbers].some((value) => !polishedNumbers.includes(value))) return false;
  if (mentionsWarranty(next) && !mentionsWarranty(source)) return false;
  if (mentionsWarranty(next) && polishedNumbers.some((value) => value !== "1" && value !== "7")) return false;

  const urls = next.match(/https?:\/\/\S+/gi) ?? [];
  const sourceUrls = source.match(/https?:\/\/\S+/gi) ?? [];
  return sourceUrls.every((url) => next.includes(url)) &&
    urls.every((url) => source.includes(url));
}

function shell(intent: IntentName, draft: Draft): TurnPlan {
  return {
    reply: "",
    images: [],
    draft,
    clearDraft: false,
    order: null,
    intent,
    needsFollowup: false,
    handoff: null,
    skipSend: false,
  };
}

const LIST_CAP = 5;
const DETAIL_MAX = 150;
const REPLY_MAX = 400;
const MODEL_INVITE = "Нэрийг нь хэлбэл дэлгэрүүлнэ.";

export const PHOTO_CLARIFY_REPLY = "Аль загвар болохыг сайн таньсангүй. Нэрийг нь бичээрэй.";

function offeredPrice(product: BotProduct, color?: string | null) {
  return linePrice(product, color) ?? matchFallbackPrice(product.name)?.price ?? null;
}

function productLine(product: BotProduct) {
  const price = offeredPrice(product);
  const priceText = price ? formatMnt(price) : "үнэ системд алга";
  const state = isPurchasable(product) ? "бэлэн" : "дууссан";
  return `- ${product.name} — ${priceText} (${state})`;
}

function shortProductList(products: BotProduct[], heading: string, invite = MODEL_INVITE) {
  const ordered = [...products].sort((left, right) => (
    Number(isPurchasable(right)) - Number(isPurchasable(left)) || left.id - right.id
  ));
  const shown = ordered.slice(0, LIST_CAP);
  const rest = ordered.length - shown.length;
  const lines = [heading, ...shown.map(productLine)];
  if (rest > 0) lines.push(`Бас ${rest} загвар байна.`);
  if (invite) lines.push(invite);
  return lines.join("\n");
}

function briefDetails(description: string, max = DETAIL_MAX) {
  const parts = description
    .split(/\n+|•+/)
    .flatMap((chunk) => chunk.split(/(?<=[.!?。])\s+/))
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const chosen: string[] = [];
  for (const part of parts) {
    const next = [...chosen, part].join(" ");
    if (chosen.length >= 2 || next.length > max) break;
    chosen.push(part);
  }
  if (chosen.length > 0) return chosen.join(" ");

  const words = (parts[0] ?? "").split(" ").filter(Boolean);
  let out = "";
  for (const word of words) {
    if (word.length > max) break;
    const next = out ? `${out} ${word}` : word;
    if (next.length > max) break;
    out = next;
  }
  return out;
}

function formatColorChoices(product: BotProduct) {
  return availableColors(product).map((entry) => {
    if (entry.preorder) return `- ${entry.color}: урьдчилсан захиалга`;
    if (entry.stock > 0) return `- ${entry.color}: ${entry.stock} ш`;
    return `- ${entry.color}: дууссан`;
  }).join("\n");
}

function formatSizeChoices(variant: BotVariant) {
  if (variant.availability === "PREORDER") {
    const labels = variant.sizes.map((size) => size.size).join(", ");
    return `${labels || "размер"} — урьдчилсан захиалга, ${PREORDER_ARRIVAL_DAYS}т ирнэ.`;
  }
  return variant.sizes.map((size) => (
    size.stock > 0 ? `- ${size.size}: ${size.stock} ш` : `- ${size.size}: дууссан`
  )).join("\n");
}

function ensureDraftId(draft: Draft): Draft {
  if (draft.id) return draft;
  return { ...draft, id: crypto.randomUUID() };
}

function selectProduct(catalog: BotProduct[], slots: Slots, draft: Draft): Selection {
  if ((slots.intent === "confirm" || slots.intent === "decline" || draft.awaiting === "delivery") && draft.productId) {
    const current = catalog.find((product) => product.id === draft.productId);
    if (current) return { kind: "one", product: current };
  }

  const fillingContact = draft.awaiting === "name" ||
    draft.awaiting === "phone" ||
    draft.awaiting === "address" ||
    draft.awaiting === "delivery" ||
    draft.awaiting === "quantity" ||
    draft.awaiting === "confirm";

  if (fillingContact && draft.productId && slots.intent === "buy") {
    const current = catalog.find((product) => product.id === draft.productId);
    if (current) return { kind: "one", product: current };
  }

  if (slots.productQuery || slots.category || slots.color) {
    const found = findProducts(catalog, {
      ...slots,
      productQuery: isNamedProductQuery(slots.productQuery, catalog, slots.intent) ? slots.productQuery : null,
    });
    if (found.length === 1) return { kind: "one", product: found[0] };
    if (found.length > 1) return { kind: "many", products: found };
    if (isNamedProductQuery(slots.productQuery, catalog, slots.intent)) return { kind: "none" };
    if ((slots.category || slots.color) && !draft.productId) return { kind: "none" };
  }

  if (draft.productId) {
    const current = catalog.find((product) => product.id === draft.productId);
    if (current) return { kind: "one", product: current };
  }

  const informative = slots.intent === "buy" || QUESTION_INTENTS.has(slots.intent);
  if (informative && catalog.length === 1) return { kind: "one", product: catalog[0] };
  return { kind: "none" };
}

function soldOutReply(product: BotProduct, draft: Draft, intent: IntentName): TurnPlan {
  const catalogPrice = linePrice(product);
  const fallback = catalogPrice ? null : matchFallbackPrice(product.name);
  const asked = outOfStockReply(product.name, catalogPrice ?? fallback?.price ?? null, product.name);
  const compare = fallback?.compareAtPrice
    ? `\nХямдралын өмнөх үнэ ${formatMnt(fallback.compareAtPrice)}.`
    : "";
  return {
    ...shell(intent, { ...draft, productId: product.id }),
    needsFollowup: true,
    reply: `${asked.reply}${compare}`,
    handoff: asked.handoff,
  };
}

function unknownReply(slots: Slots) {
  if (slots.color && !slots.productQuery) {
  return `Уучлаарай, «${slots.color}» өнгөтэй бараа каталогоос олдсонгүй. Өөр өнгө эсвэл барааны нэр хэлээрэй.`;
  }
  if (slots.category) {
  return "Уучлаарай, энэ ангиллын бараа одоогоор каталогт алга. Би байхгүй барааны үнэ, үлдэгдэл таамаглахгүй.";
  }
  if (slots.intent === "unknown") {
    return "За, юугаар туслах вэ? Загвар, үнэ, хүргэлт гээд бичээрэй.";
  }
  return "Уучлаарай, тийм бараа одоогийн каталогоос олдсонгүй. Нэрээ өөрөөр бичээд үзээрэй, эсвэл цаг, хувцас, гутал, хүрэм, аксессуар гэж хэлээрэй. Би таамаглахгүй.";
}

function describeProduct(product: BotProduct, slots: Slots) {
  const catalogPrice = linePrice(product, slots.color);
  const fallback = catalogPrice ? null : matchFallbackPrice(product.name);
  const price = catalogPrice ?? fallback?.price ?? null;
  if (!price) {
    return {
      followup: true,
      text: `«${product.name}»-ийн үнэ системд ороогүй байна. Би үнэ зохиохгүй.`,
    };
  }

  const lines = [`«${product.name}»-ийн үнэ ${formatMnt(price)}.`];
  if (fallback?.compareAtPrice) lines.push(`Хямдралын өмнөх үнэ ${formatMnt(fallback.compareAtPrice)}.`);
  if (product.variants.length > 0) {
    const matched = slots.color ? matchVariant(product, slots.color) : null;
    if (slots.color && !matched) {
      const colors = availableColors(product).map((entry) => entry.color).join(", ");
      lines.push(`«${slots.color}» өнгө алга. Байгаа өнгө: ${colors || "алга"}.`);
    } else if (matched && slots.size) {
      const size = matchSize(matched, slots.size);
      if (!size) {
        lines.push(`«${slots.size}» размер алга.\n${formatSizeChoices(matched)}`);
      } else if (matched.availability === "PREORDER") {
        lines.push(`«${matched.color} / ${size.size}» урьдчилсан захиалга, ${PREORDER_ARRIVAL_DAYS}т ирнэ.`);
      } else if (size.stock > 0) {
        lines.push(`«${matched.color} / ${size.size}» одоо ${size.stock} ширхэг бэлэн.`);
      } else {
        lines.push(`«${matched.color} / ${size.size}» дууссан.\n${formatSizeChoices(matched)}`);
      }
    } else if (matched) {
      lines.push(`«${matched.color}» өнгө:\n${formatSizeChoices(matched)}`);
    } else {
      lines.push(`Өнгө:\n${formatColorChoices(product)}`);
    }
  } else if (product.availability === "PREORDER") {
    lines.push(`Урьдчилсан захиалга, ${PREORDER_ARRIVAL_DAYS}т ирнэ.`);
  } else {
    lines.push(product.stock > 0
      ? `Одоо ${product.stock} ширхэг бэлэн байна.`
      : "Одоо үлдэгдэл алга.");
  }

  const detail = briefDetails(product.description);
  if (detail) lines.push(detail);
  return { followup: false, text: lines.join("\n") };
}

function answerQuestion(
  catalog: BotProduct[],
  slots: Slots,
  draft: Draft,
  selection: Selection
): TurnPlan {
  if (selection.kind === "many") {
    const fact = matchStoreFact(slots.productQuery);
    const heading = fact ? `${fact.name}:` : "Хэд хэдэн бараа таарлаа.";
    return {
      ...shell(slots.intent, draft),
      reply: shortProductList(selection.products, heading),
    };
  }

  if (selection.kind === "none") {
    if (isNamedProductQuery(slots.productQuery, catalog, slots.intent)) {
      const fact = matchStoreFact(slots.productQuery);
      const asked = unknownProductReply(fact?.name ?? slots.productQuery ?? "");
      return {
        ...shell(slots.intent, draft),
        needsFollowup: false,
        reply: asked.reply,
      };
    }
    if (slots.category || slots.color) {
      return {
        ...shell(slots.intent, draft),
        needsFollowup: true,
        reply: unknownReply(slots),
      };
    }
    if (slots.intent === "pictures" || slots.intent === "sizes" || slots.intent === "price" || slots.intent === "availability" || slots.intent === "colors") {
      const preview = catalog.filter((product) => offeredPrice(product));
      return {
        ...shell(slots.intent, draft),
        needsFollowup: preview.length === 0,
        reply: preview.length
          ? shortProductList(preview, "Аль барааг хэлэх вэ?", "Нэрийг нь бичээрэй.")
          : "Аль барааг хэлэх вэ? Нэрийг нь бичээрэй.",
      };
    }
    return {
      ...shell(slots.intent, draft),
      needsFollowup: true,
      reply: unknownReply(slots),
    };
  }

  const product = selection.product;
  const nextDraft = draft.awaiting ? draft : { ...draft, productId: product.id };
  if (!isPurchasable(product)) {
    return soldOutReply(product, nextDraft, slots.intent);
  }

  if (slots.intent === "pictures") {
    const images = productImages(product, slots.color ?? draft.color);
    if (images.length === 0) {
      return {
        ...shell(slots.intent, nextDraft),
        needsFollowup: true,
        reply: `«${product.name}»-ийн нийтийн зураг одоогоор системд алга. Би зураг зохиохгүй.`,
      };
    }
    return {
      ...shell(slots.intent, nextDraft),
      images,
      reply: `«${product.name}»-ийн зурагийг явуулж байна.`,
    };
  }

  if (slots.intent === "sizes" && product.variants.length === 0) {
    const price = offeredPrice(product);
    return {
      ...shell(slots.intent, nextDraft),
      reply: price
        ? `«${product.name}» размергүй. Үнэ ${formatMnt(price)}. Одоо ${product.stock} ширхэг бэлэн.`
        : `«${product.name}» размергүй. Үнэ системд алга.`,
    };
  }

  if (slots.intent === "sizes" && product.variants.length > 0) {
    const variant = slots.color ? matchVariant(product, slots.color) : null;
    if (slots.color && !variant) {
      return {
        ...shell(slots.intent, nextDraft),
        reply: `«${slots.color}» өнгө алга. Байгаа өнгө:\n${formatColorChoices(product)}`,
      };
    }
    const body = variant
      ? `«${product.name}», ${variant.color} өнгөний размер:\n${formatSizeChoices(variant)}`
      : `«${product.name}»-ийн размер:\n${product.variants.map((entry) => `${entry.color}\n${formatSizeChoices(entry)}`).join("\n")}`;
    return { ...shell(slots.intent, nextDraft), reply: body };
  }

  if (slots.intent === "colors" && product.variants.length > 0) {
    return {
      ...shell(slots.intent, nextDraft),
      reply: `«${product.name}»-ийн өнгө:\n${formatColorChoices(product)}`,
    };
  }

  const described = describeProduct(product, slots);
  return {
    ...shell(slots.intent, rememberWatch(nextDraft, product, slots, "")),
    needsFollowup: described.followup,
    reply: described.text,
    images: slots.productQuery ? productImages(product, slots.color) : [],
  };
}

function orderSummary(product: BotProduct, draft: Draft, price: number) {
  const lines = [
    "За, захиалгыг ингэж бүртгэе:",
    `Бараа: ${product.name}`,
  ];
  if (draft.color) lines.push(`Өнгө: ${draft.color}`);
  if (draft.size) lines.push(`Размер: ${draft.size}`);
  lines.push(`Тоо: ${draft.quantity}`);
  lines.push(`Нэгж үнэ: ${formatMnt(price)}`);
  lines.push(`Нийт: ${formatMnt(price * (draft.quantity ?? 0))}`);
  lines.push(`Нэр: ${draft.customerName}`);
  lines.push(`Утас: ${draft.phone}`);
  lines.push(`Хаяг: ${draft.address}`);
  lines.push(draft.delivery === "express"
    ? "Хүргэлт: шуурхай, хүргэсний дараа төлнө."
    : "Хүргэлт: энгийн, хотын А бүсэд үнэгүй, А бүсээс гадуур 8,000₮.");
  lines.push("");
  lines.push("Зөв бол «тийм» гэж бичээрэй. Болих бол «үгүй».");
  return lines.join("\n");
}

function reprompt(draft: Draft, intent: IntentName): TurnPlan {
  const prompts: Record<string, string> = {
    product: "Аль барааг авах вэ? Нэрийг нь бичээрэй.",
    color: "Ямар өнгө авах вэ?",
    size: "Ямар размер авах вэ?",
    quantity: "Хэдэн ширхэг авах вэ?",
    name: "Таны нэрийг бичээрэй.",
    phone: "Утасны дугаараа 8 оронгоор бичээрэй.",
    address: "Хүргэлтийн хаягаа бичээрэй.",
    delivery: "Хүргэлт: 1 энгийн, 2 шуурхай. Аль нь вэ?",
    confirm: "Захиалга зөв бол «тийм», болих бол «үгүй» гэж бичээрэй.",
  };
  return {
    ...shell(intent, draft),
    reply: prompts[draft.awaiting ?? "product"] ?? "Уучлаарай, сайн ойлгосонгүй. Үнэ, өнгө, размер, зураг, эсвэл захиалга гээд асуугаарай.",
  };
}

function advanceCheckout(
  catalog: BotProduct[],
  slots: Slots,
  draft: Draft,
  selection: Selection,
  text: string,
): TurnPlan {
  if (selection.kind === "many") {
    return {
      ...shell(slots.intent, { ...draft, awaiting: "product" }),
      reply: shortProductList(selection.products, "Аль барааг авах вэ?", "Нэрийг нь бичээрэй."),
    };
  }
  if (selection.kind === "none") {
    const preview = catalog.filter((product) => isPurchasable(product) && offeredPrice(product));
    return {
      ...shell(slots.intent, { ...draft, awaiting: "product" }),
      needsFollowup: preview.length === 0,
      reply: preview.length
        ? shortProductList(preview, "Аль барааг авах вэ?", "Нэрийг нь бичээрэй.")
        : "Аль барааг авах вэ? Нэрийг нь бичээрэй.",
    };
  }

  const product = selection.product;
  if (!isPurchasable(product)) return soldOutReply(product, draft, slots.intent);

  const price = linePrice(product, slots.color ?? draft.color);
  if (!price) {
    if (matchFallbackPrice(product.name)) {
      const described = describeProduct(product, slots);
      return {
        ...shell(slots.intent, { ...draft, productId: product.id }),
        needsFollowup: described.followup,
        reply: described.text,
      };
    }
    return {
      ...shell(slots.intent, { ...draft, productId: product.id }),
      needsFollowup: true,
      reply: `«${product.name}»-ийн үнэ системд ороогүй тул захиалга нээхгүй.`,
    };
  }

  let next = ensureDraftId({ ...draft, productId: product.id });

  if (product.variants.length > 0) {
    const askedColor = slots.color ?? next.color ?? null;
    if (!askedColor) {
      return {
        ...shell(slots.intent, { ...next, awaiting: "color" }),
        reply: `«${product.name}»-ийн ямар өнгийг авах вэ?\n${formatColorChoices(product)}`,
      };
    }
    const variant = matchVariant(product, askedColor);
    if (!variant) {
      return {
        ...shell(slots.intent, { ...next, color: undefined, awaiting: "color" }),
        reply: `«${product.name}» дээр тэр өнгө алга. Байгаа нь:\n${formatColorChoices(product)}`,
      };
    }
    if (!variantPurchasable(variant)) {
      return {
        ...shell(slots.intent, { ...next, color: undefined, awaiting: "color" }),
        reply: `«${variant.color}» өнгө дууссан. Өөр өнгө:\n${formatColorChoices(product)}`,
      };
    }
    next = { ...next, color: variant.color };

    const askedSize = slots.size ?? next.size ?? null;
    if (!askedSize) {
      return {
        ...shell(slots.intent, { ...next, awaiting: "size" }),
        reply: `«${variant.color}» өнгөний ямар размер авах вэ?\n${formatSizeChoices(variant)}`,
      };
    }
    const size = matchSize(variant, askedSize);
    if (!size) {
      return {
        ...shell(slots.intent, { ...next, size: undefined, awaiting: "size" }),
        reply: `Тэр размер алга. Байгаа нь:\n${formatSizeChoices(variant)}`,
      };
    }
    if (variant.availability !== "PREORDER" && size.stock <= 0) {
      return {
        ...shell(slots.intent, { ...next, size: undefined, awaiting: "size" }),
        reply: `«${size.size}» размер дууссан. Үлдсэн нь:\n${formatSizeChoices(variant)}`,
      };
    }
    const quantity = slots.quantity ?? next.quantity ?? null;
    if (!quantity) {
      return {
        ...shell(slots.intent, { ...next, size: size.size, awaiting: "quantity" }),
        reply: "Хэдэн ширхэг авах вэ?",
      };
    }
    if (variant.availability !== "PREORDER" && quantity > size.stock) {
      return {
        ...shell(slots.intent, { ...next, size: size.size, quantity: undefined, awaiting: "quantity" }),
        reply: `Уучлаарай, «${variant.color} / ${size.size}»-ээс ${size.stock} ширхэг л үлдсэн.`,
      };
    }
    next = { ...next, size: size.size, quantity };
  } else {
    const quantity = slots.quantity ?? next.quantity ?? null;
    if (!quantity) {
      return {
        ...shell(slots.intent, { ...next, awaiting: "quantity" }),
        reply: "Хэдэн ширхэг авах вэ?",
      };
    }
    if (product.availability !== "PREORDER" && quantity > product.stock) {
      return {
        ...shell(slots.intent, { ...next, quantity: undefined, awaiting: "quantity" }),
        reply: `Уучлаарай, «${product.name}»-ээс ${product.stock} ширхэг л үлдсэн.`,
      };
    }
    next = { ...next, quantity, color: undefined, size: undefined };
  }

  const name = slots.customerName ?? next.customerName ?? null;
  if (!name) {
    return {
      ...shell(slots.intent, { ...next, awaiting: "name" }),
      reply: "Таны нэрийг бичээрэй.",
    };
  }
  next = { ...next, customerName: name };

  const phone = slots.phone ?? next.phone ?? null;
  if (!phone) {
    return {
      ...shell(slots.intent, { ...next, awaiting: "phone" }),
      reply: "Утасны дугаараа бичээрэй.",
    };
  }
  next = { ...next, phone };

  const address = slots.address ?? next.address ?? null;
  if (!address) {
    return {
      ...shell(slots.intent, { ...next, awaiting: "address" }),
      reply: "Хүргэлтийн хаягаа бичээрэй. Дүүрэг, хороо, байраа тодорхой бичвэл хүргэлт хурдан болно.",
    };
  }
  next = { ...next, address };

  const chosen = (draft.awaiting === "delivery" ? deliveryChoice(text) : null) ?? next.delivery ?? null;
  if (!chosen) {
    return {
      ...shell(slots.intent, { ...next, awaiting: "delivery" }),
      reply: "Хүргэлт: 1 энгийн, 2 шуурхай. Аль нь вэ?",
    };
  }
  next = { ...next, delivery: chosen, awaiting: "confirm" };

  if (slots.intent !== "confirm") {
    return {
      ...shell(slots.intent, next),
      reply: orderSummary(product, next, price),
    };
  }

  const item: IgOrderItem = {
    id: product.id,
    quantity: next.quantity ?? 1,
  };
  if (next.color) item.variantColor = next.color;
  if (next.size) item.variantSize = next.size;

  return {
    ...shell("confirm", next),
    order: {
      idempotencyKey: instagramIdempotencyKey(next.id!),
      customerName: next.customerName!,
      customerPhone: next.phone!,
      customerAddress: next.address!,
      notes: next.delivery === "express"
        ? "Instagram chatbot. Шуурхай хүргэлт, хүргэсний дараа төлнө."
        : "Instagram chatbot. Энгийн хүргэлт, хотын А бүсэд үнэгүй, А бүсээс гадуур 8,000₮.",
      items: [item],
    },
    reply: "Захиалгыг бүртгэж байна.",
  };
}

const HUMAN_REPLY = STAFF_HANDOFF;

function rowInStock(product: BotProduct) {
  if (product.listingStatus === "sold_out" || product.availability === "PREORDER") return false;
  if (product.variants.length > 0) {
    return product.variants.some((variant) =>
      variant.availability !== "PREORDER" && variant.sizes.some((size) => size.stock > 0)
    );
  }
  return product.stock > 0;
}

function productBlob(product: BotProduct) {
  return [product.name, product.description, ...product.variants.map((variant) => variant.color)].join(" ");
}

function preorderPlan(name: string | null, summary: string, draft: Draft): TurnPlan {
  return {
    ...shell("handoff", draft),
    needsFollowup: true,
    reply: preorderStaffReply(name),
    handoff: { reason: "unknown_product", summary: summary.slice(0, 300) },
  };
}

function isExplicitPreorder(text: string) {
  const spoken = normalizeText(normalizeCustomerText(text));
  const raw = normalizeText(text);
  return /урьдчилсан/.test(`${spoken} ${raw}`) || /pre[\s-]?order/.test(`${spoken} ${raw}`);
}

function answerListedOrPreorder(
  catalog: BotProduct[],
  slots: Slots,
  draft: Draft,
  text: string,
): TurnPlan | null {
  if (slots.intent === "confirm" || slots.intent === "decline") return null;
  if (draft.awaiting && draft.awaiting !== "product") return null;
  const blob = `${text} ${normalizeCustomerText(text)}`;
  const askedOut = matchOutOfStockWatch(blob);
  const phrase = isExplicitPreorder(text);
  if (!askedOut && !phrase) return null;

  if (askedOut) {
    const stocked = catalog.filter((product) =>
      rowInStock(product) && coversWatchMarkers(productBlob(product), askedOut.markers)
    );
    if (stocked.length === 1) {
      const selection = { kind: "one" as const, product: stocked[0] };
      return slots.intent === "buy"
        ? advanceCheckout(catalog, slots, draft, selection, text)
        : answerQuestion(catalog, slots, draft, selection);
    }
    if (stocked.length > 1) {
      return answerQuestion(catalog, slots, draft, { kind: "many", products: stocked });
    }
    return preorderPlan(askedOut.name, text, draft);
  }

  return preorderPlan(matchFallbackPrice(blob)?.label ?? null, text, draft);
}

function cleanWatchName(value: string | null) {
  const cleaned = (value ?? "")
    .replace(/\d+/g, " ")
    .replace(/₮|төгрөг|эзэн/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.slice(0, 80);
}

function catalogWatchOffer(model: InStockWatch, catalog: BotProduct[]) {
  const family = catalog.filter((product) => coversWatchMarkers(productBlob(product), [model.family]));
  const specific = model.specific.length === 0
    ? family
    : family.filter((product) => coversWatchMarkers(productBlob(product), [model.specific]));
  const pool = specific.length > 0 ? specific : family.length === 1 ? family : [];
  const stocked = pool.filter(rowInStock);
  if (stocked.length > 0) {
    const price = stocked.map((product) => linePrice(product)).find((value) => value && value > 0) ?? null;
    return { price, soldOut: false };
  }
  if (pool.length > 0 && pool.every((product) => !rowInStock(product))) {
    return { price: linePrice(pool[0]) ?? null, soldOut: true };
  }
  return { price: null, soldOut: false };
}

type WatchOffer = WatchChoice & { productId?: number };

export const ORDER_ADDRESS_CYRILLIC =
  "Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй. Хүргэлт захиалсан өдөрт тань очно.";
export const ORDER_THANKS_CYRILLIC = "Баярлалаа, захиалгыг тань бүртгэлээ.";

function replyScriptFor(text: string, draft: Draft): "latin" | "cyrillic" {
  if (/[А-Яа-яЁёӨөҮү]/.test(text)) return "cyrillic";
  if (customerWroteLatin(text)) return "latin";
  return draft.replyScript ?? "cyrillic";
}

function attachOffer(draft: Draft, offers: WatchOffer[], text?: string): Draft {
  const first = offers[0];
  if (!first) return draft;
  const replyScript = text ? replyScriptFor(text, draft) : draft.replyScript;
  return {
    ...draft,
    ...(replyScript ? { replyScript } : {}),
    watchLabel: offers.map((offer) => offer.label).join(", "),
    watchPrice: first.price,
    watchChoices: offers.map(({ label, price }) => ({ label, price })),
    ...(offers.length === 1 && offers[0].productId ? { productId: offers[0].productId } : {}),
  };
}

function storedOffers(draft: Draft): WatchOffer[] {
  if (draft.watchChoices?.length) {
    return draft.watchChoices.map((choice) => ({
      ...choice,
      ...(draft.watchChoices?.length === 1 && draft.productId ? { productId: draft.productId } : {}),
    }));
  }
  if (draft.watchLabel && draft.watchPrice) {
    return [{
      label: draft.watchLabel,
      price: draft.watchPrice,
      ...(draft.productId ? { productId: draft.productId } : {}),
    }];
  }
  return [];
}

function stockedForModel(model: InStockWatch, catalog: BotProduct[]) {
  const family = catalog.filter((product) =>
    rowInStock(product) && coversWatchMarkers(productBlob(product), [model.family])
  );
  const specific = model.specific.length === 0
    ? family
    : family.filter((product) => coversWatchMarkers(productBlob(product), [model.specific]));
  return specific.length > 0 ? specific : family.length === 1 ? family : [];
}

function offerForModel(model: InStockWatch, catalog: BotProduct[]): WatchOffer | null {
  const priced = catalogWatchOffer(model, catalog);
  if (priced.soldOut) return null;
  const pool = stockedForModel(model, catalog);
  const product = pool.length === 1 ? pool[0] : null;
  return {
    label: model.name,
    price: priced.price ?? model.price,
    ...(product ? { productId: product.id } : {}),
  };
}

function familyOffers(text: string, catalog: BotProduct[]): WatchOffer[] {
  const blob = `${text} ${normalizeCustomerText(text)}`;
  const hits = IN_STOCK_WATCHES.filter((model) => coversWatchMarkers(blob, [model.family]));
  if (hits.length === 0) return [];
  const specific = hits.filter((model) =>
    model.specific.length > 0 && coversWatchMarkers(blob, [model.specific])
  );
  const chosen = specific.length > 0 ? specific : hits;
  return chosen.flatMap((model) => {
    const offer = offerForModel(model, catalog);
    return offer ? [offer] : [];
  });
}

function offersToRemember(text: string, catalog: BotProduct[], fallback: { label: string; price: number } | null) {
  const named = familyOffers(text, catalog);
  if (named.length === 1 || named.length === 2) return named;
  if (fallback) return [{ label: fallback.label, price: fallback.price }];
  return [];
}

function isWatchProduct(product: BotProduct) {
  return categories(product.category).includes("WATCHES");
}

function orderLine(offers: WatchOffer[]) {
  const models = offers.map((offer) => `${offer.label} — ${formatMnt(offer.price)}`).join(", ");
  return `${models}. ${ORDER_ADDRESS_CYRILLIC} ${ORDER_SITE_LINE}`;
}

function softWatchInfo(offers: WatchOffer[], text: string, draft: Draft): TurnPlan {
  const models = offers.map((offer) => `${offer.label} — ${formatMnt(offer.price)}`).join(", ");
  return {
    ...shell("availability", attachOffer(draft, offers, text)),
    reply: `${models}. ${SOFT_ORDER_CTA} ${ORDER_SITE_LINE}`,
  };
}

function watchOrderPlan(offers: WatchOffer[], text: string, draft: Draft): TurnPlan {
  const next = attachOffer({ ...draft, quantity: 1, awaiting: "details" }, offers, text);
  return { ...shell("buy", next), reply: orderLine(offers) };
}

function watchOrderOffers(
  text: string,
  draft: Draft,
  catalog: BotProduct[],
  slots: Slots,
): WatchOffer[] | null {
  const named = familyOffers(text, catalog);
  if (named.length === 1 || named.length === 2) return named;
  if (named.length > 2) {
    const fallback = matchFallbackPrice(text);
    if (fallback) return [{ label: fallback.label, price: fallback.price }];
  }
  if (slots.intent !== "buy" && slots.intent !== "confirm") return null;
  const stored = storedOffers(draft);
  if (slots.intent === "confirm" && stored.length > 0) return stored;
  const fallback = matchFallbackPrice(text);
  if (fallback) return [{ label: fallback.label, price: fallback.price }];
  const selection = selectProduct(catalog, slots, draft);
  if (selection.kind === "one" && isWatchProduct(selection.product) && isPurchasable(selection.product)) {
    const price = offeredPrice(selection.product, slots.color ?? draft.color);
    if (price) return [{ label: selection.product.name, price, productId: selection.product.id }];
  }
  if (stored.length > 0 && !slots.productQuery) return stored;
  return null;
}

function rememberWatch(draft: Draft, product: BotProduct, slots: Slots, text: string) {
  if (draft.awaiting && draft.awaiting !== "product") return draft;
  if (!isWatchProduct(product) || !isPurchasable(product)) return draft;
  const price = offeredPrice(product, slots.color);
  if (!price) return draft;
  return attachOffer(draft, [{ label: product.name, price, productId: product.id }], text);
}

const NOT_AN_ADDRESS = /^(тийм|тиймээ|за|za|yes|ok|okay|авья|авъя|захиалъя|захиална|1|нэг)$/;

function readContact(text: string, draft: Draft) {
  const phone = extractPhone(text) ?? draft.phone ?? null;
  const rest = text.replace(/(?:\+?\s*976[\s-]?)?\d{8}/g, " ").replace(/\s+/g, " ").trim();
  const normalized = normalizeText(normalizeCustomerText(rest));
  const addressLike = rest.length >= 4
    && /[A-Za-zА-Яа-яЁёӨөҮү]/.test(rest)
    && !NOT_AN_ADDRESS.test(normalized);
  const address = addressLike ? rest : draft.address ?? null;
  return { phone, address };
}

function askContact(phone: string | null, address: string | null) {
  if (phone && !address) return "Хүргүүлэх хаягаа үлдээгээрэй.";
  if (address && !phone) return "Утасны дугаараа үлдээгээрэй.";
  return "Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.";
}

function orderNote(offers: WatchOffer[], phone: string, address: string) {
  const models = offers.map((offer) => `${offer.label} — ${formatMnt(offer.price)}`).join(", ");
  return `${models}. Тоо 1. Утас ${phone}. Хаяг ${address}.`.slice(0, 300);
}

function collectWatchDetails(text: string, draft: Draft): TurnPlan {
  const contact = readContact(text, draft);
  const next: Draft = {
    ...draft,
    ...(contact.phone ? { phone: contact.phone } : {}),
    ...(contact.address ? { address: contact.address } : {}),
    awaiting: "details",
    quantity: draft.quantity ?? 1,
  };
  if (contact.phone && contact.address) {
    const offers = storedOffers(draft);
    return {
      ...shell("handoff", { ...next, awaiting: undefined }),
      needsFollowup: true,
      reply: ORDER_THANKS_CYRILLIC,
      handoff: {
        reason: "manual_order",
        summary: orderNote(offers, contact.phone, contact.address),
      },
    };
  }
  return { ...shell("buy", next), reply: askContact(contact.phone, contact.address) };
}

export function planWatchPhoto(input: {
  match: WatchVisionMatch | null;
  catalog: BotProduct[];
  draft: Draft;
}): TurnPlan {
  const confidence = input.match?.confidence ?? 0;
  const confident = confidence >= WATCH_VISION_MIN_CONFIDENCE;
  const model = confident && input.match?.modelId
    ? IN_STOCK_WATCHES.find((watch) => watch.id === input.match?.modelId) ?? null
    : null;
  const candidateNames = (input.match?.candidates ?? [])
    .map((id) => IN_STOCK_WATCHES.find((watch) => watch.id === id)?.name ?? null)
    .filter((name): name is string => Boolean(name))
    .filter((name, index, all) => all.indexOf(name) === index);

  if (model) {
    const offer = catalogWatchOffer(model, input.catalog);
    if (offer.soldOut) {
      const asked = outOfStockReply(model.name, offer.price ?? model.price, model.name);
      return {
        ...shell("availability", input.draft),
        needsFollowup: true,
        reply: asked.reply,
        handoff: asked.handoff,
      };
    }
    const price = offer.price ?? model.price;
    const identified = offerForModel(model, input.catalog) ?? { label: model.name, price };
    return {
      ...shell("price", attachOffer(input.draft, [identified])),
      reply: `${identified.label} — ${formatMnt(identified.price)}`,
    };
  }

  if (candidateNames.length >= 2 && confidence >= WATCH_VISION_CANDIDATE_MIN) {
    const offers = (input.match?.candidates ?? []).flatMap((id) => {
      const watch = IN_STOCK_WATCHES.find((item) => item.id === id);
      if (!watch) return [];
      const identified = offerForModel(watch, input.catalog);
      return identified ? [identified] : [];
    });
    if (offers.length >= 2) {
      const line = offers.map((item) => `${item.label} — ${formatMnt(item.price)}`).join(", ");
      return { ...shell("price", attachOffer(input.draft, offers)), reply: line };
    }
  }

  if (confident && input.match?.otherWatch) {
    const name = cleanWatchName(input.match.otherName) || "Энэ цаг";
    return preorderPlan(name, input.match.otherName ?? "зураг", input.draft);
  }

  return { ...shell("unknown", input.draft), reply: PHOTO_CLARIFY_REPLY };
}

function readyWatchMenu(catalog: BotProduct[]) {
  const watches = catalog.filter((product) =>
    categories(product.category).includes("WATCHES") && isPurchasable(product)
  );
  return watches.length
    ? shortProductList(watches, "Бэлэн цагнууд:")
    : "Одоогоор бэлэн цаг каталогоос олдсонгүй.";
}

function isWatchBrowse(slots: Slots) {
  return slots.category === "WATCHES"
    && !slots.productQuery
    && !slots.color
    && !slots.size
    && (slots.intent === "availability" || slots.intent === "price" || slots.intent === "unknown");
}

const NOT_A_PRODUCT_NAME = new Set([
  "хэр", "чанар", "чанартай", "чанарын", "ямар", "вэ", "юу", "нь", "энэ", "тэр",
  "байна", "байгаа", "зураг", "өнгө", "үнэ", "авъя", "авья", "хүргэлт", "баталгаа",
  "гарант", "жинхэнэ", "төлбөр", "яаж", "хэн", "уу", "бэ", "материал", "материалатай",
  "усны", "гэсэн", "шүү", "дээ", "яг",
  "шуурхай", "энгийн", "компани", "хаана", "байдаг", "дэлгүүр", "очиж", "үзэж", "ирж", "авч",
  "буцааж", "буцаалт", "сольж", "лац", "бүрхүүл", "эзэн", "эзэнтэй", "хүн", "хэн",
  "өнгийн", "өнгө", "гэдэг", "чамаас", "маргааш", "нээх", "хэдээс",
]);

function isProductQuestion(intent: IntentName | undefined) {
  return intent === "price" || intent === "availability" || intent === "buy"
    || intent === "pictures" || intent === "colors" || intent === "sizes";
}

function isNamedProductQuery(query: string | null, catalog: BotProduct[], intent?: IntentName) {
  if (!query?.trim()) return false;
  if (matchStoreFact(query) || matchFallbackPrice(query)) return true;
  const tokens = textTokens(query).filter((token) => !NOT_A_PRODUCT_NAME.has(token) && token.length > 1);
  if (tokens.length === 0) return false;
  if (findProducts(catalog, { productQuery: tokens.join(" "), category: null, color: null }).length > 0) return true;
  return isProductQuestion(intent) && tokens.some((token) => token.length >= 3);
}

function asksAboutOwner(text: string) {
  const normalized = normalizeText(normalizeCustomerText(text));
  if (/асуу|гэдэг|биш/.test(normalized)) return false;
  return /ямар эзэн|аль эзэн|хэн эзэн|эзэн хэн/.test(normalized);
}

function asksWhenToVisit(text: string) {
  const normalized = normalizeText(normalizeCustomerText(text));
  return /маргааш|нээх|хэдээс|очиж үз|ирж үз/.test(normalized);
}

function isRecommendation(text: string) {
  const normalized = normalizeText(normalizeCustomerText(text));
  return /загвар|тохирох|тохир|зүгээр|офис|настай|office/.test(normalized);
}

function suggestFew(catalog: BotProduct[]) {
  const inStock = catalog.filter((product) =>
    categories(product.category).includes("WATCHES") && isPurchasable(product) && offeredPrice(product)
  );
  const shown = inStock.slice(0, 3);
  if (shown.length === 0) return "Ямар хэв маяг таалагддаг вэ? Нэрийг нь хэлбэл үнэ, үлдэгдлийг хэлнэ.";
  return `Жишээ нь:\n${shown.map(productLine).join("\n")}\nЯмар хэв маяг таалагддаг вэ?`;
}

const COLOR_LABEL: Record<string, string> = {
  black: "Хар",
  white: "Цагаан",
  blue: "Цэнхэр",
  red: "Улаан",
  green: "Ногоон",
  grey: "Саарал",
  brown: "Бор",
  beige: "Шаргал",
  gold: "Алт",
  silver: "Мөнгө",
  pink: "Ягаан",
  navy: "Хар хөх",
};

function colorBrowseReply(catalog: BotProduct[], color: string) {
  const key = colorKey(color);
  const label = (key && COLOR_LABEL[key]) || color;
  const watches = catalog.filter((product) =>
    categories(product.category).includes("WATCHES") && isPurchasable(product)
  );
  const matched = watches.filter((product) =>
    productHasColor(product, color) ||
    normalizeText(`${product.name} ${product.description}`).includes(normalizeText(color))
  );
  if (matched.length === 0) return `${label} өнгөөр тусдаа загвар тэмдэглээгүй. Нэрийг нь хэлбэл шалгана.`;
  return shortProductList(matched, `${label} өнгийн бэлэн цаг:`);
}

function asksFaq(text: string) {
  return matchTopic(normalizeCustomerText(text));
}

function isCorrection(text: string) {
  const normalized = normalizeText(normalizeCustomerText(text));
  return /гэсэн|шүү дээ|бэлэн гэсэн|яг аль/.test(normalized);
}

function correctionReply(product: BotProduct | null) {
  if (!product) return "Уучлаарай, аль цагийг хэлснийг сайн ойлгосонгүй. Нэрийг нь хэлээрэй.";
  const price = offeredPrice(product);
  const priceText = price ? `, ${formatMnt(price)}` : "";
  if (isPurchasable(product)) return `Уучлаарай, «${product.name}» бэлэн байгаа${priceText}.`;
  return `Уучлаарай, «${product.name}» одоо дууссан${priceText}.`;
}

function compareReply(catalog: BotProduct[], queries: string[]) {
  const products = queries.flatMap((query) => {
    const matches = findProducts(catalog, {
      productQuery: query,
      category: null,
      color: null,
    });
    return matches.length === 1 ? [matches[0]] : [];
  });
  if (products.length !== 2 || products[0].id === products[1].id) {
    return "Харьцуулах хоёр барааны нэрийг бичээрэй. Жишээ: Omega ба Rolex.";
  }
  const lines = products.map((product) => {
    const price = linePrice(product);
    const priceText = price ? formatMnt(price) : "үнэ системд алга";
    const state = isPurchasable(product) ? "бэлэн" : "дууссан";
    return `«${product.name}» — ${priceText}, ${state}.`;
  });
  return [...lines, "Аль загварыг сонгох вэ?"].join("\n");
}

function dedupeLines(reply: string) {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const line of reply.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (lines.length > 0 && lines[lines.length - 1] !== "") lines.push("");
      continue;
    }
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    lines.push(trimmed);
  }
  return lines.join("\n").trim();
}

function buildTurn(input: {
  text: string;
  draft: Draft;
  catalog: BotProduct[];
  recentOrderId?: number | null;
  slots?: Slots;
  contextProductId?: number | null;
  deferFaq?: boolean;
  originalText?: string;
}): TurnPlan {
  const slots = input.slots ?? parseCustomerMessage(input.text, input.draft);
  const rawText = input.originalText ?? input.text;
  const draft = {
    ...input.draft,
    ...(input.contextProductId ? { productId: input.contextProductId } : {}),
  };

  if (draft.awaiting === "details") return collectWatchDetails(rawText, draft);

  if (
    input.catalog.length === 0 &&
    !slots.productQuery &&
    slots.intent !== "greet" &&
    slots.intent !== "handoff" &&
    slots.intent !== "compare" &&
    slots.intent !== "complaint" &&
    slots.intent !== "change_order" &&
    slots.intent !== "followup" &&
    slots.intent !== "general" &&
    !isWatchBrowse(slots) &&
    !asksFaq(input.text)
  ) {
    return {
      ...shell(slots.intent, draft),
      needsFollowup: true,
      reply: "Каталог одоогоор хоосон байна. Би таамаглахгүй.",
    };
  }

  if (slots.intent === "greet" && !slots.productQuery && !slots.category && !slots.color) {
    return {
      ...shell("greet", draft),
      reply: "Сайн байна уу! VAULT13 дэлгүүрээс бичиж байна. Үнэ, өнгө, размер, зураг эсвэл захиалга гээд юу хэрэгтэйгээ бичээрэй.",
    };
  }

  if (slots.intent === "handoff") {
    return {
      ...shell("handoff", draft),
      needsFollowup: true,
      reply: HUMAN_REPLY,
      handoff: { reason: "human", summary: input.text.slice(0, 300) },
    };
  }

  if (isGenericAdPrompt(rawText)) {
    return {
      ...shell("unknown", draft),
      reply: ASK_WHICH_PRODUCT,
    };
  }

  if (!input.deferFaq && !draft.awaiting && asksAboutOwner(input.text)) {
    return {
      ...shell("unknown", draft),
      reply: "97078707 дугаараар холбогдож болно.",
    };
  }

  if (!input.deferFaq && !draft.awaiting && asksWhenToVisit(input.text)) {
    return {
      ...shell("unknown", draft),
      reply: LOCATION_ANSWER,
    };
  }

  if (!draft.awaiting && /гэдэг|асуу/.test(normalizeText(normalizeCustomerText(input.text)))) {
    return {
      ...shell("unknown", draft),
      reply: "За, цагны нэр биш байж. Загвар, үнэ, эсвэл хүргэлт гээд асуугаарай.",
    };
  }

  const current = draft.productId
    ? input.catalog.find((product) => product.id === draft.productId) ?? null
    : null;

  if (slots.intent === "compare") {
    return {
      ...shell("compare", draft),
      reply: compareReply(input.catalog, slots.compareQueries),
    };
  }

  if (slots.intent === "complaint") {
    return {
      ...shell("complaint", draft),
      needsFollowup: true,
      reply: current
        ? `Уучлаарай, «${current.name}»-ийн асуудлыг ойлголоо. Ямар асуудал гарсан бэ?`
        : "Уучлаарай, асуудлыг ойлголоо. Аль бараа, ямар асуудал гарсан бэ?",
    };
  }

  if (slots.intent === "change_order") {
    return {
      ...shell("change_order", draft),
      needsFollowup: true,
      reply: draft.awaiting
        ? "Ямар зүйлийг солих вэ? Өнгө, размер, тоо, хаяг эсвэл хүргэлтийг хэлээрэй."
        : "Аль захиалгыг солих вэ? Барааны нэр, өнгө, размер, тоог бичээрэй.",
    };
  }

  if (slots.intent === "general") {
    return {
      ...shell("general", draft),
      reply: "Сайн байна уу. Юу сонирхож байна? Үнэ, бэлэн эсэх, зураг, хүргэлт эсвэл захиалга гээд бичээрэй.",
    };
  }

  if (slots.intent === "followup") {
    return {
      ...shell("followup", draft),
      needsFollowup: true,
      reply: current
        ? `«${current.name}»-ийн талаар юу асуух вэ? Үнэ, бэлэн эсэх, өнгө, размер эсвэл зураг гэж бичээрэй.`
        : "Аль барааны талаар асуух вэ? Нэрийг нь бичээрэй.",
    };
  }

  if (!draft.awaiting && isCorrection(input.text)) {
    return {
      ...shell("availability", draft),
      reply: correctionReply(current),
    };
  }

  const listed = answerListedOrPreorder(input.catalog, slots, draft, input.text);
  if (listed) return listed;

  const choosingDelivery = draft.awaiting === "delivery" && deliveryChoice(input.text) !== null;
  const matchedTopic = choosingDelivery ? null : asksFaq(input.text);
  const topic = matchedTopic === "movement" &&
      (slots.intent === "availability" || slots.intent === "price") &&
      Boolean(slots.productQuery)
    ? null
    : matchedTopic;
  if (topic === "location" && !input.deferFaq) {
    return {
      ...shell(slots.intent === "unknown" ? "availability" : slots.intent, draft),
      reply: LOCATION_ANSWER,
    };
  }
  if (topic === "delivery" && !input.deferFaq) {
    return {
      ...shell(slots.intent === "unknown" ? "availability" : slots.intent, draft),
      reply: DELIVERY_ANSWER,
    };
  }
  if (topic === "quality" && !input.deferFaq) {
    return {
      ...shell(slots.intent === "unknown" ? "availability" : slots.intent, draft),
      reply: qualityReply(current),
    };
  }
  if (topic === "movement" && !input.deferFaq) {
    const movement = movementReply(current);
    return {
      ...shell(slots.intent === "unknown" ? "availability" : slots.intent, draft),
      needsFollowup: movement.handoff,
      reply: movement.reply,
      handoff: movement.handoff ? { reason: "unanswered", summary: input.text.slice(0, 300) } : null,
    };
  }
  if (topic === "water" && !input.deferFaq) {
    const water = waterReply(current);
    return {
      ...shell(slots.intent === "unknown" ? "availability" : slots.intent, draft),
      needsFollowup: water.needsFollowup,
      reply: water.reply,
      handoff: water.handoff ? { reason: "unanswered", summary: input.text.slice(0, 300) } : null,
    };
  }
  if (topic === "payment" && !input.deferFaq) {
    return {
      ...shell(slots.intent === "unknown" ? "availability" : slots.intent, draft),
      reply: paymentReply(),
    };
  }
  if (topic === "warranty" && !input.deferFaq) {
    return {
      ...shell(slots.intent === "unknown" ? "availability" : slots.intent, draft),
      reply: WARRANTY_ANSWER,
    };
  }
  if (topic === "authenticity") {
    return {
      ...shell("handoff", draft),
      needsFollowup: true,
      reply: OWNER_WILL_ANSWER,
      handoff: { reason: "unanswered", summary: input.text.slice(0, 300) },
    };
  }

  if (input.deferFaq && isRecommendation(input.text) && !draft.awaiting) {
    return {
      ...shell("availability", draft),
      reply: suggestFew(input.catalog),
    };
  }

  if (isWatchBrowse(slots)) {
    return {
      ...shell(slots.intent === "unknown" ? "availability" : slots.intent, draft),
      reply: readyWatchMenu(input.catalog),
    };
  }

  if (slots.intent === "confirm" && draft.awaiting !== "confirm") {
    if (input.recentOrderId) {
      return {
        ...shell("confirm", draft),
        reply: `Энэ захиалга аль хэдийн бүртгэгдсэн. Дугаар #${input.recentOrderId}. Дахиж үлдэгдэл хасаагүй.`,
      };
    }
    const offered = storedOffers(draft);
    if (offered.length > 0) return softWatchInfo(offered, rawText, draft);
    return {
      ...shell("confirm", draft),
      reply: "За. Юу сонирхож байна? Үнэ, өнгө, размер, зураг, эсвэл захиалга гээд бичээрэй.",
    };
  }

  if (slots.intent === "decline" && draft.awaiting === "confirm") {
    return {
      ...shell("decline", {}),
      clearDraft: true,
      reply: "За, захиалгыг болиуллаа. Үлдэгдэл хасаагүй. Өөр бараа сонирхвол нэрээ бичээрэй.",
    };
  }

  if (draft.awaiting && slots.intent === "unknown") {
    return reprompt(draft, slots.intent);
  }

  if (
    !draft.awaiting &&
    slots.color &&
    (slots.category === "WATCHES" || slots.intent === "availability" || slots.intent === "colors") &&
    !isNamedProductQuery(slots.productQuery, input.catalog, slots.intent)
  ) {
    return {
      ...shell(slots.intent === "unknown" ? "availability" : slots.intent, draft),
      reply: colorBrowseReply(input.catalog, slots.color),
    };
  }

  const selection = selectProduct(input.catalog, slots, draft);
  if (selection.kind === "none") {
    if (isNamedProductQuery(slots.productQuery, input.catalog, slots.intent)) {
      const fallback = matchFallbackPrice([slots.productQuery, input.text].filter(Boolean).join(" "));
      if (fallback) {
        const lines = [`«${fallback.label}» бэлэн байна. Үнэ ${formatMnt(fallback.price)}.`];
        if (fallback.compareAtPrice) lines.push(`Хямдралын өмнөх үнэ ${formatMnt(fallback.compareAtPrice)}.`);
        const offers = offersToRemember(input.text, input.catalog, fallback);
        if (slots.intent === "buy" && offers.length > 0) return watchOrderPlan(offers, rawText, draft);
        return {
          ...shell(slots.intent, attachOffer(draft, offers, rawText)),
          needsFollowup: false,
          reply: lines.join("\n"),
        };
      }
      const fact = matchStoreFact(slots.productQuery);
      const asked = slots.intent === "buy"
        ? unknownProductPurchaseReply(fact?.name ?? slots.productQuery ?? "")
        : unknownProductReply(fact?.name ?? slots.productQuery ?? "");
      return {
        ...shell(slots.intent, draft),
        needsFollowup: slots.intent === "buy",
        reply: asked.reply,
        handoff: asked.handoff,
      };
    }
  }
  const checkout = slots.intent === "buy" || (Boolean(draft.awaiting) && !QUESTION_INTENTS.has(slots.intent));
  if (checkout) {
    const offers = watchOrderOffers(input.text, draft, input.catalog, slots);
    if (offers && offers.length > 0 && (slots.intent === "buy" || !draft.awaiting || draft.awaiting === "product")) {
      return watchOrderPlan(offers, rawText, draft);
    }
    return advanceCheckout(input.catalog, slots, draft, selection, input.text);
  }
  return answerQuestion(input.catalog, slots, draft, selection);
}

// A handed-off customer can still ask what is in stock. The owner follow-up
// note is added once. An identical reply is not sent again.
export function planTurn(input: {
  text: string;
  draft: Draft;
  catalog: BotProduct[];
  recentOrderId?: number | null;
  slots?: Slots;
  lastReply?: string | null;
  alreadyHandedOff?: boolean;
  contextProductId?: number | null;
  deferFaq?: boolean;
  originalText?: string;
}): TurnPlan {
  const plan = buildTurn({ ...input, originalText: input.originalText ?? input.text });
  const reply = dedupeLines(plan.reply.trim());
  if (reply && input.lastReply && reply === input.lastReply.trim()) {
    return { ...plan, reply: "", images: [], order: null, handoff: null, skipSend: true };
  }
  return { ...plan, reply: fitReply(reply) };
}

function fitReply(reply: string) {
  const text = reply.trim();
  if (text.length <= REPLY_MAX) return text;
  const lines = text.split("\n");
  const kept: string[] = [];
  for (const line of lines) {
    const next = [...kept, line].join("\n");
    if (next.length > REPLY_MAX) break;
    kept.push(line);
  }
  return kept.join("\n").trim();
}

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isPurchasable, linePrice, normalizeText, searchCatalog, type BotProduct, type BotVariant } from "@/lib/instagram/catalog";
import { isDeliveryQuestion, isDanglingWatchReference } from "@/lib/instagram/burst";
import {
  DIRECT_ADDRESS_ASK,
  isOmegaWatch,
  ORDER_SITE_LINE,
  ORDER_WEBSITE,
  DELIVERY_ANSWER,
  OUTSIDE_A_ZONE_DELIVERY_FEE,
  SOFT_ORDER_CTA,
} from "@/lib/instagram/faq";
import { STAFF_HANDOFF, type Handoff, type HandoffReason } from "@/lib/instagram/handoff";
import {
  ASK_WHICH_PRODUCT,
  asksAuthenticity,
  asksComplaint,
  asksDamagedItem,
  asksExchange,
  asksPaymentDiscrepancy,
  customerWillDecideLater,
  asksRefund,
  asksReturn,
  isPhotoPurchase,
  asksUnconfirmedMovement,
  asksUnknownPurchase,
  customerExplicitlyWantsStaff,
  isAgreedStaffCase,
  isGenericAdPrompt,
  isUnclearCustomerMessage,
} from "@/lib/instagram/handoff-policy";
import {
  askWhichProductFor,
  chatAlreadyGreeted,
  askPhotoModelFor,
  askWhichWatchFor,
  detectCustomerLanguage,
  type CustomerLanguage,
  ensureOpeningGreeting,
  orderAskFor,
  orderSiteLineFor,
  orderThanksFor,
  preservedFacts,
  replyLanguageForChat,
  looksLikeEnglishReply,
  replyNeedsTranslation,
  rewriteReplyForLanguage,
  translateReplyDeterministically,
} from "@/lib/instagram/reply-language";
import { customerWroteLatin, normalizeCustomerText } from "@/lib/instagram/latin";
import { orderInstructionsRequested, sellerContext } from "./seller-context";
import {
  asksBrandWideStock,
  brandInText,
  brandStockReply,
  colorFollowUp,
  discussedPreferences,
  asksWhichIsBetter,
  GIFT_BUDGET_ASK,
  giftRecommendation,
  menuQuestion,
  namedModelInText,
  replyContradictsColor,
  startingFromPrice,
  truthfulStockReply,
} from "./seller-recommend";
import {
  catalogMediaReply,
  customerAcceptsMediaOffer,
  lastBotAskedMediaOffer,
  MEDIA_OFFER_QUESTION,
  mediaAlreadySentInChat,
  mediaOfferAlreadyAsked,
  mediaRequestText,
  productHasCatalogMedia,
  replyHasMediaOffer,
  sendableMediaKind,
  type SellerMedia,
} from "./seller-media";
import { changedOrder, collectOrderDetails, explicitOrderAddress } from "./seller-order";
import { activeGift } from "./seller-offer";
import { budgetReply, spokenBudgetAmount, watchBudget } from "./watch-budget";
import { watchOverview } from "./watch-overview";
import { formatMnt } from "@/lib/instagram/money";
import { ownerExamplesPrompt, type OwnerReplyExample } from "@/lib/instagram/owner-examples";
import { SELLER_TEMPERATURE } from "@/lib/instagram/ai";
import { IN_STOCK_WATCHES, matchFallbackPrice } from "@/lib/instagram/store-facts";
import { stripWebsiteLink, websiteAlreadySentToday } from "@/lib/instagram/order-site";
import {
  closingKind,
  customerHasRealQuestion,
  restatesRecentShopTurn,
  THANKS_REPLY,
} from "@/lib/instagram/closing";
import type { ConversationContext, ConversationTurn, Draft } from "@/lib/instagram/types";
import {
  WATCH_VISION_CANDIDATE_MIN,
  WATCH_VISION_MIN_CONFIDENCE,
  type WatchVisionMatch,
} from "@/lib/instagram/vision";

export const STAFF_LINE = STAFF_HANDOFF;
export const SELLER_SITE = ORDER_WEBSITE;
export const ASK_WHICH_WATCH = "Аль загвар болохыг хэлээч, эсвэл зургаа явуулаарай.";
export const ASK_PHOTO_MODEL = "Зургийг сайн таньсангүй. Ямар загвар болохыг бичээд өгөөч?";
export { ASK_WHICH_PRODUCT };

const REASONS: HandoffReason[] = ["out_of_stock", "unknown_product", "manual_order", "human", "unanswered"];

export type SellerOrder = {
  model: string | null;
  name: string | null;
  phone: string | null;
  address: string | null;
  price: number | null;
  color?: string;
};

export type SellerResult = {
  reply: string;
  handoff: Handoff | null;
  order: SellerOrder | null;
  intent: string;
  media?: SellerMedia;
  context?: ConversationContext;
  skipSend?: boolean;
};

let knowledgeCache: string | null = null;

export function loadVaultKnowledge() {
  if (knowledgeCache) return knowledgeCache;
  knowledgeCache = readFileSync(join(process.cwd(), "lib/instagram/knowledge/vault13.md"), "utf8");
  return knowledgeCache;
}

export function sellerSystemPrompt(knowledge: string, ownerExamples: OwnerReplyExample[] = []) {
  return [
    "You are the person who sells watches for VAULT13 on Instagram DM.",
    "You write every customer reply yourself. Understand Mongolian Cyrillic, Mongolian Latin, English, and short names (Pepsi, Starbucks, PRX, Gold).",
    "Style: 1 or 2 short sentences, warm, natural. Default language is Mongolian Cyrillic. Greet once at the start of a chat.",
    "On a product or price inquiry, greet first if this chat has not been greeted, then give the full model name and the exact price, then short confirmed details. Keep it short.",
    "Any customer message written in Cyrillic is Mongolian. Do not treat Cyrillic as Russian or another language. Cyrillic messages do not count toward a foreign-language switch. If the customer writes in Cyrillic again, reply in Mongolian. Switch to a foreign language only when the customer has written 2 or more separate messages in that same foreign language. Mongolian written in Latin script, such as \"ene bnu\" or \"une\", is not a foreign language and stays Mongolian Cyrillic. A single foreign-language message does not switch the language.",
    "Answer the latest customer question first. An ad or photo is context only. Never replace a question about budget, size, delivery, warranty, color or another watch with an ad introduction. Respect both ends of a budget. Ask before exceeding it.",
    "Do not ask a menu-style question such as Submariner Black or Pepsi, or A эсвэл B. For a gift or a which-is-better question, if no budget, brand, color, or model is known, ask once: \"Хэд орчим төгрөгт багтааж сонгох вэ?\". If a budget or preference is already known, suggest ONE in-stock watch, start with its full model name, give the exact price, and a short reason. Never say аас эхлэж. Do not infer a budget or a watch from age. Do not ask the budget question twice.",
    "On a product price or info reply, do not add your own follow-up question. The server may append one soft question offering catalog photos or videos. Do not write that question yourself, and do not invent another question.",
    "Choose the most helpful next step in your own words. Match the customer's mood. Be warm and brief, acknowledge doubts, explain calmly and never argue. A short answer can be enough. Never chase a silent customer.",
    "Never infer income or intent from age, profile, gender or writing style. Give gift advice only if they say it is a gift or ask for guidance. Don't steer someone who has made a choice.",
    "Use only confirmed details. Our own page shows the actual products. Mention packaging only when verified for that item. Do not promise a discount, a complimentary gift or a deadline. The server handles approved offers.",
    "Never invent a price, stock count, date, or spec. Use live prices and availability for the selected color. A previous purchase or chat is not proof of availability. Do not offer sold out products as available. If they ask whether a whole brand is in stock, say every model is available only when the live catalog shows every model and variant in stock; otherwise name only the available ones. If the live catalog is empty, do not claim stock. Never repeat a previous stock claim.",
    "No payment, dispatch, booking, or order is confirmed by a DM. Never say one succeeded. Extract only information the customer explicitly gave for this order. Never fill in contacts from examples or old orders.",
    "The section \"Latest owner-confirmed facts\" overrides any older line in this knowledge.",
    "Follow the \"Customer-service guidelines (owner, 2026-12-20)\" in the knowledge for tone, honesty, recommendations, complaints, and forbidden claims. Owner decisions on 2026-12-20 resolve the earlier conflicts: language switching after two foreign messages, 904L/sapphire only for confirmed watch models, complaints hand off immediately, and staff cases now also include returns, exchanges, refunds, and payment discrepancies.",
    "Live catalog rows in the user message win over the knowledge file for price and stock.",
    "Conversation context and recent turns resolve short follow-ups. conversationContext.currentProductId is the watch already identified in this chat; later messages are about that catalog row unless the customer names a different watch. Verify any product id against the live catalog and ask one clear question when the reference is uncertain.",
    "When photoIdentified is true, or the photo note says the watch is identified, that photo matches one catalog watch. Only for a bare photo or a simple price inquiry, reply with the model name, short confirmed specs, and formatted price. Do not ask the customer to confirm, and do not say байж магадгүй or баталгаажуулж хэлээч. Confirmed watch models (Rolex, Tissot PRX, Omega, Casio, TOMI, BOSS) are 904L steel and sapphire glass. Do not automatically apply 904L or sapphire to a new or unconfirmed product. Free delivery in Ulaanbaatar's A zone still applies. Delivery outside the A zone is 8,000₮. Add movement only for Omega (automatic), Casio (quartz), or BOSS (quartz). A post caption that uniquely matches one live catalog item can identify the product they mean; answer price and availability from that catalog row without asking them to name it again. If the photo is blurry, unrelated, or several models are equally likely, ask one focused question. Never infer facts outside the live catalog.",
    "Only Omega Seamaster Diver 300M is automatic. Casio and BOSS are quartz. Any other movement: hand off, do not guess.",
    "Never say эзэн. Never claim authenticity, оригинал, or жинхэнэ.",
    "Never mention prepayment. Delivery is free in Ulaanbaatar's A zone and 8,000₮ outside the A zone. Never invent any other delivery fee.",
    "Payment is on delivery, cash or bank transfer. Give the bank account only when they ask how to transfer.",
    `The website is ${SELLER_SITE}. When you mention ordering, tell them they can also order there, but only if this conversation has not already received the website today (Asia/Ulaanbaatar). If websiteAlreadySentToday is true, do not include the website or "Сайтаас ч захиалж болно".`,
    "Write every price with a thousands separator, such as 300,000₮. Never write 300000₮.",
    "«ene baigaa yu», «энэ байгаа юу», and a photo that was not identified are not reasons to hand off. If the photo names a catalog watch, talk about that watch. If the model is still unknown, ask which model in one short sentence.",
    "Mhn, тийм, за, and ok only acknowledge the watch. They have not decided to order. If the previous bot reply offered catalog photos or videos, a short yes is a media request, not an order.",
    "The first reply that introduces a watch greets once, then gives the full model name and price, then short confirmed details and A-zone free delivery. The server will add local delivery terms and scheduling. Do not include an order request or the website in that first product-info reply.",
    `After the price, respond to the latest question without a pitch. Do not ask for an address, phone, name, payment method, or a customer photo, and do not append "${SOFT_ORDER_CTA}" or "${DIRECT_ADDRESS_ASK}", unless they clearly want to buy or ask how to order. Do not add a follow-up question of your own. No repeat requests, no push after thanks or hesitation.`,
    `Thank-you, acknowledgment, and closing messages such as "zaa bayrllaa", "bayrllaa", "баярлалаа", "ok", "за ойлголоо", 👍, or ❤️ need a reply only when one is actually needed. If a short reply fits, say only "${THANKS_REPLY}". Pure filler such as "Ooooo" needs no reply. If a thanks message also asks a real question, answer the question. Never re-send, translate, or paraphrase a recent shop or owner message, including Latin and Cyrillic copies of the same sentence.`,
    `Use "${DIRECT_ADDRESS_ASK}" once, only if they explicitly want to order. Ask only for address and phone. Only when asked how to order, you can say "${SOFT_ORDER_CTA}".`,
    "Clarify product model, color, or quantity only when those are unclear. Do not require the customer's name or a payment choice.",
    "The server sends requested images or videos from the matching live catalog item. Do not claim a file was sent. Do not generate media links.",
    "Damaged or broken item complaints: if no damage photo has been sent yet, ask once for a photo of the damaged part and still flag staff. When the photo arrives, or if it was already sent, do not ask again and complete the staff handoff. Do not identify or price a damage photo. Other complaints, returns, refunds, payment discrepancies, and explicit staff requests hand off immediately. Do not decide a refund or return yourself.",
    "Hand off when they explicitly ask for a person or staff, or the question is an agreed staff case: unconfirmed movement (anything except Omega automatic, Casio quartz, and BOSS quartz), authenticity, a complaint, a stock, price, or custom-order exception the catalog does not cover, a missing requested file, a return, an exchange, a refund, or a payment discrepancy.",
    `For those cases set handoff and use this exact reply: ${STAFF_LINE} Do not add the order ask or the website to a staff handoff reply.`,
    "Never hand off because a message is vague, in English, or a Meta ad button such as \"Can I learn more about your business?\" or \"Can you check the price of a product?\".",
    `When the product is not identified, ask which product in one warm Mongolian sentence: ${ASK_WHICH_PRODUCT}`,
    "Never send the staff sentence for an unidentified photo, a model confirmation, a short «do you have this» message, or a vague message.",
    "If ownerExamples are present, learn the owner's concise friendly tone and the product they named. Default to warm Mongolian Cyrillic unless the chat has already switched after two foreign-language messages. Tissot-300k means Tissot at 300,000₮. Catalog prices and these rules override the examples. Never copy a phone, address, bank account, or customer name.",
    ownerExamplesPrompt(ownerExamples),
    "Return JSON only: {\"reply\":\"...\",\"handoff\":null|{\"reason\":\"unanswered\"|\"unknown_product\"|\"out_of_stock\"|\"manual_order\"|\"human\"},\"order\":null|{\"model\":string|null,\"name\":string|null,\"phone\":string|null,\"address\":string|null,\"price\":number|null}}.",
    "",
    knowledge,
  ].filter((line) => line !== "").join("\n");
}

export function sellerUserPayload(input: {
  text: string;
  turns: ConversationTurn[];
  catalog: BotProduct[];
  photoNote?: string | null;
  context?: ConversationContext;
  ownerExamples?: OwnerReplyExample[];
  websiteAlreadySentToday?: boolean;
}) {
  const selected = input.catalog.find(p => p.id === input.context?.currentProductId);
  const rows = selected ? [selected, ...input.catalog.filter(p => p.id !== selected.id)] : input.catalog;
  const catalog = rows.slice(0, 40).map((product) => {
    const price = linePrice(product);
    return {
      id: product.id,
      name: product.name,
      price,
      availability: product.availability,
      listingStatus: product.listingStatus,
      variants: product.variants.map(v => ({
        color: v.color, price: v.price ?? price, availability: v.availability,
        stock: v.sizes.reduce((count, size) => count + size.stock, 0),
      })),
      ...(price ? { priceText: formatMnt(price) } : {}),
      stock: product.stock,
    };
  });
  return JSON.stringify({
    customerText: input.text.slice(0, 800),
    photo: photoIsIdentified(input.photoNote) && !wantsIntroduction(input.text)
      ? watchNameFromPhotoNote(input.photoNote ?? null) : input.photoNote ?? null,
    ...(photoIsIdentified(input.photoNote) && wantsIntroduction(input.text) ? { photoIdentified: true } : {}),
    recentTurns: input.turns.slice(-10).map((turn) => ({
      role: turn.role,
      text: turn.text.slice(0, 300),
    })),
    conversationContext: input.context ? {
      ...(input.context.currentProductId ? { currentProductId: input.context.currentProductId } : {}),
      ...(selected && input.context.selectedColor ? { color: input.context.selectedColor } : {}),
      ...(typeof input.context.confirmed.preferredColor === "string" ? { preferredColor: input.context.confirmed.preferredColor } : {}),
      ...(typeof input.context.confirmed.discussedBrand === "string" ? { brand: input.context.confirmed.discussedBrand } : {}),
      ...(input.context.budget ? { budget: { min: input.context.confirmed.minBudget ?? 0, max: input.context.budget } } : {}),
      ...(["self", "gift"].includes(String(input.context.confirmed.purpose)) ? { purpose: input.context.confirmed.purpose } : {}),
      ...(input.context.lastIntent ? { lastIntent: input.context.lastIntent } : {}),
      ...(input.context.unresolvedQuestion ? { unresolvedQuestion: input.context.unresolvedQuestion.slice(0, 200) } : {}),
      ...(input.context.mediaEvidence ? {
        mediaEvidence: {
          attachmentTypes: input.context.mediaEvidence.attachmentTypes.slice(0, 4),
          observations: input.context.mediaEvidence.observations.slice(0, 6).map((item) => item.slice(0, 160)),
          candidateProductIds: input.context.mediaEvidence.candidateProductIds.slice(0, 4),
          confidence: input.context.mediaEvidence.confidence,
        },
      } : {}),
    } : null,
    liveCatalog: catalog,
    replyLanguage: replyLanguageForChat(input.text, input.turns),
    greetOnce: !chatAlreadyGreeted(input.turns),
    websiteAlreadySentToday: input.websiteAlreadySentToday === true,
    ...(input.ownerExamples && input.ownerExamples.length > 0
      ? { ownerExamples: input.ownerExamples.slice(0, 6) }
      : {}),
  });
}

export const DAMAGE_PHOTO_ASK = "Ийм байдалтай очсонд уучлаарай. Гэмтсэн хэсгийн зургийг энэ чатанд явуулж болох уу? Ажилтан шалгах шаардлагатай байна.";

function staff(summary: string, reason: HandoffReason = "unanswered"): SellerResult {
  return {
    reply: STAFF_LINE,
    handoff: { reason, summary: summary.slice(0, 300) },
    order: null,
    intent: "handoff",
  };
}

function damagePhotoAlreadySent(input: {
  photoNote?: string | null;
  newMedia?: boolean;
  context?: ConversationContext;
}) {
  return Boolean(input.photoNote)
    || input.newMedia === true
    || input.context?.confirmed.damagePhotoReceived === 1;
}

function damagePhotoPending(context?: ConversationContext) {
  return context?.confirmed.damagePhotoAsked === 1 && context.confirmed.damagePhotoReceived !== 1;
}

function askWhichProduct(turns: ConversationTurn[] = [], text = ""): SellerResult {
  const language = replyLanguageForChat(text, turns);
  return {
    reply: askWhichProductFor(language, !chatAlreadyGreeted(turns)),
    handoff: null,
    order: null,
    intent: "unknown",
  };
}

export function hasConfirmedWatchMaterial(name: string) {
  return /rolex|ролекс|tissot|тиссот|\bprx\b|прх|omega|омега|seamaster|симастер|casio|касио|\btomi\b|томи|\bboss\b|босс/i.test(name);
}

function stripMaterialClaims(reply: string) {
  return reply
    .replace(/\s*,?\s*904L(?:\s*(?:ган|steel|stainless))?/gi, "")
    .replace(/\s*,?\s*(?:сафир|sapphire)\s*(?:шилтэй|шил|glass|crystal)?/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+,/g, ",")
    .replace(/,\s*,/g, ",")
    .replace(/—\s*,/g, "—")
    .replace(/,\s*\./g, ".")
    .replace(/\s+\./g, ".")
    .replace(/^[,.\s]+|[,.\s]+$/g, "")
    .replace(/([A-Za-z0-9])тэй\b/g, "$1")
    .trim()
    .replace(/([^.!?。])$/, "$1.");
}

function namedCatalogProducts(text: string, catalog: BotProduct[]) {
  const blob = normalizeText(text);
  return catalog.filter((product) => blob.includes(normalizeText(product.name)));
}

function identifiedMaterialProduct(reply: string, input: {
  text: string;
  catalog: BotProduct[];
  photoNote?: string | null;
  context?: ConversationContext;
}) {
  const textHits = namedCatalogProducts(input.text, input.catalog);
  const replyHits = namedCatalogProducts(reply, input.catalog);
  const namedInText = namedWatchLabels(`${input.text}\n${reply}`);
  if (textHits.length === 1) return textHits[0].name;
  if (replyHits.length === 1 && textHits.length === 0) return replyHits[0].name;
  if (namedInText.length === 1) return namedInText[0];
  if (textHits.length > 1 || namedInText.length > 1) return namedInText[0] ?? textHits[0]?.name ?? null;
  const current = input.context?.currentProductId
    ? input.catalog.find((product) => product.id === input.context?.currentProductId)?.name ?? null
    : null;
  if (current) return current;
  const photo = photoIsIdentified(input.photoNote) ? watchNameFromPhotoNote(input.photoNote ?? null) : null;
  if (photo) return photo;
  return null;
}

function namedWatchLabels(text: string) {
  const found: string[] = [];
  const catalogish = text.match(/\b(Seiko(?:\s+5(?:\s+Sports)?)?|Julius|Rolex(?:\s+[A-Za-z0-9-]+)*|Tissot(?:\s+PRX)?|Omega(?:\s+Seamaster(?:\s+Diver(?:\s+300M)?)?)?|Casio|TOMI|BOSS|Boss)\b/gi) ?? [];
  for (const item of catalogish) {
    if (!found.some((name) => name.toLowerCase() === item.toLowerCase())) found.push(item);
  }
  return found;
}

function stripUnconfirmedMaterial(reply: string, input: {
  text: string;
  catalog: BotProduct[];
  photoNote?: string | null;
  context?: ConversationContext;
}) {
  if (!/904L|сафир|sapphire/i.test(reply)) return reply;
  const identified = identifiedMaterialProduct(reply, input);
  if (identified && hasConfirmedWatchMaterial(identified)) return reply;
  return stripMaterialClaims(reply);
}

function stripNameAndPaymentAsks(reply: string) {
  return reply
    .replace(/(?:таны\s+)?нэр(?:ээ|ийг)?\s+(?:үлдээгээрэй|бичээрэй|хэлээрэй)[.!]?/gi, "")
    .replace(/(?:төлбөр(?:ийн)?\s+(?:сонголт|хэлбэр)|бэлэн үү,? данс уу|cash or (?:bank )?transfer)[^.?!]*[.?!]?/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function discussedWatchName(input: {
  text: string;
  catalog: BotProduct[];
  photoNote?: string | null;
  context?: ConversationContext;
}) {
  const catalogHit = searchCatalog(input.catalog, { query: input.text });
  const catalogName = catalogHit.length === 1
    ? input.catalog.find((product) => product.id === catalogHit[0].id)?.name ?? null
    : null;
  return productHint(input)
    ?? catalogName
    ?? matchFallbackPrice(input.text)?.label
    ?? null;
}

function readReason(value: unknown): HandoffReason | null {
  return typeof value === "string" && REASONS.includes(value as HandoffReason)
    ? value as HandoffReason
    : null;
}

function readOrder(value: unknown): SellerOrder | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const text = (key: string) => typeof record[key] === "string" && record[key].trim()
    ? String(record[key]).trim().slice(0, 160)
    : null;
  const price = typeof record.price === "number" && Number.isFinite(record.price) ? record.price : null;
  const order = {
    model: text("model"),
    name: text("name"),
    phone: text("phone"),
    address: text("address"),
    price,
  };
  if (!order.model && !order.name && !order.phone && !order.address) return null;
  return order;
}

export function parseSellerJson(content: string | null): {
  reply: string;
  handoff: Handoff | null;
  order: SellerOrder | null;
} | null {
  const text = (content ?? "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  const reply = typeof record.reply === "string" ? record.reply.trim() : "";
  if (!reply) return null;
  const handoffRecord = record.handoff;
  let handoff: Handoff | null = null;
  if (handoffRecord && typeof handoffRecord === "object" && !Array.isArray(handoffRecord)) {
    const reason = readReason((handoffRecord as { reason?: unknown }).reason);
    if (reason) handoff = { reason, summary: reply.slice(0, 300) };
  }
  return { reply, handoff, order: readOrder(record.order) };
}

function amountsIn(text: string) {
  const found: number[] = [];
  for (const match of text.matchAll(/(\d{1,3}(?:[\s,.\u00a0\u202f]\d{3})+|\d+)\s*₮/g)) {
    const digits = (match[1] ?? "").replace(/[^\d]/g, "");
    const value = Number(digits);
    if (Number.isSafeInteger(value) && value > 0) found.push(value);
  }
  return found;
}

export function allowedPrices(knowledge: string, catalog: BotProduct[]) {
  const prices = new Set<number>();
  for (const line of knowledge.split("\n")) {
    if (/буруу|outdated|хуучин/i.test(line)) continue;
    for (const amount of amountsIn(line)) prices.add(amount);
  }
  for (const product of catalog) {
    const price = linePrice(product);
    if (price) prices.add(price);
    for (const variant of product.variants) if (variant.price) prices.add(variant.price);
  }
  prices.add(OUTSIDE_A_ZONE_DELIVERY_FEE);
  return prices;
}

function mentionsMovement(reply: string) {
  return /автомат|кварц|automatic|quartz/i.test(reply);
}

function movementAllowed(reply: string) {
  if (!mentionsMovement(reply)) return true;
  if (/автомат|automatic/i.test(reply) && /кварц|quartz/i.test(reply)) return false;
  if (/автомат|automatic/i.test(reply)) return /omega|seamaster|омега/i.test(reply);
  return /casio|касио|boss|босс/i.test(reply);
}

export function expandAllowedThousands(reply: string, allowed: Set<number>) {
  return reply.replace(/\b(\d{2,3})\s*k\b/gi, (full, digits: string) => {
    const value = Number(digits) * 1000;
    return allowed.has(value) ? formatMnt(value) : full;
  });
}

export function guardSellerReply(reply: string, allowed: Set<number>, summary: string): SellerResult | null {
  if (/\b\d{2,3}\s*k\b/i.test(reply)) return staff(summary);
  if (/бэлэгтэй|дагалдуулж өг|бэлэг (?:дагалд|өгнө)|үнэгүй бэлэг|free gift|complimentary gift|хямдруулж өг|\d+\s*%\s*(?:хямд|off)|(?:захиалг|төлбөр).{0,25}(?:баталгаажлаа|баталгаажсан|бүртгэлээ|хүлээн авлаа)|хүргэлтэд гарсан|(?:order|payment) (?:is )?(?:recorded|confirmed|received)/i.test(reply)) return staff(summary);
  if (/эзэн/i.test(reply)) return staff(summary);
  if (/урьдчилгаа|урьдчилж/i.test(reply)) return staff(summary);
  if (/(?:10|15|20)\s*[,.\s]?\s*000\s*₮/.test(reply)) return staff(summary);
  if (/оригинал|жинхэнэ|authentic|\boriginal\b|\bgenuine\b|албан\s*ёсны/i.test(reply)) return staff(summary);
  if (!movementAllowed(reply)) return staff(summary);
  if (amountsIn(reply).some((amount) => !allowed.has(amount))) return staff(summary);
  return null;
}

export function watchNameFromPhotoNote(note: string | null) {
  if (!note) return null;
  const catalogItem = note.match(/catalog item ([^.]+)\./i)?.[1]?.trim();
  if (catalogItem) return catalogItem;
  const resembles = note.match(/resembles ([^,]+),/i)?.[1]?.trim();
  if (resembles) return resembles;
  const mayMatch = note.match(/may match ([^.]+) in the live catalog/i)?.[1]?.trim();
  return mayMatch || null;
}

export function photoIsIdentified(note: string | null | undefined) {
  return /this watch is identified/i.test(note ?? "");
}

export function identifiedPhotoNote(name: string) {
  return `Customer photo matches the live catalog item ${name}. This watch is identified. Answer immediately with its full model name, short confirmed specs, and formatted price. Do not ask the customer to confirm.`;
}

export function catalogPriceLine(query: string, catalog: BotProduct[]) {
  const clue = query.trim();
  if (!clue) return null;
  const fallback = matchFallbackPrice(clue);
  const products = searchCatalog(catalog, { query: clue }).flatMap((hit) => {
    const product = catalog.find((item) => item.id === hit.id);
    return product ? [product] : [];
  });
  const prices = [...new Set(products.flatMap((product) => {
    const price = linePrice(product);
    return price && price > 0 ? [price] : [];
  }))];
  if (products.length > 1 && prices.length === 1) {
    const brandOnly = fallback && /^(?:Rolex|Casio|TOMI|Boss)$/i.test(fallback.label);
    if (brandOnly) return null;
    return { name: fallback?.label ?? products[0].name, price: prices[0] };
  }
  if (products.length === 1) {
    const price = linePrice(products[0]);
    if (price) return { name: products[0].name, price };
  }
  if (products.length === 0 && fallback) return { name: fallback.label, price: fallback.price };
  return null;
}

function inStockName(id: string | null | undefined) {
  if (!id) return null;
  return IN_STOCK_WATCHES.find((watch) => watch.id === id)?.name ?? null;
}

function matchingCatalogProduct(catalog: BotProduct[], name: string) {
  const exact = catalog.filter((product) => normalizeText(product.name) === normalizeText(name));
  if (exact.length === 1) return exact[0];
  const hits = searchCatalog(catalog, { query: name });
  if (hits.length === 1) return catalog.find((product) => product.id === hits[0].id) ?? null;
  return null;
}

export function describeCustomerPhoto(match: WatchVisionMatch | null, catalog: BotProduct[]) {
  const unidentified = {
    note: "Customer sent a photo. The watch was not identified; ask for the product name and do not guess.",
    productId: null as number | null,
    identified: false,
  };
  if (!match) return unidentified;

  const confidentName = match.confidence >= WATCH_VISION_MIN_CONFIDENCE
    ? inStockName(match.modelId)
    : null;
  if (confidentName) {
    const product = matchingCatalogProduct(catalog, confidentName);
    return {
      note: identifiedPhotoNote(product?.name ?? confidentName),
      productId: product?.id ?? null,
      identified: true,
    };
  }

  const candidateNames = (match.candidates ?? [])
    .map((id) => inStockName(id))
    .filter((name): name is string => Boolean(name))
    .filter((name, index, all) => all.indexOf(name) === index);
  if (candidateNames.length >= 2 && match.confidence >= WATCH_VISION_CANDIDATE_MIN) {
    return {
      note: `Customer photo has multiple possible catalog matches: ${candidateNames.join(", ")}. Ask which model they mean; do not choose one.`,
      productId: null,
      identified: false,
    };
  }
  if (candidateNames.length === 1 && match.confidence >= WATCH_VISION_CANDIDATE_MIN) {
    const only = candidateNames[0];
    const product = matchingCatalogProduct(catalog, only);
    return {
      note: identifiedPhotoNote(product?.name ?? only),
      productId: product?.id ?? null,
      identified: true,
    };
  }

  if (match.confidence >= WATCH_VISION_MIN_CONFIDENCE && match.otherWatch) {
    return {
      note: "Customer photo may show a watch outside the catalog. Ask for the product name; do not guess.",
      productId: null,
      identified: false,
    };
  }
  return unidentified;
}

export function confirmedWatchBlurb(name: string) {
  const parts: string[] = [];
  if (hasConfirmedWatchMaterial(name)) parts.push("904L ган", "сафир шил");
  if (isOmegaWatch(name)) parts.push("автомат");
  else if (/casio|касио/i.test(name)) parts.push("кварц");
  else if (/\bboss\b|босс/i.test(name)) parts.push("кварц");
  parts.push("хотын А бүсэд үнэгүй хүргэлт");
  return parts.join(", ");
}

export function directWatchIntro(name: string, price: number) {
  return `${name} ${formatMnt(price)}. ${confirmedWatchBlurb(name)}.`;
}

function priceForWatchName(name: string, catalog: BotProduct[]) {
  const exact = catalog.filter((product) => normalizeText(product.name) === normalizeText(name));
  if (exact.length === 1) {
    const price = linePrice(exact[0]);
    if (price) return price;
  }
  const listed = IN_STOCK_WATCHES.find((watch) => normalizeText(watch.name) === normalizeText(name))?.price;
  if (listed) return listed;
  const line = catalogPriceLine(name, catalog);
  if (line && normalizeText(line.name) === normalizeText(name)) return line.price;
  const fallback = matchFallbackPrice(name);
  if (fallback && normalizeText(fallback.label) === normalizeText(name)) return fallback.price;
  return null;
}

export function directIntroFromPhoto(note: string | null | undefined, catalog: BotProduct[]) {
  if (!photoIsIdentified(note)) return null;
  const name = watchNameFromPhotoNote(note ?? null);
  if (!name) return null;
  const price = priceForWatchName(name, catalog);
  if (!price) return null;
  return directWatchIntro(name, price);
}

export function asksToConfirmModel(reply: string) {
  return /байж магадгүй|баталгаажуул|зөв загвар|энэ мөн үү/i.test(reply);
}

function replyStatesIdentifiedWatch(reply: string, name: string) {
  const materialOk = !hasConfirmedWatchMaterial(name)
    || (/904L/i.test(reply) && /сафир|sapphire/i.test(reply));
  const inventedMaterial = !hasConfirmedWatchMaterial(name) && /904L|сафир|sapphire/i.test(reply);
  return reply.includes(name)
    && /₮/.test(reply)
    && materialOk
    && !inventedMaterial
    && !asksToConfirmModel(reply)
    && !/эзэн/i.test(reply);
}

export function photoWasUnidentified(note: string | null) {
  if (!note || watchNameFromPhotoNote(note)) return false;
  return /watch was not identified/i.test(note);
}

export function customerExplicitlyOrdering(text: string, turns: { role: string; text: string }[]) {
  const said = [text, ...turns.filter((turn) => turn.role === "customer").map((turn) => turn.text)].join("\n");
  const normalized = normalizeCustomerText(said);
  return /(авъя|авья|авмаар|захиалъя|захиална|захиалая|\bbuy\b|i want to buy)/.test(normalized);
}

function productHint(input: {
  text: string;
  catalog: BotProduct[];
  photoNote?: string | null;
  context?: ConversationContext;
}) {
  const photo = watchNameFromPhotoNote(input.photoNote ?? null);
  const current = input.context?.currentProductId
    ? input.catalog.find((product) => product.id === input.context?.currentProductId)?.name ?? null
    : null;
  return [photo, current].filter(Boolean).join(" ") || null;
}

function forcedStaffTurn(input: {
  text: string;
  catalog: BotProduct[];
  photoNote?: string | null;
  context?: ConversationContext;
  newMedia?: boolean;
  turns?: ConversationTurn[];
}): SellerResult | null {
  const summary = [input.photoNote, input.text].filter(Boolean).join("\n").slice(0, 300) || "зураг";
  if (customerExplicitlyWantsStaff(input.text)) return staff(summary, "human");
  if (asksUnconfirmedMovement(input.text, productHint(input))) return staff(summary);
  if (asksAuthenticity(input.text)) return staff(summary);
  if (asksReturn(input.text) || asksExchange(input.text) || asksRefund(input.text) || asksPaymentDiscrepancy(input.text)) {
    return staff(summary);
  }
  const current = input.context ?? { confirmed: {}, assumptions: {} };
  const damageCase = asksDamagedItem(input.text) || damagePhotoPending(current)
    || (damagePhotoAlreadySent(input) && (current.confirmed.damagePhotoAsked === 1 || asksDamagedItem(input.text)));
  if (damageCase) {
    const next = { ...current, confirmed: { ...current.confirmed } };
    if (damagePhotoAlreadySent(input) || current.confirmed.damagePhotoAsked === 1) {
      next.confirmed.damagePhotoAsked = 1;
      next.confirmed.damagePhotoReceived = damagePhotoAlreadySent(input) ? 1 : current.confirmed.damagePhotoReceived ?? 0;
      return { ...staff(summary), context: next };
    }
    next.confirmed.damagePhotoAsked = 1;
    const language = replyLanguageForChat(input.text, input.turns ?? []);
    return {
      reply: ensureOpeningGreeting(DAMAGE_PHOTO_ASK, language, input.turns ?? []),
      handoff: { reason: "unanswered", summary: summary.slice(0, 300) },
      order: null,
      intent: "handoff",
      context: next,
    };
  }
  if (asksComplaint(input.text)) return staff(summary);
  if (asksUnknownPurchase(input.text, input.catalog) && !isPhotoPurchase(input.text)) {
    return staff(summary, "unknown_product");
  }
  return null;
}

function shouldAskWhichProduct(input: {
  text: string;
  catalog: BotProduct[];
  photoNote?: string | null;
  context?: ConversationContext;
}) {
  if (photoIsIdentified(input.photoNote)) return false;
  if (customerExplicitlyWantsStaff(input.text) || isAgreedStaffCase(input.text, input.catalog, productHint(input))) {
    return false;
  }
  return isGenericAdPrompt(input.text);
}

function groundedLatinReply(reply: string, catalog: BotProduct[], language: string) {
  if (language !== "mn") return null;
  if (!customerWroteLatin(reply)) return null;
  if (detectCustomerLanguage(reply) === "en") return null;
  if (looksLikeEnglishReply(reply)) return null;
  if (/(904L|gan|sapfir|shiltei|avtomat|delivery|free|stock|available|hurgelt|өнгө|хар|цэнхэр|ногоон|black|blue|green)/i.test(reply)) {
    return null;
  }
  if (/(belen|baina)/i.test(reply) && !/\d+\s*k\b|\d{1,3},\d{3}\s*₮|\d{4,}\s*₮/i.test(reply)) return null;
  if (reply.trim().split(/\s+/).length > 5) return null;
  const fallback = matchFallbackPrice(reply);
  if (!fallback) return ASK_WHICH_PRODUCT;
  const hits = searchCatalog(catalog, { query: fallback.label });
  const product = hits.length === 1 ? catalog.find((item) => item.id === hits[0].id) ?? null : null;
  const catalogPrice = product ? linePrice(product) : null;
  const price = catalogPrice && catalogPrice > 0 ? catalogPrice : fallback.price;
  return `${product?.name ?? fallback.label} — ${formatMnt(price)}.`;
}

export function formatBareTugrik(reply: string) {
  return reply.replace(/(?<![\d,.])(\d{4,})(?![\d,.])\s*₮/g, (_full, digits: string) => {
    const value = Number(digits);
    return Number.isSafeInteger(value) ? formatMnt(value) : _full;
  });
}

export function prematureClarification(input: {
  text: string;
  photoNote?: string | null;
  reply: string;
  catalog?: BotProduct[];
  hint?: string | null;
  turns?: ConversationTurn[];
}) {
  if (input.reply.trim() !== STAFF_LINE) return null;
  if (customerExplicitlyWantsStaff(input.text)) return null;
  if (isAgreedStaffCase(input.text, input.catalog ?? [], input.hint ?? null)) return null;
  if (photoIsIdentified(input.photoNote)) return null;
  const language = replyLanguageForChat(input.text, input.turns ?? []);
  const named = watchNameFromPhotoNote(input.photoNote ?? null);
  if (named) {
    return language === "mn"
      ? `${named} байж магадгүй байна. Энэ мөн үү?`
      : `This may be ${named}. Is that the model?`;
  }
  if (photoWasUnidentified(input.photoNote ?? null)) return askPhotoModelFor(language);
  if (isDanglingWatchReference(input.text)) return askWhichWatchFor(language);
  if (isGenericAdPrompt(input.text) || isUnclearCustomerMessage(input.text)) {
    return askWhichProductFor(language, !chatAlreadyGreeted(input.turns ?? []));
  }
  return null;
}

const TRANSLATE_SYSTEM = [
  "Translate the shop reply into the target language.",
  "Keep every product name, price, color, stock fact, delivery condition, payment condition, material, warranty, and number.",
  "Do not add any fact that is not already in the reply.",
  "Return JSON only: {\"reply\":\"...\"}.",
].join(" ");

function parseTranslatedReply(raw: string | null) {
  const parsed = parseSellerJson(raw) ?? (() => {
    const text = (raw ?? "").trim();
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      const value = JSON.parse(text.slice(start, end + 1)) as { reply?: unknown };
      return typeof value.reply === "string" ? { reply: value.reply, handoff: null, order: null } : null;
    } catch {
      return null;
    }
  })();
  return parsed?.reply?.trim() ?? "";
}

function acceptedTranslation(original: string, translated: string, language: string, catalogNames: string[]) {
  return Boolean(
    translated
    && preservedFacts(original, translated, catalogNames)
    && !replyNeedsTranslation(translated, language as "mn"),
  );
}

async function translateReplyWithModel(
  reply: string,
  language: string,
  catalogNames: string[],
  complete: ((request: { system: string; user: string }) => Promise<string | null>) | null,
) {
  const rewritten = rewriteReplyForLanguage(reply, language as "mn");
  if (!replyNeedsTranslation(rewritten, language as "mn")) return rewritten;
  if (complete) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const raw = await complete({
          system: TRANSLATE_SYSTEM,
          user: JSON.stringify({ translate: true, language, reply }),
        });
        const translated = parseTranslatedReply(raw);
        if (acceptedTranslation(reply, translated, language, catalogNames)) return translated;
      } catch (error) {
        console.warn("[instagram] reply translation failed", error instanceof Error ? error.message : "error");
      }
    }
  }
  const deterministic = translateReplyDeterministically(reply, language as "mn", catalogNames)
    ?? translateReplyDeterministically(rewritten, language as "mn", catalogNames);
  if (deterministic && acceptedTranslation(reply, deterministic, language, catalogNames)) return deterministic;
  return rewritten;
}

async function finishSellerReply(input: {
  reply: string;
  text: string;
  turns: ConversationTurn[];
  catalog: BotProduct[];
  photoNote?: string | null;
  context?: ConversationContext;
  order: SellerOrder | null;
  handoff: Handoff | null;
  complete?: ((request: { system: string; user: string }) => Promise<string | null>) | null;
  websiteAlreadySentToday?: boolean;
}): Promise<SellerResult> {
  const language = replyLanguageForChat(input.text, input.turns);
  let reply = stripNameAndPaymentAsks(input.reply);
  reply = stripUnconfirmedMaterial(reply, input);
  if (reply !== STAFF_LINE && !input.handoff) {
    reply = await translateReplyWithModel(
      reply,
      language,
      input.catalog.map((product) => product.name),
      input.complete ?? null,
    );
    if (
      language === "mn"
      && /[A-Za-z]/.test(reply)
      && !/[А-Яа-яЁёӨөҮү]/.test(reply)
      && (replyNeedsTranslation(reply, "mn") || looksLikeEnglishReply(reply))
    ) {
      return staff([input.photoNote, input.text].filter(Boolean).join("\n").slice(0, 300) || "зураг");
    }
  }
  if (reply !== STAFF_LINE) {
    reply = ensureOpeningGreeting(reply, language, input.turns);
  }
  const shaped = shapeCustomerReply({
    reply,
    text: input.text,
    turns: input.turns,
    order: input.order,
    handoff: input.handoff,
    language,
    websiteAlreadySentToday: input.websiteAlreadySentToday === true,
  });
  return {
    reply: shaped.reply,
    handoff: shaped.handoff,
    order: input.order,
    intent: shaped.handoff ? "handoff" : "availability",
  };
}

function replaceBluntAsk(reply: string) {
  return reply
    .split(SOFT_ORDER_CTA)
    .map((chunk) => chunk.replaceAll(DIRECT_ADDRESS_ASK, SOFT_ORDER_CTA))
    .join(SOFT_ORDER_CTA);
}

function stripOrderAsks(reply: string) {
  return reply
    .replaceAll(SOFT_ORDER_CTA, "")
    .replaceAll(DIRECT_ADDRESS_ASK, "")
    .replaceAll(ORDER_SITE_LINE, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function stripOrderPitch(reply: string) {
  return stripOrderAsks(reply)
    .replaceAll(ORDER_WEBSITE, "")
    .replace(/Сайтаас ч захиалж болно:\s*/gi, "")
    .replace(/\s+([.,])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/\.\s*\./g, ".")
    .trim();
}

export function customerAlreadySawPrice(turns: { role: string; text: string }[]) {
  return turns.some((turn) => turn.role === "bot" && amountsIn(turn.text).some(amount => amount > OUTSIDE_A_ZONE_DELIVERY_FEE));
}

function stripHandoffSalesPitch(reply: string) {
  return stripWebsiteLink(
    reply
      .replaceAll(SOFT_ORDER_CTA, "")
      .replaceAll(DIRECT_ADDRESS_ASK, "")
      .replace(/If you want to order, please leave your delivery address and phone number\.?/gi, "")
      .replace(/Please leave your delivery address and phone number\.?/gi, "")
      .replace(/Если хотите заказать, оставьте адрес доставки и номер телефона\.?/gi, "")
      .replace(/Оставьте адрес доставки и номер телефона\.?/gi, "")
      .replace(/주문하시려면 배송 주소와 전화번호를 남겨 주세요\.?/g, "")
      .replace(/배송 주소와 전화번호를 남겨 주세요\.?/g, "")
      .replace(/如果要订购，请留下送货地址和电话号码。?/g, "")
      .replace(/请留下送货地址和电话号码。?/g, "")
      .replace(/注文する場合は、配送先住所と電話番号を残してください。?/g, "")
      .replace(/配送先住所と電話番号を残してください。?/g, "")
      .replace(/\s{2,}/g, " ")
      .trim(),
  );
}

function finalizeShapedReply(
  reply: string,
  handoff: Handoff | null,
  websiteAlreadySent: boolean,
) {
  let next = reply;
  if (handoff || next.includes(STAFF_LINE)) next = stripHandoffSalesPitch(next);
  if (websiteAlreadySent) next = stripWebsiteLink(next);
  next = cleanReplyPunctuation(next.replace(/\s{2,}/g, " ").trim());
  if (!next) next = stripWebsiteLink(reply).trim() || reply.trim();
  return { reply: next, handoff };
}

export function shapeCustomerReply(input: {
  reply: string;
  text: string;
  turns: ConversationTurn[];
  order: SellerOrder | null;
  handoff: Handoff | null;
  language?: string;
  websiteAlreadySentToday?: boolean;
}) {
  const language = input.language ?? "mn";
  const websiteAlreadySent = input.websiteAlreadySentToday === true;
  const softAsk = language === "mn" ? SOFT_ORDER_CTA : orderAskFor(language as "en", false);
  const directAsk = language === "mn" ? DIRECT_ADDRESS_ASK : orderAskFor(language as "en", true);
  const siteLine = language === "mn" ? ORDER_SITE_LINE : orderSiteLineFor(language as "en", ORDER_WEBSITE);
  let reply = formatBareTugrik(input.reply);
  if (language !== "mn") {
    reply = reply
      .replaceAll(SOFT_ORDER_CTA, softAsk)
      .replaceAll(DIRECT_ADDRESS_ASK, directAsk)
      .replaceAll(ORDER_SITE_LINE, siteLine);
  }
  if (reply.trim() === STAFF_LINE) {
    return finalizeShapedReply(reply, input.handoff, websiteAlreadySent);
  }
  if (input.order?.phone && input.order.address) {
    const stripped = stripOrderAsks(reply)
      .replaceAll(softAsk, "")
      .replaceAll(directAsk, "")
      .replaceAll(siteLine, "")
      .trim();
    return finalizeShapedReply(
      stripped || orderThanksFor(language as "mn"),
      input.handoff,
      websiteAlreadySent,
    );
  }
  if (input.handoff) return finalizeShapedReply(reply, input.handoff, websiteAlreadySent);

  // A previous "buy" must not turn every future question into an order.
  const explicit = customerExplicitlyOrdering(input.text, []) || /\bi want to order\b/i.test(input.text);
  const sawPrice = customerAlreadySawPrice(input.turns);
  const wantsInstructions = orderInstructionsRequested(input.text);
  const clarifyFirst = /[?？]\s*$/.test(reply) && /өнгө|загвар|ширхэг|black|green|which|what color/i.test(reply);
  if (clarifyFirst || !(explicit || wantsInstructions)) {
    const wantsLink = /сайт|линк|холбоос|website|link|site|sait/i.test(input.text);
    const answer = stripHandoffSalesPitch(reply)
      .replaceAll(softAsk.replace(/[.。]$/, ""), "")
      .replaceAll(directAsk.replace(/[.。]$/, ""), "").trim();
    const clean = wantsLink && !websiteAlreadySent ? [answer, siteLine].filter(Boolean).join(" ") : answer;
    return finalizeShapedReply(clean || askWhichProductFor(language as "mn", false), null, websiteAlreadySent);
  }
  let next = explicit
    ? reply.replaceAll(softAsk, directAsk).replaceAll(SOFT_ORDER_CTA, DIRECT_ADDRESS_ASK)
    : replaceBluntAsk(reply);
  if (language !== "mn") {
    next = next.replaceAll(SOFT_ORDER_CTA, softAsk).replaceAll(DIRECT_ADDRESS_ASK, directAsk);
  }
  next = dedupeOrderAsks(next, softAsk, directAsk, explicit);
  if (!sawPrice && /₮/.test(next)) {
    return finalizeShapedReply(
      stripOrderPitch(removeOrderAsk(removeOrderAsk(next, softAsk, directAsk), directAsk, softAsk)).replaceAll(siteLine, "").trim(),
      input.handoff,
      websiteAlreadySent,
    );
  }
  if (!sawPrice) {
    const mentionsOrder = hasOrderAsk(next, softAsk, directAsk);
    if (!websiteAlreadySent && mentionsOrder && !next.includes(ORDER_WEBSITE)) {
      next = `${ensureSentenceEnd(next, language)} ${siteLine}`;
    }
    return finalizeShapedReply(next, input.handoff, websiteAlreadySent);
  }
  if (explicit && !hasOrderAsk(next, directAsk, DIRECT_ADDRESS_ASK)) {
    next = appendOrderAsk(next, directAsk, language);
  }
  if (!explicit && !hasOrderAsk(next, softAsk, SOFT_ORDER_CTA)) {
    next = appendOrderAsk(next, softAsk, language);
  }
  next = dedupeOrderAsks(next, softAsk, directAsk, explicit);
  const mentionsOrder = hasOrderAsk(next, softAsk, directAsk);
  if (!websiteAlreadySent && mentionsOrder && !next.includes(ORDER_WEBSITE)) {
    next = `${ensureSentenceEnd(next, language)} ${siteLine}`;
  }
  return finalizeShapedReply(next, input.handoff, websiteAlreadySent);
}

function hasOrderAsk(reply: string, ...asks: string[]) {
  return asks.some((ask) => reply.includes(ask))
    || /хүргүүлэх хаяг,\s*утасны дугаараа үлдээ(?:гэ)?эрэй/i.test(reply)
    || /delivery address and phone number/i.test(reply)
    || /배송 주소와 전화번호/.test(reply);
}

function ensureSentenceEnd(reply: string, language: string) {
  const trimmed = reply.replace(/\s+$/, "");
  if (/[.!?。！？]$/.test(trimmed)) return trimmed;
  return `${trimmed}${language === "zh" || language === "ja" ? "。" : "."}`;
}

function appendOrderAsk(reply: string, ask: string, language = "mn") {
  const trimmed = reply.replace(/\s+$/, "");
  if (/[?!？]$/.test(trimmed)) return `${trimmed} ${ask}`;
  if (/[。]$/.test(trimmed)) return `${trimmed}${ask}`;
  return `${ensureSentenceEnd(trimmed, language)} ${ask}`;
}

function dedupeOrderAsks(reply: string, softAsk: string, directAsk: string, explicit: boolean) {
  let next = reply;
  if (explicit) {
    next = next
      .replace(/Та захиалах бол\s+хүргүүлэх хаяг,\s*утасны дугаараа үлдээ(?:гэ)?эрэй\.?/gi, directAsk)
      .replaceAll(softAsk, directAsk)
      .replaceAll(SOFT_ORDER_CTA, DIRECT_ADDRESS_ASK);
  }
  if (hasStandaloneAsk(next, directAsk, softAsk) || hasStandaloneAsk(next, DIRECT_ADDRESS_ASK, SOFT_ORDER_CTA)) {
    next = removeOrderAsk(next, softAsk, directAsk).replaceAll(SOFT_ORDER_CTA, "");
  }
  for (const ask of [softAsk, directAsk, SOFT_ORDER_CTA, DIRECT_ADDRESS_ASK]) {
    while (next.includes(`${ask} ${ask}`)) next = next.replace(`${ask} ${ask}`, ask);
  }
  return next.replace(/\s{2,}/g, " ").trim();
}

function hasStandaloneAsk(reply: string, ask: string, container: string) {
  if (!reply.includes(ask)) return false;
  if (container.includes(ask)) return reply.replaceAll(container, "").includes(ask);
  return true;
}

function removeOrderAsk(reply: string, ask: string, container: string) {
  if (container.includes(ask) && reply.includes(container)) {
    return reply.replaceAll(container, "\u0000").replaceAll(ask, "").replaceAll("\u0000", container);
  }
  return reply.replaceAll(ask, "");
}

function cleanReplyPunctuation(reply: string) {
  return reply
    .replace(/\?\./g, "?")
    .replace(/!\./g, "!")
    .replace(/。\./g, "。")
    .replace(/。。+/g, "。");
}

async function unclearWithoutModel(input: {
  text: string;
  catalog: BotProduct[];
  turns?: ConversationTurn[];
  photoNote?: string | null;
  context?: ConversationContext;
  complete?: ((request: { system: string; user: string }) => Promise<string | null>) | null;
  websiteAlreadySentToday?: boolean;
}) {
  if (photoWasUnidentified(input.photoNote ?? null) && !input.text.trim()) {
    return await finishSellerReply({
      reply: askPhotoModelFor(replyLanguageForChat(input.text, input.turns ?? [])),
      complete: input.complete ?? null,
      text: input.text,
      turns: input.turns ?? [],
      catalog: input.catalog,
      photoNote: input.photoNote,
      context: input.context,
      order: null,
      handoff: null,
      websiteAlreadySentToday: input.websiteAlreadySentToday === true,
    });
  }
  if (shouldAskWhichProduct(input) || isUnclearCustomerMessage(input.text)) {
    return askWhichProduct(input.turns ?? [], input.text);
  }
  return null;
}

function refundOrReturnDecision(reply: string) {
  return /(буцааж өгнө|буцаалт хийнэ|refund(?:ed)?|мөнгө(?:ийг)? буцаа|солиод өгнө)/i.test(reply);
}

export function wantsIntroduction(text: string) {
  return !text.trim() || isDanglingWatchReference(text) || isGenericAdPrompt(text)
    || /^(?:price|how much|үнэ нь|хэдийн бэ|хэд вэ|үнэ хэд байна)$/.test(normalizeCustomerText(text));
}

type SellerInput = {
  sharedPost?: boolean;
  text: string;
  catalog: BotProduct[];
  turns?: ConversationTurn[];
  photoNote?: string | null;
  context?: ConversationContext;
  ownerExamples?: OwnerReplyExample[];
  complete: ((request: { system: string; user: string }) => Promise<string | null>) | null;
  websiteAlreadySentToday?: boolean;
  now?: number;
  newMedia?: boolean;
  draft?: Draft;
};

async function generateSellerReply(input: SellerInput): Promise<SellerResult> {
  const summary = [input.photoNote, input.text].filter(Boolean).join("\n").slice(0, 300) || "зураг";
  const turns = input.turns ?? [];
  const websiteSentToday = input.websiteAlreadySentToday === true
    || websiteAlreadySentToday(turns, input.now ?? Date.now());
  const recommendation = budgetReply(input.text, input.catalog);
  if (recommendation) {
    return { reply: ensureOpeningGreeting(recommendation, "mn", turns), intent: "availability", handoff: null, order: null };
  }
  const question = normalizeCustomerText(input.text);
  let direct = "";
  if (isDeliveryQuestion(input.text)) {
    const name = photoIsIdentified(input.photoNote) ? watchNameFromPhotoNote(input.photoNote ?? null) : null;
    direct = (name ? `Тийм ээ, пост дээрх ${name} цагийг хүргэж өгнө. ` : "Тийм ээ, хүргэлттэй. ") + DELIVERY_ANSWER;
  } else if (/^(?:өөр )?хэмжээтэй(?: нь)? (?:байдаг|байгаа|байна) (?:уу|юу)$/.test(question)) {
    direct = "Та бугуйвчны уртыг асууж байна уу, эсвэл цагны их биеийн диаметрийг үү?";
  } else if (/^(?:баттай )?цэвэр ган (?:байна уу|байгаа юу|байгаа ээ|мөн үү)$/.test(question)) {
    const model = productHint(input);
    if (model && hasConfirmedWatchMaterial(model)) {
      direct = "Тийм ээ, энэ загварын их бие 904L зэвэрдэггүй гангаар хийгдсэн.";
    } else if (!model) direct = "TOMI, Casio, Tissot PRX, Omega, Rolex, BOSS загваруудын их бие 904L зэвэрдэггүй гангаар хийгдсэн.";
  }
  if (direct) return finishSellerReply({ ...input, turns, reply: direct, handoff: null, order: null, websiteAlreadySentToday: websiteSentToday });
  if (shouldAskWhichProduct(input)) return askWhichProduct(turns, input.text);
  const identifiedNow = wantsIntroduction(input.text) ? directIntroFromPhoto(input.photoNote, input.catalog) : null;
  if (input.sharedPost && (!input.text.trim() || isDanglingWatchReference(input.text))) {
    return finishSellerReply({ ...input, turns, reply: identifiedNow ?? ASK_PHOTO_MODEL, handoff: null, order: null, websiteAlreadySentToday: websiteSentToday });
  }
  if (!input.complete) {
    if (identifiedNow) {
      return await finishSellerReply({
        reply: identifiedNow,
        text: input.text,
        turns,
        catalog: input.catalog,
        photoNote: input.photoNote,
        context: input.context,
        order: null,
        handoff: null,
        complete: input.complete,
        websiteAlreadySentToday: websiteSentToday,
      });
    }
    return await unclearWithoutModel({ ...input, turns, complete: input.complete, websiteAlreadySentToday: websiteSentToday }) ?? staff(summary);
  }
  const knowledge = loadVaultKnowledge();
  const ownerExamples = input.ownerExamples ?? [];
  const request = {
    system: sellerSystemPrompt(knowledge, ownerExamples),
    user: sellerUserPayload({
      text: input.text,
      turns: input.turns ?? [],
      catalog: input.catalog,
      photoNote: input.photoNote,
      context: input.context,
      ownerExamples,
      websiteAlreadySentToday: websiteSentToday,
    }),
  };
  let raw: string | null = null;
  try {
    raw = await input.complete(request);
  } catch (error) {
    console.warn("[instagram] seller reply failed", error instanceof Error ? error.message : "error");
    if (identifiedNow && isDanglingWatchReference(input.text)) {
      return finishSellerReply({ ...input, turns, reply: identifiedNow, handoff: null, order: null, websiteAlreadySentToday: websiteSentToday });
    }
    return await unclearWithoutModel({ ...input, turns, complete: input.complete, websiteAlreadySentToday: websiteSentToday }) ?? staff(summary);
  }
  const parsed = parseSellerJson(raw);
  const identifiedReply = identifiedNow;
  const identifiedName = watchNameFromPhotoNote(input.photoNote ?? null);
  if (!parsed) {
    if (identifiedReply) {
      return await finishSellerReply({
        reply: identifiedReply,
        text: input.text,
        turns,
        catalog: input.catalog,
        photoNote: input.photoNote,
        context: input.context,
        order: null,
        handoff: null,
        complete: input.complete,
        websiteAlreadySentToday: websiteSentToday,
      });
    }
    return await unclearWithoutModel({ ...input, turns, complete: input.complete, websiteAlreadySentToday: websiteSentToday }) ?? staff(summary);
  }
  const allowed = allowedPrices(knowledge, input.catalog);
  const modelReply = expandAllowedThousands(parsed.reply, allowed);
  const blocked = guardSellerReply(modelReply, allowed, summary);
  const formatted = formatBareTugrik(modelReply);
  const modelCoversWatch = Boolean(
    identifiedReply
    && identifiedName
    && !blocked
    && replyStatesIdentifiedWatch(formatted, identifiedName),
  );
  if (identifiedReply && !modelCoversWatch) {
    return await finishSellerReply({
      reply: identifiedReply,
      text: input.text,
      turns,
      catalog: input.catalog,
      photoNote: input.photoNote,
      context: input.context,
      order: null,
      handoff: null,
      complete: input.complete,
      websiteAlreadySentToday: websiteSentToday,
    });
  }
  if (blocked) return blocked;
  if (refundOrReturnDecision(modelReply)) return staff(summary);
  const language = replyLanguageForChat(input.text, turns);
  const latin = groundedLatinReply(modelReply, input.catalog, language);
  if (latin) {
    if (latin === ASK_WHICH_PRODUCT) return askWhichProduct(turns, input.text);
    return await finishSellerReply({
      reply: latin,
      text: input.text,
      turns,
      catalog: input.catalog,
      photoNote: input.photoNote,
      context: input.context,
      order: null,
      handoff: null,
      complete: input.complete,
      websiteAlreadySentToday: websiteSentToday,
    });
  }
  const hint = productHint(input);
  const clarification = prematureClarification({
    text: input.text,
    photoNote: input.photoNote,
    reply: modelReply,
    catalog: input.catalog,
    hint,
    turns,
  });
  if (clarification) {
    return await finishSellerReply({
      reply: clarification,
      text: input.text,
      turns,
      catalog: input.catalog,
      photoNote: input.photoNote,
      context: input.context,
      order: null,
      handoff: null,
      complete: input.complete,
      websiteAlreadySentToday: websiteSentToday,
    });
  }
  let handoff = parsed.handoff;
  const order = parsed.order;
  if ((isUnclearCustomerMessage(input.text) || isGenericAdPrompt(input.text)) && handoff && !isAgreedStaffCase(input.text, input.catalog, hint)) {
    return askWhichProduct(turns, input.text);
  }
  // A model cannot submit or confirm an order. The outer turn validates
  // extracted fields against this customer's own message and live item.
  if (handoff?.reason === "manual_order") handoff = null;
  if (modelReply === STAFF_LINE && !handoff) handoff = { reason: "unanswered", summary };
  return await finishSellerReply({
    reply: modelReply,
    text: input.text,
    turns,
    catalog: input.catalog,
    photoNote: input.photoNote,
    context: input.context,
    order,
    handoff,
    complete: input.complete,
    websiteAlreadySentToday: websiteSentToday,
  });
}

export { SELLER_TEMPERATURE };

function afterPrice(reply: string, turns: ConversationTurn[]) {
  if (!amountsIn(reply).some(value => value > OUTSIDE_A_ZONE_DELIVERY_FEE)) return reply;
  if (customerAlreadySawPrice(turns)) {
    return /[А-Яа-яӨөҮү]/.test(reply) ? reply : reply.replace(/(\d[\d,]*₮)/, "үнэ нь $1");
  }
  if (/дууссан|захиалгаар|үлдэгдэлгүй|урьдчилсан захиалга/.test(reply)) return reply;
  const details: string[] = [];
  if (!/А бүсэд (?:хүргэлт үнэгүй|үнэгүй хүргэлт)/i.test(reply)) details.push("Хотын А бүсэд хүргэлт үнэгүй.");
  if (!amountsIn(reply).includes(OUTSIDE_A_ZONE_DELIVERY_FEE)) details.push("А бүсээс гадуур 8,000₮.");
  if (!/цагаа? (?:тохир|товл)|цагийг.{0,12}тохир/i.test(reply)) details.push("Хүргэлтийн цагаа тохирч болно.");
  return [reply, ...details].join(" ");
}

function identifiedOfferProduct(input: {
  reply: string;
  catalog: BotProduct[];
  photoNote?: string | null;
  product?: BotProduct;
  current: ConversationContext;
}) {
  if (input.product) return input.product;
  if (input.current.currentProductId) {
    const remembered = input.catalog.find((item) => item.id === input.current.currentProductId);
    if (remembered) return remembered;
  }
  const named = input.catalog.filter((item) => input.reply.includes(item.name));
  if (named.length === 1) return named[0];
  const photo = photoIsIdentified(input.photoNote) ? watchNameFromPhotoNote(input.photoNote ?? null) : null;
  if (!photo) return undefined;
  const hits = input.catalog.filter((item) => normalizeText(item.name) === normalizeText(photo));
  return hits.length === 1 ? hits[0] : undefined;
}

function markMediaOffer(context: ConversationContext, productId: number) {
  context.confirmed.mediaOfferAsked = 1;
  context.confirmed.mediaOfferPending = 1;
  context.confirmed.mediaOfferProductId = productId;
}

function withMediaOffer(result: SellerResult, input: {
  text: string;
  turns: ConversationTurn[];
  catalog: BotProduct[];
  photoNote?: string | null;
  language: string;
  product?: BotProduct;
  variant?: BotVariant;
  current: ConversationContext;
}): SellerResult {
  const context = result.context ?? input.current;
  if (replyHasMediaOffer(result.reply) && !result.handoff) {
    const offered = identifiedOfferProduct({ ...input, reply: result.reply, current: context });
    if (offered) markMediaOffer(context, offered.id);
    return { ...result, context };
  }
  if (
    input.language !== "mn"
    || result.handoff
    || result.media
    || result.order
    || result.intent === "pictures"
    || result.intent === "handoff"
    || result.intent === "out_of_stock"
    || result.intent === "order_details"
    || result.intent === "watch_overview"
    || result.intent === "gift_budget"
    || result.reply.includes(STAFF_LINE)
    || result.reply.includes(DAMAGE_PHOTO_ASK)
    || result.reply.includes(GIFT_BUDGET_ASK)
    || /[?？]\s*$/.test(result.reply)
    || customerExplicitlyOrdering(input.text, [])
    || mediaOfferAlreadyAsked(input.turns, context)
    || mediaAlreadySentInChat(input.turns, context)
    || !amountsIn(result.reply).some((amount) => amount > OUTSIDE_A_ZONE_DELIVERY_FEE)
  ) {
    return { ...result, context };
  }
  const offered = identifiedOfferProduct({ ...input, reply: result.reply, current: context });
  if (!offered || !productHasCatalogMedia(offered, input.variant)) return { ...result, context };
  markMediaOffer(context, offered.id);
  const reply = /[.!?。！？]$/.test(result.reply.trim())
    ? `${result.reply.trim()} ${MEDIA_OFFER_QUESTION}`
    : `${result.reply.trim()}. ${MEDIA_OFFER_QUESTION}`;
  return { ...result, reply, context };
}

function skipClosingReply(context?: ConversationContext): SellerResult {
  return { reply: "", skipSend: true, intent: "closing", handoff: null, order: null, context };
}

function thanksClosingReply(language: CustomerLanguage, turns: ConversationTurn[], context?: ConversationContext): SellerResult {
  return {
    reply: ensureOpeningGreeting(THANKS_REPLY, language, turns),
    intent: "thanks",
    handoff: null,
    order: null,
    context,
  };
}

function suppressShopRestatement(input: SellerInput, result: SellerResult): SellerResult {
  if (result.skipSend || result.handoff || result.media || result.order) return result;
  if (customerHasRealQuestion(input.text) || /[?？]/.test(result.reply)) return result;
  if (!restatesRecentShopTurn(result.reply, input.turns ?? [])) return result;
  const turns = input.turns ?? [];
  const language = replyLanguageForChat(input.text, turns);
  if (closingKind(input.text) === "thanks") {
    return thanksClosingReply(language, turns, result.context ?? input.context);
  }
  return skipClosingReply(result.context ?? input.context);
}

async function runAiSellerTurnBody(input: SellerInput): Promise<SellerResult> {
  const turns = input.turns ?? [];
  const overview = watchOverview(input);
  if (overview) return overview;
  if (input.context?.lastIntent === "watch_overview" && !input.newMedia && !input.photoNote
    && /^(?:авъя|авья|авмаар байна|захиалъя|захиална)$/.test(normalizeCustomerText(input.text))) {
    return { reply: "Аль загварыг нь авах вэ?", intent: "choose_watch", context: input.context, handoff: null, order: null };
  }
  const language = replyLanguageForChat(input.text, turns);
  const mn = language === "mn";
  const selection = sellerContext({
    ...input,
    turns: input.turns,
    photoName: photoIsIdentified(input.photoNote) ? watchNameFromPhotoNote(input.photoNote ?? null) : null,
  });
  const prefs = discussedPreferences({ text: input.text, turns: input.turns, context: selection.current });
  const colorHit = !namedModelInText(input.text)
    ? colorFollowUp({ text: input.text, catalog: input.catalog, turns: input.turns, context: selection.current })
    : null;
  if (colorHit?.product) {
    selection.current.currentProductId = colorHit.product.id;
    if (colorHit.variantColor) selection.current.selectedColor = colorHit.variantColor;
  }
  const current = selection.current;
  const product = colorHit?.product ?? selection.product;
  const variant = colorHit?.variantColor
    ? product?.variants.find((item) => item.color === colorHit.variantColor)
    : selection.variant;
  const turn = { ...input, context: current };
  const forced = forcedStaffTurn({ ...turn, newMedia: input.newMedia, turns });
  if (forced) return forced;
  const finish = (result: SellerResult) => withMediaOffer(result, {
    text: input.text,
    turns,
    catalog: input.catalog,
    photoNote: input.photoNote,
    language,
    product: colorHit?.product ?? selection.product ?? product,
    variant,
    current,
  });
  if (mn && lastBotAskedMediaOffer(turns, current) && customerAcceptsMediaOffer(input.text)) {
    const offerId = typeof current.confirmed.mediaOfferProductId === "number"
      ? current.confirmed.mediaOfferProductId
      : current.currentProductId;
    const offered = input.catalog.find((item) => item.id === offerId) ?? product;
    delete current.confirmed.mediaOfferPending;
    if (offered) {
      current.currentProductId = offered.id;
      const kind = sendableMediaKind(offered, variant, current.selectedColor) ?? "both";
      const mediaSelection = {
        ...selection,
        current,
        product: offered,
        unexplained: false,
        specified: true,
        ambiguousColor: offered.variants.length > 1 && !variant,
      };
      const accepted = catalogMediaReply(mediaRequestText(kind), mediaSelection, turns);
      if (accepted?.missing) return staff(input.text);
      if (accepted?.reply) {
        return {
          reply: accepted.reply, media: accepted.media, intent: "pictures", handoff: null, order: null, context: current,
        };
      }
    }
  } else {
    delete current.confirmed.mediaOfferPending;
  }
  const media = catalogMediaReply(input.text, selection, turns);
  if (media?.missing) return staff(input.text);
  if (media?.reply) return {
    reply: media.reply, media: media.media, intent: "pictures", handoff: null, order: null, context: current,
  };
  const simple = (line: string, intent = "availability"): SellerResult => ({
    reply: ensureOpeningGreeting(line, language, turns), intent, handoff: null, order: null, context: current,
  });
  if (mn && !input.newMedia && !input.photoNote && !/[?？]/.test(input.text) && normalizeCustomerText(input.text) === "тийм") {
    return simple("За 😊", "acknowledgement");
  }
  if (mn && customerWillDecideLater(input.text)) {
    return finish(simple("Тэгээрэй 😊", "decide_later"));
  }
  if (turns.length && !input.newMedia && !input.photoNote) {
    const closing = closingKind(input.text);
    if (closing === "filler" || closing === "ack") return skipClosingReply(current);
    if (closing === "thanks") return thanksClosingReply(language, turns, current);
  }
  const brandQuestion = brandInText(input.text) ?? (typeof current.confirmed.discussedBrand === "string" ? current.confirmed.discussedBrand : null);
  if (mn && asksBrandWideStock(input.text, input.catalog) && brandQuestion) {
    return finish(simple(brandStockReply(brandQuestion, input.catalog), "availability"));
  }
  if (mn && colorHit && !customerExplicitlyOrdering(input.text, []) && !changedOrder(input.text)) {
    if (colorHit.reply) return finish(simple(colorHit.reply, colorHit.inStock ? "availability" : "out_of_stock"));
    if (colorHit.product && colorHit.inStock) {
      const colorPrice = colorHit.product.variants.find((item) => item.color === colorHit.variantColor)?.price
        ?? colorHit.product.price;
      if (colorPrice) {
        return finish(simple(afterPrice(colorHit.product.name + (colorHit.variantColor && !colorHit.product.name.toLowerCase().includes(colorHit.variantColor.toLowerCase())
          ? " · " + colorHit.variantColor : "") + " " + formatMnt(colorPrice) + ". " + confirmedWatchBlurb(colorHit.product.name) + ".", turns)));
      }
    }
  }
  const giftAdvice = prefs.gift || asksWhichIsBetter(input.text) || current.confirmed.giftAdviceAsked === 1;
  const budgetFromAsk = current.confirmed.giftBudgetAsked === 1 ? spokenBudgetAmount(input.text) : null;
  if (budgetFromAsk) {
    current.budget = budgetFromAsk;
    current.confirmed.minBudget = 0;
  }
  const knownBudget = current.budget
    ?? watchBudget(input.text)?.max
    ?? turns.filter((item) => item.role === "customer").map((item) => watchBudget(item.text)?.max).find((value) => value != null)
    ?? budgetFromAsk
    ?? null;
  if (mn && giftAdvice && !product && !namedModelInText(input.text) && !asksBrandWideStock(input.text)) {
    current.confirmed.giftAdviceAsked = 1;
    if (prefs.gift) current.confirmed.purpose = "gift";
    const preferenceKnown = Boolean(prefs.brand || prefs.color || knownBudget);
    if (!preferenceKnown && current.confirmed.giftBudgetAsked !== 1) {
      current.confirmed.giftBudgetAsked = 1;
      return simple(GIFT_BUDGET_ASK, "gift_budget");
    }
    const suggestion = giftRecommendation({
      catalog: input.catalog,
      brand: prefs.brand,
      color: prefs.color,
      budgetMax: knownBudget,
    });
    if (suggestion) {
      const picked = input.catalog.find((item) => suggestion.startsWith(item.name));
      if (picked) current.currentProductId = picked.id;
      return finish(simple(suggestion.includes("₮") ? afterPrice(suggestion, turns) : suggestion, "availability"));
    }
  }
  const price = variant?.price ?? product?.price;
  const askPrice = /үнэ|хэд (?:вэ|бэ)|how much|price/i.test(normalizeCustomerText(input.text));
  const inStock = product && isPurchasable(product) && (variant
    ? variant.availability === "IN_STOCK" && variant.sizes.some(s => s.stock > 0)
    : product.availability === "IN_STOCK" && (product.variants.length === 0 ||
      product.variants.some(v => v.availability === "IN_STOCK" && v.sizes.some(s => s.stock > 0))));
  const ordering = customerExplicitlyOrdering(input.text, []) && !changedOrder(input.text);
  if (mn && product && selection.ambiguousColor && (ordering || (askPrice && product.variants.some(v => v.price && v.price !== price)))) {
    return finish(simple("Та " + product.name + " загварын аль өнгийг сонирхож байна вэ?", "color"));
  }
  if (mn && product && !inStock && (askPrice || ordering || wantsIntroduction(input.text) || /бэлэн|байгаа/.test(normalizeCustomerText(input.text)))) {
    const preorder = product.listingStatus === "available" && (variant?.availability ?? product.availability) === "PREORDER";
    return finish(simple(product.name + (variant ? " · " + variant.color : "") +
      (preorder ? " урьдчилсан захиалгаар авах боломжтой." : " одоогоор бэлэн алга байна."), "out_of_stock"));
  }
  const priced = (line: string) => {
    const offer = activeGift(input.catalog, product?.id, input.now ?? Date.now());
    if (offer && product && inStock && !selection.ambiguousColor && current.confirmed.lastGift !== offer.id
      && price && amountsIn(line).includes(price)) {
      current.confirmed.lastGift = offer.id;
      current.confirmed.lastGiftProductId = product.id;
      line += " " + offer.text;
    }
    return afterPrice(line, turns);
  };

  const recent = turns.slice(-4).filter(t => t.createdAt == null ||
    (input.now ?? Date.now()) - new Date(t.createdAt).getTime() < 24 * 60 * 60 * 1000);
  const requested = ordering || customerExplicitlyOrdering("", recent)
    || recent.some(t => t.role === "bot" && hasOrderAsk(t.text, DIRECT_ADDRESS_ASK, SOFT_ORDER_CTA));
  // Explicit contact fields can be handled without passing them to the model.
  const explicitContact = explicitOrderAddress(input.text)
    || /^(?:(?:утас|utas|phone)\s*[:\-]?\s*)?(?:\+?976[ -]?)?[5-9]\d{3}[ -]?\d{4}$/i.test(input.text.trim());
  if (mn && explicitContact && !changedOrder(input.text) && !/[?？]/.test(input.text)) {
    const verified = collectOrderDetails(input.text, selection, input.draft, null, requested);
    if (verified?.handoff && (!inStock || !price)) return staff(input.text, price ? "out_of_stock" : "unanswered");
    if (verified) return finish({ ...verified, reply: ensureOpeningGreeting(verified.reply, language, turns), context: current });
  }

  // A confirmed live product can answer a price question even during an
  // inference outage. No guessing from an old price or another SKU.
  let unavailable = !input.complete;
  const complete = input.complete;
  const result = await generateSellerReply({
    ...turn,
    complete: complete ? async request => {
      try {
        const answer = await complete(request);
        if (!answer) unavailable = true;
        return answer;
      } catch (error) {
        unavailable = true;
        throw error;
      }
    } : null,
  });
  const amount = amountsIn(result.reply).filter(value => value > OUTSIDE_A_ZONE_DELIVERY_FEE);
  const budget = watchBudget(input.text);
  const offline = unavailable && result.handoff?.reason === "unanswered";
  if (mn && product && price && inStock && !selection.ambiguousColor && !budget) {
    const label = product.name + (variant ? " · " + variant.color : "");
    const wrongPrice = amount.length === 1 && amount[0] !== price && (askPrice || result.reply.includes(product.name));
    const priceWasQuoted = turns.some(t => t.role === "bot" && amountsIn(t.text).includes(price));
    if (wrongPrice || (offline && (askPrice || (ordering && !priceWasQuoted)))) {
      return finish(simple(priced(label + " — " + formatMnt(price) + ".")));
    }
    if (offline && ordering && priceWasQuoted && !/\d{4}|хаяг|hayag|hayg/i.test(input.text) && !input.draft?.awaiting) {
      const sentSite = input.websiteAlreadySentToday || websiteAlreadySentToday(turns, input.now);
      return finish(simple(DIRECT_ADDRESS_ASK + (sentSite ? "" : " " + ORDER_SITE_LINE), "order_details"));
    }
  }
  if (mn && !changedOrder(input.text) && (!result.handoff || result.handoff.reason === "unanswered")) {
    const details = collectOrderDetails(input.text, selection, input.draft, result.order, requested);
    if (details?.handoff && (!inStock || !price)) return staff(input.text, price ? "out_of_stock" : "unanswered");
    if (details) return finish({ ...details, reply: ensureOpeningGreeting(details.reply, language, turns), context: current });
  }
  if (result.order?.phone || result.order?.address) return staff(input.text);
  if (!inStock && product && /бэлэн байна|in stock/i.test(result.reply)) return staff(input.text, "out_of_stock");
  let reply = mn && !result.handoff && !budget ? priced(result.reply) : result.reply;
  if (mn && !result.handoff) {
    const brand = prefs.brand ?? brandInText(input.text);
    const stockFix = truthfulStockReply(reply, input.catalog, brand);
    if (stockFix) reply = ensureOpeningGreeting(stockFix, language, turns);
    if (startingFromPrice(reply) || menuQuestion(reply)) {
      const suggestion = giftRecommendation({ catalog: input.catalog, brand, color: prefs.color, budgetMax: current.budget });
      if (suggestion) reply = ensureOpeningGreeting(afterPrice(suggestion, turns), language, turns);
    }
    if (prefs.color && !prefs.explicitModelAfterColor && replyContradictsColor(reply, prefs.color, input.catalog, brand)) {
      const hit = colorFollowUp({
        text: prefs.color === "black" ? "хар өнгө" : prefs.color,
        catalog: input.catalog,
        turns: input.turns,
        context: current,
      });
      if (hit?.product && hit.inStock) {
        const colorPrice = hit.product.price;
        reply = ensureOpeningGreeting(afterPrice(`${hit.product.name} ${formatMnt(colorPrice)}. ${confirmedWatchBlurb(hit.product.name)}.`, turns), language, turns);
        current.currentProductId = hit.product.id;
      } else if (hit?.reply) {
        reply = ensureOpeningGreeting(hit.reply, language, turns);
      }
    }
  }
  return finish({ ...result, reply, order: null, context: current });
}

export async function runAiSellerTurn(input: SellerInput): Promise<SellerResult> {
  return suppressShopRestatement(input, await runAiSellerTurnBody(input));
}

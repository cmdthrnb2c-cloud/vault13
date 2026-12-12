import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { BotProduct } from "@/lib/instagram/catalog";
import { linePrice } from "@/lib/instagram/catalog";
import { isDanglingWatchReference } from "@/lib/instagram/burst";
import {
  DIRECT_ADDRESS_ASK,
  ORDER_SITE_LINE,
  ORDER_WEBSITE,
  SOFT_ORDER_CTA,
} from "@/lib/instagram/faq";
import { STAFF_HANDOFF, type Handoff, type HandoffReason } from "@/lib/instagram/handoff";
import { normalizeCustomerText } from "@/lib/instagram/latin";
import { formatMnt } from "@/lib/instagram/money";
import { SELLER_TEMPERATURE } from "@/lib/instagram/ai";
import type { ConversationContext, ConversationTurn } from "@/lib/instagram/types";

export const STAFF_LINE = STAFF_HANDOFF;
export const SELLER_SITE = ORDER_WEBSITE;
export const ASK_WHICH_WATCH = "Аль загвар болохыг хэлээч, эсвэл зургаа явуулаарай.";
export const ASK_PHOTO_MODEL = "Зургийг сайн таньсангүй. Ямар загвар болохыг бичээд өгөөч?";

const REASONS: HandoffReason[] = ["out_of_stock", "unknown_product", "manual_order", "human", "unanswered"];

export type SellerOrder = {
  model: string | null;
  name: string | null;
  phone: string | null;
  address: string | null;
  price: number | null;
};

export type SellerResult = {
  reply: string;
  handoff: Handoff | null;
  order: SellerOrder | null;
  intent: string;
};

let knowledgeCache: string | null = null;

export function loadVaultKnowledge() {
  if (knowledgeCache) return knowledgeCache;
  knowledgeCache = readFileSync(join(process.cwd(), "lib/instagram/knowledge/vault13.md"), "utf8");
  return knowledgeCache;
}

export function sellerSystemPrompt(knowledge: string) {
  return [
    "You are the person who sells watches for VAULT13 on Instagram DM.",
    "You write every customer reply yourself. Understand Mongolian Cyrillic, Mongolian Latin, English, and short names (Pepsi, Starbucks, PRX, Gold).",
    "Style: 1 or 2 short sentences, warm, natural Mongolian Cyrillic.",
    "When you talk about a watch, start with its full model name.",
    "You may ask one natural follow-up, such as Submariner Black or Green.",
    "Never invent a price, stock count, date, or spec.",
    "The section \"Latest owner-confirmed facts\" overrides any older line in this knowledge.",
    "Live catalog rows in the user message win over the knowledge file for price and stock.",
    "Conversation context and recent turns help resolve short follow-ups only. They are not new product facts; verify any product id against the live catalog and ask one clear question when the reference is uncertain.",
    "A visual-only match is uncertain: mention it as a possibility and ask the customer to confirm before item-specific details. A post caption that uniquely matches one live catalog item can identify the product they mean; answer price and availability from that catalog row without asking them to name it again. If the caption is ambiguous or has no catalog match, ask one focused question. Never infer facts outside the live catalog.",
    "Only Omega Seamaster Diver 300M is automatic. Casio and BOSS are quartz. Any other movement: hand off, do not guess.",
    "Never say эзэн. Never claim authenticity, оригинал, or жинхэнэ.",
    "Never mention prepayment. Never quote a delivery fee number.",
    "Payment is on delivery, cash or bank transfer. Give the bank account only when they ask how to transfer.",
    `The website is ${SELLER_SITE}. When you mention ordering, tell them they can also order there.`,
    "Write every price with a thousands separator, such as 300,000₮. Never write 300000₮.",
    "«ene baigaa yu», «энэ байгаа юу», and a photo that was not identified are not reasons to hand off. If the photo names a catalog watch, talk about that watch. If the model is still unknown, ask which model in one short sentence.",
    "Mhn, тийм, за, and ok after a model question only confirm the model. They have not decided to order.",
    `When they have not explicitly said they want to order (авъя, захиалъя), include this exact sentence once: ${SOFT_ORDER_CTA}`,
    `Use "${DIRECT_ADDRESS_ASK}" without "Та захиалах бол" only after they explicitly want to order.`,
    "If they already left a phone number and an address, do not ask for them again.",
    `If you do not know, set handoff and use this exact reply: ${STAFF_LINE}`,
    "Never send that staff sentence for an unidentified photo, a model confirmation, or a short «do you have this» message.",
    "Return JSON only: {\"reply\":\"...\",\"handoff\":null|{\"reason\":\"unanswered\"|\"unknown_product\"|\"out_of_stock\"|\"manual_order\"|\"human\"},\"order\":null|{\"model\":string|null,\"name\":string|null,\"phone\":string|null,\"address\":string|null,\"price\":number|null}}.",
    "",
    knowledge,
  ].join("\n");
}

export function sellerUserPayload(input: {
  text: string;
  turns: ConversationTurn[];
  catalog: BotProduct[];
  photoNote?: string | null;
  context?: ConversationContext;
}) {
  const catalog = input.catalog.slice(0, 40).map((product) => {
    const price = linePrice(product);
    return {
      name: product.name,
      price,
      ...(price ? { priceText: formatMnt(price) } : {}),
      stock: product.stock,
    };
  });
  return JSON.stringify({
    customerText: input.text.slice(0, 800),
    photo: input.photoNote ?? null,
    recentTurns: input.turns.slice(-10).map((turn) => ({
      role: turn.role,
      text: turn.text.slice(0, 300),
    })),
    conversationContext: input.context ? {
      ...(input.context.currentProductId ? { currentProductId: input.context.currentProductId } : {}),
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
  });
}

function staff(summary: string): SellerResult {
  return {
    reply: STAFF_LINE,
    handoff: { reason: "unanswered", summary: summary.slice(0, 300) },
    order: null,
    intent: "handoff",
  };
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
  }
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

export function guardSellerReply(reply: string, allowed: Set<number>, summary: string): SellerResult | null {
  if (/эзэн/i.test(reply)) return staff(summary);
  if (/урьдчилгаа|урьдчилж/i.test(reply)) return staff(summary);
  if (/(?:10|15|20)\s*[,.\s]?\s*000\s*₮/.test(reply)) return staff(summary);
  if (/оригинал|жинхэнэ|authentic|албан\s*ёсны/i.test(reply)) return staff(summary);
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

export function photoWasUnidentified(note: string | null) {
  if (!note || watchNameFromPhotoNote(note)) return false;
  return /watch was not identified/i.test(note);
}

export function customerExplicitlyOrdering(text: string, turns: { role: string; text: string }[]) {
  const said = [text, ...turns.filter((turn) => turn.role === "customer").map((turn) => turn.text)].join("\n");
  const normalized = normalizeCustomerText(said);
  return /(авъя|авья|авмаар|захиалъя|захиална|захиалая|\bbuy\b|i want to buy)/.test(normalized);
}

function customerAskedForStaff(text: string) {
  const normalized = normalizeCustomerText(text);
  return /(хүнтэй|хүнээр|эзэнтэй|оператор|operator|менежер|холбогд|холбооч|жинхэнэ|оригинал|authentic)/.test(normalized);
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
}) {
  if (input.reply.trim() !== STAFF_LINE || customerAskedForStaff(input.text)) return null;
  const named = watchNameFromPhotoNote(input.photoNote ?? null);
  if (named) return `${named} байж магадгүй байна. Энэ мөн үү?`;
  if (photoWasUnidentified(input.photoNote ?? null)) return ASK_PHOTO_MODEL;
  if (isDanglingWatchReference(input.text)) return ASK_WHICH_WATCH;
  return null;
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

export function shapeCustomerReply(input: {
  reply: string;
  text: string;
  turns: ConversationTurn[];
  order: SellerOrder | null;
  handoff: Handoff | null;
}) {
  const reply = formatBareTugrik(input.reply);
  if (reply.trim() === STAFF_LINE) return { reply, handoff: input.handoff };
  if (input.order?.phone && input.order.address) {
    const stripped = stripOrderAsks(reply);
    return {
      reply: stripped || "Баярлалаа, захиалгыг тань бүртгэлээ.",
      handoff: input.handoff,
    };
  }
  if (input.handoff) return { reply, handoff: input.handoff };

  const explicit = customerExplicitlyOrdering(input.text, input.turns);
  let next = explicit
    ? reply.replaceAll(SOFT_ORDER_CTA, DIRECT_ADDRESS_ASK)
    : replaceBluntAsk(reply);
  const talksPrice = /₮/.test(next);
  if (explicit && talksPrice && !next.includes(DIRECT_ADDRESS_ASK)) {
    next = `${next.replace(/[.\s]+$/, "")}. ${DIRECT_ADDRESS_ASK}`;
  }
  if (!explicit && talksPrice && !next.includes(SOFT_ORDER_CTA)) {
    next = `${next.replace(/[.\s]+$/, "")}. ${SOFT_ORDER_CTA}`;
  }
  const mentionsOrder = next.includes(SOFT_ORDER_CTA) || next.includes(DIRECT_ADDRESS_ASK);
  if (mentionsOrder && !next.includes(ORDER_WEBSITE)) {
    next = `${next.replace(/\s+$/, "")} ${ORDER_SITE_LINE}`;
  }
  return { reply: next.replace(/\s{2,}/g, " ").trim(), handoff: input.handoff };
}

export async function runAiSellerTurn(input: {
  text: string;
  catalog: BotProduct[];
  turns?: ConversationTurn[];
  photoNote?: string | null;
  context?: ConversationContext;
  complete: ((request: { system: string; user: string }) => Promise<string | null>) | null;
}): Promise<SellerResult> {
  const summary = [input.photoNote, input.text].filter(Boolean).join("\n").slice(0, 300) || "зураг";
  if (!input.complete) return staff(summary);
  const knowledge = loadVaultKnowledge();
  const request = {
    system: sellerSystemPrompt(knowledge),
    user: sellerUserPayload({
      text: input.text,
      turns: input.turns ?? [],
      catalog: input.catalog,
      photoNote: input.photoNote,
      context: input.context,
    }),
  };
  let raw: string | null = null;
  try {
    raw = await input.complete(request);
  } catch (error) {
    console.warn("[instagram] seller reply failed", error instanceof Error ? error.message : "error");
    return staff(summary);
  }
  const parsed = parseSellerJson(raw);
  if (!parsed) return staff(summary);
  const blocked = guardSellerReply(parsed.reply, allowedPrices(knowledge, input.catalog), summary);
  if (blocked) return blocked;
  const clarification = prematureClarification({
    text: input.text,
    photoNote: input.photoNote,
    reply: parsed.reply,
  });
  if (clarification) {
    return { reply: clarification, handoff: null, order: null, intent: "availability" };
  }
  let handoff = parsed.handoff;
  const order = parsed.order;
  if (order?.phone && order.address) {
    const note = [
      order.model,
      order.price ? `${order.price}₮` : null,
      order.name,
      order.phone,
      order.address,
    ].filter(Boolean).join(". ");
    handoff = { reason: "manual_order", summary: note.slice(0, 300) };
  }
  if (parsed.reply === STAFF_LINE && !handoff) handoff = { reason: "unanswered", summary };
  const shaped = shapeCustomerReply({
    reply: parsed.reply,
    text: input.text,
    turns: input.turns ?? [],
    order,
    handoff,
  });
  return {
    reply: shaped.reply,
    handoff: shaped.handoff,
    order,
    intent: shaped.handoff ? "handoff" : "availability",
  };
}

export { SELLER_TEMPERATURE };

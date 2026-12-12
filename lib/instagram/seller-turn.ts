import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { BotProduct } from "@/lib/instagram/catalog";
import { linePrice } from "@/lib/instagram/catalog";
import { STAFF_HANDOFF, type Handoff, type HandoffReason } from "@/lib/instagram/handoff";
import { SELLER_TEMPERATURE } from "@/lib/instagram/ai";
import type { ConversationContext, ConversationTurn } from "@/lib/instagram/types";

export const STAFF_LINE = STAFF_HANDOFF;
export const SELLER_SITE = "https://vault13-production.up.railway.app";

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
    `The website is ${SELLER_SITE}.`,
    `If you do not know, set handoff and use this exact reply: ${STAFF_LINE}`,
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
  const catalog = input.catalog.slice(0, 40).map((product) => ({
    name: product.name,
    price: linePrice(product),
    stock: product.stock,
  }));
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
  return {
    reply: parsed.reply,
    handoff,
    order,
    intent: handoff ? "handoff" : "availability",
  };
}

export { SELLER_TEMPERATURE };

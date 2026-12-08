import {
  findProducts,
  linePrice,
  matchSize,
  matchVariant,
  type BotProduct,
} from "@/lib/instagram/catalog";
import { mergeSlots, parseCustomerMessage, type IntentName, type ModelSlots, type Slots } from "@/lib/instagram/intent";
import { aiFailureLogContext } from "@/lib/instagram/ai";
import { aiReplyIsGrounded, sellerFactSheet } from "@/lib/instagram/faq";
import { normalizeCustomerText } from "@/lib/instagram/latin";
import { groundedReply, orderSavedReply, planTurn, type IgOrderRequest, type TurnPlan } from "@/lib/instagram/plan";
import type { ConversationTurn, Draft } from "@/lib/instagram/types";

export type PlaceResult =
  | { ok: true; id: number; total: number; duplicate: boolean }
  | { ok: false; error: string };

export type ConversationMessage = {
  sender: "customer" | "bot" | "admin";
  body: string;
};

const QUESTION_INTENTS = new Set<TurnPlan["intent"]>([
  "greet",
  "price",
  "availability",
  "colors",
  "sizes",
  "pictures",
  "warranty",
  "quality",
  "delivery",
  "water_resistance",
]);

const MODEL_CONTROL_INTENTS = new Set<TurnPlan["intent"]>([
  "buy",
  "confirm",
  "decline",
  "handoff",
]);
const FAQ_INTENTS = new Set<TurnPlan["intent"]>(["warranty", "quality", "delivery", "water_resistance"]);

function discussedProducts(catalog: BotProduct[], draft: Draft, text: string) {
  const current = draft.productId
    ? catalog.find((product) => product.id === draft.productId) ?? null
    : null;
  const matched = findProducts(catalog, { productQuery: text, category: null, color: null });
  const seen = new Set<number>();
  const products: { name: string; price: number; stock: number }[] = [];
  for (const product of [current, ...matched]) {
    if (!product || seen.has(product.id)) continue;
    seen.add(product.id);
    const price = linePrice(product) ?? 0;
    if (price <= 0) continue;
    products.push({ name: product.name, price, stock: product.stock });
    if (products.length === 4) break;
  }
  return products;
}

function logAiFallback(stage: "intent" | "reply", error?: unknown, reason?: string) {
  console.warn("[instagram] AI fallback", {
    stage,
    ...(error ? aiFailureLogContext(error) : { reason: reason ?? "no_usable_result" }),
  });
}

function findCatalogProducts(
  catalog: BotProduct[],
  productQuery: string | null,
  category: string | null,
  color: string | null
) {
  if (!productQuery && !category && !color) return [];
  return findProducts(catalog, { productQuery, category, color });
}

function validateModelSlots(
  model: ModelSlots | null,
  deterministic: Slots,
  draft: Draft,
  catalog: BotProduct[]
): Partial<Slots> | null {
  if (!model) return null;

  const currentProduct = draft.productId
    ? catalog.find((product) => product.id === draft.productId) ?? null
    : null;
  const queryMatches = model.productQuery
    ? findCatalogProducts(catalog, model.productQuery, null, null)
    : [];
  const categoryMatches = model.category
    ? catalog.filter((product) => product.category.toUpperCase() === model.category)
    : [];
  const validated: Partial<Slots> = {};

  if (!currentProduct && queryMatches.length > 0) validated.productQuery = model.productQuery;
  if (!currentProduct && categoryMatches.length > 0) validated.category = model.category;

  const deterministicMatches = findCatalogProducts(
    catalog,
    deterministic.productQuery,
    deterministic.category,
    deterministic.color
  );
  const candidates = currentProduct
    ? [currentProduct]
    : queryMatches.length > 0
      ? queryMatches
      : deterministicMatches.length > 0
        ? deterministicMatches
        : categoryMatches.length > 0
          ? categoryMatches
          : catalog;

  if (model.color) {
    for (const product of candidates) {
      const variant = matchVariant(product, model.color);
      if (variant) {
        validated.color = variant.color;
        break;
      }
    }
  }

  if (model.size) {
    const color = validated.color ?? deterministic.color ?? draft.color ?? null;
    for (const product of candidates) {
      const variants = color
        ? [matchVariant(product, color)].filter((variant) => variant !== null)
        : product.variants;
      for (const variant of variants) {
        const size = matchSize(variant, model.size);
        if (size) {
          validated.size = size.size;
          break;
        }
      }
      if (validated.size) break;
    }
  }

  if (model.quantity !== undefined && model.quantity !== null) {
    validated.quantity = model.quantity;
  }
  if (model.intent) validated.intent = model.intent;
  return validated;
}

function hasAwaitedValue(draft: Draft, slots: Slots, catalog: BotProduct[]) {
  switch (draft.awaiting) {
    case "product":
      return findCatalogProducts(catalog, slots.productQuery, slots.category, slots.color).length > 0;
    case "color":
      return Boolean(slots.color);
    case "size":
      return Boolean(slots.size);
    case "quantity":
      return Boolean(slots.quantity);
    case "name":
      return Boolean(slots.customerName);
    case "phone":
      return Boolean(slots.phone);
    case "address":
      return Boolean(slots.address);
    default:
      return false;
  }
}

function turnIntent(
  parsed: Slots,
  model: Partial<Slots> | null,
  draft: Draft,
  slots: Slots,
  catalog: BotProduct[]
): IntentName {
  if (parsed.intent !== "unknown") return parsed.intent;

  if (
    draft.awaiting &&
    draft.awaiting !== "confirm" &&
    hasAwaitedValue(draft, slots, catalog)
  ) {
    return "buy";
  }

  const interpreted = model?.intent;
  if (interpreted && interpreted !== "unknown" && !MODEL_CONTROL_INTENTS.has(interpreted)) {
    return interpreted;
  }

  return "unknown";
}

export async function runCustomerTurn(input: {
  text: string;
  draft: Draft;
  catalog: BotProduct[];
  recentOrderId?: number | null;
  lastReply?: string | null;
  alreadyHandedOff?: boolean;
  recentTurns?: ConversationTurn[];
  contextProductId?: number | null;
  placeOrder: (order: IgOrderRequest) => Promise<PlaceResult>;
  interpret?: (
    text: string,
    draft: Draft,
    catalog: BotProduct[],
    turns: ConversationTurn[],
  ) => Promise<ModelSlots | null>;
  polish?: (reply: string, turns: ConversationTurn[]) => Promise<string | null>;
  compose?: (input: {
    customerText: string;
    turns: ConversationTurn[];
    facts: string;
    feedback: string | null;
  }) => Promise<string | null>;
}): Promise<TurnPlan & { orderId: number | null }> {
  const turns = input.recentTurns ?? [];
  const spoken = normalizeCustomerText(input.text);
  let parsed = parseCustomerMessage(spoken, input.draft);
  let model: ModelSlots | null = null;
  if (input.interpret && parsed.intent === "unknown" && !input.draft.awaiting) {
    try {
      model = await input.interpret(spoken, input.draft, input.catalog, turns);
      if (!model) logAiFallback("intent", undefined, "no_usable_result");
    } catch (error) {
      logAiFallback("intent", error);
      model = null;
    }
  }

  if (parsed.intent === "unknown" && model?.normalizedText) {
    const again = parseCustomerMessage(model.normalizedText, input.draft);
    if (again.intent !== "unknown") parsed = again;
  }

  const interpreted = validateModelSlots(model, parsed, input.draft, input.catalog);
  const deterministic = { ...parsed };
  const currentProduct = input.draft.productId
    ? input.catalog.find((product) => product.id === input.draft.productId) ?? null
    : null;
  if (
    currentProduct &&
    input.draft.awaiting &&
    !QUESTION_INTENTS.has(parsed.intent)
  ) {
    deterministic.productQuery = null;
    deterministic.category = null;
  } else if (
    deterministic.productQuery &&
    (interpreted?.productQuery || interpreted?.category || interpreted?.color)
  ) {
    const deterministicMatches = findCatalogProducts(
      input.catalog,
      deterministic.productQuery,
      deterministic.category,
      deterministic.color
    );
    if (deterministicMatches.length === 0) deterministic.productQuery = null;
  }

  const merged = mergeSlots(deterministic, interpreted);
  const slots = {
    ...merged,
    intent: turnIntent(parsed, interpreted, input.draft, merged, input.catalog),
  };

  let plan = planTurn({
    text: spoken,
    draft: input.draft,
    catalog: input.catalog,
    recentOrderId: input.recentOrderId,
    lastReply: input.lastReply,
    alreadyHandedOff: input.alreadyHandedOff,
    contextProductId: input.contextProductId,
    slots,
  });
  let orderId: number | null = null;

  const explicitConfirmation =
    input.draft.awaiting === "confirm" && parsed.intent === "confirm";
  if (plan.order && !explicitConfirmation) {
    plan = {
      ...plan,
      order: null,
      needsFollowup: true,
      reply: "Захиалга зөв бол «тийм», болих бол «үгүй» гэж бичээрэй.",
    };
  }

  if (plan.order && explicitConfirmation) {
    const placed = await input.placeOrder(plan.order);
    if (!placed.ok) {
      plan = { ...plan, order: null, needsFollowup: true, reply: placed.error };
    } else if (placed.id <= 0) {
      plan = {
        ...plan,
        order: null,
        clearDraft: true,
        draft: {},
        needsFollowup: true,
        reply: "Захиалгын бүртгэл олдсонгүй. Дахиж үлдэгдэл хасаагүй. Эзэн шалгаад холбогдоно.",
      };
    } else {
      orderId = placed.id;
      plan = {
        ...plan,
        clearDraft: true,
        draft: {},
        reply: orderSavedReply(
          { id: placed.id, total: placed.total },
          placed.duplicate,
          plan.draft.delivery === "express" ? "express" : "regular",
        ),
      };
    }
  }

  const modelMayWrite = Boolean(
    input.compose &&
    plan.reply &&
    !plan.skipSend &&
    !plan.order &&
    plan.intent !== "confirm" &&
    plan.intent !== "decline" &&
    !input.draft.awaiting
  );
  if (modelMayWrite && input.compose) {
    const facts = sellerFactSheet(discussedProducts(input.catalog, input.draft, spoken));
    const request = {
      customerText: spoken,
      turns: turns.slice(-10),
      facts,
    };
    try {
      let written = await input.compose({ ...request, feedback: null });
      if (!written || !aiReplyIsGrounded(facts, written)) {
        written = await input.compose({
          ...request,
          feedback: "Rejected. Use only numbers and claims that appear in the facts. Do not say a watch is original, waterproof, or never rusts.",
        });
      }
      if (written && aiReplyIsGrounded(facts, written)) {
        const reply = plan.reply.includes("биет дэлгүүргүй")
          ? written.split("\n").filter((line) => line.trim() !== "Эзэн тантай холбогдоно.").join("\n").trim()
          : written;
        plan = { ...plan, reply };
      } else {
        logAiFallback("reply", undefined, "rewrite_failed_fact_check");
      }
    } catch (error) {
      logAiFallback("reply", error);
    }
  } else if (
    input.polish &&
    plan.reply &&
    !plan.skipSend &&
    !plan.handoff &&
    !FAQ_INTENTS.has(plan.intent) &&
    !["buy", "confirm", "decline"].includes(plan.intent)
  ) {
    try {
      const polished = await input.polish(plan.reply, turns);
      const grounded = groundedReply(plan.reply, polished);
      if (grounded === plan.reply && polished?.trim() !== plan.reply.trim()) {
        logAiFallback("reply", undefined, polished ? "rewrite_failed_fact_check" : "no_usable_result");
      }
      plan = { ...plan, reply: grounded };
    } catch (error) {
      logAiFallback("reply", error);
    }
  }

  return { ...plan, orderId };
}

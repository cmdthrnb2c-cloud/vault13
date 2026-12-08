import type { BotProduct } from "@/lib/instagram/catalog";
import { mergeSlots, parseCustomerMessage, type ModelSlots } from "@/lib/instagram/intent";
import { normalizeCustomerText } from "@/lib/instagram/latin";
import { groundedReply, orderSavedReply, planTurn, type IgOrderRequest, type TurnPlan } from "@/lib/instagram/plan";
import type { ConversationTurn, Draft } from "@/lib/instagram/types";

export type PlaceResult =
  | { ok: true; id: number; total: number; duplicate: boolean }
  | { ok: false; error: string };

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
}): Promise<TurnPlan & { orderId: number | null }> {
  const turns = input.recentTurns ?? [];
  const spoken = normalizeCustomerText(input.text);
  let parsed = parseCustomerMessage(spoken, input.draft);
  let model: ModelSlots | null = null;
  if (input.interpret && parsed.intent === "unknown" && !input.draft.awaiting) {
    try {
      model = await input.interpret(spoken, input.draft, input.catalog, turns);
    } catch {
      model = null;
    }
    if (parsed.intent === "unknown" && model?.normalizedText) {
      const again = parseCustomerMessage(model.normalizedText, input.draft);
      if (again.intent !== "unknown") parsed = again;
    }
  }

  let plan = planTurn({
    text: spoken,
    draft: input.draft,
    catalog: input.catalog,
    recentOrderId: input.recentOrderId,
    lastReply: input.lastReply,
    alreadyHandedOff: input.alreadyHandedOff,
    contextProductId: input.contextProductId,
    slots: mergeSlots(parsed, model),
  });
  let orderId: number | null = null;

  if (plan.order) {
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

  if (input.polish && plan.reply && !plan.skipSend && !plan.handoff) {
    try {
      const polished = await input.polish(plan.reply, turns);
      plan = { ...plan, reply: groundedReply(plan.reply, polished) };
    } catch {
      plan = { ...plan };
    }
  }

  return { ...plan, orderId };
}

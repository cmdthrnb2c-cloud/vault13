import type { BotProduct } from "@/lib/instagram/catalog";
import { mergeSlots, parseCustomerMessage, type Slots } from "@/lib/instagram/intent";
import { orderSavedReply, planTurn, replyKeepsFacts, type IgOrderRequest, type TurnPlan } from "@/lib/instagram/plan";
import type { Draft } from "@/lib/instagram/types";

export type PlaceResult =
  | { ok: true; id: number; total: number; duplicate: boolean }
  | { ok: false; error: string };

export async function runCustomerTurn(input: {
  text: string;
  draft: Draft;
  catalog: BotProduct[];
  recentOrderId?: number | null;
  placeOrder: (order: IgOrderRequest) => Promise<PlaceResult>;
  interpret?: (text: string, draft: Draft, catalog: BotProduct[]) => Promise<Partial<Slots> | null>;
  polish?: (reply: string) => Promise<string | null>;
}): Promise<TurnPlan & { orderId: number | null }> {
  const parsed = parseCustomerMessage(input.text, input.draft);
  let model: Partial<Slots> | null = null;
  if (input.interpret && parsed.intent === "unknown" && !input.draft.awaiting) {
    try {
      model = await input.interpret(input.text, input.draft, input.catalog);
    } catch {
      model = null;
    }
  }

  let plan = planTurn({
    text: input.text,
    draft: input.draft,
    catalog: input.catalog,
    recentOrderId: input.recentOrderId,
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
        reply: orderSavedReply({ id: placed.id, total: placed.total }, placed.duplicate),
      };
    }
  }

  if (!input.polish) return { ...plan, orderId };
  try {
    const polished = await input.polish(plan.reply);
    if (polished && replyKeepsFacts(plan.reply, polished)) {
      return { ...plan, reply: polished.trim(), orderId };
    }
  } catch {
    // The factual reply stays.
  }
  return { ...plan, orderId };
}

import type { ConversationContext, MediaEvidence } from "@/lib/instagram/types";

export function advanceConversationContext(
  current: ConversationContext,
  input: { text: string; intent: string; needsFollowup: boolean; evidence: MediaEvidence[]; productId: number | null },
): ConversationContext {
  const next: ConversationContext = {
    ...current,
    lastIntent: input.intent,
    unresolvedQuestion: input.needsFollowup ? input.text || "Зураг" : undefined,
    ...(input.evidence.length > 0 ? {
      mediaEvidence: {
        attachmentTypes: input.evidence.map((item) => item.attachmentType),
        observations: input.evidence.flatMap((item) => item.observations),
        candidateProductIds: [...new Set(input.evidence.flatMap((item) => item.candidateProductIds ?? []))],
        confidence: Math.max(...input.evidence.map((item) => item.confidence), 0),
      },
    } : {}),
  };
  if (input.evidence.length > 0) delete next.currentProductId;
  else if (input.productId) next.currentProductId = input.productId;
  return next;
}

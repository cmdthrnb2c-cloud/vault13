import { describe, expect, it } from "vitest";
import { advanceConversationContext } from "@/lib/instagram/context";
import { blankConversationContext } from "@/lib/instagram/types";

describe("Instagram conversation context", () => {
  it("keeps visual candidates separate from a confirmed current product", () => {
    const context = advanceConversationContext({ ...blankConversationContext(), currentProductId: 4 }, {
      text: "ene yu ve?",
      intent: "pictures",
      needsFollowup: true,
      productId: 7,
      evidence: [{
        attachmentType: "ig_post",
        accessible: true,
        visibleWatch: true,
        observations: ["Steel bracelet watch"],
        confidence: 0.8,
        candidateProductIds: [7],
      }],
    });

    expect(context.currentProductId).toBeUndefined();
    expect(context.mediaEvidence?.candidateProductIds).toEqual([7]);
  });

  it("stores an explicitly matched text product as current context", () => {
    const context = advanceConversationContext(blankConversationContext(), {
      text: "omega seamaster",
      intent: "price",
      needsFollowup: false,
      productId: 7,
      evidence: [],
    });

    expect(context.currentProductId).toBe(7);
  });
});

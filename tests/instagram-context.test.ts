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

    expect(context.currentProductId).toBe(4);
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

  it("remembers a photo that matches one catalog watch", () => {
    const context = advanceConversationContext(blankConversationContext(), {
      text: "",
      intent: "availability",
      needsFollowup: false,
      productId: 12,
      rememberProduct: true,
      evidence: [{
        attachmentType: "image",
        accessible: true,
        visibleWatch: true,
        observations: ["Customer photo matches the live catalog item Rolex GMT-Master II Pepsi. This watch is identified."],
        confidence: 0.91,
        candidateProductIds: [12],
      }],
    });

    expect(context.currentProductId).toBe(12);
    expect(context.mediaEvidence?.candidateProductIds).toEqual([12]);
  });
});

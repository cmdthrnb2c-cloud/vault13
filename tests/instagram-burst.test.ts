import { describe, expect, it } from "vitest";
import {
  isDanglingWatchReference,
  mergeBurstMessages,
  shouldHoldForFollowingPhoto,
  shouldSendBotReply,
} from "@/lib/instagram/burst";
import { STAFF_HANDOFF } from "@/lib/instagram/handoff";

describe("split text and photo bursts", () => {
  it("answers a dangling ene baigaa yu together with the photo that follows", () => {
    expect(isDanglingWatchReference("ene baigaa yu")).toBe(true);
    expect(shouldHoldForFollowingPhoto("ene baigaa yu", [])).toBe(true);
    expect(shouldHoldForFollowingPhoto("ene baigaa yu", [{ type: "image" }])).toBe(false);

    const merged = mergeBurstMessages([
      {
        senderId: "customer",
        text: "ene baigaa yu",
        hasImage: false,
        at: 1_700_000_000_000,
        payload: "text",
      },
      {
        senderId: "customer",
        text: "",
        hasImage: true,
        at: 1_700_000_000_800,
        payload: "photo",
      },
    ]);

    expect(merged).toEqual([{ payload: "photo", text: "ene baigaa yu" }]);
  });

  it("still answers a dangling message when no photo follows", () => {
    const merged = mergeBurstMessages([
      { senderId: "customer", text: "ene baigaa yu", hasImage: false, at: 10, payload: "text" },
    ]);
    expect(merged).toEqual([{ payload: "text", text: "ene baigaa yu" }]);
  });

  it("does not merge a named watch question with a later photo", () => {
    const merged = mergeBurstMessages([
      { senderId: "customer", text: "Omega хэд вэ?", hasImage: false, at: 10, payload: "price" },
      { senderId: "customer", text: "", hasImage: true, at: 20, payload: "photo" },
    ]);
    expect(merged.map((item) => item.payload)).toEqual(["price", "photo"]);
  });

  it("does not send a second identical staff handoff", () => {
    expect(shouldSendBotReply(STAFF_HANDOFF, STAFF_HANDOFF)).toBe(false);
    expect(shouldSendBotReply(STAFF_HANDOFF, "Rolex Datejust — 250,000₮.")).toBe(true);
    expect(shouldSendBotReply("Rolex Datejust — 250,000₮.", STAFF_HANDOFF)).toBe(true);
  });
});

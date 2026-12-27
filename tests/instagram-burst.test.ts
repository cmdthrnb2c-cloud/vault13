import { describe, expect, it } from "vitest";
import {
  isDanglingWatchReference,
  isNearDuplicateProductReply,
  mergeBurstMessages,
  shouldHoldForFollowingPhoto,
  shouldSendBotReply,
} from "@/lib/instagram/burst";
import { ORDER_WEBSITE, SOFT_ORDER_CTA } from "@/lib/instagram/faq";
import { STAFF_HANDOFF } from "@/lib/instagram/handoff";
import { ASK_WHICH_PRODUCT } from "@/lib/instagram/handoff-policy";

const PEPSI = "Rolex GMT-Master II Pepsi — 904L ган, сафир шил, хотын А бүсэд үнэгүй хүргэлт. 250,000₮.";
const PEPSI_WITH_CTA = `${PEPSI} ${SOFT_ORDER_CTA} Сайтаас ч захиалж болно: ${ORDER_WEBSITE}`;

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

  it("answers a photo together with the short question that follows it", () => {
    expect(isDanglingWatchReference("ene bnu")).toBe(true);
    expect(isDanglingWatchReference("hed ve")).toBe(true);
    expect(isDanglingWatchReference("une hed be")).toBe(true);
    expect(isDanglingWatchReference("Une")).toBe(true);
    expect(isDanglingWatchReference("une hed")).toBe(true);
    expect(isDanglingWatchReference("hedve")).toBe(true);
    expect(isDanglingWatchReference("bga yu")).toBe(true);
    expect(isDanglingWatchReference("Omega хэд вэ?")).toBe(false);

    const merged = mergeBurstMessages([
      {
        senderId: "customer",
        text: "",
        hasImage: true,
        at: 1_700_000_000_000,
        payload: "photo",
      },
      {
        senderId: "customer",
        text: "ene bnu",
        hasImage: false,
        at: 1_700_000_000_900,
        payload: "text",
      },
    ]);

    expect(merged).toEqual([{ payload: "photo", text: "ene bnu" }]);

    const priceQuestions = mergeBurstMessages([
      { senderId: "customer", text: "", hasImage: true, at: 1, payload: "photo" },
      { senderId: "customer", text: "hed ve", hasImage: false, at: 2, payload: "text" },
      { senderId: "customer", text: "une hed be", hasImage: false, at: 3, payload: "ask" },
    ]);
    expect(priceQuestions).toEqual([{ payload: "photo", text: "hed ve\nune hed be" }]);
  });

  it("keeps a short question that arrives long after the photo", () => {
    const merged = mergeBurstMessages([
      { senderId: "customer", text: "", hasImage: true, at: 1_000, payload: "photo" },
      { senderId: "customer", text: "ene bnu", hasImage: false, at: 20_000, payload: "text" },
    ]);
    expect(merged.map((item) => item.payload)).toEqual(["photo", "text"]);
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

  it("blocks an identical reply one second after the previous one", () => {
    const now = Date.now();
    expect(shouldSendBotReply(ASK_WHICH_PRODUCT, ASK_WHICH_PRODUCT, null, now - 1000, now)).toBe(false);
  });

  it("sends an identical reply one hour after the previous one", () => {
    const now = Date.now();
    expect(shouldSendBotReply(ASK_WHICH_PRODUCT, ASK_WHICH_PRODUCT, null, now - 60 * 60 * 1000, now)).toBe(true);
    expect(shouldSendBotReply(ASK_WHICH_PRODUCT, null, ASK_WHICH_PRODUCT)).toBe(false);
    expect(shouldSendBotReply(ASK_WHICH_PRODUCT, "Rolex Datejust — 250,000₮.")).toBe(true);
  });

  it("joins a shared post with the price question that follows it", () => {
    expect(shouldHoldForFollowingPhoto("Une", [])).toBe(true);
    expect(shouldHoldForFollowingPhoto("Une", [{ type: "share" }])).toBe(false);
    const merged = mergeBurstMessages([
      { senderId: "customer", text: "", hasImage: true, at: 1, payload: "share" },
      { senderId: "customer", text: "Une", hasImage: false, at: 2, payload: "price" },
    ]);
    expect(merged).toEqual([{ payload: "share", text: "Une" }]);
  });

  it("blocks a second product reply for the same watch and lets a real follow-up through", () => {
    expect(isNearDuplicateProductReply(PEPSI_WITH_CTA, PEPSI)).toBe(true);
    expect(isNearDuplicateProductReply(PEPSI, PEPSI_WITH_CTA)).toBe(true);
    expect(isNearDuplicateProductReply(
      "Omega Seamaster Diver 300M — 904L ган, сафир шил, автомат, хотын А бүсэд үнэгүй хүргэлт. 350,000₮.",
      PEPSI,
    )).toBe(false);
    expect(isNearDuplicateProductReply(
      `Rolex GMT-Master II Pepsi бэлэн байна. ${SOFT_ORDER_CTA}`,
      PEPSI,
    )).toBe(false);

    expect(shouldSendBotReply(PEPSI_WITH_CTA, null, PEPSI)).toBe(false);
    expect(shouldSendBotReply(PEPSI_WITH_CTA, PEPSI, null)).toBe(true);
    expect(shouldSendBotReply(`Rolex GMT-Master II Pepsi бэлэн байна. ${SOFT_ORDER_CTA}`, PEPSI, PEPSI)).toBe(true);
  });
});

it("keeps a romanized follow-up with its watch photo", () => {
  expect(isDanglingWatchReference("Ene ingj n baiga yu??")).toBe(true);
});

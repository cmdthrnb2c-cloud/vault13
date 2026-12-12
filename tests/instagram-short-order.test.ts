import { describe, expect, it } from "vitest";
import { SOFT_ORDER_CTA } from "@/lib/instagram/faq";
import { formatMnt } from "@/lib/instagram/money";
import { ORDER_THANKS_CYRILLIC, planTurn, planWatchPhoto } from "@/lib/instagram/plan";
import type { Draft } from "@/lib/instagram/types";

const FORBIDDEN = /механизм|яг энэ өнгө|хэдэн ширхэг|таны нэр|юу сонирхож|урьдчилгаа/i;

describe("short in-stock watch orders", () => {
  it("treats tiim after a photo price as a model confirmation, not an order", () => {
    const photo = planWatchPhoto({
      match: { modelId: "rolex-gmt-pepsi", confidence: 0.9, otherWatch: false, otherName: null },
      catalog: [],
      draft: {},
    });
    expect(photo.reply).toBe(`Rolex GMT-Master II Pepsi — ${formatMnt(250000)}`);
    expect(photo.reply).not.toMatch(FORBIDDEN);

    const yes = planTurn({ text: "tiim", draft: photo.draft, catalog: [] });
    expect(yes.reply).toContain(`Rolex GMT-Master II Pepsi — ${formatMnt(250000)}`);
    expect(yes.reply).toContain(SOFT_ORDER_CTA);
    expect(yes.reply).toContain("https://vault13-six.vercel.app/watches");
    expect(yes.reply.replaceAll(SOFT_ORDER_CTA, "")).not.toContain("Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй");
    expect(yes.reply).not.toMatch(FORBIDDEN);
    expect(yes.order).toBeNull();
    expect(yes.handoff).toBeNull();
    expect(yes.draft.awaiting).not.toBe("details");
  });

  it("treats Mhn after a model check as confirmation, not a decision to buy", () => {
    const photo = planWatchPhoto({
      match: { modelId: "tissot-prx-blue", confidence: 0.9, otherWatch: false, otherName: null },
      catalog: [],
      draft: {},
    });
    const yes = planTurn({ text: "Mhn", draft: photo.draft, catalog: [] });
    expect(yes.reply).toContain("Tissot PRX Powermatic 80 Blue");
    expect(yes.reply).toContain(formatMnt(300000));
    expect(yes.reply).not.toContain("300000₮");
    expect(yes.reply).toContain(SOFT_ORDER_CTA);
    expect(yes.reply).toContain("https://vault13-six.vercel.app/watches");
    expect(yes.reply.replaceAll(SOFT_ORDER_CTA, "")).not.toContain("Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй");
    expect(yes.draft.awaiting).not.toBe("details");
    expect(yes.handoff).toBeNull();
    expect(yes.order).toBeNull();
  });

  it("confirms once the address and phone are both in and hands the order to the owner", () => {
    let draft: Draft = planTurn({ text: "Gmt master awy", draft: {}, catalog: [] }).draft;
    const phoneOnly = planTurn({ text: "99112233", draft, catalog: [] });
    expect(phoneOnly.reply).toBe("Хүргүүлэх хаягаа үлдээгээрэй.");
    expect(phoneOnly.reply).not.toMatch(FORBIDDEN);
    expect(phoneOnly.handoff).toBeNull();

    draft = phoneOnly.draft;
    const done = planTurn({ text: "Баянзүрх 5-р хороо", draft, catalog: [] });
    expect(done.reply).toBe(ORDER_THANKS_CYRILLIC);
    expect(done.handoff?.reason).toBe("manual_order");
    expect(done.handoff?.summary).toContain("Rolex GMT-Master II Pepsi");
    expect(done.handoff?.summary).toContain(formatMnt(250000));
    expect(done.handoff?.summary).toContain("99112233");
    expect(done.handoff?.summary).toContain("Баянзүрх");
    expect(done.order).toBeNull();
  });
});

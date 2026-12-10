import { describe, expect, it } from "vitest";
import { formatMnt } from "@/lib/instagram/money";
import { ORDER_THANKS_CYRILLIC, planTurn, planWatchPhoto } from "@/lib/instagram/plan";
import type { Draft } from "@/lib/instagram/types";

const FORBIDDEN = /механизм|яг энэ өнгө|хэдэн ширхэг|таны нэр|юу сонирхож|урьдчилгаа/i;

describe("short in-stock watch orders", () => {
  it("treats tiim after a photo price as the order and does not ask a menu", () => {
    const photo = planWatchPhoto({
      match: { modelId: "rolex-gmt-pepsi", confidence: 0.9, otherWatch: false, otherName: null },
      catalog: [],
      draft: {},
    });
    expect(photo.reply).toBe(`Rolex GMT-Master II Pepsi — ${formatMnt(250000)}`);
    expect(photo.reply).not.toMatch(FORBIDDEN);

    const yes = planTurn({ text: "tiim", draft: photo.draft, catalog: [] });
    expect(yes.reply).toBe(`Rolex GMT-Master II Pepsi — ${formatMnt(250000)}. Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй. Хүргэлт захиалсан өдөрт тань очно.`);
    expect(yes.reply).not.toMatch(FORBIDDEN);
    expect(yes.order).toBeNull();
    expect(yes.draft.awaiting).toBe("details");
    expect(yes.draft.quantity).toBe(1);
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

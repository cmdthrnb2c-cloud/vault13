import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import {
  buildPublicCommentReply,
  isNoiseComment,
  isOwnInstagramComment,
  privateCommentBody,
  publicPricesEnabled,
  readInboundComments,
} from "@/lib/instagram/comments";
import { formatMnt } from "@/lib/instagram/money";
import { planTurn } from "@/lib/instagram/plan";

const payload = {
  object: "instagram",
  entry: [{
    id: "999",
    changes: [
      {
        field: "comments",
        value: {
          id: "555",
          text: "How much is the Tissot?",
          from: { id: "42", username: "bold" },
          media: { id: "77", permalink: "https://instagram.com/p/abc" },
        },
      },
      {
        field: "comments",
        value: {
          id: "555",
          text: "duplicate",
          from: { id: "42", username: "bold" },
        },
      },
      {
        field: "live_comments",
        value: {
          id: "556",
          text: "Rolex?",
          from: { id: "43", username: "sara" },
        },
      },
      {
        field: "messages",
        value: { id: "nope", text: "ignore", from: { id: "1" } },
      },
    ],
  }],
};

const tissot: BotProduct = {
  id: 8,
  name: "Tissot",
  category: "WATCHES",
  price: 300000,
  image: "",
  images: [],
  description: "",
  stock: 2,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [],
};

describe("Instagram comments", () => {
  it("reads comments, drops duplicates, and ignores our own account", () => {
    const comments = readInboundComments(payload);
    expect(comments.map((comment) => comment.commentId)).toEqual(["555", "556"]);
    expect(comments[0]).toMatchObject({
      fromId: "42",
      username: "bold",
      mediaId: "77",
      permalink: "https://instagram.com/p/abc",
      text: "How much is the Tissot?",
    });
    expect(isOwnInstagramComment("999", "999", "1789")).toBe(true);
    expect(isOwnInstagramComment("1789", "999", "1789")).toBe(true);
    expect(isOwnInstagramComment("42", "999", "1789")).toBe(false);
  });

  it("skips emoji and mention-only comments", () => {
    expect(isNoiseComment("🔥🔥")).toBe(true);
    expect(isNoiseComment("@friend @other")).toBe(true);
    expect(isNoiseComment("@friend үнэ?")).toBe(false);
  });

  it("uses Supabase product facts and can hide the public price", () => {
    const full = planTurn({ text: "How much is the Tissot?", draft: {}, catalog: [tissot] });
    expect(full.reply).toContain(formatMnt(300000));
    expect(full.handoff).toBeNull();

    const shown = buildPublicCommentReply(full.reply, true);
    expect(shown).toContain("Дэлгэрэнгүйг DM-ээр илгээлээ");
    expect(shown).toContain("₮");
    const hidden = buildPublicCommentReply(full.reply, publicPricesEnabled("false"));
    expect(hidden).not.toContain("₮");
    expect(hidden).toContain("Tissot");

    const unknown = planTurn({ text: "Do you have a Patek?", draft: {}, catalog: [] });
    expect(unknown.handoff).toBeNull();
    expect(unknown.reply).toContain("каталогоос олдсонгүй");
    expect(buildPublicCommentReply(unknown.reply, true)).not.toMatch(/\d/);

    expect(privateCommentBody("555", full.reply)).toEqual({
      recipient: { comment_id: "555" },
      message: { text: full.reply },
    });
  });
});

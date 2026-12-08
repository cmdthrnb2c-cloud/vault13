import { describe, expect, it } from "vitest";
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

  it("keeps the public reply short and can hide the price", () => {
    const full = planTurn({ text: "How much is the Tissot?", draft: {}, catalog: [] });
    expect(full.reply).toContain(formatMnt(300000));
    expect(full.handoff?.reason).toBe("out_of_stock");

    const shown = buildPublicCommentReply(full.reply, true);
    expect(shown).toContain("Дэлгэрэнгүйг DM-ээр илгээлээ");
    expect(shown).toContain("₮");
    const hidden = buildPublicCommentReply(full.reply, publicPricesEnabled("false"));
    expect(hidden).not.toContain("₮");
    expect(hidden).toContain("бэлэн байхгүй, захиалгаар ирнэ");

    const unknown = planTurn({ text: "Do you have a Patek?", draft: {}, catalog: [] });
    expect(unknown.handoff?.reason).toBe("unknown_product");
    expect(buildPublicCommentReply(unknown.reply, true)).not.toMatch(/\d/);

    expect(privateCommentBody("555", full.reply)).toEqual({
      recipient: { comment_id: "555" },
      message: { text: full.reply },
    });
  });
});

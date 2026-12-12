import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { findOutgoingProductId, saveBotTurn } from "@/lib/instagram/store";

type DbError = { code?: string; message: string } | null;

function clientFor(options: {
  insertErrors?: DbError[];
  selectError?: DbError;
  productId?: number | null;
}) {
  const inserts: Record<string, unknown>[] = [];
  const updates: Record<string, unknown>[] = [];
  const insertErrors = [...(options.insertErrors ?? [null])];
  const table = {
    update(row: Record<string, unknown>) {
      updates.push({ ...row });
      return { eq: async () => ({ error: null }) };
    },
    insert(row: Record<string, unknown>) {
      inserts.push({ ...row });
      return Promise.resolve({ error: insertErrors.shift() ?? null });
    },
    select() {
      return table;
    },
    eq() {
      return table;
    },
    maybeSingle: async () => ({
      data: options.selectError ? null : { product_id: options.productId ?? null },
      error: options.selectError ?? null,
    }),
  };
  return {
    inserts,
    updates,
    client: { from: () => table } as unknown as SupabaseClient,
  };
}

const turn = {
  conversationId: 3,
  draft: { productId: 12 },
  clearDraft: false,
  reply: "Уучлаарай, «OMEGA SEAMASTER» бэлэн байгаа.",
  images: [] as string[],
  intent: "availability",
  needsFollowup: false,
  orderId: null,
  sendStatus: "sent" as const,
  metaMessageId: "out-mid",
};

describe("saving a bot turn without the product column", () => {
  it("retries the insert without product_id when Postgres or PostgREST says the column is missing", async () => {
    for (const error of [
      { code: "42703", message: "column \"product_id\" of relation \"ig_messages\" does not exist" },
      { code: "PGRST204", message: "Could not find the 'product_id' column of 'ig_messages' in the schema cache" },
      { message: "Could not find the 'product_id' column of 'ig_messages' in the schema cache" },
    ]) {
      const db = clientFor({ insertErrors: [error, null] });
      await saveBotTurn(db.client, turn);
      expect(db.inserts).toHaveLength(2);
      expect(db.inserts[0]?.product_id).toBe(12);
      expect(db.inserts[1]).not.toHaveProperty("product_id");
      expect(db.inserts[1]?.meta_message_id).toBe("out-mid");
    }
  });

  it("still throws when the insert fails for another reason", async () => {
    const db = clientFor({ insertErrors: [{ code: "23502", message: "null value in column \"body\"" }] });
    await expect(saveBotTurn(db.client, turn)).rejects.toMatchObject({ code: "23502" });
    expect(db.inserts).toHaveLength(1);
  });

  it("persists structured conversation context with the bot turn", async () => {
    const db = clientFor({});
    const context = {
      currentProductId: 12,
      budget: 300000,
      unresolvedQuestion: "What is the price?",
      confirmed: { productId: 12 },
      assumptions: { color: "black" },
    };

    await saveBotTurn(db.client, {
      ...turn,
      context,
    });

    expect(db.updates).toHaveLength(1);
    expect(db.updates[0]?.context).toEqual(context);
  });
});

describe("reply_to lookup without the product column", () => {
  it("returns null so the caller can use the last discussed product", async () => {
    for (const error of [
      { code: "42703", message: "column product_id does not exist" },
      { code: "PGRST204", message: "Could not find the 'product_id' column of 'ig_messages' in the schema cache" },
    ]) {
      const db = clientFor({ selectError: error });
      await expect(findOutgoingProductId(db.client, "out-mid")).resolves.toBeNull();
    }
  });

  it("returns the stored product when the column exists", async () => {
    const db = clientFor({ productId: 12 });
    await expect(findOutgoingProductId(db.client, "out-mid")).resolves.toBe(12);
  });
});

import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { findConversation, pauseConversationAfterHumanReply } from "@/lib/instagram/store";

describe("Instagram schema compatibility", () => {
  it("loads a conversation without context when the new column is not deployed", async () => {
    const selects: string[] = [];
    const query = {
      select(columns: string) {
        selects.push(columns);
        return this;
      },
      eq() { return this; },
      async maybeSingle() {
        if (selects.at(-1)?.includes("context")) {
          return { data: null, error: { code: "PGRST204", message: "Could not find the 'context' column in the schema cache" } };
        }
        return { data: { id: 9, mode: "bot", handed_off: false, draft: {}, last_order_id: null }, error: null };
      },
    };
    const from = vi.fn(() => query);
    const client = { from } as unknown as SupabaseClient;

    const conversation = await findConversation(client, "customer-9");

    expect(selects).toHaveLength(2);
    expect(selects[0]).toContain("context");
    expect(selects[1]).not.toContain("context");
    expect(conversation).toMatchObject({ id: 9, context: { confirmed: {}, assumptions: {} } });
  });

  it("does not pause the bot for an echo sent by this app", async () => {
    const client = {
      from() {
        return {
          select() { return this; },
          eq() { return this; },
          async maybeSingle() { return { data: { id: 1 }, error: null }; },
        };
      },
    };
    await pauseConversationAfterHumanReply(client as unknown as SupabaseClient, {
      igUserId: "customer-9",
      metaMessageId: "bot-echo-9",
      text: "hello",
      attachments: [],
      isEcho: true,
      appId: "our-app",
      ownAppId: "our-app",
    });
  });

  it("does not classify a pending bot echo as a human reply when app ids differ", async () => {
    const writes: { table: string; kind: string; value?: unknown }[] = [];
    const supabase = {
      from(table: string) {
        const filters: Record<string, unknown> = {};
        const query = {
          select() { return this; },
          eq(key: string, value: unknown) { filters[key] = value; return this; },
          gte(key: string, value: unknown) { filters[key] = value; return this; },
          limit() { return this; },
          async maybeSingle() {
            if (table === "ig_conversations") {
              return { data: { id: 9, mode: "bot", handed_off: false, draft: {}, context: {}, handoff_reason: null }, error: null };
            }
            if (filters.send_status === "stored" && filters.body === "same answer") {
              return { data: { id: 90 }, error: null };
            }
            return { data: null, error: null };
          },
          insert(value: unknown) { writes.push({ table, kind: "insert", value }); return { error: null }; },
          update(value: unknown) { writes.push({ table, kind: "update", value }); return { eq: async () => ({ error: null }) }; },
        };
        return query;
      },
    } as unknown as SupabaseClient;

    await pauseConversationAfterHumanReply(supabase, {
      igUserId: "customer-9",
      metaMessageId: "echo-9",
      text: "same answer",
      attachments: [],
      isEcho: true,
      appId: "different-app",
      ownAppId: "our-app",
    });

    expect(writes).toEqual([]);
  });

  it("records an owner echo when Instagram omits the app id", async () => {
    const writes: { table: string; kind: string; value?: { sender?: string; body?: string } }[] = [];
    const supabase = {
      from(table: string) {
        const query = {
          select() { return this; },
          eq() { return this; },
          gte() { return this; },
          limit() { return this; },
          async maybeSingle() {
            if (table === "ig_conversations") {
              return {
                data: { id: 9, mode: "bot", handed_off: false, draft: {}, context: {}, handoff_reason: null },
                error: null,
              };
            }
            return { data: null, error: null };
          },
          insert(value: { sender?: string; body?: string }) {
            writes.push({ table, kind: "insert", value });
            return { error: null };
          },
          update(value: unknown) {
            writes.push({ table, kind: "update", value: value as { sender?: string; body?: string } });
            return { eq: async () => ({ error: null }) };
          },
        };
        return query;
      },
    } as unknown as SupabaseClient;

    await pauseConversationAfterHumanReply(supabase, {
      igUserId: "customer-9",
      metaMessageId: "owner-no-app",
      text: "Sain baina uu Tissot-300k",
      attachments: [],
      isEcho: true,
      appId: null,
      ownAppId: null,
    });

    expect(writes.some((write) =>
      write.kind === "insert"
      && write.value?.sender === "admin"
      && write.value.body === "Sain baina uu Tissot-300k"
    )).toBe(true);
  });

  it("does not store an echo from this app as an owner reply", async () => {
    const writes: { kind: string }[] = [];
    const supabase = {
      from(table: string) {
        return {
          select() { return this; },
          eq() { return this; },
          gte() { return this; },
          limit() { return this; },
          async maybeSingle() {
            if (table === "ig_conversations") {
              return {
                data: { id: 9, mode: "bot", handed_off: false, draft: {}, context: {}, handoff_reason: null },
                error: null,
              };
            }
            return { data: null, error: null };
          },
          insert() {
            writes.push({ kind: "insert" });
            return { error: null };
          },
          update() {
            return { eq: async () => ({ error: null }) };
          },
        };
      },
    } as unknown as SupabaseClient;

    await pauseConversationAfterHumanReply(supabase, {
      igUserId: "customer-9",
      metaMessageId: "our-echo",
      text: "Bot reply that was not pending",
      attachments: [],
      isEcho: true,
      appId: "our-app",
      ownAppId: "our-app",
    });

    expect(writes).toEqual([]);
  });
});

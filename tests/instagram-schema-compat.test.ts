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
    const from = vi.fn();
    await pauseConversationAfterHumanReply({ from } as unknown as SupabaseClient, {
      igUserId: "customer-9",
      metaMessageId: "bot-echo-9",
      appId: "our-app",
      ownAppId: "our-app",
    });
    expect(from).not.toHaveBeenCalled();
  });
});

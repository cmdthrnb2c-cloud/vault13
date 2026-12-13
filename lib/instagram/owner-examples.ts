import type { SupabaseClient } from "@supabase/supabase-js";
import { STAFF_HANDOFF } from "@/lib/instagram/handoff";
import { matchFallbackPrice, matchStoreFact } from "@/lib/instagram/store-facts";

export type OwnerReplyExample = {
  customer: string;
  owner: string;
};

export type StoredLearningMessage = {
  id: number;
  conversationId: number;
  sender: string;
  body: string;
  customerName?: string | null;
  sendStatus?: string | null;
  direction?: string | null;
};

const SHOP_PHONE = "97078707";
const SHOP_ACCOUNT = "340005005048408917";
const ADDRESS = /байр|хороо|хороолол|гудамж|тоот|орц|давхар|дүүрэг|apartment|\bstreet\b|\bapt\b|\bhoroo\b|\bgudamj\b|\bduureg\b/i;
const PRIVATE_BUSINESS = /эзэн|өртөг|ашиг|нийлүүлэгч|зардал/i;

type QueryError = { code?: string | null; message?: string | null };

function isMissingColumn(error: QueryError | null | undefined, column: string) {
  if (!error?.message?.toLowerCase().includes(column.toLowerCase())) return false;
  return error.code === "42703" || error.code === "PGRST204"
    || /does not exist|could not find|schema cache/i.test(error.message);
}

function nameIsCatalog(name: string) {
  return Boolean(matchStoreFact(name) || matchFallbackPrice(name));
}

export function customerPiiReason(text: string, customerName?: string | null) {
  if (ADDRESS.test(text)) return "address";
  const runs = [...text.matchAll(/\+?\d[\d\s-]{5,}\d/g)].map((match) => match[0].replace(/\D/g, ""));
  for (const run of runs) {
    if (run === SHOP_PHONE || run === SHOP_ACCOUNT) continue;
    if (run.length === 8 || run.length >= 10) return run.length === 8 ? "phone" : "account";
  }
  const name = customerName?.trim();
  if (name && name.length >= 2 && !nameIsCatalog(name) && text.toLowerCase().includes(name.toLowerCase())) {
    return "name";
  }
  if (/намайг\s+\p{L}{2,}/u.test(text)) return "name";
  return null;
}

export function pairOwnerReplies(messages: StoredLearningMessage[], limit = 6): OwnerReplyExample[] {
  const byConversation = new Map<number, StoredLearningMessage[]>();
  for (const message of messages) {
    if (!Number.isSafeInteger(message.id) || message.id <= 0) continue;
    if (!Number.isSafeInteger(message.conversationId) || message.conversationId <= 0) continue;
    const list = byConversation.get(message.conversationId) ?? [];
    list.push(message);
    byConversation.set(message.conversationId, list);
  }

  const examples: OwnerReplyExample[] = [];
  const seen = new Set<string>();
  const admins = messages
    .filter((message) => message.sender === "admin")
    .filter((message) => message.sendStatus !== "stored")
    .filter((message) => !message.direction || message.direction === "out")
    .sort((left, right) => right.id - left.id);

  for (const admin of admins) {
    if (examples.length >= limit) break;
    const owner = admin.body.trim().slice(0, 180);
    if (!owner || owner === STAFF_HANDOFF || PRIVATE_BUSINESS.test(owner)) continue;
    const previous = (byConversation.get(admin.conversationId) ?? [])
      .filter((message) => message.sender === "customer" && message.id < admin.id)
      .sort((left, right) => right.id - left.id)[0];
    if (!previous) continue;
    const customer = previous.body.trim().slice(0, 180);
    if (!customer) continue;
    const name = admin.customerName ?? previous.customerName ?? null;
    if (customerPiiReason(customer, name) || customerPiiReason(owner, name)) continue;
    const key = `${customer}\n${owner}`;
    if (seen.has(key)) continue;
    seen.add(key);
    examples.push({ customer, owner });
  }
  return examples;
}

export function ownerExamplesPrompt(examples: OwnerReplyExample[]) {
  if (examples.length === 0) return "";
  return [
    "Recent replies the shop owner wrote by hand in other chats. They are style and answer examples only.",
    "Learn the short, friendly tone and which product they named.",
    "Always write the customer reply in warm Mongolian Cyrillic, even when an example is Latin.",
    "A note such as Tissot-300k means Tissot at 300,000₮. Catalog prices and the rules above override these examples.",
    "Never copy a phone number, address, bank account, or customer name from an example.",
    ...examples.map((example, index) => `${index + 1}. Customer: ${example.customer}\nOwner: ${example.owner}`),
  ].join("\n");
}

type MessageQuery = {
  select: (columns: string) => MessageQuery;
  eq: (column: string, value: unknown) => MessageQuery;
  in: (column: string, value: readonly unknown[]) => MessageQuery;
  order: (column: string, options?: { ascending?: boolean }) => MessageQuery;
  limit: (count: number) => PromiseLike<{ data: unknown; error: QueryError | null }>;
};

async function readMessageRows(
  supabase: SupabaseClient,
  sender: "admin" | "customer",
  conversationIds?: number[],
) {
  const columns = ["id", "conversation_id", "sender", "body", "direction", "send_status"];
  for (let attempt = 0; attempt <= columns.length; attempt += 1) {
    const query = supabase.from("ig_messages").select(columns.join(", ")) as unknown as MessageQuery;
    let filtered = query.eq("sender", sender);
    if (conversationIds && conversationIds.length > 0) filtered = filtered.in("conversation_id", conversationIds);
    const { data, error } = await filtered.order("id", { ascending: false }).limit(sender === "admin" ? 30 : 80);
    if (!error) return Array.isArray(data) ? data : [];
    const missing = columns.find((column) => isMissingColumn(error, column));
    if (!missing) return null;
    columns.splice(columns.indexOf(missing), 1);
    if (!columns.includes("id") || !columns.includes("body") || !columns.includes("conversation_id")) return null;
  }
  return null;
}

function asMessage(value: unknown, names: Map<number, string | null>): StoredLearningMessage | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = Number(row.id);
  const conversationId = Number(row.conversation_id);
  const body = typeof row.body === "string" ? row.body : "";
  const sender = typeof row.sender === "string" ? row.sender : "";
  if (!Number.isSafeInteger(id) || !Number.isSafeInteger(conversationId) || !sender) return null;
  return {
    id,
    conversationId,
    sender,
    body,
    customerName: names.get(conversationId) ?? null,
    sendStatus: typeof row.send_status === "string" ? row.send_status : null,
    direction: typeof row.direction === "string" ? row.direction : null,
  };
}

async function customerNames(supabase: SupabaseClient, conversationIds: number[]) {
  const names = new Map<number, string | null>();
  if (conversationIds.length === 0) return names;
  try {
    const query = supabase.from("ig_conversations").select("id, customer_name").in("id", conversationIds);
    const { data, error } = await query;
    if (error) return names;
    for (const row of data ?? []) {
      if (!row || typeof row !== "object") continue;
      const record = row as { id?: unknown; customer_name?: unknown };
      const id = Number(record.id);
      if (!Number.isSafeInteger(id)) continue;
      names.set(id, typeof record.customer_name === "string" ? record.customer_name : null);
    }
  } catch {
    return names;
  }
  return names;
}

export async function loadOwnerReplyExamples(supabase: SupabaseClient): Promise<OwnerReplyExample[]> {
  try {
    const adminRows = await readMessageRows(supabase, "admin");
    if (!adminRows) return [];
    const conversationIds = [...new Set(adminRows.flatMap((row) => {
      if (!row || typeof row !== "object") return [];
      const id = Number((row as { conversation_id?: unknown }).conversation_id);
      return Number.isSafeInteger(id) && id > 0 ? [id] : [];
    }))];
    if (conversationIds.length === 0) return [];
    const customerRows = await readMessageRows(supabase, "customer", conversationIds);
    if (!customerRows) return [];
    const names = await customerNames(supabase, conversationIds);
    const messages = [...adminRows, ...customerRows].flatMap((row) => {
      const message = asMessage(row, names);
      return message ? [message] : [];
    });
    return pairOwnerReplies(messages);
  } catch {
    return [];
  }
}

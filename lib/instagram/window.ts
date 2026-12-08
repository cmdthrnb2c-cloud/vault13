export const MESSAGING_WINDOW_MS = 24 * 60 * 60 * 1000;
export const HUMAN_AGENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export type OutboundWindow = "open" | "human_agent" | "closed";

export function outboundWindow(lastCustomerMessageAt: string | number | null, now = Date.now()): OutboundWindow {
  if (lastCustomerMessageAt === null || lastCustomerMessageAt === undefined || lastCustomerMessageAt === "") {
    return "closed";
  }

  const sentAt = typeof lastCustomerMessageAt === "number"
    ? lastCustomerMessageAt
    : Date.parse(lastCustomerMessageAt);
  if (!Number.isFinite(sentAt)) return "closed";

  const age = now - sentAt;
  if (age < 0) return "open";
  if (age <= MESSAGING_WINDOW_MS) return "open";
  if (age <= HUMAN_AGENT_WINDOW_MS) return "human_agent";
  return "closed";
}

export function botMayReply(lastCustomerMessageAt: string | number | null, now = Date.now()) {
  return outboundWindow(lastCustomerMessageAt, now) === "open";
}

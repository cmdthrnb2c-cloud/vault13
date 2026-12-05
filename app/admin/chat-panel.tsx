"use client";

import { useEffect, useState } from "react";
import { adminFetch } from "@/lib/admin-browser";

type Conversation = {
  id: number;
  ig_user_id: string;
  ig_username?: string | null;
  customer_name?: string | null;
  mode: "bot" | "human";
  needs_followup?: boolean;
  last_order_id?: number | null;
  last_customer_message_at?: string | null;
  last_message_preview?: string | null;
  updated_at?: string;
  window?: "open" | "human_agent" | "closed";
};

type ChatMessage = {
  id: number;
  direction: "in" | "out";
  sender: "customer" | "bot" | "admin";
  body: string;
  send_status?: string;
  created_at: string;
};

function titleOf(conversation: Conversation) {
  return conversation.customer_name || conversation.ig_username || `IG ${conversation.ig_user_id.slice(-6)}`;
}

function windowLabel(window: Conversation["window"]) {
  if (window === "open") return "24 цагийн дотор";
  if (window === "human_agent") return "Зөвхөн хүн хариулна";
  return "Цонх хаагдсан";
}

export function ChatPanel() {
  const [paused, setPaused] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [selected, setSelected] = useState<Conversation | null>(null);
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  const loadList = async () => {
    const response = await adminFetch("/api/admin/instagram");
    const result = await response.json();
    if (!response.ok) {
      setMessage(result.error || "Харилцаа ачаалж чадсангүй.");
      return;
    }
    setPaused(result.paused === true);
    setConfigured(result.configured !== false);
    setConversations(result.conversations ?? []);
  };

  const loadThread = async (conversationId: number) => {
    const response = await adminFetch(`/api/admin/instagram?conversationId=${conversationId}`);
    const result = await response.json();
    if (!response.ok) {
      setMessage(result.error || "Захидал ачаалж чадсангүй.");
      return;
    }
    setSelected(result.conversation ? { ...result.conversation, window: result.window } : null);
    setMessages(result.messages ?? []);
    setPaused(result.paused === true);
    setConfigured(result.configured !== false);
  };

  useEffect(() => {
    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      void loadList();
      if (selectedId) void loadThread(selectedId);
    };
    tick();
    const timer = window.setInterval(tick, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [selectedId]);

  const patch = async (body: Record<string, unknown>) => {
    setMessage("");
    const response = await adminFetch("/api/admin/instagram", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) {
      setMessage(result.error || "Хадгалж чадсангүй.");
      return;
    }
    await loadList();
    if (selectedId) await loadThread(selectedId);
  };

  return (
    <section className="mt-8 border border-white/20 p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs tracking-[0.2em] text-gray-500">INSTAGRAM</p>
          <h2 className="mt-2 text-xl font-bold">Харилцаа</h2>
          <p className="mt-2 max-w-xl text-sm text-gray-400">
            Бот каталогоос үнэ, өнгө, размер, үлдэгдэл уншиж монголоор хариулна. Зогсоовол та өөрөө хариулна.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void patch({ paused: !paused })}
          className="min-h-11 border border-white px-4 text-sm"
        >
          {paused ? "Ботыг асаах" : "Ботыг зогсоох"}
        </button>
      </div>

      {!configured && (
        <p className="mt-4 border border-amber-300/40 p-3 text-sm text-amber-200">
          Instagram илгээх токен холбогдоогүй. Захидал хадгалагдана, гэхдээ хэрэглэгч рүү очихгүй.
        </p>
      )}
      {paused && (
        <p className="mt-4 text-sm text-amber-200">Бот одоо зогссон. Шинэ захидал хадгалагдана, автоматаар хариулахгүй.</p>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
        <div className={selectedId ? "hidden lg:block" : "block"}>
          <div className="space-y-2">
            {conversations.length === 0 && (
              <p className="text-sm text-gray-500">Одоогоор Instagram харилцаа алга. Webhook холбогдсоны дараа энд гарна.</p>
            )}
            {conversations.map((conversation) => (
              <button
                key={conversation.id}
                type="button"
                onClick={() => setSelectedId(conversation.id)}
                className={`block w-full border p-3 text-left ${
                  selectedId === conversation.id ? "border-white" : "border-white/15"
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">{titleOf(conversation)}</span>
                  <span className="shrink-0 text-[10px] tracking-wider text-gray-500">
                    {conversation.mode === "human" ? "ХҮН" : "БОТ"}
                  </span>
                </span>
                <span className="mt-1 block truncate text-sm text-gray-400">
                  {conversation.last_message_preview || "Захидал алга"}
                </span>
                {conversation.needs_followup && (
                  <span className="mt-2 inline-block text-xs text-amber-200">Эзэн хариулах</span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className={selectedId ? "block" : "hidden lg:block"}>
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="mb-3 min-h-11 text-sm text-gray-300 lg:hidden"
          >
            ← Жагсаалт
          </button>
          {!selected && (
            <p className="text-sm text-gray-500">Харилцаа сонгоно уу.</p>
          )}
          {selected && (
            <>
              <div className="flex flex-col gap-3 border-b border-white/10 pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-semibold">{titleOf(selected)}</h3>
                  <p className="text-xs text-gray-500">
                    {windowLabel(selected.window)}
                    {selected.last_order_id ? ` · Захиалга #${selected.last_order_id}` : ""}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:flex">
                  <button
                    type="button"
                    onClick={() => void patch({
                      conversationId: selected.id,
                      mode: selected.mode === "human" ? "bot" : "human",
                    })}
                    className="min-h-11 border border-white/30 px-3 text-sm"
                  >
                    {selected.mode === "human" ? "Бот үргэлжлүүлнэ" : "Би хариулна"}
                  </button>
                  {selected.needs_followup && (
                    <button
                      type="button"
                      onClick={() => void patch({ conversationId: selected.id, needsFollowup: false })}
                      className="min-h-11 border border-white/30 px-3 text-sm"
                    >
                      Шалгасан
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-4 max-h-[60vh] space-y-3 overflow-y-auto pr-1">
                {messages.map((entry) => (
                  <div
                    key={entry.id}
                    className={`max-w-[95%] border p-3 text-sm sm:max-w-[80%] ${
                      entry.direction === "in"
                        ? "border-white/15"
                        : "ml-auto border-white/40"
                    }`}
                  >
                    <p className="text-[10px] tracking-wider text-gray-500">
                      {entry.sender === "customer" ? "ХЭРЭГЛЭГЧ" : entry.sender === "admin" ? "ТА" : "БОТ"}
                      {entry.send_status === "failed" ? " · илгээгдээгүй" : ""}
                      {entry.send_status === "skipped" ? " · цонх хаагдсан" : ""}
                    </p>
                    <p className="mt-2 whitespace-pre-wrap break-words">{entry.body}</p>
                  </div>
                ))}
              </div>

              <form
                className="mt-4 grid gap-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (!draft.trim()) return;
                  setSending(true);
                  setMessage("");
                  const response = await adminFetch("/api/admin/instagram", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ conversationId: selected.id, text: draft }),
                  });
                  const result = await response.json();
                  setSending(false);
                  if (!response.ok) {
                    setMessage(result.error || "Илгээж чадсангүй.");
                    await loadThread(selected.id);
                    return;
                  }
                  setDraft("");
                  await loadThread(selected.id);
                  await loadList();
                }}
              >
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  rows={3}
                  placeholder="Өөрийн хариугаа бичнэ"
                  className="min-h-24 w-full border border-white/20 bg-black p-3 text-base"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="min-h-11 border border-white text-sm disabled:opacity-40"
                >
                  {sending ? "Илгээж байна..." : "Илгээх"}
                </button>
                {selected.window === "closed" && (
                  <p className="text-sm text-amber-200">
                    7 хоногийн цонх хаагдсан. Хэрэглэгч дахин бичсэн үед хариу илгээнэ.
                  </p>
                )}
              </form>
            </>
          )}
        </div>
      </div>
      {message && <p className="mt-4 text-sm text-amber-200" role="status">{message}</p>}
    </section>
  );
}

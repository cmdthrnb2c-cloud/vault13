"use client";

import { useEffect, useState } from "react";

type Conversation = {
  id: number;
  ig_user_id: string;
  ig_username?: string | null;
  customer_name?: string | null;
  mode: "bot" | "human";
  handed_off?: boolean;
  handoff_reason?: string | null;
  handoff_question?: string | null;
  handoff_notify_status?: string | null;
  handoff_notify_error?: string | null;
  needs_followup?: boolean;
  last_order_id?: number | null;
  last_message_preview?: string | null;
  window?: "open" | "human_agent" | "closed";
};

type ChatMessage = {
  id: number;
  direction: "in" | "out";
  sender: "customer" | "bot" | "admin";
  body: string;
  send_status?: string;
};

function titleOf(conversation: Conversation) {
  return conversation.customer_name || conversation.ig_username || `IG ${conversation.ig_user_id.slice(-6)}`;
}

export default function InstagramAdminPage() {
  const [ready, setReady] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [paused, setPaused] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selected, setSelected] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [comments, setComments] = useState<{
    id: number;
    username?: string | null;
    from_id?: string | null;
    text?: string | null;
    public_reply?: string | null;
    status?: string | null;
    handoff_reason?: string | null;
  }[]>([]);

  const loadList = async () => {
    const response = await fetch("/api/admin/instagram", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) {
      setNotice(result.error || "Харилцаа ачаалж чадсангүй.");
      return;
    }
    setPaused(result.paused === true);
    setConversations(result.conversations ?? []);
    setComments(result.comments ?? []);
  };

  const loadThread = async (conversationId: number) => {
    const response = await fetch(`/api/admin/instagram?conversationId=${conversationId}`, { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) {
      setNotice(result.error || "Захидал ачаалж чадсангүй.");
      return;
    }
    setSelected(result.conversation ? { ...result.conversation, window: result.window } : null);
    setMessages(result.messages ?? []);
    setPaused(result.paused === true);
  };

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin/auth", { cache: "no-store" })
      .then((response) => response.json())
      .then((result) => {
        if (!cancelled) setLoggedIn(result.authenticated === true);
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!loggedIn) return;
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
  }, [loggedIn, selectedId]);

  const patch = async (body: Record<string, unknown>) => {
    setNotice("");
    const response = await fetch("/api/admin/instagram", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) {
      setNotice(result.error || "Хадгалж чадсангүй.");
      return;
    }
    await loadList();
    if (selectedId) await loadThread(selectedId);
  };

  if (!ready) {
    return <main className="min-h-screen bg-black p-8 text-white">Нэвтрэлтийг шалгаж байна...</main>;
  }

  if (!loggedIn) {
    return (
      <main className="min-h-screen bg-black p-6 text-white">
        <form
          className="mx-auto max-w-md"
          onSubmit={async (event) => {
            event.preventDefault();
            setNotice("");
            const response = await fetch("/api/admin/auth", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ password }),
            });
            const result = await response.json();
            if (!response.ok) {
              setNotice(result.error || "Нэвтрэхэд алдаа гарлаа.");
              return;
            }
            setPassword("");
            setLoggedIn(true);
          }}
        >
          <h1 className="text-3xl font-bold">VAULT 13</h1>
          <p className="mt-2 text-gray-400">Instagram харилцаа</p>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Нууц үг"
            className="mt-6 min-h-11 w-full border border-white bg-black p-4"
          />
          <button type="submit" className="mt-4 min-h-11 w-full border border-white py-4">НЭВТРЭХ</button>
          {notice && <p className="mt-4 text-amber-200">{notice}</p>}
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-black px-4 py-8 text-white sm:px-6">
      <div className="mx-auto max-w-5xl">
        <h1 className="text-2xl font-bold tracking-[0.16em] sm:text-3xl">INSTAGRAM</h1>
        <p className="mt-2 max-w-xl text-sm text-gray-400">
          Бот каталогоос үнэ, үлдэгдэл уншиж монголоор хариулна. Энд зогсоож, нэг харилцааг гараар авч болно.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => void patch({ paused: !paused })} className="min-h-11 border border-white px-4 text-sm">
            {paused ? "Ботыг асаах" : "Ботыг зогсоох"}
          </button>
          <button
            type="button"
            onClick={async () => {
              await fetch("/api/admin/auth", { method: "DELETE" });
              setLoggedIn(false);
            }}
            className="min-h-11 border border-white/30 px-4 text-sm"
          >
            Гарах
          </button>
        </div>
        {paused && <p className="mt-4 text-sm text-amber-200">Бот зогссон. Шинэ захидал хадгалагдана, автоматаар хариулахгүй.</p>}
        {conversations.some((item) => item.handed_off) && (
          <div className="mt-4 border border-amber-300/50 p-4 text-sm">
            <p className="font-semibold text-amber-200">Танд шилжүүлсэн харилцаа</p>
            <ul className="mt-2 space-y-2">
              {conversations.filter((item) => item.handed_off).map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => setSelectedId(item.id)} className="text-left">
                    {titleOf(item)} — {item.handoff_question || item.last_message_preview || "асуулт"}
                  </button>
                  {item.handoff_notify_status !== "sent" && (
                    <p className="text-amber-100">
                      Мэдэгдэл очоогүй: {item.handoff_notify_error || "24 цагийн цонх хаагдсан байж магадгүй."}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-4 border border-white/15 p-4 text-sm text-gray-300">
          <p className="font-semibold text-white">Хувийн дугаараа олох</p>
          <p className="mt-2">
            Хувийн Instagram-аасаа VAULT13 бизнес хаяг руу нэг мессеж бичээрэй. Дараа нь доорх илгээгчийн дугаараа хуулж Vercel дээр `OWNER_INSTAGRAM_USER_ID` гэж тавина. 24 цаг тутамд нэг мессеж бичвэл мэдэгдэл хүрнэ.
          </p>
          <ul className="mt-3 space-y-1 font-mono text-xs">
            {conversations.slice(0, 8).map((item) => (
              <li key={`id-${item.id}`}>{item.ig_user_id} — {titleOf(item)}</li>
            ))}
            {conversations.length === 0 && <li>Одоогоор илгээгч алга.</li>}
          </ul>
        </div>
        <div className="mt-4 border border-white/15 p-4 text-sm">
          <p className="font-semibold">Сүүлийн сэтгэгдэл</p>
          {comments.length === 0 && <p className="mt-2 text-gray-500">Сэтгэгдэл алга.</p>}
          <ul className="mt-3 space-y-3">
            {comments.map((comment) => (
              <li key={comment.id} className="border-t border-white/10 pt-3">
                <p className="text-xs text-gray-500">
                  {comment.username ? `@${comment.username}` : comment.from_id} · {comment.status}
                  {comment.handoff_reason ? ` · ${comment.handoff_reason}` : ""}
                </p>
                <p className="mt-1">{comment.text}</p>
                {comment.public_reply && <p className="mt-1 text-gray-300">{comment.public_reply}</p>}
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
          <div className={selectedId ? "hidden space-y-2 lg:block" : "space-y-2"}>
            {conversations.length === 0 && (
              <p className="text-sm text-gray-500">Одоогоор харилцаа алга. Webhook холбогдсоны дараа энд гарна.</p>
            )}
            {conversations.map((conversation) => (
              <button
                key={conversation.id}
                type="button"
                onClick={() => setSelectedId(conversation.id)}
                className="block w-full border border-white/15 p-3 text-left"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">{titleOf(conversation)}</span>
                  <span className="text-[10px] text-gray-500">{conversation.handed_off ? "ШИЛЖҮҮЛСЭН" : conversation.mode === "human" ? "ХҮН" : "БОТ"}</span>
                </span>
                <span className="mt-1 block truncate text-sm text-gray-400">{conversation.last_message_preview || "Захидал алга"}</span>
                {conversation.needs_followup && <span className="mt-2 block text-xs text-amber-200">Эзэн хариулах</span>}
              </button>
            ))}
          </div>

          <div className={selectedId ? "block" : "hidden lg:block"}>
            {selectedId && (
              <button type="button" onClick={() => setSelectedId(null)} className="mb-3 min-h-11 text-sm lg:hidden">← Жагсаалт</button>
            )}
            {!selected && <p className="text-sm text-gray-500">Харилцаа сонгоно уу.</p>}
            {selected && (
              <>
                <div className="flex flex-col gap-3 border-b border-white/10 pb-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="font-semibold">{titleOf(selected)}</h2>
                    <p className="text-xs text-gray-500">
                      {selected.window === "open" ? "24 цагийн дотор" : selected.window === "human_agent" ? "Зөвхөн хүн хариулна" : "Цонх хаагдсан"}
                      {selected.last_order_id ? ` · Захиалга #${selected.last_order_id}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selected.handed_off && (
                      <button
                        type="button"
                        onClick={() => void patch({ conversationId: selected.id, handedOff: false })}
                        className="min-h-11 border border-white px-3 text-sm"
                      >
                        Бот үргэлжлүүлнэ
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void patch({
                        conversationId: selected.id,
                        mode: selected.mode === "human" ? "bot" : "human",
                      })}
                      className="min-h-11 border border-white/30 px-3 text-sm"
                    >
                      {selected.mode === "human" ? "Ботод буцаах" : "Би хариулна"}
                    </button>
                  </div>
                </div>
                <div className="mt-4 max-h-[60vh] space-y-3 overflow-y-auto">
                  {messages.map((entry) => (
                    <div key={entry.id} className={`max-w-[95%] border p-3 text-sm sm:max-w-[80%] ${entry.direction === "in" ? "border-white/15" : "ml-auto border-white/40"}`}>
                      <p className="text-[10px] tracking-wider text-gray-500">
                        {entry.sender === "customer" ? "ХЭРЭГЛЭГЧ" : entry.sender === "admin" ? "ТА" : "БОТ"}
                        {entry.send_status === "failed" ? " · илгээгдээгүй" : ""}
                      </p>
                      <p className="mt-2 whitespace-pre-wrap break-words">{entry.body}</p>
                    </div>
                  ))}
                </div>
                <form
                  className="mt-4 grid gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    setNotice("");
                    const response = await fetch("/api/admin/instagram", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ conversationId: selected.id, text: draft }),
                    });
                    const result = await response.json();
                    if (!response.ok) {
                      setNotice(result.error || "Илгээж чадсангүй.");
                      return;
                    }
                    setDraft("");
                    await loadThread(selected.id);
                  }}
                >
                  <textarea
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    rows={3}
                    placeholder="Өөрийн хариугаа бичнэ"
                    className="w-full border border-white/20 bg-black p-3 text-base"
                  />
                  <button type="submit" disabled={!draft.trim()} className="min-h-11 border border-white text-sm disabled:opacity-40">
                    Илгээх
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
        {notice && <p className="mt-4 text-sm text-amber-200" role="status">{notice}</p>}
      </div>
    </main>
  );
}

import { NextResponse } from "next/server";
import { hasAdminSession } from "@/lib/admin-auth";
import { instagramSendingConfigured, sendInstagramReply } from "@/lib/instagram/graph";
import { humanAgentEnabled } from "@/lib/instagram/handoff";
import { outboundWindow } from "@/lib/instagram/window";
import { createSupabaseAdminClient } from "@/lib/supabase-server";

export const runtime = "nodejs";

const CONVERSATION_COLUMNS = "id, ig_user_id, ig_username, customer_name, mode, handed_off, handoff_reason, handoff_question, handoff_notify_status, handoff_notify_error, needs_followup, last_order_id, last_customer_message_at, last_message_preview, updated_at";

export async function GET(request: Request) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });
  }

  const conversationId = Number(new URL(request.url).searchParams.get("conversationId"));
  try {
    const supabase = createSupabaseAdminClient();
    const settings = await supabase.from("ig_bot_settings").select("paused").eq("id", 1).maybeSingle();
    if (settings.error) throw settings.error;

    if (Number.isSafeInteger(conversationId) && conversationId > 0) {
      const [messages, conversation] = await Promise.all([
        supabase.from("ig_messages").select("id, direction, sender, body, send_status, created_at").eq("conversation_id", conversationId).order("id", { ascending: true }).limit(200),
        supabase.from("ig_conversations").select(CONVERSATION_COLUMNS).eq("id", conversationId).maybeSingle(),
      ]);
      if (messages.error) throw messages.error;
      if (conversation.error) throw conversation.error;
      return NextResponse.json({
        configured: instagramSendingConfigured(),
        paused: settings.data?.paused === true,
        conversation: conversation.data,
        window: outboundWindow(conversation.data?.last_customer_message_at ?? null),
        messages: messages.data ?? [],
      });
    }

    const [conversations, comments] = await Promise.all([
      supabase.from("ig_conversations").select(CONVERSATION_COLUMNS).order("updated_at", { ascending: false }).limit(100),
      supabase.from("instagram_comments").select("id, comment_id, username, from_id, text, public_reply, reply_text, status, handoff_reason, permalink, created_at").order("id", { ascending: false }).limit(30),
    ]);
    if (conversations.error) throw conversations.error;
    if (comments.error) throw comments.error;
    return NextResponse.json({
      configured: instagramSendingConfigured(),
      paused: settings.data?.paused === true,
      conversations: (conversations.data ?? []).map((conversation) => ({
        ...conversation,
        window: outboundWindow(conversation.last_customer_message_at),
      })),
      comments: comments.data ?? [],
    });
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Instagram харилцааг ачаалж чадсангүй.", details }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });
  }

  let body: { paused?: unknown; conversationId?: unknown; mode?: unknown; needsFollowup?: unknown; handedOff?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Хүсэлтийн өгөгдөл буруу байна." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    if (typeof body.paused === "boolean") {
      const { error } = await supabase.from("ig_bot_settings").update({ paused: body.paused, updated_at: new Date().toISOString() }).eq("id", 1);
      if (error) throw error;
    }

    const conversationId = Number(body.conversationId);
    if (Number.isSafeInteger(conversationId) && conversationId > 0) {
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.mode === "bot" || body.mode === "human") {
        updates.mode = body.mode;
        updates.human_paused_until = null;
      }
      if (body.handedOff === false) {
        updates.handed_off = false;
        updates.handoff_reason = null;
        updates.handoff_question = null;
        updates.handoff_notify_status = null;
        updates.handoff_notify_error = null;
        updates.needs_followup = false;
        updates.mode = "bot";
        updates.human_paused_until = null;
      }
      if (typeof body.needsFollowup === "boolean") updates.needs_followup = body.needsFollowup;
      if (Object.keys(updates).length > 1) {
        const { error } = await supabase.from("ig_conversations").update(updates).eq("id", conversationId);
        if (error) throw error;
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Тохиргоо хадгалж чадсангүй.", details }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });
  }

  let body: { conversationId?: unknown; text?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Хүсэлтийн өгөгдөл буруу байна." }, { status: 400 });
  }

  const conversationId = Number(body.conversationId);
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!Number.isSafeInteger(conversationId) || conversationId <= 0 || text.length < 1 || text.length > 1000) {
    return NextResponse.json({ error: "Хариу хоосон эсвэл хэт урт байна." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: conversation, error } = await supabase
      .from("ig_conversations")
      .select("id, ig_user_id, last_customer_message_at")
      .eq("id", conversationId)
      .maybeSingle();
    if (error) throw error;
    if (!conversation) return NextResponse.json({ error: "Харилцаа олдсонгүй." }, { status: 404 });

    const window = outboundWindow(conversation.last_customer_message_at);
    if (window === "closed") {
      return NextResponse.json({ error: "Сүүлийн захидал 7 хоногоос өнгөрсөн тул Instagram руу илгээх боломжгүй." }, { status: 409 });
    }
    if (window === "human_agent" && !humanAgentEnabled()) {
      return NextResponse.json({
        error: "24 цаг өнгөрсөн. Human Agent зөвшөөрөлгүй тул илгээхгүй. INSTAGRAM_HUMAN_AGENT=true гэж зөвхөн Meta зөвшөөрсний дараа тавина.",
      }, { status: 409 });
    }

    const sent = await sendInstagramReply({
      recipientId: conversation.ig_user_id,
      text,
      imageUrls: [],
      humanAgent: window === "human_agent" && humanAgentEnabled(),
    });
    const now = new Date().toISOString();
    const messageId = sent.ok ? sent.messageId : null;
    await supabase.from("ig_messages").insert({
      conversation_id: conversationId,
      ...(messageId ? { meta_message_id: messageId } : {}),
      direction: "out",
      sender: "admin",
      body: text,
      send_status: sent.ok ? "sent" : "failed",
    });
    await supabase.from("ig_conversations").update({
      mode: "human",
      needs_followup: false,
      last_message_preview: text.slice(0, 180),
      updated_at: now,
    }).eq("id", conversationId);

    if (!sent.ok) return NextResponse.json({ error: sent.error, saved: true }, { status: 502 });
    return NextResponse.json({ ok: true, window });
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Хариу илгээж чадсангүй.", details }, { status: 500 });
  }
}

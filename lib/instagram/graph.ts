import type { InstagramAttachment } from "@/lib/instagram/types";

export function instagramTextBody(recipientId: string, text: string, humanAgent: boolean) {
  return {
    recipient: { id: recipientId },
    message: { text },
    ...(humanAgent ? { messaging_type: "MESSAGE_TAG" as const, tag: "HUMAN_AGENT" as const } : {}),
  };
}

export function instagramImageBody(recipientId: string, imageUrl: string, humanAgent: boolean) {
  return {
    recipient: { id: recipientId },
    message: {
      attachment: {
        type: "image",
        payload: { url: imageUrl, is_reusable: true },
      },
    },
    ...(humanAgent ? { messaging_type: "MESSAGE_TAG" as const, tag: "HUMAN_AGENT" as const } : {}),
  };
}

function graphTarget() {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN?.trim() ?? "";
  const accountId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID?.trim() ?? "";
  const version = process.env.META_GRAPH_VERSION?.trim() || "v21.0";
  if (!token || !accountId || !/^\d+$/.test(accountId)) return null;
  return {
    token,
    url: `https://graph.facebook.com/${version}/${accountId}/messages`,
  };
}

export function instagramSendingConfigured() {
  return graphTarget() !== null;
}

export async function fetchInstagramPostDetails(attachment: InstagramAttachment): Promise<InstagramAttachment> {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN?.trim() ?? "";
  const mediaId = attachment.mediaId?.trim() ?? "";
  if (!token || !/^\d+$/.test(mediaId) || (attachment.caption && attachment.permalink)) return attachment;
  const version = process.env.META_GRAPH_VERSION?.trim() || "v21.0";
  try {
    const response = await fetch(
      `https://graph.facebook.com/${version}/${mediaId}?fields=caption,permalink`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(2500),
      },
    );
    if (!response.ok) return attachment;
    const payload = await response.json() as { caption?: unknown; permalink?: unknown };
    return {
      ...attachment,
      ...(attachment.caption || typeof payload.caption !== "string" ? {} : { caption: payload.caption.slice(0, 500) }),
      ...(attachment.permalink || typeof payload.permalink !== "string" ? {} : { permalink: payload.permalink.slice(0, 500) }),
    };
  } catch {
    return attachment;
  }
}

async function postGraph(url: string, token: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });

  if (response.ok) {
    let messageId: string | null = null;
    try {
      const payload = await response.json() as { message_id?: string };
      if (typeof payload.message_id === "string" && payload.message_id.trim()) {
        messageId = payload.message_id.trim();
      }
    } catch {
      messageId = null;
    }
    return { ok: true as const, messageId };
  }
  let detail = `Instagram ${response.status}`;
  try {
    const payload = await response.json() as { error?: { message?: string } };
    if (payload.error?.message) detail = payload.error.message.slice(0, 300);
  } catch {
    // The status is enough.
  }
  return { ok: false as const, error: detail };
}

async function postMessage(body: unknown) {
  const target = graphTarget();
  if (!target) return { ok: false as const, error: "Instagram илгээх токен тохируулаагүй байна." };
  return postGraph(target.url, target.token, body);
}

export async function sendPublicCommentReply(commentId: string, message: string) {
  const target = graphTarget();
  if (!/^\d+$/.test(commentId)) {
    return { ok: false as const, error: "Сэтгэгдлийн дугаар буруу байна." };
  }
  if (!target) return { ok: false as const, error: "Instagram илгээх токен тохируулаагүй байна." };
  const version = process.env.META_GRAPH_VERSION?.trim() || "v21.0";
  return postGraph(
    `https://graph.facebook.com/${version}/${commentId}/replies`,
    target.token,
    { message: message.slice(0, 1000) }
  );
}

export async function sendPrivateCommentReply(commentId: string, text: string) {
  if (!/^\d+$/.test(commentId)) {
    return { ok: false as const, error: "Сэтгэгдлийн дугаар буруу байна." };
  }
  return postMessage({
    recipient: { comment_id: commentId },
    message: { text: text.slice(0, 1000) },
  });
}

export async function sendOwnerHandoff(text: string) {
  const ownerId = process.env.OWNER_INSTAGRAM_USER_ID?.trim() ?? "";
  if (!ownerId) {
    return { ok: false as const, error: "OWNER_INSTAGRAM_USER_ID тохируулаагүй." };
  }
  return sendInstagramReply({
    recipientId: ownerId,
    text,
    imageUrls: [],
    humanAgent: process.env.INSTAGRAM_HUMAN_AGENT === "true",
  });
}

export async function sendInstagramReply(input: {
  recipientId: string;
  text: string;
  imageUrls: string[];
  humanAgent: boolean;
}) {
  if (!/^\d+$/.test(input.recipientId)) {
    return { ok: false as const, error: "Instagram хэрэглэгчийн дугаар буруу байна." };
  }

  const textResult = await postMessage(
    instagramTextBody(input.recipientId, input.text.slice(0, 1000), input.humanAgent)
  );
  if (!textResult.ok) return textResult;

  for (const imageUrl of input.imageUrls.slice(0, 3)) {
    if (!/^https:\/\/\S+$/i.test(imageUrl)) continue;
    const imageResult = await postMessage(
      instagramImageBody(input.recipientId, imageUrl, input.humanAgent)
    );
    if (!imageResult.ok) {
      await postMessage(instagramTextBody(
        input.recipientId,
        "Зургийг явуулж чадсангүй. Би таныг ажилтантай холболоо, хариу өгтөл түр хүлээнэ үү.",
        input.humanAgent
      ));
      return { ok: true as const, messageId: textResult.messageId ?? null, imageError: imageResult.error };
    }
  }

  return { ok: true as const, messageId: textResult.messageId ?? null };
}

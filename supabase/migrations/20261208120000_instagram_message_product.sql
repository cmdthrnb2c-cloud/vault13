-- Stores which catalog product a bot message was about, so a reply to that
-- message can use the same product. Outgoing Graph message ids go in meta_message_id.

alter table public.ig_messages
  add column if not exists product_id bigint;

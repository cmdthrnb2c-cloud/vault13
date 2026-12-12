-- Store a bounded bot pause after a human replies to an Instagram conversation.

alter table public.ig_conversations
  add column if not exists human_paused_until timestamptz;

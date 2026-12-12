-- Adds structured, per-conversation understanding memory.
-- Checkout draft remains the server-authoritative order state.

alter table public.ig_conversations
  add column if not exists context jsonb not null default '{}'::jsonb;

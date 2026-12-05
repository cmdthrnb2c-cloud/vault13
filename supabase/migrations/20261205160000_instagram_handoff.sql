-- Adds handoff fields to Instagram conversations.
-- Apply after supabase/migrations/20261205140000_instagram_bot.sql.
-- Does not change products, orders, or the website payment function.

alter table public.ig_conversations
  add column if not exists handed_off boolean not null default false,
  add column if not exists handoff_reason text,
  add column if not exists handoff_question text,
  add column if not exists handoff_notify_status text,
  add column if not exists handoff_notify_error text,
  add column if not exists handoff_notified_at timestamptz;

comment on column public.ig_conversations.handed_off is
  'True after the bot hands the chat to the owner. The bot stays quiet until this is cleared.';

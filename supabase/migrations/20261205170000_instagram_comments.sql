-- Stores Instagram comments the bot has already seen, so Meta retries do not reply twice.
-- Apply after supabase/migrations/20261205140000_instagram_bot.sql.
-- Does not change products, orders, or website payment.

create table if not exists public.instagram_comments (
  id bigint generated always as identity primary key,
  comment_id text not null unique,
  media_id text,
  from_id text,
  username text,
  text text not null default '',
  reply_text text,
  public_reply text,
  status text not null default 'processing',
  handoff_reason text,
  permalink text,
  created_at timestamptz not null default now(),
  constraint instagram_comments_status_check check (
    status in ('processing', 'replied', 'skipped', 'failed', 'handed_off')
  )
);

comment on table public.instagram_comments is
  'One row per Instagram comment id. A repeated delivery does not create a second public reply.';

alter table public.instagram_comments enable row level security;
revoke all on public.instagram_comments from public, anon, authenticated;

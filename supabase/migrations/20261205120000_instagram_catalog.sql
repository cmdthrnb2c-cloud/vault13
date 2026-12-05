-- Instagram chatbot, conversation history, and a sold-out flag.
-- Apply after supabase/migrations/20261205000000_inventory_orders.sql.
-- Safe to re-run. This file does not replace products, orders, or stock functions.
-- Do not run it until the owner has read what it adds.

alter table public.products
  add column if not exists listing_status text not null default 'available';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'products_listing_status_check'
  ) then
    alter table public.products
      add constraint products_listing_status_check
      check (listing_status in ('available', 'sold_out'));
  end if;
end $$;

comment on column public.products.listing_status is
  'available: can be sold. sold_out: hidden from new orders, while color and size counts stay as they are.';

create table if not exists public.ig_conversations (
  id bigint generated always as identity primary key,
  ig_user_id text not null unique,
  ig_username text,
  customer_name text,
  mode text not null default 'bot',
  draft jsonb not null default '{}'::jsonb,
  needs_followup boolean not null default false,
  last_order_id bigint,
  last_customer_message_at timestamptz,
  last_message_preview text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'ig_conversations_mode_check'
  ) then
    alter table public.ig_conversations
      add constraint ig_conversations_mode_check
      check (mode in ('bot', 'human'));
  end if;
end $$;

comment on table public.ig_conversations is
  'One row per Instagram customer. mode=human means the owner is replying and the bot stays quiet.';

create table if not exists public.ig_messages (
  id bigint generated always as identity primary key,
  conversation_id bigint not null references public.ig_conversations (id) on delete cascade,
  meta_message_id text,
  direction text not null,
  sender text not null,
  body text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  intent text,
  send_status text not null default 'stored',
  created_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'ig_messages_direction_check'
  ) then
    alter table public.ig_messages
      add constraint ig_messages_direction_check
      check (direction in ('in', 'out'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'ig_messages_sender_check'
  ) then
    alter table public.ig_messages
      add constraint ig_messages_sender_check
      check (sender in ('customer', 'bot', 'admin'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'ig_messages_send_status_check'
  ) then
    alter table public.ig_messages
      add constraint ig_messages_send_status_check
      check (send_status in ('stored', 'sent', 'skipped', 'failed'));
  end if;
end $$;

create unique index if not exists ig_messages_meta_message_id_idx
  on public.ig_messages (meta_message_id)
  where meta_message_id is not null;

create index if not exists ig_messages_conversation_idx
  on public.ig_messages (conversation_id, id);

comment on column public.ig_messages.meta_message_id is
  'Instagram message id. A repeated delivery of the same id is ignored.';

create table if not exists public.ig_bot_settings (
  id integer primary key,
  paused boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint ig_bot_settings_singleton check (id = 1)
);

insert into public.ig_bot_settings (id, paused)
values (1, false)
on conflict (id) do nothing;

comment on table public.ig_bot_settings is
  'Single switch. paused=true stops automatic replies. Messages are still saved.';

create table if not exists public.ig_order_keys (
  idempotency_key text primary key,
  order_id bigint not null references public.orders (id) on delete restrict,
  conversation_id bigint references public.ig_conversations (id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.ig_order_keys is
  'Stops a repeated Instagram yes, or a Meta retry, from creating a second order or taking stock twice.';

-- Places an Instagram order through the existing create_vault13_order reservation.
-- The same idempotency key returns the original order and does not touch stock again.
create or replace function public.create_vault13_instagram_order(
  p_idempotency_key text,
  p_conversation_id bigint,
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_items jsonb,
  p_total bigint,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  existing_order_id bigint;
  created jsonb;
  order_id bigint;
begin
  if p_idempotency_key is null
     or length(btrim(p_idempotency_key)) < 8
     or length(p_idempotency_key) > 200 then
    raise exception 'INVALID_IDEMPOTENCY';
  end if;

  perform public.vault13_lock_inventory();

  select order_id
    into existing_order_id
    from public.ig_order_keys
   where idempotency_key = btrim(p_idempotency_key)
   for update;

  if existing_order_id is not null then
    select to_jsonb(existing_order)
      into created
      from public.orders as existing_order
     where existing_order.id = existing_order_id;

    if created is null then
      return jsonb_build_object(
        'duplicate', true,
        'missing', true,
        'id', existing_order_id
      );
    end if;

    return created || jsonb_build_object('duplicate', true);
  end if;

  created := public.create_vault13_order(
    p_customer_name,
    p_customer_phone,
    p_customer_address,
    'CASH',
    p_items,
    p_total,
    'MANUAL',
    'INSTAGRAM',
    'PENDING',
    'Төлбөр хүлээгдэж байна',
    p_notes,
    null
  );

  order_id := (created ->> 'id')::bigint;
  if order_id is null then
    raise exception 'INVALID_ORDER';
  end if;

  insert into public.ig_order_keys (idempotency_key, order_id, conversation_id)
  values (btrim(p_idempotency_key), order_id, p_conversation_id);

  return created || jsonb_build_object('duplicate', false);
end;
$$;

revoke all on function public.create_vault13_instagram_order(text, bigint, text, text, text, jsonb, bigint, text) from public, anon, authenticated;
grant execute on function public.create_vault13_instagram_order(text, bigint, text, text, text, jsonb, bigint, text) to service_role;

alter table public.ig_conversations enable row level security;
alter table public.ig_messages enable row level security;
alter table public.ig_bot_settings enable row level security;
alter table public.ig_order_keys enable row level security;

revoke all on public.ig_conversations from public, anon, authenticated;
revoke all on public.ig_messages from public, anon, authenticated;
revoke all on public.ig_bot_settings from public, anon, authenticated;
revoke all on public.ig_order_keys from public, anon, authenticated;

grant select, update on public.ig_conversations to authenticated;
grant select on public.ig_messages to authenticated;
grant select, update on public.ig_bot_settings to authenticated;
grant select on public.ig_order_keys to authenticated;

drop policy if exists vault13_admin_ig_conversations on public.ig_conversations;
create policy vault13_admin_ig_conversations
  on public.ig_conversations
  for all
  to authenticated
  using (public.is_vault13_admin())
  with check (public.is_vault13_admin());

drop policy if exists vault13_admin_ig_messages_read on public.ig_messages;
create policy vault13_admin_ig_messages_read
  on public.ig_messages
  for select
  to authenticated
  using (public.is_vault13_admin());

drop policy if exists vault13_admin_ig_settings on public.ig_bot_settings;
create policy vault13_admin_ig_settings
  on public.ig_bot_settings
  for all
  to authenticated
  using (public.is_vault13_admin())
  with check (public.is_vault13_admin());

drop policy if exists vault13_admin_ig_order_keys_read on public.ig_order_keys;
create policy vault13_admin_ig_order_keys_read
  on public.ig_order_keys
  for select
  to authenticated
  using (public.is_vault13_admin());

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
        from pg_publication_rel pr
        join pg_publication p on p.oid = pr.prpubid
        join pg_class c on c.oid = pr.prrelid
       where p.pubname = 'supabase_realtime'
         and c.relname = 'ig_conversations'
         and c.relnamespace = 'public'::regnamespace
    ) then
      alter publication supabase_realtime add table public.ig_conversations;
    end if;
    if not exists (
      select 1
        from pg_publication_rel pr
        join pg_publication p on p.oid = pr.prpubid
        join pg_class c on c.oid = pr.prrelid
       where p.pubname = 'supabase_realtime'
         and c.relname = 'ig_messages'
         and c.relnamespace = 'public'::regnamespace
    ) then
      alter publication supabase_realtime add table public.ig_messages;
    end if;
  end if;
end $$;

-- Public product photos so Instagram can fetch them. The server uploads with the service role.
do $bucket$
begin
  insert into storage.buckets (id, name, public)
  values ('product-images', 'product-images', true)
  on conflict (id) do update set public = excluded.public;
exception
  when undefined_table or insufficient_privilege then
    raise notice 'product-images bucket was not created automatically: %', sqlerrm;
end
$bucket$;

do $policy$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'storage.objects is missing; create the product-images bucket in the dashboard.';
    return;
  end if;

  execute 'drop policy if exists vault13_product_images_public_read on storage.objects';
  execute 'create policy vault13_product_images_public_read on storage.objects for select to public using (bucket_id = ''product-images'')';
exception
  when others then
    raise notice 'product image read policy was not created: %', sqlerrm;
end
$policy$;

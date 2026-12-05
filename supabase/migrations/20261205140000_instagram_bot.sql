-- Instagram shop assistant.
-- Apply after the checkout migration and the color/size scripts already used by the website.
-- Adds chat storage and one order function. It does not change the website tables' existing columns,
-- and it does not replace the QPay payment function.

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
  updated_at timestamptz not null default now(),
  constraint ig_conversations_mode_check check (mode in ('bot', 'human'))
);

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
  created_at timestamptz not null default now(),
  constraint ig_messages_direction_check check (direction in ('in', 'out')),
  constraint ig_messages_sender_check check (sender in ('customer', 'bot', 'admin')),
  constraint ig_messages_send_status_check check (send_status in ('stored', 'sent', 'skipped', 'failed'))
);

create unique index if not exists ig_messages_meta_message_id_idx
  on public.ig_messages (meta_message_id)
  where meta_message_id is not null;

create index if not exists ig_messages_conversation_idx
  on public.ig_messages (conversation_id, id);

create table if not exists public.ig_bot_settings (
  id integer primary key,
  paused boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint ig_bot_settings_singleton check (id = 1)
);

insert into public.ig_bot_settings (id, paused)
values (1, false)
on conflict (id) do nothing;

create table if not exists public.ig_order_keys (
  idempotency_key text primary key,
  order_id bigint not null references public.orders (id) on delete restrict,
  conversation_id bigint references public.ig_conversations (id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.ig_order_keys is
  'One Instagram checkout is saved once. A repeated yes or a Meta retry returns the same order and does not change stock again.';

create or replace function public.vault13_ig_price(value text)
returns bigint
language plpgsql
immutable
as $$
declare
  raw text;
begin
  raw := regexp_replace(coalesce(value, ''), '[^0-9.]', '', 'g');
  if raw !~ '^[0-9]+(\.0+)?$' then
    return null;
  end if;
  return floor(raw::numeric)::bigint;
end;
$$;

-- Creates one Instagram order and removes the stock once.
-- The same idempotency key returns the original order and does not touch stock.
create or replace function public.create_vault13_instagram_order(
  p_idempotency_key text,
  p_conversation_id bigint,
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_items jsonb,
  p_total bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  existing_order_id bigint;
  item jsonb;
  product_id bigint;
  quantity integer;
  variant_color text;
  variant_size text;
  product_variants jsonb;
  product_price_text text;
  unit_price bigint;
  variant_price bigint;
  matching_stock integer;
  has_variants boolean;
  item_preorder boolean;
  has_preorder boolean := false;
  computed_total bigint := 0;
  rebuilt jsonb := '[]'::jsonb;
  stored_item jsonb;
  created public.orders%rowtype;
begin
  if p_idempotency_key is null
     or length(btrim(p_idempotency_key)) < 8
     or length(p_idempotency_key) > 200
     or p_customer_name is null or length(btrim(p_customer_name)) = 0 or length(p_customer_name) > 120
     or p_customer_phone is null or length(btrim(p_customer_phone)) = 0 or length(p_customer_phone) > 40
     or p_customer_address is null or length(btrim(p_customer_address)) = 0 or length(p_customer_address) > 500
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 20 then
    raise exception 'INVALID_ORDER';
  end if;

  perform pg_advisory_xact_lock(8413002);

  select order_id
    into existing_order_id
    from public.ig_order_keys
   where idempotency_key = btrim(p_idempotency_key)
   for update;

  if existing_order_id is not null then
    select to_jsonb(existing_order)
      into stored_item
      from public.orders as existing_order
     where existing_order.id = existing_order_id;

    if stored_item is null then
      return jsonb_build_object('duplicate', true, 'missing', true, 'id', existing_order_id);
    end if;
    return stored_item || jsonb_build_object('duplicate', true);
  end if;

  for item in
    select value
      from jsonb_array_elements(p_items) as entries(value)
     order by (value ->> 'product_id')::bigint
  loop
    if coalesce(item ->> 'product_id', '') !~ '^\d+$' then
      raise exception 'INVALID_ITEM';
    end if;
    product_id := (item ->> 'product_id')::bigint;
    quantity := (item ->> 'quantity')::integer;
    if quantity is null or quantity <= 0 or quantity > 99 then
      raise exception 'INVALID_ITEM';
    end if;

    variant_color := nullif(item ->> 'variant_color', '');
    variant_size := nullif(item ->> 'variant_size', '');

    select variants, price::text
      into product_variants, product_price_text
      from public.products
     where id = product_id
     for update;

    if not found then
      raise exception 'PRODUCT_NOT_FOUND';
    end if;

    has_variants := jsonb_array_length(coalesce(product_variants, '[]'::jsonb)) > 0;
    unit_price := public.vault13_ig_price(product_price_text);
    item_preorder := coalesce(item ->> 'availability', 'IN_STOCK') = 'PREORDER';
    if item_preorder then
      has_preorder := true;
    end if;

    if has_variants then
      if variant_color is null or variant_size is null then
        raise exception 'INCOMPLETE_VARIANT';
      end if;

      select (size_entry.value ->> 'stock')::integer,
             public.vault13_ig_price(variant_entry.value ->> 'price')
        into matching_stock, variant_price
        from jsonb_array_elements(coalesce(product_variants, '[]'::jsonb)) as variant_entry(value)
        cross join jsonb_array_elements(coalesce(variant_entry.value -> 'sizes', '[]'::jsonb)) as size_entry(value)
       where variant_entry.value ->> 'color' = variant_color
         and size_entry.value ->> 'size' = variant_size
       limit 1;

      if matching_stock is null then
        raise exception 'VARIANT_NOT_FOUND';
      end if;
      if variant_price is not null and variant_price > 0 then
        unit_price := variant_price;
      end if;

      if not item_preorder then
        if matching_stock < quantity then
          raise exception 'INSUFFICIENT_STOCK';
        end if;

        update public.products p
           set variants = (
             select jsonb_agg(
               case
                 when v.value ->> 'color' = variant_color then
                   jsonb_set(
                     v.value,
                     '{sizes}',
                     (
                       select jsonb_agg(
                         case
                           when sz.value ->> 'size' = variant_size then
                             jsonb_set(
                               sz.value,
                               '{stock}',
                               to_jsonb((sz.value ->> 'stock')::integer - quantity),
                               true
                             )
                           else sz.value
                         end
                         order by sz.ordinality
                       )
                       from jsonb_array_elements(v.value -> 'sizes')
                         with ordinality as sz(value, ordinality)
                     ),
                     true
                   )
                 else v.value
               end
               order by v.ordinality
             )
             from jsonb_array_elements(coalesce(p.variants, '[]'::jsonb))
               with ordinality as v(value, ordinality)
           )
         where p.id = product_id;

        update public.products p
           set stock = coalesce((
             select sum((sz.value ->> 'stock')::integer)
               from jsonb_array_elements(coalesce(p.variants, '[]'::jsonb)) as variant_entry(value)
               cross join jsonb_array_elements(coalesce(variant_entry.value -> 'sizes', '[]'::jsonb)) as sz(value)
              where coalesce(variant_entry.value ->> 'availability', 'IN_STOCK') <> 'PREORDER'
           ), 0)
         where p.id = product_id;
      end if;
    elsif not item_preorder then
      if variant_color is not null or variant_size is not null then
        raise exception 'VARIANT_NOT_FOUND';
      end if;

      update public.products
         set stock = stock - quantity
       where id = product_id
         and stock >= quantity;

      if not found then
        raise exception 'INSUFFICIENT_STOCK';
      end if;
    end if;

    if unit_price is null or unit_price <= 0 then
      raise exception 'PRICE_MISSING';
    end if;

    computed_total := computed_total + unit_price * quantity;
    stored_item := item || jsonb_build_object('price', unit_price, 'quantity', quantity);
    rebuilt := rebuilt || jsonb_build_array(stored_item);
  end loop;

  if computed_total <> p_total or computed_total <= 0 then
    raise exception 'TOTAL_MISMATCH';
  end if;

  insert into public.orders (
    customer_name,
    customer_phone,
    customer_address,
    payment_method,
    items,
    total,
    payment_status,
    order_status,
    has_preorder,
    inventory_issue
  ) values (
    btrim(p_customer_name),
    btrim(p_customer_phone),
    btrim(p_customer_address),
    'INSTAGRAM',
    rebuilt,
    computed_total,
    'PENDING',
    'Төлбөр хүлээгдэж байна',
    has_preorder,
    false
  )
  returning * into created;

  insert into public.ig_order_keys (idempotency_key, order_id, conversation_id)
  values (btrim(p_idempotency_key), created.id, p_conversation_id);

  return to_jsonb(created) || jsonb_build_object('duplicate', false);
end;
$$;

revoke all on function public.vault13_ig_price(text) from public, anon, authenticated;
revoke all on function public.create_vault13_instagram_order(text, bigint, text, text, text, jsonb, bigint) from public, anon, authenticated;
grant execute on function public.create_vault13_instagram_order(text, bigint, text, text, text, jsonb, bigint) to service_role;

alter table public.ig_conversations enable row level security;
alter table public.ig_messages enable row level security;
alter table public.ig_bot_settings enable row level security;
alter table public.ig_order_keys enable row level security;

revoke all on public.ig_conversations from public, anon, authenticated;
revoke all on public.ig_messages from public, anon, authenticated;
revoke all on public.ig_bot_settings from public, anon, authenticated;
revoke all on public.ig_order_keys from public, anon, authenticated;

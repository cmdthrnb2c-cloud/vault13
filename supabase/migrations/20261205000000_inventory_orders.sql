-- Inventory reservations, manual orders, low-stock alerts, and admin RLS.
-- Apply after 20261019000000_preorder_checkout.sql (and the variant scripts, if used).
-- Safe to re-run: new columns and policies are created only when missing.

alter table public.products
  add column if not exists variants jsonb not null default '[]'::jsonb;

alter table public.products
  add column if not exists low_stock_threshold integer not null default 2;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'products_low_stock_threshold_check'
  ) then
    alter table public.products
      add constraint products_low_stock_threshold_check
      check (low_stock_threshold >= 0 and low_stock_threshold <= 100000);
  end if;
end $$;

comment on column public.products.low_stock_threshold is
  'Alert when sellable units (or a variant size) are at or below this number.';

alter table public.orders
  add column if not exists source text not null default 'STOREFRONT',
  add column if not exists channel text not null default 'STOREFRONT',
  add column if not exists stock_reserved boolean not null default false,
  add column if not exists stock_expires_at timestamptz,
  add column if not exists notes text,
  add column if not exists currency text not null default 'MNT';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'orders_source_check') then
    alter table public.orders
      add constraint orders_source_check
      check (source in ('STOREFRONT', 'MANUAL'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_channel_check') then
    alter table public.orders
      add constraint orders_channel_check
      check (channel in ('STOREFRONT', 'INSTAGRAM', 'FACEBOOK', 'OTHER'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_currency_check') then
    alter table public.orders
      add constraint orders_currency_check
      check (currency = 'MNT');
  end if;
end $$;

comment on column public.orders.stock_reserved is
  'True while this order currently holds sellable stock. Cancellation and expiry put it back.';
comment on column public.orders.currency is
  'Order currency. Vault 13 prices are Mongolian tugrik.';

-- Paid orders that already deducted stock (and did not flag a shortage) still hold those units.
update public.orders
   set stock_reserved = true
 where payment_status = 'PAID'
   and coalesce(inventory_issue, false) = false
   and order_status is distinct from 'Цуцлагдсан'
   and stock_reserved = false;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);

comment on table public.admin_users is
  'Supabase Auth users allowed to read and manage orders and inventory. Insert a row after creating the owner in Authentication.';

create table if not exists public.stock_notifications (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products (id) on delete cascade,
  product_name text not null,
  variant_color text,
  variant_size text,
  stock integer not null,
  threshold integer not null,
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz
);

comment on table public.stock_notifications is
  'Low-stock hook. Rows are inserted when stock crosses the threshold. Subscribe to pg_notify channel vault13_low_stock, or add an INSERT trigger, to send email later.';

create index if not exists stock_notifications_open_idx
  on public.stock_notifications (product_id)
  where acknowledged_at is null;

create index if not exists orders_stock_expiry_idx
  on public.orders (stock_expires_at)
  where stock_reserved and payment_status = 'PENDING';

create index if not exists orders_paid_at_idx
  on public.orders (paid_at);

create or replace function public.is_vault13_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.admin_users
     where user_id = auth.uid()
  );
$$;

revoke all on function public.is_vault13_admin() from public, anon;
grant execute on function public.is_vault13_admin() to authenticated, service_role;

alter table public.admin_users enable row level security;
revoke all on public.admin_users from public, anon, authenticated;

alter table public.products enable row level security;
grant select on public.products to anon, authenticated;
grant insert, update, delete on public.products to authenticated;

drop policy if exists vault13_public_product_catalog_read on public.products;
create policy vault13_public_product_catalog_read
  on public.products
  for select
  to anon, authenticated
  using (true);

drop policy if exists vault13_admin_product_write on public.products;
create policy vault13_admin_product_write
  on public.products
  for all
  to authenticated
  using (public.is_vault13_admin())
  with check (public.is_vault13_admin());

alter table public.orders enable row level security;
revoke all on public.orders from public, anon, authenticated;
grant select, insert, update on public.orders to authenticated;

drop policy if exists vault13_admin_orders_all on public.orders;
create policy vault13_admin_orders_all
  on public.orders
  for all
  to authenticated
  using (public.is_vault13_admin())
  with check (public.is_vault13_admin());

alter table public.stock_notifications enable row level security;
revoke all on public.stock_notifications from public, anon, authenticated;
grant select, update on public.stock_notifications to authenticated;

drop policy if exists vault13_admin_stock_notifications_read on public.stock_notifications;
create policy vault13_admin_stock_notifications_read
  on public.stock_notifications
  for select
  to authenticated
  using (public.is_vault13_admin());

drop policy if exists vault13_admin_stock_notifications_ack on public.stock_notifications;
create policy vault13_admin_stock_notifications_ack
  on public.stock_notifications
  for update
  to authenticated
  using (public.is_vault13_admin())
  with check (public.is_vault13_admin());

-- One transaction-scoped lock serializes stock changes so concurrent checkouts cannot oversell.
create or replace function public.vault13_lock_inventory()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(8413001);
end;
$$;

create or replace function public.vault13_open_low_stock_alert(
  p_product_id bigint,
  p_product_name text,
  p_color text,
  p_size text,
  p_stock integer,
  p_threshold integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  notification_id bigint;
begin
  if p_stock > p_threshold then
    update public.stock_notifications
       set acknowledged_at = now()
     where product_id = p_product_id
       and variant_color is not distinct from p_color
       and variant_size is not distinct from p_size
       and acknowledged_at is null;
    return;
  end if;

  update public.stock_notifications
     set stock = p_stock,
         threshold = p_threshold,
         product_name = p_product_name
   where product_id = p_product_id
     and variant_color is not distinct from p_color
     and variant_size is not distinct from p_size
     and acknowledged_at is null
  returning id into notification_id;

  if notification_id is not null then
    return;
  end if;

  insert into public.stock_notifications (
    product_id, product_name, variant_color, variant_size, stock, threshold
  ) values (
    p_product_id, p_product_name, p_color, p_size, p_stock, p_threshold
  )
  returning id into notification_id;

  -- Hook for a later email/SMS worker. Payload is JSON text.
  perform pg_notify(
    'vault13_low_stock',
    jsonb_build_object(
      'id', notification_id,
      'product_id', p_product_id,
      'product_name', p_product_name,
      'variant_color', p_color,
      'variant_size', p_size,
      'stock', p_stock,
      'threshold', p_threshold
    )::text
  );
end;
$$;

create or replace function public.vault13_note_low_stock(p_product_id bigint)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  product_row record;
  variant jsonb;
  size_entry jsonb;
begin
  select id, name, stock, availability, variants, low_stock_threshold
    into product_row
    from public.products
   where id = p_product_id;

  if not found then
    return;
  end if;

  if jsonb_array_length(coalesce(product_row.variants, '[]'::jsonb)) > 0 then
    for variant in
      select value from jsonb_array_elements(product_row.variants)
    loop
      if variant ->> 'availability' = 'PREORDER' then
        continue;
      end if;
      for size_entry in
        select value from jsonb_array_elements(coalesce(variant -> 'sizes', '[]'::jsonb))
      loop
        perform public.vault13_open_low_stock_alert(
          product_row.id,
          product_row.name,
          variant ->> 'color',
          size_entry ->> 'size',
          coalesce((size_entry ->> 'stock')::integer, 0),
          coalesce(product_row.low_stock_threshold, 2)
        );
      end loop;
    end loop;
  elsif coalesce(product_row.availability, 'IN_STOCK') is distinct from 'PREORDER' then
    perform public.vault13_open_low_stock_alert(
      product_row.id,
      product_row.name,
      null,
      null,
      coalesce(product_row.stock, 0),
      coalesce(product_row.low_stock_threshold, 2)
    );
  end if;
end;
$$;

create or replace function public.vault13_products_low_stock_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.vault13_note_low_stock(new.id);
  return new;
end;
$$;

drop trigger if exists vault13_products_low_stock on public.products;
create trigger vault13_products_low_stock
  after insert or update of stock, variants, low_stock_threshold
  on public.products
  for each row
  execute function public.vault13_products_low_stock_trigger();

create or replace function public.vault13_adjust_item(
  p_item jsonb,
  p_direction integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  product_id bigint;
  quantity integer;
  change integer;
  variant_color text;
  variant_size text;
  label text;
  product_variants jsonb;
  matching_stock integer;
begin
  if coalesce(p_item ->> 'availability', 'IN_STOCK') = 'PREORDER' then
    return;
  end if;

  if p_direction not in (-1, 1) then
    raise exception 'INVALID_ITEM';
  end if;

  if coalesce(p_item ->> 'product_id', '') !~ '^\d+$' then
    raise exception 'INVALID_ITEM';
  end if;

  product_id := (p_item ->> 'product_id')::bigint;
  quantity := (p_item ->> 'quantity')::integer;
  if quantity is null or quantity <= 0 or quantity > 99 then
    raise exception 'INVALID_ITEM';
  end if;

  label := coalesce(nullif(p_item ->> 'name', ''), 'Бараа');
  variant_color := nullif(p_item ->> 'variant_color', '');
  variant_size := nullif(p_item ->> 'variant_size', '');
  if variant_color is not null then
    label := label || ' / ' || variant_color;
  end if;
  if variant_size is not null then
    label := label || ' / ' || variant_size;
  end if;
  change := p_direction * quantity;

  select variants
    into product_variants
    from public.products
   where id = product_id
   for update;

  if not found then
    raise exception 'PRODUCT_NOT_FOUND:%', label;
  end if;

  if jsonb_array_length(coalesce(product_variants, '[]'::jsonb)) > 0 then
    if variant_color is null or variant_size is null then
      raise exception 'INCOMPLETE_VARIANT:%', label;
    end if;

    select (size_entry.value ->> 'stock')::integer
      into matching_stock
      from jsonb_array_elements(coalesce(product_variants, '[]'::jsonb)) as variant_entry(value)
      cross join jsonb_array_elements(coalesce(variant_entry.value -> 'sizes', '[]'::jsonb)) as size_entry(value)
     where variant_entry.value ->> 'color' = variant_color
       and size_entry.value ->> 'size' = variant_size
     limit 1;

    if matching_stock is null then
      raise exception 'VARIANT_NOT_FOUND:%', label;
    end if;

    if matching_stock + change < 0 then
      raise exception 'INSUFFICIENT_STOCK:%', label;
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
                           to_jsonb((sz.value ->> 'stock')::integer + change),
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
  else
    if variant_color is not null or variant_size is not null then
      raise exception 'VARIANT_NOT_FOUND:%', label;
    end if;

    if (select stock from public.products where id = product_id) + change < 0 then
      raise exception 'INSUFFICIENT_STOCK:%', label;
    end if;

    update public.products
       set stock = stock + change
     where id = product_id;
  end if;
end;
$$;

create or replace function public.vault13_adjust_items(
  p_items jsonb,
  p_direction integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  item jsonb;
begin
  perform public.vault13_lock_inventory();

  for item in
    select value
      from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as entries(value)
     order by (value ->> 'product_id')::bigint,
              value ->> 'variant_color',
              value ->> 'variant_size'
  loop
    perform public.vault13_adjust_item(item, p_direction);
  end loop;
end;
$$;

create or replace function public.release_expired_vault13_reservations()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  expired_order public.orders%rowtype;
  released integer := 0;
begin
  perform public.vault13_lock_inventory();

  for expired_order in
    select *
      from public.orders
     where stock_reserved
       and payment_status = 'PENDING'
       and stock_expires_at is not null
       and stock_expires_at < now()
     order by id
     for update
  loop
    begin
      perform public.vault13_adjust_items(expired_order.items::jsonb, 1);
    exception
      when others then
        -- The product row is gone, so the held units cannot be put back.
        -- Still clear the reservation so later checkouts are not blocked.
        if sqlerrm not like '%PRODUCT_NOT_FOUND%'
           and sqlerrm not like '%VARIANT_NOT_FOUND%'
           and sqlerrm not like '%INCOMPLETE_VARIANT%' then
          raise;
        end if;
    end;

    update public.orders
       set stock_reserved = false,
           stock_expires_at = null,
           order_status = 'Цуцлагдсан'
     where id = expired_order.id;

    released := released + 1;
  end loop;

  return released;
end;
$$;

create or replace function public.create_vault13_order(
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_payment_method text,
  p_items jsonb,
  p_total bigint,
  p_source text default 'STOREFRONT',
  p_channel text default 'STOREFRONT',
  p_payment_status text default 'PENDING',
  p_order_status text default 'Төлбөр хүлээгдэж байна',
  p_notes text default null,
  p_checkout_token_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  computed_total bigint;
  has_preorder boolean;
  holds_stock boolean;
  created public.orders%rowtype;
  next_status text;
begin
  perform public.vault13_lock_inventory();
  perform public.release_expired_vault13_reservations();

  if p_customer_name is null or length(btrim(p_customer_name)) = 0
     or p_customer_phone is null or length(btrim(p_customer_phone)) = 0
     or p_customer_address is null or length(btrim(p_customer_address)) = 0
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 50
     or p_source not in ('STOREFRONT', 'MANUAL')
     or p_channel not in ('STOREFRONT', 'INSTAGRAM', 'FACEBOOK', 'OTHER')
     or p_payment_method not in ('QPAY', 'CASH', 'TRANSFER', 'OTHER')
     or p_payment_status not in ('PENDING', 'PAID')
     or p_order_status not in (
       'Төлбөр хүлээгдэж байна',
       'Төлбөр баталгаажсан',
       'Нийлүүлэгчээс захиалсан',
       'Замд явж байна',
       'Монголд ирсэн',
       'Хүргэгдсэн',
       'Цуцлагдсан'
     )
  then
    raise exception 'INVALID_ORDER';
  end if;

  if p_source = 'STOREFRONT' and (
    p_payment_status <> 'PENDING'
    or p_payment_method <> 'QPAY'
    or p_channel <> 'STOREFRONT'
  ) then
    raise exception 'INVALID_ORDER';
  end if;

  select coalesce(sum((item ->> 'price')::bigint * (item ->> 'quantity')::integer), 0)
    into computed_total
    from jsonb_array_elements(p_items) as entries(item);

  if computed_total <> p_total or computed_total <= 0 then
    raise exception 'TOTAL_MISMATCH';
  end if;

  perform public.vault13_adjust_items(p_items, -1);

  select exists (
    select 1
      from jsonb_array_elements(p_items) as entries(item)
     where item ->> 'availability' = 'PREORDER'
  ) into has_preorder;

  select exists (
    select 1
      from jsonb_array_elements(p_items) as entries(item)
     where coalesce(item ->> 'availability', 'IN_STOCK') <> 'PREORDER'
  ) into holds_stock;

  next_status := p_order_status;
  if p_payment_status = 'PAID' and next_status = 'Төлбөр хүлээгдэж байна' then
    next_status := 'Төлбөр баталгаажсан';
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
    expected_arrival_at,
    paid_at,
    inventory_issue,
    checkout_token_hash,
    source,
    channel,
    stock_reserved,
    stock_expires_at,
    notes,
    currency
  ) values (
    btrim(p_customer_name),
    btrim(p_customer_phone),
    btrim(p_customer_address),
    p_payment_method,
    p_items,
    p_total,
    p_payment_status,
    next_status,
    has_preorder,
    case
      when has_preorder and p_payment_status = 'PAID' then now() + interval '9 days'
      else null
    end,
    case when p_payment_status = 'PAID' then now() else null end,
    false,
    p_checkout_token_hash,
    p_source,
    p_channel,
    holds_stock,
    case
      when p_source = 'STOREFRONT' and p_payment_status = 'PENDING' and holds_stock
        then now() + interval '24 hours'
      else null
    end,
    nullif(btrim(coalesce(p_notes, '')), ''),
    'MNT'
  )
  returning * into created;

  return to_jsonb(created);
end;
$$;

create or replace function public.set_vault13_order_status(
  p_order_id bigint,
  p_order_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target public.orders%rowtype;
  next_payment text;
  next_paid_at timestamptz;
  next_reserved boolean;
  holds_stock boolean;
begin
  perform public.vault13_lock_inventory();

  if p_order_status not in (
    'Төлбөр хүлээгдэж байна',
    'Төлбөр баталгаажсан',
    'Нийлүүлэгчээс захиалсан',
    'Замд явж байна',
    'Монголд ирсэн',
    'Хүргэгдсэн',
    'Цуцлагдсан'
  ) then
    raise exception 'INVALID_STATUS';
  end if;

  select *
    into strict target
    from public.orders
   where id = p_order_id
   for update;

  if target.order_status = p_order_status then
    return to_jsonb(target);
  end if;

  if target.source is distinct from 'MANUAL'
     and p_order_status not in ('Төлбөр хүлээгдэж байна', 'Цуцлагдсан')
     and target.payment_status <> 'PAID' then
    raise exception 'PAYMENT_REQUIRED';
  end if;

  if p_order_status = 'Төлбөр хүлээгдэж байна' and target.payment_status = 'PAID' then
    raise exception 'PAYMENT_REVERT';
  end if;

  next_payment := target.payment_status;
  next_paid_at := target.paid_at;
  next_reserved := target.stock_reserved;

  if p_order_status = 'Цуцлагдсан' then
    if target.stock_reserved then
      perform public.vault13_adjust_items(target.items::jsonb, 1);
      next_reserved := false;
    end if;
  elsif target.order_status = 'Цуцлагдсан' then
    perform public.vault13_adjust_items(target.items::jsonb, -1);
    select exists (
      select 1
        from jsonb_array_elements(target.items::jsonb) as entries(item)
       where coalesce(item ->> 'availability', 'IN_STOCK') <> 'PREORDER'
    ) into holds_stock;
    next_reserved := holds_stock;
  end if;

  if target.source = 'MANUAL'
     and p_order_status not in ('Төлбөр хүлээгдэж байна', 'Цуцлагдсан')
     and target.payment_status <> 'PAID' then
    next_payment := 'PAID';
    next_paid_at := coalesce(target.paid_at, now());
  end if;

  update public.orders
     set order_status = p_order_status,
         payment_status = next_payment,
         paid_at = next_paid_at,
         stock_reserved = next_reserved,
         stock_expires_at = case
           when next_reserved
             and next_payment = 'PENDING'
             and source = 'STOREFRONT'
             then coalesce(stock_expires_at, now() + interval '24 hours')
           else null
         end,
         expected_arrival_at = case
           when has_preorder and next_payment = 'PAID'
             then coalesce(expected_arrival_at, now() + interval '9 days')
           else expected_arrival_at
         end
   where id = p_order_id
  returning * into target;

  return to_jsonb(target);
end;
$$;

create or replace function public.confirm_vault13_qpay_order(
  p_order_id bigint,
  p_invoice_id text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_order public.orders%rowtype;
  stock_issue boolean := false;
  reserved boolean;
begin
  perform public.vault13_lock_inventory();
  perform public.release_expired_vault13_reservations();

  select *
    into strict target_order
    from public.orders
   where id = p_order_id
   for update;

  if target_order.qpay_invoice_id is distinct from p_invoice_id then
    raise exception 'Invoice does not match order';
  end if;

  if target_order.payment_status = 'PAID' then
    return;
  end if;

  if target_order.payment_status <> 'PENDING' then
    raise exception 'Order is not awaiting payment';
  end if;

  reserved := target_order.stock_reserved;

  -- Stock was not held (legacy checkout, or the 24h reservation expired).
  -- Take it now. If the units are gone, still record the payment and flag it.
  if not reserved then
    begin
      perform public.vault13_adjust_items(target_order.items::jsonb, -1);
      reserved := true;
      stock_issue := false;
    exception
      when others then
        if sqlerrm like '%INSUFFICIENT_STOCK%'
           or sqlerrm like '%PRODUCT_NOT_FOUND%'
           or sqlerrm like '%VARIANT_NOT_FOUND%'
           or sqlerrm like '%INCOMPLETE_VARIANT%' then
          stock_issue := true;
          reserved := false;
        else
          raise;
        end if;
    end;
  end if;

  update public.orders
     set payment_status = 'PAID',
         order_status = 'Төлбөр баталгаажсан',
         paid_at = now(),
         inventory_issue = stock_issue,
         stock_reserved = reserved,
         stock_expires_at = null,
         expected_arrival_at = case
           when target_order.has_preorder then coalesce(target_order.expected_arrival_at, now() + interval '9 days')
           else null
         end
   where id = p_order_id;
end;
$$;

create or replace function public.vault13_daily_sales(p_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  start_at timestamptz;
  end_at timestamptz;
  result jsonb;
begin
  start_at := (p_day::timestamp) at time zone 'Asia/Ulaanbaatar';
  end_at := ((p_day + 1)::timestamp) at time zone 'Asia/Ulaanbaatar';

  with paid as (
    select *
      from public.orders
     where payment_status = 'PAID'
       and order_status is distinct from 'Цуцлагдсан'
       and coalesce(paid_at, created_at) >= start_at
       and coalesce(paid_at, created_at) < end_at
  ),
  lines as (
    select
      coalesce(item ->> 'name', 'Нэргүй бараа') as name,
      coalesce(item ->> 'variant_color', '') as variant_color,
      coalesce(item ->> 'variant_size', '') as variant_size,
      coalesce((item ->> 'quantity')::integer, 1) as quantity,
      coalesce((item ->> 'price')::numeric, 0) as price
    from paid
    cross join lateral jsonb_array_elements(coalesce(paid.items::jsonb, '[]'::jsonb)) as entries(item)
  ),
  ranked as (
    select
      name,
      variant_color,
      variant_size,
      sum(quantity) as units,
      sum(price * quantity) as revenue
    from lines
    group by name, variant_color, variant_size
    order by sum(quantity) desc, sum(price * quantity) desc
    limit 8
  )
  select jsonb_build_object(
    'date', p_day,
    'currency', 'MNT',
    'timezone', 'Asia/Ulaanbaatar',
    'revenue', coalesce((select sum(total::numeric) from paid), 0),
    'orders', (select count(*) from paid),
    'units', coalesce((select sum(quantity) from lines), 0),
    'topProducts', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'name', name,
          'variantColor', nullif(variant_color, ''),
          'variantSize', nullif(variant_size, ''),
          'units', units,
          'revenue', revenue
        )
        order by units desc, revenue desc
      )
      from ranked
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

revoke all on function public.vault13_lock_inventory() from public, anon, authenticated;
revoke all on function public.vault13_open_low_stock_alert(bigint, text, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.vault13_note_low_stock(bigint) from public, anon, authenticated;
revoke all on function public.vault13_products_low_stock_trigger() from public, anon, authenticated;
revoke all on function public.vault13_adjust_item(jsonb, integer) from public, anon, authenticated;
revoke all on function public.vault13_adjust_items(jsonb, integer) from public, anon, authenticated;
revoke all on function public.release_expired_vault13_reservations() from public, anon, authenticated;
revoke all on function public.create_vault13_order(text, text, text, text, jsonb, bigint, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.set_vault13_order_status(bigint, text) from public, anon, authenticated;
revoke all on function public.confirm_vault13_qpay_order(bigint, text) from public, anon, authenticated;
revoke all on function public.vault13_daily_sales(date) from public, anon, authenticated;

grant execute on function public.release_expired_vault13_reservations() to service_role;
grant execute on function public.create_vault13_order(text, text, text, text, jsonb, bigint, text, text, text, text, text, text) to service_role;
grant execute on function public.set_vault13_order_status(bigint, text) to service_role;
grant execute on function public.confirm_vault13_qpay_order(bigint, text) to service_role;
grant execute on function public.vault13_daily_sales(date) to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
        from pg_publication_rel pr
        join pg_publication p on p.oid = pr.prpubid
        join pg_class c on c.oid = pr.prrelid
       where p.pubname = 'supabase_realtime'
         and c.relname = 'products'
         and c.relnamespace = 'public'::regnamespace
    ) then
      alter publication supabase_realtime add table public.products;
    end if;
    if not exists (
      select 1
        from pg_publication_rel pr
        join pg_publication p on p.oid = pr.prpubid
        join pg_class c on c.oid = pr.prrelid
       where p.pubname = 'supabase_realtime'
         and c.relname = 'orders'
         and c.relnamespace = 'public'::regnamespace
    ) then
      alter publication supabase_realtime add table public.orders;
    end if;
    if not exists (
      select 1
        from pg_publication_rel pr
        join pg_publication p on p.oid = pr.prpubid
        join pg_class c on c.oid = pr.prrelid
       where p.pubname = 'supabase_realtime'
         and c.relname = 'stock_notifications'
         and c.relnamespace = 'public'::regnamespace
    ) then
      alter publication supabase_realtime add table public.stock_notifications;
    end if;
  end if;
end $$;

-- Open an alert for anything already at or below its threshold.
do $$
declare
  product_id bigint;
begin
  for product_id in select id from public.products
  loop
    begin
      perform public.vault13_note_low_stock(product_id);
    exception
      when others then
        raise notice 'low stock seed skipped for product %: %', product_id, sqlerrm;
    end;
  end loop;
end $$;

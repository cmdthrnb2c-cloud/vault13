-- Apply after the Instagram bot and handoff migrations. No changes to QPay.
-- Only a signed inbound already stored by the webhook can approve a sent review.
create or replace function public.confirm_vault13_instagram_order(
  p_conversation_id bigint,
  p_review_id text,
  p_inbound_mid text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  chat public.ig_conversations%rowtype;
  approval public.ig_messages%rowtype;
  prompt public.ig_messages%rowtype;
  product public.products%rowtype;
  draft jsonb;
  code text;
  qty integer;
  unit_price bigint;
  chosen_color text;
  chosen_size text;
  variant jsonb;
  order_key text;
  saved jsonb;
begin
  if p_review_id is null or p_review_id !~ '^[0-9a-f-]{36}$' or p_inbound_mid is null then
    raise exception 'INVALID_REVIEW';
  end if;
  order_key := 'ig-review:' || p_conversation_id || ':' || p_review_id;

  -- Same lock order as create_vault13_instagram_order. Retried events get
  -- the original receipt even after the draft is cleared or stock runs out.
  perform pg_advisory_xact_lock(8413002);
  select * into chat from public.ig_conversations
    where id = p_conversation_id for update;
  if not found then raise exception 'INVALID_REVIEW'; end if;
  select * into approval from public.ig_messages
    where meta_message_id = p_inbound_mid and conversation_id = chat.id
      and direction = 'in' and sender = 'customer' and attachments = '[]'::jsonb;
  if not found then raise exception 'INVALID_CONFIRMATION'; end if;
  select jsonb_build_object('id', o.id, 'total', o.total, 'duplicate', true)
    into saved from public.ig_order_keys k join public.orders o on o.id = k.order_id
    where k.idempotency_key = order_key and k.conversation_id = chat.id;
  if found then
    if not exists (
      select 1 from public.ig_messages m where m.conversation_id = chat.id
        and m.intent = order_key and m.body = approval.body and m.sender = 'customer'
    ) then raise exception 'INVALID_CONFIRMATION'; end if;
    return saved;
  end if;

  if chat.mode <> 'bot' or chat.handed_off
     or not exists (select 1 from public.ig_bot_settings where id = 1 and not paused for share) then
    raise exception 'CHAT_PAUSED';
  end if;

  draft := chat.draft;
  code := draft #>> '{review,code}';
  if draft ->> 'awaiting' is distinct from 'confirm' or draft ->> 'id' is distinct from p_review_id
     or code is null or code !~ '^[0-9]{4}$'
     or coalesce(draft ->> 'phone','') !~ '^[5-9][0-9]{7}$'
     or length(trim(coalesce(draft ->> 'address',''))) not between 6 and 240
     or coalesce(draft ->> 'quantity','') !~ '^[1-9][0-9]?$'
     or coalesce(draft ->> 'watchPrice','') !~ '^[1-9][0-9]*$'
     or (draft #>> '{review,issuedAt}')::bigint not between
       extract(epoch from now() - interval '24 hours') * 1000 and extract(epoch from now() + interval '1 minute') * 1000
     or draft #>> '{review,issuedAt}' is null then
    raise exception 'INVALID_REVIEW';
  end if;
  select * into prompt from public.ig_messages
    where conversation_id = chat.id and id = (draft #>> '{review,promptId}')::bigint
      and direction = 'out' and sender = 'bot' and send_status = 'sent'
      and intent = 'order_review' and created_at > now() - interval '24 hours'
      and position('Батлах ' || code in body) > 0;
  if not found or prompt.id >= approval.id
     or btrim(approval.body, E' \t\n\r') !~ ('^([Бб][Аа][Тт][Лл][Аа][Хх]|[Bb][Aa][Tt][Ll][Aa][Kk]?[Hh]) +' || code || '$')
     or exists (
       select 1 from public.ig_messages m where m.conversation_id = chat.id
         and m.id > prompt.id and m.id <> approval.id
         and (m.direction = 'in' or m.sender = 'admin' or m.send_status = 'sent')
         and not (m.sender = 'customer' and m.body = approval.body and m.attachments = '[]'::jsonb)
     ) then
    raise exception 'STALE_CONFIRMATION';
  end if;

  -- The item, variant and amount must still match what the buyer reviewed.
  select * into product from public.products where id = (draft ->> 'productId')::bigint for update;
  if not found or product.name is distinct from draft ->> 'watchLabel'
     or not ('WATCHES' = any(regexp_split_to_array(upper(coalesce(product.category,'')), '\s*,\s*')))
     or coalesce(product.availability,'IN_STOCK') <> 'IN_STOCK'
     or coalesce((to_jsonb(product) ->> 'hidden')::boolean, false)
     or coalesce(to_jsonb(product) ->> 'listing_status','available') <> 'available' then
    raise exception 'ITEM_CHANGED';
  end if;
  qty := (draft ->> 'quantity')::integer;
  unit_price := (draft ->> 'watchPrice')::bigint;
  chosen_color := draft ->> 'color';
  chosen_size := draft ->> 'size';
  if jsonb_array_length(coalesce(product.variants, '[]'::jsonb)) > 0 then
    if (select count(*) from jsonb_array_elements(product.variants) v where v ->> 'color' = chosen_color) <> 1 then
      raise exception 'ITEM_CHANGED';
    end if;
    select v into variant from jsonb_array_elements(product.variants) v where v ->> 'color' = chosen_color;
    if coalesce(variant ->> 'availability', 'IN_STOCK') <> 'IN_STOCK'
       or jsonb_array_length(variant -> 'sizes') is distinct from 1
       or variant #>> '{sizes,0,size}' is distinct from chosen_size
       or coalesce((variant #>> '{sizes,0,stock}')::integer, 0) < qty then
      raise exception 'ITEM_CHANGED';
    end if;
  elsif chosen_color is not null or chosen_size is not null or coalesce(product.stock, 0) < qty then
    raise exception 'ITEM_CHANGED';
  end if;

  -- The existing RPC recomputes the exact unit price, rolls back on a
  -- mismatch, deducts stock once, and always records payment as PENDING.
  saved := public.create_vault13_instagram_order(
    order_key, chat.id, 'Instagram', draft ->> 'phone', draft ->> 'address',
    jsonb_build_array(jsonb_build_object(
      'product_id', product.id, 'name', product.name, 'category', product.category,
      'image', coalesce(variant #>> '{images,0}', product.image),
      'availability', 'IN_STOCK', 'quantity', qty,
      'variant_color', chosen_color, 'variant_size', chosen_size
    )),
    unit_price * qty
  );
  update public.ig_messages set intent = order_key where id = approval.id;
  -- Keep fulfillment visible even if the worker exits before notifying staff.
  update public.ig_conversations set draft = '{}'::jsonb, needs_followup = true,
    last_order_id = (saved ->> 'id')::bigint, updated_at = now()
    where id = chat.id;
  return jsonb_build_object('id', saved -> 'id', 'total', saved -> 'total', 'duplicate', saved -> 'duplicate');
end;
$$;

revoke all on function public.confirm_vault13_instagram_order(bigint, text, text) from public, anon, authenticated;
grant execute on function public.confirm_vault13_instagram_order(bigint, text, text) to service_role;

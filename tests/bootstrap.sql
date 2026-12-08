do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create table if not exists public.products (
  id bigint generated always as identity primary key,
  name text not null,
  category text,
  price text,
  image text,
  description text,
  stock integer not null default 0,
  availability text,
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id bigint generated always as identity primary key,
  customer_name text,
  customer_phone text,
  customer_address text,
  payment_method text,
  items jsonb,
  total bigint,
  created_at timestamptz not null default now()
);

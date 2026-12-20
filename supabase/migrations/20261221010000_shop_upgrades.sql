begin;
alter table public.products
  add column if not exists hidden boolean not null default false,
  add column if not exists original_price bigint check (original_price > 0),
  add column if not exists size_guide text;
create table if not exists public.product_costs (
  product_id bigint primary key references public.products(id) on delete cascade,
  unit_cost bigint not null check (unit_cost >= 0)
);
alter table public.product_costs enable row level security;
revoke all on public.product_costs from anon, authenticated;
grant select, insert, update, delete on public.product_costs to service_role;
commit;

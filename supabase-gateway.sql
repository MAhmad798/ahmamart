-- AhmaMart — Online payment gateway switch + automatic order confirmation
-- Run ONCE in Supabase -> SQL Editor -> New query -> paste all -> Run. Safe to run again.
-- Needs supabase-payment-methods.sql to have been run before (it adds orders.payment_method / payment_status / payment_ref).
--
-- What it does
--   * payment_settings : one row that says which gateway is ON for customers: none | safepay | payfast.
--                        You change it in Admin -> Payments (no code editing). Customers can read it; only the admin can change it.
--   * trigger          : the moment an online payment is marked PAID by the gateway (payment_status = 'paid'),
--                        an order that is still "pending" becomes "confirmed" by itself. The customer's "Order confirmed" email
--                        (supabase-customer-notify.sql) goes out automatically, and you can pack and dispatch without checking anything by hand.
--   * advance (manual TID + screenshot) orders are NOT touched - you still verify those yourself.

alter table public.orders add column if not exists payment_method text not null default 'advance';
alter table public.orders add column if not exists payment_status text not null default 'unpaid';
alter table public.orders add column if not exists payment_ref    text;
create index if not exists orders_payment_ref_idx on public.orders (payment_ref) where payment_ref is not null;

-- ---------------------------------------------------------------- which gateway is switched on
create table if not exists public.payment_settings (
  id          integer primary key default 1 check (id = 1),
  gateway     text    not null default 'none' check (gateway in ('none','safepay','payfast')),
  label       text    not null default 'Card / JazzCash / EasyPaisa (online)',
  updated_at  timestamptz not null default now()
);
insert into public.payment_settings (id) values (1) on conflict (id) do nothing;

alter table public.payment_settings enable row level security;
drop policy if exists "payment settings read"   on public.payment_settings;
drop policy if exists "payment settings update" on public.payment_settings;
create policy "payment settings read"   on public.payment_settings for select to anon, authenticated using (true);
create policy "payment settings update" on public.payment_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.payment_settings from anon;
grant select on public.payment_settings to anon, authenticated;
revoke insert, delete on public.payment_settings from authenticated;
grant update (gateway, label, updated_at) on public.payment_settings to authenticated;

-- ---------------------------------------------------------------- auto-confirm when the gateway reports "paid"
create or replace function public.orders_autoconfirm_paid()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.payment_method = 'online'
     and new.payment_status = 'paid'
     and old.payment_status is distinct from 'paid'
     and new.status = 'pending' then
    new.status := 'confirmed';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_orders_autoconfirm_paid on public.orders;
create trigger trg_orders_autoconfirm_paid
  before update of payment_status on public.orders
  for each row execute function public.orders_autoconfirm_paid();

notify pgrst, 'reload schema';

select 'OK - gateway switch installed' as result,
       (select gateway from public.payment_settings where id = 1) as gateway_now;

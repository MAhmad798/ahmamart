-- AhmaMart: make every order remember HOW it is paid (COD / advance / online)
-- Supabase Dashboard -> SQL Editor -> New query -> paste all of this -> Run (safe to run more than once).
--
-- Why: when the newer order functions (place_order_v2 / place_order_v3) were not available, a Cash on Delivery order was saved
-- as "advance" and only got a "[COD - cash on delivery]" note in the address. The website now reads that note too, but this file
-- also repairs the saved orders and stops it from happening again.
-- Needs supabase-payment-methods.sql to have been run before (it adds orders.payment_method / payment_status).

-- 1) repair the orders that were saved wrongly (COD orders stored as 'advance')
update public.orders
   set payment_method = 'cod'
 where coalesce(payment_method, 'advance') = 'advance'
   and address ~* '^\s*\[COD';

-- 2) from now on, a new order whose address starts with the [COD ...] note is saved as 'cod'
--    (insert only: place_order_v2 / v3 set the real method right after the insert, so they are not affected)
create or replace function public.orders_fix_cod_method()
returns trigger
language plpgsql
as $$
begin
  if coalesce(new.payment_method, 'advance') = 'advance' and coalesce(new.address, '') ~* '^\s*\[COD' then
    new.payment_method := 'cod';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_orders_fix_cod_method on public.orders;
create trigger trg_orders_fix_cod_method
  before insert on public.orders
  for each row execute function public.orders_fix_cod_method();

notify pgrst, 'reload schema';

-- Result: how many orders there are of each kind, and how many are marked paid.
select payment_method, payment_status, count(*) as orders
  from public.orders
 group by 1, 2
 order by 1, 2;

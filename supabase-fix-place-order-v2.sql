-- AhmaMart: REPAIR for "invalid input syntax for type json" when placing an order
-- Supabase Dashboard -> SQL Editor -> New query -> paste all of this -> Run (safe to run again).
--
-- Cause: place_order_v2 handed its values to the old place_order() by POSITION; your place_order() declares them in another order,
-- so the city ended up where the items (JSON) belong. This version hands them over BY NAME, which always matches.
-- It replaces ONLY the function place_order_v2; nothing else is touched.

create or replace function public.place_order_v2(
  p_name text,
  p_phone text,
  p_email text,
  p_address text,
  p_city text,
  p_items jsonb,
  p_payment_method text default 'advance'
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  cod_max constant numeric := 3000;
  v jsonb;
  vtxt text;
  m text := lower(coalesce(p_payment_method, 'advance'));
begin
  if m not in ('advance', 'cod', 'online') then
    raise exception 'BAD_PAYMENT_METHOD';
  end if;

  -- the old function creates the order, reduces stock and returns code/items/subtotal.
  -- (dynamic SQL: this way it works whether place_order's p_items is json or jsonb)
  -- (arguments are passed BY NAME, so it works whatever order your place_order() declares them in)
  execute format('select (public.place_order(p_name => %L, p_phone => %L, p_email => %L, p_address => %L, p_city => %L, p_items => %L))::text',
                 p_name, p_phone, p_email, p_address, p_city, p_items::text)
     into vtxt;
  v := vtxt::jsonb;

  -- the exception rolls back the whole transaction (order + stock)
  if m = 'cod' and (v->>'subtotal')::numeric > cod_max then
    raise exception 'COD_LIMIT';
  end if;

  update public.orders
     set payment_method = m,
         payment_status = 'unpaid'
   where code = v->>'code';

  return v;
end;
$$;

grant execute on function public.place_order_v2(text, text, text, text, text, jsonb, text) to anon, authenticated;

-- Make Supabase pick up the new column/function immediately

notify pgrst, 'reload schema';

select 'OK - place_order_v2 repaired' as status;

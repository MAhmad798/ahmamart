-- AhmaMart — Customer notifications (order confirmation + invoice, confirmed, dispatched, delivered, cancelled) and invoice page
-- Run this ONCE in Supabase -> SQL Editor -> New query -> paste all -> Run. Safe to run again.
--
-- What it does
--   * orders.courier / orders.tracking_no     -> you can add the courier and tracking number when you dispatch (Admin -> Orders)
--   * customer_notifications                  -> a log of every message sent to a customer (also stops double sending)
--   * triggers on orders                      -> when an order is placed, or its status changes, the edge function "notify-customer"
--                                                is called. If anything fails, THE ORDER / STATUS CHANGE IS STILL SAVED.
--   * order_invoice(code, phone)              -> lets the customer open their invoice page (invoice.html) with order code + phone
--   * track_order(...)                        -> now also returns the courier and tracking number
-- After this, deploy the function as described in CUSTOMER-NOTIFICATIONS-SETUP.md.

create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------- order columns
alter table public.orders add column if not exists courier     text;
alter table public.orders add column if not exists tracking_no text;

-- ---------------------------------------------------------------- notification log
create table if not exists public.customer_notifications (
  id          bigserial primary key,
  order_code  text        not null,
  kind        text        not null,                       -- placed | confirmed | shipped | delivered | cancelled
  channel     text        not null default 'email',       -- email | sms
  to_addr     text,
  status      text        not null default 'sent',        -- sent | failed | skipped
  error       text,
  created_at  timestamptz not null default now()
);
create index if not exists customer_notifications_order_idx on public.customer_notifications (order_code, created_at desc);
-- a message of each kind is sent successfully only once per order (the admin can still re-send on purpose from the order card)
create unique index if not exists customer_notifications_once on public.customer_notifications (order_code, kind, channel) where status = 'sent' and error is distinct from 'resent';

alter table public.customer_notifications enable row level security;
drop policy if exists "cn admin read" on public.customer_notifications;
create policy "cn admin read" on public.customer_notifications for select to authenticated using (public.is_admin());
revoke all on public.customer_notifications from anon;
revoke insert, update, delete on public.customer_notifications from authenticated;   -- only the edge function (service role) writes
grant select on public.customer_notifications to authenticated;

-- ---------------------------------------------------------------- triggers -> edge function
create or replace function public.notify_customer_event()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_event text;
begin
  if new.code is null or btrim(new.code::text) = '' then return new; end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and old.code is distinct from new.code) then
    v_event := 'placed';
  elsif tg_op = 'UPDATE' and old.status is distinct from new.status then
    v_event := 'status';
  else
    return new;
  end if;
  begin
    perform net.http_post(
      url     := 'https://wfdedrzkqtndnqulvpos.supabase.co/functions/v1/notify-customer',
      headers := jsonb_build_object('Content-Type', 'application/json'),
      body    := jsonb_build_object('code', new.code, 'event', v_event),
      timeout_milliseconds := 10000
    );
  exception when others then
    raise warning 'notify_customer_event failed: %', sqlerrm;   -- the order / status change is still saved
  end;
  return new;
end;
$$;

drop trigger if exists trg_notify_customer_event on public.orders;
create trigger trg_notify_customer_event
  after insert or update of code, status on public.orders
  for each row execute function public.notify_customer_event();

-- ---------------------------------------------------------------- invoice for the customer (code + phone)
create or replace function public.order_invoice(p_code text, p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_o jsonb;
  v_items jsonb;
begin
  if length(right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10)) < 10 then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  select to_jsonb(o) into v_o
    from public.orders o
   where upper(btrim(o.code::text)) = upper(btrim(coalesce(p_code, '')))
     and right(regexp_replace(coalesce(o.phone::text, ''), '\D', '', 'g'), 10)
       = right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10)
   limit 1;
  if v_o is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;

  v_items := v_o->'items';
  if jsonb_typeof(v_items) = 'string' then
    begin v_items := (v_o->>'items')::jsonb; exception when others then v_items := '[]'::jsonb; end;
  end if;
  if v_items is null or jsonb_typeof(v_items) <> 'array' then v_items := '[]'::jsonb; end if;

  return jsonb_build_object('ok', true, 'order', jsonb_build_object(
    'code',           v_o->>'code',
    'created_at',     v_o->>'created_at',
    'status',         v_o->>'status',
    'name',           v_o->>'name',
    'phone',          v_o->>'phone',
    'email',          v_o->>'email',
    'address',        v_o->>'address',
    'city',           v_o->>'city',
    'items',          v_items,
    'subtotal',       v_o->'subtotal',
    'shipping_fee',   coalesce(v_o->'shipping_fee', '0'::jsonb),
    'grand_total',    coalesce(v_o->'grand_total', v_o->'subtotal'),
    'shipping_tbc',   coalesce(v_o->'shipping_tbc', 'false'::jsonb),
    'payment_method', v_o->>'payment_method',
    'payment_status', v_o->>'payment_status',
    'payment_via',    v_o->>'payment_via',
    'payment_tid',    v_o->>'payment_tid',
    'courier',        v_o->>'courier',
    'tracking_no',    v_o->>'tracking_no'
  ));
end;
$$;
revoke all on function public.order_invoice(text, text) from public;
grant execute on function public.order_invoice(text, text) to anon, authenticated;

-- ---------------------------------------------------------------- track_order: + courier + tracking number
-- (the same body is also in supabase-delivery.sql, so it does not matter which file you run last)
drop function if exists public.track_order(text, text);
create function public.track_order(p_code text, p_phone text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
           'status',       o.status::text,
           'subtotal',     o.subtotal,
           'shipping_fee', coalesce(to_jsonb(o)->'shipping_fee', '0'::jsonb),
           'grand_total',  coalesce(to_jsonb(o)->'grand_total', to_jsonb(o)->'subtotal'),
           'shipping_tbc', coalesce(to_jsonb(o)->'shipping_tbc', 'false'::jsonb),
           'courier',      to_jsonb(o)->'courier',
           'tracking_no',  to_jsonb(o)->'tracking_no',
           'address',      o.address,
           'city',         o.city,
           'created_at',   o.created_at,
           'item_count',   coalesce((select sum(case when (e->>'qty') ~ '^[0-9]+$' then (e->>'qty')::integer else 1 end)
                                       from jsonb_array_elements(x.j) e), 0)
         )
    from public.orders o
   cross join lateral (
         select case when jsonb_typeof(to_jsonb(o.items)) = 'array' then to_jsonb(o.items) else '[]'::jsonb end as j
   ) x
   where upper(btrim(o.code::text)) = upper(btrim(coalesce(p_code, '')))
     and length(right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10)) = 10
     and right(regexp_replace(coalesce(o.phone::text, ''), '\D', '', 'g'), 10)
       = right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10)
   order by o.created_at desc
   limit 1;
$$;
revoke all on function public.track_order(text, text) from public;
grant execute on function public.track_order(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

select 'OK - customer notifications installed' as result,
       exists (select 1 from pg_trigger where tgname = 'trg_notify_customer_event' and not tgisinternal) as trigger_ready,
       exists (select 1 from pg_extension where extname = 'pg_net') as pg_net_ready;

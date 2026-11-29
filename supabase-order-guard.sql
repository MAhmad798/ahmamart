-- AhmaMart — Order spam protection (rate limits, duplicate / fake-order checks, blocklist, optional CAPTCHA)
-- Run ONCE in Supabase -> SQL Editor -> New query -> paste all -> Run. Safe to run again.
--
-- Why a database rule: anyone can call the order function directly with the public key, so a form-only check can be skipped.
-- This rule sits on the orders table itself, so it covers EVERY way an order can be created (place_order, _v2, _v3 ...).
-- A blocked order is refused with a clear message; nothing is saved, no stock is taken.
--
-- What it checks (limits are editable in Admin -> Spam guard):
--   * blocklist          : blocked phone numbers / senders
--   * phone number       : must have at least 10 digits and not be fake like 0000000000 / 1234567890
--   * same sender (IP)   : max N orders per hour and per day            (default 8 / 25 - mobile networks share IPs, so this is generous)
--   * same phone number  : max N orders per day (default 5) and max N still-pending orders at once (default 3)
--   * duplicates         : the same phone + the same products within 10 minutes is refused
--   * CAPTCHA (optional) : when switched on, an order is accepted only after the visitor passed Cloudflare Turnstile
--                          (see ORDER-SPAM-SETUP.md). Off by default.
-- Admin (logged in) and server-side (service role) inserts are never limited.

-- ---------------------------------------------------------------- columns on orders
alter table public.orders add column if not exists ip_hash text;     -- anonymous fingerprint of the sender (md5 of IP + salt); the IP itself is never stored
create index if not exists orders_ip_hash_idx on public.orders (ip_hash, created_at desc) where ip_hash is not null;

-- ---------------------------------------------------------------- settings (one row)
create table if not exists public.order_guard_settings (
  id                integer primary key default 1 check (id = 1),
  enabled           boolean not null default true,
  ip_per_hour       integer not null default 8  check (ip_per_hour  between 1 and 1000),
  ip_per_day        integer not null default 25 check (ip_per_day   between 1 and 5000),
  phone_per_day     integer not null default 5  check (phone_per_day between 1 and 1000),
  open_per_phone    integer not null default 3  check (open_per_phone between 1 and 1000),
  dup_minutes       integer not null default 10 check (dup_minutes between 0 and 1440),
  captcha           text    not null default 'off' check (captcha in ('off','turnstile')),
  turnstile_site_key text   not null default '',
  updated_at        timestamptz not null default now()
);
insert into public.order_guard_settings (id) values (1) on conflict (id) do nothing;

alter table public.order_guard_settings enable row level security;
drop policy if exists "og settings read"   on public.order_guard_settings;
drop policy if exists "og settings update" on public.order_guard_settings;
create policy "og settings read"   on public.order_guard_settings for select to anon, authenticated using (true);
create policy "og settings update" on public.order_guard_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.order_guard_settings from anon, authenticated;
-- the website only needs to know whether the CAPTCHA is on (and its public site key); the limits are private to the admin
grant select (id, captcha, turnstile_site_key) on public.order_guard_settings to anon;
grant select on public.order_guard_settings to authenticated;
grant update (enabled, ip_per_hour, ip_per_day, phone_per_day, open_per_phone, dup_minutes, captcha, turnstile_site_key, updated_at)
  on public.order_guard_settings to authenticated;

-- ---------------------------------------------------------------- blocklist (admin only)
create table if not exists public.order_blocklist (
  id         bigserial primary key,
  kind       text not null check (kind in ('phone','ip')),
  value      text not null,                 -- phone: last 10 digits;  ip: the sender fingerprint shown on the order card
  note       text,
  created_at timestamptz not null default now(),
  unique (kind, value)
);
alter table public.order_blocklist enable row level security;
drop policy if exists "og block admin" on public.order_blocklist;
create policy "og block admin" on public.order_blocklist for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.order_blocklist from anon, authenticated;
grant select, insert, update, delete on public.order_blocklist to authenticated;
grant usage, select on sequence public.order_blocklist_id_seq to authenticated;

-- ---------------------------------------------------------------- CAPTCHA passes (written only by the edge function "order-captcha")
create table if not exists public.order_captcha_passes (
  id         bigserial primary key,
  ip_hash    text not null,
  expires_at timestamptz not null,
  used       boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists order_captcha_passes_idx on public.order_captcha_passes (ip_hash, expires_at) where not used;
alter table public.order_captcha_passes enable row level security;
revoke all on public.order_captcha_passes from anon, authenticated;

-- ---------------------------------------------------------------- who is calling? (anonymous fingerprint of the connection)
create or replace function public.order_guard_ip_hash()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  hdr json;
  ip  text := '';
begin
  begin
    hdr := nullif(current_setting('request.headers', true), '')::json;
    ip  := btrim(split_part(coalesce(hdr->>'x-forwarded-for', hdr->>'cf-connecting-ip', ''), ',', 1));
  exception when others then
    ip := '';
  end;
  if ip = '' then return ''; end if;
  return md5(ip || ':ahmamart-orders');
end;
$$;
revoke all on function public.order_guard_ip_hash() from public;
grant execute on function public.order_guard_ip_hash() to anon, authenticated;   -- lets the admin panel check that IP detection works

-- used by the edge function "order-captcha" (service role only): same fingerprint formula, and a short-lived pass after a solved CAPTCHA
create or replace function public.order_guard_hash(p_ip text)
returns text language sql immutable set search_path = public
as $$ select case when btrim(coalesce(p_ip, '')) = '' then '' else md5(btrim(p_ip) || ':ahmamart-orders') end $$;
revoke all on function public.order_guard_hash(text) from public;
grant execute on function public.order_guard_hash(text) to service_role;

create or replace function public.order_guard_issue_pass(p_ip text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare h text := public.order_guard_hash(p_ip);
begin
  if h = '' then return false; end if;
  if (select count(*) from public.order_captcha_passes where ip_hash = h and not used and expires_at > now()) >= 5 then return false; end if;
  insert into public.order_captcha_passes (ip_hash, expires_at) values (h, now() + interval '15 minutes');
  return true;
end;
$$;
revoke all on function public.order_guard_issue_pass(text) from public;
grant execute on function public.order_guard_issue_pass(text) to service_role;

-- ---------------------------------------------------------------- the guard
create or replace function public.orders_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  s        public.order_guard_settings%rowtype;
  h        text;
  ph       text;
  v_items  jsonb;
  pass_id  bigint;
begin
  -- the admin and server-side code are never limited
  if coalesce(current_setting('role', true), '') in ('service_role', 'postgres', 'supabase_admin') then return new; end if;
  begin
    if public.is_admin() then return new; end if;
  exception when others then null;
  end;

  select * into s from public.order_guard_settings where id = 1;
  if not found or not s.enabled then return new; end if;

  h  := public.order_guard_ip_hash();
  ph := right(regexp_replace(coalesce(new.phone::text, ''), '\D', '', 'g'), 10);

  -- remember the sender on the order (the IP itself is not stored)
  if h <> '' then new.ip_hash := h; end if;

  -- 1. blocklist
  if exists (select 1 from public.order_blocklist b where b.kind = 'phone' and b.value = ph and ph <> '')
     or (h <> '' and exists (select 1 from public.order_blocklist b where b.kind = 'ip' and b.value = h)) then
    raise exception 'ORDER_BLOCKED' using errcode = 'P0001';
  end if;

  -- 2. obviously fake phone numbers
  if length(ph) < 10 or ph ~ '^(\d)\1+$' or ph in ('1234567890', '0123456789', '9876543210', '0987654321') then
    raise exception 'ORDER_BAD_PHONE' using errcode = 'P0001';
  end if;

  -- 3. same sender
  if h <> '' then
    if (select count(*) from public.orders o where o.ip_hash = h and o.created_at > now() - interval '1 hour') >= s.ip_per_hour
       or (select count(*) from public.orders o where o.ip_hash = h and o.created_at > now() - interval '1 day') >= s.ip_per_day then
      raise exception 'ORDER_RATE_LIMIT' using errcode = 'P0001';
    end if;
  end if;

  -- 4. same phone number
  if (select count(*) from public.orders o
       where right(regexp_replace(coalesce(o.phone::text, ''), '\D', '', 'g'), 10) = ph
         and o.created_at > now() - interval '1 day') >= s.phone_per_day then
    raise exception 'ORDER_RATE_LIMIT' using errcode = 'P0001';
  end if;
  if (select count(*) from public.orders o
       where right(regexp_replace(coalesce(o.phone::text, ''), '\D', '', 'g'), 10) = ph
         and o.status::text = 'pending') >= s.open_per_phone then
    raise exception 'ORDER_OPEN_LIMIT' using errcode = 'P0001';
  end if;

  -- 5. the very same order sent twice (double click, refresh, a bot repeating itself)
  if s.dup_minutes > 0 then
    v_items := to_jsonb(new.items);
    if exists (select 1 from public.orders o
                where right(regexp_replace(coalesce(o.phone::text, ''), '\D', '', 'g'), 10) = ph
                  and o.created_at > now() - make_interval(mins => s.dup_minutes)
                  and o.status::text <> 'cancelled'
                  and to_jsonb(o.items) = v_items) then
      raise exception 'ORDER_DUPLICATE' using errcode = 'P0001';
    end if;
  end if;

  -- 6. CAPTCHA (only when switched on, and only when we can tell who the sender is)
  if s.captcha = 'turnstile' and h <> '' then
    select p.id into pass_id from public.order_captcha_passes p
     where p.ip_hash = h and not p.used and p.expires_at > now()
     order by p.id limit 1 for update skip locked;
    if pass_id is null then
      raise exception 'ORDER_CAPTCHA' using errcode = 'P0001';
    end if;
    update public.order_captcha_passes set used = true where id = pass_id;       -- one pass = one order
    delete from public.order_captcha_passes where expires_at < now() - interval '1 day';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_orders_guard on public.orders;
create trigger trg_orders_guard
  before insert on public.orders
  for each row execute function public.orders_guard();

notify pgrst, 'reload schema';

select 'OK - order spam protection installed' as result,
       (select enabled from public.order_guard_settings where id = 1) as guard_on,
       exists (select 1 from pg_trigger where tgname = 'trg_orders_guard' and not tgisinternal) as trigger_ready;

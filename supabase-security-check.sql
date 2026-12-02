-- AhmaMart — Security self-check (READ ONLY: it changes nothing)
-- Run in Supabase -> SQL Editor -> New query -> paste all -> Run. You get one table: check / result / detail.
--   OK       nothing to do
--   REVIEW   look at it once; usually fine, but make sure it is what you intend
--   PROBLEM  fix it (the "detail" column says what; ask me if unsure)
-- Why: the website's code is public, so the REAL protection of your shop is the database rules (RLS) + the admin login.
-- This check looks for the usual mistakes.

with
t_norls as (
  select string_agg(c.relname, ', ' order by c.relname) as names, count(*) as n
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity
),
p_anon_write as (
  select string_agg(tablename || ' (' || policyname || ', ' || cmd || ')', '; ' order by tablename) as names, count(*) as n
    from pg_policies
   where schemaname = 'public' and cmd in ('INSERT','UPDATE','DELETE','ALL')
     and (roles && array['anon'::name, 'public'::name])
),
p_anon_write_open as (   -- anonymous write policies that do not check anything (always true)
  select string_agg(tablename || ' (' || policyname || ')', '; ' order by tablename) as names, count(*) as n
    from pg_policies
   where schemaname = 'public' and cmd in ('UPDATE','DELETE','ALL')
     and (roles && array['anon'::name, 'public'::name])
     and (coalesce(qual, 'true') in ('true', '(true)'))
),
f_nopath as (
  select string_agg(p.proname, ', ' order by p.proname) as names, count(*) as n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) cfg where cfg like 'search_path=%')
),
f_anon as (
  select count(*) as n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')
),
adm as (   -- with 2-step verification switched on, your email lives in is_admin_pw() (is_admin() is the wrapper that adds the code check)
  select case when to_regprocedure('public.is_admin()') is null then null
              else left(regexp_replace(pg_get_functiondef(coalesce(to_regprocedure('public.is_admin_pw()'), 'public.is_admin()'::regprocedure)), '\s+', ' ', 'g'), 400) end as def
),
mfa as (
  select to_regprocedure('public.is_admin()') is not null as has_admin,
         coalesce(position('is_admin_pw' in pg_get_functiondef(to_regprocedure('public.is_admin()'))) > 0, false) as enforced,
         (select count(*) from auth.mfa_factors where status = 'verified') as n_apps
),
b_public as (
  select string_agg(b.name, ', ' order by b.name) as names, count(*) as n from storage.buckets b where b.public
),
b_anon_read as (
  select string_agg(policyname, '; ' order by policyname) as names, count(*) as n
    from pg_policies
   where schemaname = 'storage' and tablename = 'objects' and cmd in ('SELECT','ALL')
     and (roles && array['anon'::name, 'public'::name])
),
b_anon_write as (
  select string_agg(policyname, '; ' order by policyname) as names, count(*) as n
    from pg_policies
   where schemaname = 'storage' and tablename = 'objects' and cmd in ('INSERT','UPDATE','DELETE','ALL')
     and (roles && array['anon'::name, 'public'::name])
)
select 1 as ord, 'Tables without row-level security' as check,
       case when n = 0 then 'OK' else 'PROBLEM' end as result,
       case when n = 0 then 'Every table in "public" has RLS switched on.'
            else 'RLS is OFF on: ' || names || '. Anyone with the public key can read / change these. Fix: alter table public.<name> enable row level security;  (then add policies)' end as detail
  from t_norls
union all
select 2, 'Anonymous (not logged in) write rules',
       case when n = 0 then 'OK' else 'REVIEW' end,
       case when n = 0 then 'No table lets a visitor insert / update / delete directly.'
            else 'Visitors may write to: ' || names || '. Expected only things like the newsletter. Orders, products, reviews, returns must go through the checked functions.' end
  from p_anon_write
union all
select 3, 'Anonymous update / delete rules that check nothing',
       case when n = 0 then 'OK' else 'PROBLEM' end,
       case when n = 0 then 'None.' else 'Open to everybody: ' || names || '. Replace the rule so only the admin can change these.' end
  from p_anon_write_open
union all
select 4, 'Database functions (security definer) without a fixed search_path',
       case when n = 0 then 'OK' else 'REVIEW' end,
       case when n = 0 then 'All have one.' else names || '. Add:  alter function public.<name>(<args>) set search_path = public;' end
  from f_nopath
union all
select 5, 'Functions a visitor can call (security definer)', 'REVIEW',
       n || ' functions run with full rights and can be called with the public key (order placing, tracking, reviews, returns ...). That is by design; each one must check its inputs. Tell me if you added your own.'
  from f_anon
union all
select 6, 'Who is the admin (is_admin function)',
       case when def is null then 'PROBLEM' else 'REVIEW' end,
       coalesce('Check that only YOUR email is listed: ' || def, 'The function is_admin() does not exist. Run supabase-create-admin.sql.')
  from adm
union all
select 7, 'Public storage buckets',
       case when n = 0 then 'OK' else 'REVIEW' end,
       case when n = 0 then 'All buckets are private.'
            else 'Public (anyone with a link can open files): ' || names || '. Product photos may be public, but a bucket holding PAYMENT SCREENSHOTS must be private.' end
  from b_public
union all
select 8, 'Storage: files a visitor can read',
       case when n = 0 then 'OK' else 'REVIEW' end,
       case when n = 0 then 'No rule lets visitors list / read files.' else 'Rules: ' || names || '. Make sure none of them covers the payment-proof bucket.' end
  from b_anon_read
union all
select 9, 'Storage: files a visitor can upload / change',
       case when n = 0 then 'OK' else 'REVIEW' end,
       case when n = 0 then 'None.' else 'Rules: ' || names || '. Uploading payment screenshots is expected; update / delete by visitors is not.' end
  from b_anon_write
union all
select 10, 'Admin 2-step verification (authenticator app)',
       case when not has_admin then 'PROBLEM' when not enforced then 'PROBLEM' when n_apps = 0 then 'REVIEW' else 'OK' end,
       case when not has_admin then 'is_admin() does not exist. Run supabase-create-admin.sql, then supabase-admin-mfa.sql.'
            when not enforced then 'The database does not ask for the 2-step code yet. Run supabase-admin-mfa.sql once (see SECURITY-SETUP.md).'
            when n_apps = 0 then 'The database lock is ON, but nobody has linked an authenticator app yet. Open your site at /#admin, sign in and scan the QR code.'
            else 'ON: admin data needs password + authenticator code. Linked authenticator apps: ' || n_apps || '.' end
  from mfa
order by ord;

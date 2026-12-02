-- AhmaMart — Admin 2-step verification (MFA), enforced by the DATABASE
-- Run ONCE in Supabase -> SQL Editor -> New query -> paste all -> Run.   (Safe to run again.)
--
-- What it does
--   The admin page now asks for a 6-digit code from an authenticator app after the password. That alone is only a lock on the *page*.
--   This file puts the same lock on the *database*: once an admin has linked an authenticator app, public.is_admin() answers
--   "yes" only for a session that passed BOTH steps (password + code, Supabase calls this level "aal2").
--   So someone who steals the admin password still gets nothing, even if they skip the website and call the API directly.
--
-- How it works (nothing else in your project needs to change)
--   * Your existing is_admin() (the one with your email in it) is kept under a new name:  public.is_admin_pw()
--   * A new public.is_admin() calls it and additionally requires aal2 — but only for a user who has a verified authenticator app.
--     An admin who has not linked an app yet is not locked out, so the first-time setup on the login page can finish.
--   * Every existing rule (orders, products, returns, storage ...) already calls is_admin(), so all of them are protected at once.
--
-- BEFORE you run it:  supabase-create-admin.sql must have been run (is_admin() must exist).
-- If you run supabase-create-admin.sql AGAIN later (e.g. to change the admin email) it replaces is_admin() and the 2-step lock is gone:
-- simply run this file again afterwards.
--
-- If you ever lose the phone / app (see "RECOVERY" at the bottom).

do $$
declare d text;
begin
  if to_regprocedure('public.is_admin()') is null then
    raise exception 'public.is_admin() does not exist. Run supabase-create-admin.sql first, then run this file again.';
  end if;
  d := pg_get_functiondef('public.is_admin()'::regprocedure);
  -- Copy the current (password-only) is_admin() to is_admin_pw(). If is_admin() is already the 2-step version, keep the copy we have.
  if position('is_admin_pw' in d) = 0 then
    execute replace(d, 'public.is_admin()', 'public.is_admin_pw()');
  end if;
end $$;

-- nobody needs to call the password-only copy directly (is_admin() below calls it)
revoke all on function public.is_admin_pw() from public, anon, authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin_pw()
     and ( coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
           or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified') );
$$;

grant execute on function public.is_admin() to anon, authenticated;

-- Test (optional): while logged in as admin with the code, in the website's admin panel everything works as before.
-- A session with only the password now sees empty admin tables and "not admin" answers.

-- ---------------------------------------------------------------------------------------------------------------------------------
-- RECOVERY — you lost the phone and have no backup of the setup key
-- Run this in the SQL Editor (put YOUR admin email). It removes the linked authenticator app; the next login at /#admin
-- asks you to link a new one:
--
--   delete from auth.mfa_factors where user_id = (select id from auth.users where email = 'you@example.com');
--
-- SWITCH THE DATABASE LOCK OFF again (the page will still ask for the code):
--
--   create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public
--   as $f$ select public.is_admin_pw(); $f$;
-- ---------------------------------------------------------------------------------------------------------------------------------

-- Lock down legacy public-schema tables while preserving the access patterns used by 360.
-- Backend-only tables intentionally have no anon/authenticated policies.

begin;

revoke all on table
  public.oauth_client_dev_keys,
  public.oauth_pkce_state,
  public.oauth_audit_log,
  public.notifications,
  public.account_activity,
  public.saved_searches,
  public.search_history,
  public.username_history,
  public.blocked_users,
  public.badges,
  public.user_badges,
  public.crawl_audit,
  public.page_signals,
  public.referrals,
  public.search_clicks,
  public.search_queries
from public, anon, authenticated;

alter table public.oauth_client_dev_keys enable row level security;
alter table public.oauth_pkce_state enable row level security;
alter table public.oauth_audit_log enable row level security;
alter table public.notifications enable row level security;
alter table public.account_activity enable row level security;
alter table public.saved_searches enable row level security;
alter table public.search_history enable row level security;
alter table public.username_history enable row level security;
alter table public.blocked_users enable row level security;
alter table public.badges enable row level security;
alter table public.user_badges enable row level security;
alter table public.crawl_audit enable row level security;
alter table public.page_signals enable row level security;
alter table public.referrals enable row level security;
alter table public.search_clicks enable row level security;
alter table public.search_queries enable row level security;

-- Public reference data: badge definitions contain no user-specific information.
grant select on table public.badges to anon, authenticated;
drop policy if exists "Public can read badge definitions" on public.badges;
create policy "Public can read badge definitions"
  on public.badges for select to anon, authenticated
  using (true);

-- Users can read their own notifications and only change the read flag.
grant select on table public.notifications to authenticated;
grant update (read) on table public.notifications to authenticated;
drop policy if exists "Users read own notifications" on public.notifications;
create policy "Users read own notifications"
  on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "Users mark own notifications read" on public.notifications;
create policy "Users mark own notifications read"
  on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Account activity is written by trusted backend code and exported by its owner.
grant select on table public.account_activity to authenticated;
drop policy if exists "Users read own account activity" on public.account_activity;
create policy "Users read own account activity"
  on public.account_activity for select to authenticated
  using (user_id = (select auth.uid()));

-- Personal saved searches and search history.
grant select, insert, update, delete on table public.saved_searches to authenticated;
drop policy if exists "Users manage own saved searches" on public.saved_searches;
create policy "Users manage own saved searches"
  on public.saved_searches for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on table public.search_history to authenticated;
drop policy if exists "Users manage own search history" on public.search_history;
create policy "Users manage own search history"
  on public.search_history for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Each user can manage only their own block list.
grant select, insert, delete on table public.blocked_users to authenticated;
drop policy if exists "Users manage own blocks" on public.blocked_users;
create policy "Users manage own blocks"
  on public.blocked_users for all to authenticated
  using (blocker_id = (select auth.uid()))
  with check (blocker_id = (select auth.uid()));

-- Awarded badges and username history are visible only to their owner.
grant select on table public.user_badges to authenticated;
drop policy if exists "Users read own awarded badges" on public.user_badges;
create policy "Users read own awarded badges"
  on public.user_badges for select to authenticated
  using (user_id = (select auth.uid()));

grant select on table public.username_history to authenticated;
drop policy if exists "Users read own username history" on public.username_history;
create policy "Users read own username history"
  on public.username_history for select to authenticated
  using (user_id = (select auth.uid()));

-- Referral codes can be read and created by their owner; redemption is backend-controlled.
grant select, insert on table public.referrals to authenticated;
drop policy if exists "Users read own referrals" on public.referrals;
create policy "Users read own referrals"
  on public.referrals for select to authenticated
  using (referrer_id = (select auth.uid()));
drop policy if exists "Users create own referral code" on public.referrals;
create policy "Users create own referral code"
  on public.referrals for insert to authenticated
  with check (referrer_id = (select auth.uid()));

-- Trigger-only writes must continue to work after RLS is enabled.
create or replace function public.log_username_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_claims jsonb;
  v_role text;
  v_actor uuid;
  v_can_manage_others boolean;
begin
  if old.username is distinct from new.username and old.username is not null then
    v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    v_role := coalesce(
      nullif(current_setting('request.jwt.claim.role', true), ''),
      v_claims ->> 'role',
      ''
    );
    v_actor := auth.uid();

    select exists (
      select 1
      from public.profiles p
      where p.id = v_actor and p.role in ('admin', 'mod')
    ) into v_can_manage_others;

    if v_role = 'service_role'
       or v_actor = old.id
       or (v_actor is not null and v_can_manage_others) then
      insert into public.username_history (user_id, old_username)
      values (old.id, old.username);
    end if;
  end if;
  return new;
end;
$function$;

create or replace function public.auto_award_badges()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_claims jsonb;
  v_role text;
  v_actor uuid;
  v_is_admin boolean;
begin
  v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  v_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    v_claims ->> 'role',
    ''
  );
  v_actor := auth.uid();

  select exists (
    select 1
    from public.profiles p
    where p.id = v_actor and p.role = 'admin'
  ) into v_is_admin;

  if v_role <> 'service_role' and not v_is_admin then
    return new;
  end if;

  if new.dev_suite = true and (old.dev_suite is null or old.dev_suite = false) then
    insert into public.user_badges (user_id, badge_id)
    values (new.id, 'dev') on conflict do nothing;
  end if;

  if new.membership_tier is not null and old.membership_tier is null then
    insert into public.user_badges (user_id, badge_id)
    values (new.id, 'premium') on conflict do nothing;
  end if;

  if new.email_verified = true and (old.email_verified is null or old.email_verified = false) then
    insert into public.user_badges (user_id, badge_id)
    values (new.id, 'verified') on conflict do nothing;
  end if;

  return new;
end;
$function$;

revoke execute on function public.log_username_change() from public, anon, authenticated;
revoke execute on function public.auto_award_badges() from public, anon, authenticated;
revoke execute on function public.send_notification(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.oauth_cleanup() from public, anon, authenticated;
grant execute on function public.send_notification(uuid, text, text, text, text) to service_role;
grant execute on function public.oauth_cleanup() to service_role;

commit;

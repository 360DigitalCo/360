-- The account page only supplies referrer_id. Redemption fields must be controlled
-- by trusted backend code so a user cannot create an already-redeemed referral.

begin;

revoke insert on table public.referrals from authenticated;
grant insert (referrer_id) on table public.referrals to authenticated;

drop policy if exists "Users create own referral code" on public.referrals;
create policy "Users create own referral code"
  on public.referrals for insert to authenticated
  with check (
    referrer_id = (select auth.uid())
    and referred_id is null
    and used = false
    and used_at is null
  );

commit;

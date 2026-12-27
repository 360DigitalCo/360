-- RLS does not protect sequences. Revoke public sequence access and grant only
-- the three sequences required for owner-created rows in account features.

begin;

revoke all on sequence
  public.notifications_id_seq,
  public.account_activity_id_seq,
  public.saved_searches_id_seq,
  public.search_history_id_seq,
  public.username_history_id_seq,
  public.referrals_id_seq,
  public.search_clicks_id_seq,
  public.search_queries_id_seq,
  public.crawl_audit_id_seq
from public, anon, authenticated;

grant usage, select on sequence
  public.saved_searches_id_seq,
  public.search_history_id_seq,
  public.referrals_id_seq
to authenticated;

commit;

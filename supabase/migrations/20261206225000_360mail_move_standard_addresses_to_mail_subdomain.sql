-- Move standard 360Mail profile addresses to the mail subdomain.
-- Founder accounts stay on the root domain: Zaki/Zakii, Mingze, and all Jayden accounts.
-- Existing inbox rows are intentionally not rewritten; message migration is a separate operation.

with candidates as (
  select
    p.id,
    p.username,
    p.mail_address,
    case
      when lower(coalesce(p.username, '')) in ('zaki', 'zakii', 'mingze')
        or lower(coalesce(p.username, '')) like '%jayden%'
      then '360-search.com'
      else 'mail.360-search.com'
    end as domain,
    regexp_replace(
      regexp_replace(
        regexp_replace(
          lower(case
            when p.mail_address ilike '%@360-search.com' then split_part(p.mail_address, '@', 1)
            else coalesce(p.username, '')
          end),
          '[^a-z0-9._+-]', '', 'g'
        ),
        '[.]{2,}', '.', 'g'
      ),
      '^[._+-]+|[._+-]+$', '', 'g'
    ) as raw_local
  from public.profiles p
  where p.mail_address ilike '%@360-search.com'
     or (p.mail_address is null and p.username is not null)
),
normalized as (
  select
    id,
    domain,
    mail_address,
    case
      when raw_local = '' then 'user-' || substr(replace(id::text, '-', ''), 1, 8)
      else raw_local
    end as local_part
  from candidates
),
ranked as (
  select
    *,
    row_number() over (
      partition by domain, local_part
      order by (mail_address is null), id
    ) as address_rank
  from normalized
)
update public.profiles p
set mail_address =
  r.local_part
  || case
       when r.address_rank > 1 then '-' || substr(replace(r.id::text, '-', ''), 1, 8)
       else ''
     end
  || '@' || r.domain
from ranked r
where p.id = r.id;

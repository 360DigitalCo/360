-- Unified 360 notifications and stock bookmarks.
-- User-specific preference and bookmark tables are isolated with RLS.

create table if not exists public.user_notification_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  chat_enabled boolean not null default true,
  stocks_enabled boolean not null default true,
  news_enabled boolean not null default true,
  stock_threshold numeric not null default 3 check (stock_threshold >= 0.5 and stock_threshold <= 20),
  updated_at timestamptz not null default now()
);

alter table public.user_notification_settings enable row level security;
grant select, insert, update, delete on public.user_notification_settings to authenticated;
drop policy if exists "Users manage own notification settings" on public.user_notification_settings;
create policy "Users manage own notification settings"
  on public.user_notification_settings for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create table if not exists public.stock_bookmarks (
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null check (symbol = upper(symbol) and symbol ~ '^[A-Z0-9.^=-]{1,16}$'),
  company_name text,
  created_at timestamptz not null default now(),
  primary key (user_id, symbol)
);

alter table public.stock_bookmarks enable row level security;
grant select, insert, update, delete on public.stock_bookmarks to authenticated;
drop policy if exists "Users manage own stock bookmarks" on public.stock_bookmarks;
create policy "Users manage own stock bookmarks"
  on public.stock_bookmarks for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create index if not exists chat_notifications_user_unread_idx
  on public.chat_notifications (user_id, is_read, updated_at desc);

create or replace function public.notify_unread_chat_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_server_id uuid;
  v_room_type text;
  v_room_id text;
  v_title text;
  v_body text;
begin
  if new.deleted_at is not null or new.thread_id is not null or coalesce(new.tag, '') = 'BOT' then
    return new;
  end if;

  v_server_id := new.server_id;
  if v_server_id is null and new.channel_id is not null then
    select c.server_id into v_server_id
    from public.channels c
    where c.id = new.channel_id;
  end if;

  if v_server_id is not null then
    v_room_type := case when new.channel_id is not null then 'channel' else 'server' end;
    v_room_id := case when new.channel_id is not null then new.channel_id::text else v_server_id::text end;
    v_title := 'Missed chat messages';
    v_body := case when new.channel_id is not null
      then 'New messages in #' || coalesce((select c.name from public.channels c where c.id = new.channel_id), 'a channel')
      else 'New messages in a server' end;

    insert into public.chat_notifications
      (user_id, room_type, room_id, count, last_msg_at, updated_at, notif_type, title, body, link, is_read)
    select
      sm.user_id, v_room_type, v_room_id, 1, now(), now(),
      'chat_message', v_title, v_body, '/chat', false
    from public.server_members sm
    left join public.user_notification_settings ns on ns.user_id = sm.user_id
    where sm.server_id = v_server_id
      and sm.user_id <> new.user_id
      and coalesce(ns.enabled, true)
      and coalesce(ns.chat_enabled, true)
    on conflict (user_id, room_type, room_id) do update
      set count = public.chat_notifications.count + 1,
          last_msg_at = excluded.last_msg_at,
          updated_at = excluded.updated_at,
          notif_type = excluded.notif_type,
          title = excluded.title,
          body = excluded.body,
          link = excluded.link,
          is_read = false;
  elsif new.channel_id is null and new.server_id is null then
    -- Only notify people who have actually used the public room recently.
    insert into public.chat_notifications
      (user_id, room_type, room_id, count, last_msg_at, updated_at, notif_type, title, body, link, is_read)
    select
      lr.user_id, 'public', 'public', 1, now(), now(),
      'chat_message', 'Missed chat messages', 'New messages in 360 Chat', '/chat', false
    from public.last_read lr
    left join public.user_notification_settings ns on ns.user_id = lr.user_id
    where lr.room_type = 'public'
      and lr.room_id = 'public'
      and lr.user_id <> new.user_id
      and lr.last_read_at > now() - interval '90 days'
      and coalesce(ns.enabled, true)
      and coalesce(ns.chat_enabled, true)
    on conflict (user_id, room_type, room_id) do update
      set count = public.chat_notifications.count + 1,
          last_msg_at = excluded.last_msg_at,
          updated_at = excluded.updated_at,
          notif_type = excluded.notif_type,
          title = excluded.title,
          body = excluded.body,
          link = excluded.link,
          is_read = false;
  end if;

  return new;
end;
$$;

drop trigger if exists notify_unread_chat_message on public.messages;
create trigger notify_unread_chat_message
  after insert on public.messages
  for each row execute function public.notify_unread_chat_message();

create or replace function public.notify_unread_dm_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.deleted_at is not null or new.dm_id is null or new.user_id is null
     or coalesce(new.tag, '') = 'BOT' then
    return new;
  end if;

  insert into public.chat_notifications
    (user_id, room_type, room_id, count, last_msg_at, updated_at, notif_type, title, body, link, is_read)
  select
    dp.user_id, 'dm', new.dm_id::text, 1, now(), now(),
    'dm_message', 'Missed direct message',
    coalesce(nullif(new.username, ''), 'Someone') || ': ' ||
      left(coalesce(nullif(new.text, ''), 'Sent an attachment'), 120),
    '/chat', false
  from public.dm_participants dp
  left join public.user_notification_settings ns on ns.user_id = dp.user_id
  where dp.dm_id = new.dm_id
    and dp.user_id <> new.user_id
    and coalesce(ns.enabled, true)
    and coalesce(ns.chat_enabled, true)
  on conflict (user_id, room_type, room_id) do update
    set count = public.chat_notifications.count + 1,
        last_msg_at = excluded.last_msg_at,
        updated_at = excluded.updated_at,
        notif_type = excluded.notif_type,
        title = excluded.title,
        body = excluded.body,
        link = excluded.link,
        is_read = false;

  return new;
end;
$$;

drop trigger if exists notify_unread_dm_message on public.dm_messages;
create trigger notify_unread_dm_message
  after insert on public.dm_messages
  for each row execute function public.notify_unread_dm_message();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_notifications'
    ) then
      execute 'alter publication supabase_realtime add table public.chat_notifications';
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_notification_settings'
    ) then
      execute 'alter publication supabase_realtime add table public.user_notification_settings';
    end if;
  end if;
end;
$$;

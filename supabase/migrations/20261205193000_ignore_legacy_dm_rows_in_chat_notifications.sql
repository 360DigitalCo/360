-- Legacy messages rows can also contain a dm_id. Those are handled by
-- notify_unread_dm_message on dm_messages, so do not classify them as public chat.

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
  if new.deleted_at is not null
     or new.thread_id is not null
     or new.dm_id is not null
     or coalesce(new.tag, '') = 'BOT' then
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

revoke execute on function public.notify_unread_chat_message() from public, anon, authenticated;

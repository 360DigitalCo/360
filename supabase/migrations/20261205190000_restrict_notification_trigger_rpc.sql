-- These are trigger-only SECURITY DEFINER functions, not client RPC endpoints.
revoke execute on function public.notify_unread_chat_message() from public, anon, authenticated;
revoke execute on function public.notify_unread_dm_message() from public, anon, authenticated;

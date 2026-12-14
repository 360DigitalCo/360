-- The AI usage view is a deliberately narrow, caller-scoped read surface.
-- It reads auth.users as the view owner, avoiding any client GRANT on auth.users.
-- auth.uid() is still the caller's JWT subject and the explicit WHERE prevents
-- cross-account usage disclosure.
ALTER VIEW public.ai_usage_today RESET (security_invoker);
ALTER VIEW public.ai_usage_today SET (security_barrier = true);
REVOKE ALL PRIVILEGES ON public.ai_usage_today FROM anon, authenticated;
GRANT SELECT ON public.ai_usage_today TO authenticated;

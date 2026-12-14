import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin"
};

const attempts = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 8;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

function hash(value: string) {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))
    .then(bytes => Array.from(new Uint8Array(bytes)).map(x => x.toString(16).padStart(2, "0")).join(""));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const declaredLength = Number(req.headers.get("content-length") || "0");
    if (Number.isFinite(declaredLength) && declaredLength > 16_384) return json({ error: "Request too large." }, 413);

    const body = await req.json().catch(() => null);
    const username = String(body?.username || "").trim();
    const password = String(body?.password || "");
    const captchaToken = typeof body?.captchaToken === "string" ? body.captchaToken : undefined;

    if (!/^[a-zA-Z0-9_]{3,32}$/.test(username) || password.length < 6 || password.length > 256) {
      return json({ error: "Invalid username or password." }, 400);
    }

    const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const key = await hash(ip + "|" + username.toLowerCase());
    const now = Date.now();
    for (const [k, v] of attempts) if (v.resetAt <= now) attempts.delete(k);
    const state = attempts.get(key);
    if (state && state.resetAt > now && state.count >= MAX_ATTEMPTS) {
      return json({ error: "Too many sign-in attempts. Try again in a few minutes." }, 429);
    }
    attempts.set(key, state && state.resetAt > now
      ? { count: state.count + 1, resetAt: state.resetAt }
      : { count: 1, resetAt: now + WINDOW_MS });

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey) return json({ error: "Sign-in service is unavailable." }, 503);

    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const publicClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

    const { data: profile, error: lookupError } = await admin
      .from("profiles")
      .select("email")
      .eq("username", username)
      .maybeSingle();

    if (lookupError || !profile?.email) return json({ error: "Invalid username or password." }, 401);

    const { data, error } = await publicClient.auth.signInWithPassword({
      email: profile.email,
      password,
      ...(captchaToken ? { options: { captchaToken } } : {})
    });

    if (error || !data.session) return json({ error: "Invalid username or password." }, 401);

    attempts.delete(key);
    return json({ user: data.user, session: data.session });
  } catch (error) {
    console.error("[username-login]", error);
    return json({ error: "Sign-in service is unavailable." }, 500);
  }
});

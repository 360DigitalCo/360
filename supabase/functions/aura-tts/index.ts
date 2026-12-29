// AURA voice — text to speech through Cartesia. Secret: CARTESIA_TTS_KEY.
// Optional secret CARTESIA_VOICE_ID; otherwise the first English voice on the account is used.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const VERSION = "2024-11-13";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

const rateMap = new Map<string, { count: number; reset: number }>();
function checkRate(key: string, limit = 20, windowMs = 60_000) {
  const now = Date.now();
  const e = rateMap.get(key);
  if (!e || now > e.reset) { rateMap.set(key, { count: 1, reset: now + windowMs }); return true; }
  if (e.count >= limit) return false;
  e.count++;
  return true;
}

let voiceId = "";
async function pickVoice(key: string) {
  if (voiceId) return voiceId;
  const fixed = Deno.env.get("CARTESIA_VOICE_ID");
  if (fixed) return (voiceId = fixed);
  const r = await fetch("https://api.cartesia.ai/voices?limit=25", {
    headers: { "X-API-Key": key, "Cartesia-Version": VERSION },
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error("voices " + r.status);
  const j = await r.json();
  const list: Array<Record<string, unknown>> = Array.isArray(j) ? j : (j.data ?? []);
  const en = list.find((v) => v.language === "en") ?? list[0];
  if (!en?.id) throw new Error("no voices");
  return (voiceId = String(en.id));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "anon";
  if (!checkRate(ip)) return json({ error: "Too many requests." }, 429);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Body must be JSON." }, 400); }
  const transcript = typeof body.text === "string" ? body.text.trim().slice(0, 300) : "";
  if (!transcript) return json({ error: "Text is required." }, 400);

  const key = Deno.env.get("CARTESIA_TTS_KEY");
  if (!key) return json({ error: "Voice is not set up." }, 503);

  try {
    const id = await pickVoice(key);
    const r = await fetch("https://api.cartesia.ai/tts/bytes", {
      method: "POST",
      headers: { "X-API-Key": key, "Cartesia-Version": VERSION, "Content-Type": "application/json" },
      body: JSON.stringify({
        model_id: "sonic-3",
        transcript,
        voice: { mode: "id", id },
        language: "en",
        output_format: { container: "mp3", sample_rate: 44100, bit_rate: 128000 },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok) {
      console.log("aura-tts upstream", r.status, (await r.text()).slice(0, 300));
      return json({ error: "Voice unavailable." }, 502);
    }
    return new Response(r.body, { status: 200, headers: { ...CORS, "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  } catch (e) {
    console.log("aura-tts error", String(e).slice(0, 200));
    return json({ error: "Voice unavailable." }, 502);
  }
});

// 360 Maps — free-model place summaries.
// Uses Groq's free-plan GPT-OSS model.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

// Best-effort per-instance limiter. Groq also enforces account-wide free-plan limits.
const rateMap = new Map<string, { count: number; reset: number }>();
function checkRate(key: string, limit = 10, windowMs = 60_000) {
  const now = Date.now();
  const entry = rateMap.get(key);
  if (!entry || now > entry.reset) {
    rateMap.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count++;
  return true;
}

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ summary: null, error: "Method not allowed" }, 405);

  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "anon";
  const auth = req.headers.get("authorization") || "";
  let rateKey = ip;
  if (auth.startsWith("Bearer ")) {
    try {
      const payload = JSON.parse(atob(auth.slice(7).split(".")[1]));
      if (payload?.sub) rateKey = payload.sub;
    } catch {
      // Ignore malformed optional tokens. This function remains usable while signed out.
    }
  }
  if (!checkRate(rateKey)) return json({ summary: null, error: "Rate limit reached. Try again in a minute." }, 429);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ summary: null, error: "Request body must be valid JSON." }, 400);
  }

  const name = text(body.name, 140);
  const typeLabel = text(body.typeLabel, 80);
  const address = text(body.address, 240);
  const wikiExtract = text(body.wikiExtract, 500);
  if (!name) return json({ summary: null, error: "A place name is required." }, 400);

  const apiKey = Deno.env.get("GROQ_API_KEY");
  if (!apiKey) return json({ summary: null, error: "GROQ_API_KEY is not configured." }, 503);

  const prompt = [
    `Write 2–3 concise sentences about "${name}"${typeLabel ? ` (${typeLabel})` : ""}${address ? ` in ${address}` : ""}.`,
    wikiExtract ? `Public reference context: ${wikiExtract}` : "",
    "Be specific about what the location is known for and why someone might visit.",
    "Do not invent opening hours, prices, current events, safety details, or services.",
    "Return only the summary, without a heading or preamble.",
  ].filter(Boolean).join(" ");

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "openai/gpt-oss-20b",
        max_tokens: 320,
        temperature: 0.5,
        messages: [
          {
            role: "system",
            content: "You are a concise location guide. Use the supplied context, distinguish facts from uncertainty, and never make up local information.",
          },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(25_000),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const status = response.status === 429 ? 429 : 502;
      return json({ summary: null, error: status === 429 ? "Groq free-plan rate limit reached. Try again shortly." : "Groq is temporarily unavailable." }, status);
    }

    const summary = text(result.choices?.[0]?.message?.content, 700);
    if (!summary) return json({ summary: null, error: "Groq returned no summary." }, 502);
    return json({ summary });
  } catch (error) {
    const timeout = error instanceof Error && error.name === "AbortError";
    return json({ summary: null, error: timeout ? "Groq took too long to respond." : "Could not reach Groq." }, 502);
  }
});

// AURA — 360 visual search. Sends one camera frame or image to OpenRouter's
// free vision router and returns structured results (what it is, objects with
// boxes, visible text, search queries). Secret: AURA_PRO_KEY (an OpenRouter key).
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

const rateMap = new Map<string, { count: number; reset: number }>();
function checkRate(key: string, limit = 12, windowMs = 60_000) {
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

const num = (v: unknown, d = 0) => (typeof v === "number" && isFinite(v) ? v : d);
const clamp01 = (v: unknown) => Math.min(1, Math.max(0, num(v)));

const SYSTEM = `You are AURA, the visual search engine inside 360. You look at one photo and say what is in it.
Reply with ONE JSON object and nothing else. Schema:
{
 "title": short name of the main subject (the item name),
 "kind": one of "product","plant","animal","landmark","food","text","person-free-object","artwork","vehicle","screen","other",
 "brand_or_species": brand and model for products, species for plants and animals, else "",
 "visual_attributes": up to 6 short attributes (colour, material, shape, pattern),
 "place": name of the storefront, monument, landmark or street sign if the photo shows one, else "",
 "summary": one or two plain sentences about it,
 "confidence": number 0-1,
 "objects": [{"label": string, "box": [x, y, w, h], "confidence": number 0-1}],
 "text": visible text read from the image, or "",
 "queries": 2 to 3 web search queries that would find this exact thing,
 "spoken": one short sentence to read aloud
}
Boxes are normalized 0-1 with x,y the top-left corner. Give at most 8 objects.
Never identify real people from their faces; describe them as "a person" and describe clothing or actions instead.
If you are unsure, say so in the summary and lower the confidence. Do not invent brands, prices or places.
If the user pointed at a spot, "focus" gives that point as normalized x,y: the main subject is what sits there.`;

const MODES: Record<string, string> = {
  identify: "",
  translate: `MODE translate: find all readable text in the image and translate it into the language given as "target". Add these fields: "source_language" (name of the language you read), "translation" (the full translation, keep line breaks). Put the original text in "text". Title should be "Translation".`,
  homework: `MODE homework: the image shows a question, equation or exercise. Solve it. Add these fields: "steps" (array of up to 8 short step strings that show the working) and "answer" (the final answer, short). Put the problem as written in "text". Title should name the topic, for example "Quadratic equation".`,
  shopping: `MODE shopping: treat the main object as something to buy. Make "queries" read like shopping searches (brand, model, colour, material). Fill "brand_or_species" with the best guess of brand and model, and say in "summary" what to compare when buying it.`,
};

function extractJson(raw: string) {
  const s = raw.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(s); } catch { /* fall through */ }
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch { /* ignore */ } }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "anon";
  let rateKey = ip;
  const auth = req.headers.get("authorization") || "";
  if (auth.startsWith("Bearer ")) {
    try {
      const payload = JSON.parse(atob(auth.slice(7).split(".")[1]));
      if (payload?.sub) rateKey = payload.sub;
    } catch { /* optional token */ }
  }
  if (!checkRate(rateKey)) return json({ error: "Slow down a little. Try again in a minute." }, 429);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Request body must be valid JSON." }, 400); }

  const image = text(body.image, 2_800_000);
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(image)) {
    return json({ error: "Send a JPEG, PNG or WebP image as a data URL." }, 400);
  }
  const ask = text(body.ask, 300);
  const mode = typeof body.mode === "string" && body.mode in MODES ? body.mode : "identify";
  const lang = text(body.lang, 40) || "English";
  const fx = body.focus && typeof body.focus === "object" ? body.focus as Record<string, unknown> : null;

  const apiKey = Deno.env.get("AURA_PRO_KEY");
  if (!apiKey) return json({ error: "AURA is not set up yet (AURA_PRO_KEY missing)." }, 503);

  const userText = [
    MODES[mode],
    mode === "translate" ? `target: ${lang}` : "",
    ask ? `Question from the user: ${ask}` : mode === "identify" ? "Identify what is in this image." : "Do the task for this image.",
    fx ? `focus: [${clamp01(fx.x).toFixed(3)}, ${clamp01(fx.y).toFixed(3)}]` : "",
  ].filter(Boolean).join("\n");

  const askModel = async () => {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://360-search.com",
        "X-Title": "360 AURA",
      },
      body: JSON.stringify({
        model: "openrouter/free",
        provider: { ignore: ["Google", "Google AI Studio"] },
        // Some free models think before answering; keep that short and leave room for the JSON.
        reasoning: { effort: "low" },
        max_tokens: 3000,
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: [
            { type: "text", text: userText },
            { type: "image_url", image_url: { url: image } },
          ] },
        ],
      }),
      signal: AbortSignal.timeout(50_000),
    });
    const result = await response.json().catch(() => ({}));
    return { response, result };
  };

  try {
    let { response, result } = await askModel();
    if (!response.ok) {
      console.log("aura upstream", response.status, JSON.stringify(result).slice(0, 400));
      const limited = response.status === 429;
      return json({ error: limited ? "The free vision models are busy. Try again shortly." : "The vision service is unavailable right now." }, limited ? 429 : 502);
    }

    let msg = result.choices?.[0]?.message ?? {};
    let parsed = extractJson(String(msg.content ?? "") || String(msg.reasoning ?? ""));
    if (!parsed || typeof parsed !== "object") {
      console.log("aura unparsable, retrying", result.model, result.choices?.[0]?.finish_reason);
      const again = await askModel();
      if (again.response.ok) {
        result = again.result;
        msg = result.choices?.[0]?.message ?? {};
        parsed = extractJson(String(msg.content ?? "") || String(msg.reasoning ?? ""));
      }
    }
    if (!parsed || typeof parsed !== "object") {
      console.log("aura unparsable", result.model, result.choices?.[0]?.finish_reason);
      return json({ error: "AURA could not read that picture. Try again." }, 502);
    }

    const objects = Array.isArray(parsed.objects) ? parsed.objects.slice(0, 8).map((o: Record<string, unknown>) => {
      const b = Array.isArray(o.box) ? o.box : [];
      const x = clamp01(b[0]), y = clamp01(b[1]);
      return {
        label: text(o.label, 60),
        box: [x, y, Math.min(clamp01(b[2]), 1 - x), Math.min(clamp01(b[3]), 1 - y)],
        confidence: clamp01(o.confidence),
      };
    }).filter((o: { label: string; box: number[] }) => o.label && o.box[2] > 0.01 && o.box[3] > 0.01) : [];

    return json({
      title: text(parsed.title, 90) || "Unknown",
      kind: text(parsed.kind, 30) || "other",
      brand_or_species: text(parsed.brand_or_species, 90),
      visual_attributes: (Array.isArray(parsed.visual_attributes) ? parsed.visual_attributes : []).map((q: unknown) => text(q, 40)).filter(Boolean).slice(0, 6),
      place: text(parsed.place, 120),
      summary: text(parsed.summary, 500),
      confidence: clamp01(parsed.confidence),
      objects,
      text: text(parsed.text, 1200),
      queries: (Array.isArray(parsed.queries) ? parsed.queries : []).map((q: unknown) => text(q, 120)).filter(Boolean).slice(0, 3),
      spoken: text(parsed.spoken, 220),
      mode,
      source_language: text(parsed.source_language, 40),
      translation: text(parsed.translation, 2000),
      steps: (Array.isArray(parsed.steps) ? parsed.steps : []).map((q: unknown) => text(q, 300)).filter(Boolean).slice(0, 8),
      answer: text(parsed.answer, 300),
      model: text(result.model, 80),
    });
  } catch (error) {
    const timeout = error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError");
    return json({ error: timeout ? "That took too long. Try again." : "Could not reach the vision service." }, 502);
  }
});

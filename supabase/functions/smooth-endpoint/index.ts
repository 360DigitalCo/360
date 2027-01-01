import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const DOMAIN = "link.360-search.com";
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

function cleanUrl(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function cleanText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

// Best-effort per-instance guard. Short.io also enforces its own API limits.
const attempts = new Map<string, number[]>();
function allowCreate(ip: string) {
  const now = Date.now();
  const recent = (attempts.get(ip) || []).filter((time) => now - time < 60_000);
  if (recent.length >= 5) return false;
  recent.push(now);
  attempts.set(ip, recent);
  if (attempts.size > 5000) {
    for (const [key, times] of attempts) {
      if (!times.length || now - times[times.length - 1] > 120_000) attempts.delete(key);
    }
  }
  return true;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (!allowCreate(ip)) return json({ error: "Too many link requests. Please try again in a minute.", code: "RATE_LIMITED" }, 429);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Request body must be valid JSON." }, 400);
  }

  const destination = cleanUrl(body.url);
  const alias = cleanText(body.alias, 40);
  const title = cleanText(body.title, 100);


  if (!destination) return json({ error: "Enter a valid HTTP or HTTPS URL." }, 400);
  if (alias && !/^[a-zA-Z0-9_-]{3,40}$/.test(alias)) {
    return json({ error: "Aliases must be 3–40 characters and use only letters, numbers, hyphens, or underscores." }, 400);
  }
  const apiKey = Deno.env.get("SHORTIO_API_KEY");
  if (!apiKey) return json({ error: "The short-link service is not configured." }, 503);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const payload: Record<string, unknown> = {
      domain: DOMAIN,
      originalURL: destination,
      // Reuse an existing link when the same destination is shortened again.
      allowDuplicates: false,
      ...(alias ? { path: alias } : {}),
      ...(title ? { title } : {}),
    };

    const response = await fetch("https://api.short.io/links", {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });

    const rawResult = await response.json().catch(() => ({}));
    const result = rawResult?.data && typeof rawResult.data === "object"
      ? { ...rawResult, ...rawResult.data }
      : rawResult?.result && typeof rawResult.result === "object"
        ? { ...rawResult, ...rawResult.result }
        : rawResult;
    let path = cleanText(result.path || result.alias || alias, 120);
    while (path.startsWith("/")) path = path.slice(1);
    while (path.endsWith("/")) path = path.slice(0,-1);
    let shortUrl = "";
    for (const candidate of [result.secureShortURL, result.shortURL, result.shortUrl, result.url]) {
      if (typeof candidate !== "string" || !candidate.trim()) continue;
      try {
        const parsed = new URL(candidate.trim());
        if (["http:", "https:"].includes(parsed.protocol) && parsed.hostname.toLowerCase() === DOMAIN) {
          shortUrl = parsed.toString();
          break;
        }
      } catch {
        // Use the returned Short.io path if an absolute URL was not supplied.
      }
    }
    if (!shortUrl && path) shortUrl = "https://" + DOMAIN + "/" + encodeURIComponent(path);

    if (!response.ok || !shortUrl) {
      const status = response.status === 409 ? 409 : response.status === 429 ? 429 : 502;
      return json({
        error: result?.message || result?.error || (status === 409 ? "That alias is already in use." : "The short-link provider did not return a branded URL."),
        code: status === 409 ? "ALIAS_TAKEN" : status === 429 ? "RATE_LIMITED" : "SHORTENER_UPSTREAM_ERROR",
        providerStatus: response.status,
      }, status);
    }

    return json({
      success: true,
      shortUrl,
      shortURL: shortUrl,
      secureShortURL: shortUrl,
      url: shortUrl,
      path: path || null,
      alias: path || null,
      originalUrl: result.originalURL || destination,
      linkId: result.idString || result.id || null,
    });
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    return json({
      error: aborted ? "The short-link provider took too long to respond." : "Could not reach the short-link provider.",
      code: aborted ? "UPSTREAM_TIMEOUT" : "UPSTREAM_UNAVAILABLE",
    }, 502);
  } finally {
    clearTimeout(timeout);
  }
});

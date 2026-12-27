const RATE_LIMIT_WINDOW = 60_000;
const RATE_LIMIT_MAX = 60;
const rateMap = new Map<string, number[]>();
const trending = new Map<string, number>();
const responseCache = new Map<string, { until: number; value: unknown }>();
const WIKIMEDIA_HEADERS = {
  Accept: "application/json",
  "User-Agent": "360Search/1.0 (https://360-search.com)"
};

function cors() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Content-Type": "application/json"
  };
}

function getIp(req: Request): string {
  return (
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "unknown"
  );
}

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const arr = rateMap.get(ip) || [];
  const recent = arr.filter(t => now - t < RATE_LIMIT_WINDOW);
  recent.push(now);
  rateMap.set(ip, recent);
  return recent.length > RATE_LIMIT_MAX;
}

function clean(value: unknown, max = 220): string {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function recordTrending(q: string) {
  const key = q.toLowerCase().trim();
  if (!key) return;
  trending.set(key, (trending.get(key) || 0) + 1);
}

function cached(key: string): any | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.until) {
    responseCache.delete(key);
    return null;
  }
  return entry.value;
}

function saveCache(key: string, value: unknown) {
  if (responseCache.size > 250) {
    const now = Date.now();
    for (const [cacheKey, entry] of responseCache) {
      if (now > entry.until) responseCache.delete(cacheKey);
    }
    if (responseCache.size > 250) responseCache.clear();
  }
  responseCache.set(key, { value, until: Date.now() + 45_000 });
}

async function fetchJson(url: string, timeout = 4_500): Promise<any> {
  const response = await fetch(url, {
    headers: WIKIMEDIA_HEADERS,
    signal: AbortSignal.timeout(timeout)
  });
  if (!response.ok) throw new Error("Suggestion provider returned " + response.status);
  return await response.json();
}

function firstSentence(value: string): string {
  const text = clean(value, 500);
  if (!text) return "";
  const match = text.match(/^.{35,180}?(?:[.!?](?=\s|$)|$)/);
  return clean(match?.[0] || text, 150);
}

async function searchConfirmedEntities(q: string): Promise<any[]> {
  if (q.trim().length < 3) return [];
  try {
    const url =
      "https://www.wikidata.org/w/api.php?action=wbsearchentities" +
      "&search=" + encodeURIComponent(q) +
      "&language=en&uselang=en&format=json&limit=4&origin=*";
    const data = await fetchJson(url);
    const candidates = (data?.search || []).slice(0, 4);

    const settled = await Promise.allSettled(candidates.map(async (candidate: any) => {
      if (!candidate?.label || !candidate?.id) return null;

      const summaryUrl =
        "https://en.wikipedia.org/api/rest_v1/page/summary/" +
        encodeURIComponent(candidate.label);
      const summary = await fetchJson(summaryUrl);
      if (!summary || summary.type === "disambiguation" || summary.type === "no-extract") return null;

      const thumbnail = clean(summary.thumbnail?.source || summary.originalimage?.source, 1200);
      if (!thumbnail.startsWith("https://upload.wikimedia.org/")) return null;

      const description = clean(candidate.description || summary.description || firstSentence(summary.extract), 160);
      if (!description) return null;

      const aliases = Array.isArray(candidate.aliases) ? candidate.aliases : [];
      const alias = clean(
        aliases.find((value: string) =>
          typeof value === "string" &&
          value.toLowerCase() !== String(candidate.label).toLowerCase() &&
          value.length <= 48
        ) || "",
        48
      );

      return {
        title: clean(summary.title || candidate.label, 100),
        description,
        alias,
        thumbnail,
        url: clean(summary.content_urls?.desktop?.page || candidate.concepturi, 1200),
        wikidataId: clean(candidate.id, 32)
      };
    }));

    const seen = new Set<string>();
    return settled
      .filter((result: any) => result.status === "fulfilled" && result.value)
      .map((result: any) => result.value)
      .filter((entity: any) => {
        const key = entity.title.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 3);
  } catch (error) {
    console.error("searchConfirmedEntities:", error);
    return [];
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors() });
  }

  if (req.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: cors()
    });
  }

  const url = new URL(req.url);
  const q = clean(url.searchParams.get("q"), 120);
  const ip = getIp(req);

  if (!q) {
    return new Response(JSON.stringify({ suggestions: [], entities: [] }), {
      headers: cors()
    });
  }

  if (rateLimited(ip)) {
    return new Response(JSON.stringify({ error: "rate_limited" }), {
      status: 429,
      headers: cors()
    });
  }

  const cacheKey = q.toLowerCase();
  const hit = cached(cacheKey);
  if (hit) {
    return new Response(JSON.stringify(hit), { headers: cors() });
  }

  recordTrending(q);

  const qLower = q.toLowerCase();
  const trendingMatches = Array.from(trending.entries())
    .filter(([term]) => term.startsWith(qLower) && term !== qLower)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([term]) => ({ text: term, source: "trending" }));

  const [ddgResult, wikiResult, entities] = await Promise.allSettled([
    fetchJson("https://duckduckgo.com/ac/?q=" + encodeURIComponent(q)),
    fetchJson(
      "https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=" +
      encodeURIComponent(q) + "&format=json&origin=*"
    ),
    searchConfirmedEntities(q)
  ]);

  const suggestions: { text: string; source: string }[] = [];

  if (ddgResult.status === "fulfilled" && Array.isArray(ddgResult.value)) {
    ddgResult.value.slice(0, 8).forEach((item: any) => {
      if (!item?.phrase) return;
      suggestions.push({ text: clean(item.phrase, 180), source: "ddg" });
    });
  }

  if (wikiResult.status === "fulfilled") {
    (wikiResult.value?.query?.search || []).slice(0, 5).forEach((item: any) => {
      if (!item?.title) return;
      suggestions.push({ text: clean(item.title, 180), source: "wiki" });
    });
  }

  const finalEntities = entities.status === "fulfilled" ? entities.value : [];
  const entityNames = new Set(finalEntities.map((entity: any) => entity.title.toLowerCase()));

  const seen = new Set<string>();
  const finalSuggestions = [...trendingMatches, ...suggestions].filter(suggestion => {
    const key = suggestion.text.toLowerCase();
    if (!key || seen.has(key) || entityNames.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 8);

  const result = {
    suggestions: finalSuggestions,
    entities: finalEntities
  };
  saveCache(cacheKey, result);

  return new Response(JSON.stringify(result), { headers: cors() });
});

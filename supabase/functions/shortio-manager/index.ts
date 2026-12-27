import { createClient } from "npm:@supabase/supabase-js@2";

const PRIMARY_DOMAIN = "link.360-search.com";
const LEGACY_DOMAIN = "url.360-search.com";
const MANAGED_DOMAINS = new Set([PRIMARY_DOMAIN, LEGACY_DOMAIN]);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });

function cleanText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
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

async function shortIo(path: string, apiKey: string, method = "GET", body?: unknown, base = "https://api.short.io") {
  const response = await fetch(base + path, {
    method,
    headers: {
      Authorization: apiKey,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(12_000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data?.message || data?.error || "Short.io request failed");
    (error as any).status = response.status;
    (error as any).shortIoPath = path;
    throw error;
  }
  return data;
}

async function getManagedDomains(apiKey: string) {
  const result = await shortIo("/api/domains?limit=300", apiKey);
  if (!Array.isArray(result)) return [];
  return result
    .filter((domain: any) => {
      const hostname = String(domain.hostname || "").toLowerCase();
      return MANAGED_DOMAINS.has(hostname) && Number(domain.id) > 0;
    })
    .map((domain: any) => ({
      id: Number(domain.id),
      hostname: String(domain.hostname).toLowerCase(),
    }))
    .sort((a: any, b: any) => {
      if (a.hostname === LEGACY_DOMAIN) return -1;
      if (b.hostname === LEGACY_DOMAIN) return 1;
      return a.hostname.localeCompare(b.hostname);
    });
}

function encodePageState(state: Record<string, { nextPageToken: string | null; count: number }>) {
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, domains: state }));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodePageState(value: string, domains: Array<{ id: number; hostname: string }>) {
  if (!value) return null;
  try {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(padded + "=".repeat((4 - padded.length % 4) % 4));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (parsed?.v === 1 && parsed.domains && typeof parsed.domains === "object") {
      const allowed = new Set(domains.map((domain) => String(domain.id)));
      const state: Record<string, { nextPageToken: string | null; count: number }> = {};
      for (const [id, page] of Object.entries(parsed.domains)) {
        if (!allowed.has(id) || !page || typeof page !== "object") continue;
        const item = page as any;
        state[id] = {
          nextPageToken: typeof item.nextPageToken === "string" && item.nextPageToken ? item.nextPageToken : null,
          count: Math.max(0, Number(item.count) || 0),
        };
      }
      if (Object.keys(state).length) return state;
    }
  } catch {
    // Older manager versions returned Short.io's raw page token.
  }

  const legacy = domains.find((domain) => domain.hostname === LEGACY_DOMAIN);
  const fallback = legacy || domains.find((domain) => domain.hostname === PRIMARY_DOMAIN);
  return fallback ? { [String(fallback.id)]: { nextPageToken: value, count: 0 } } : null;
}

function safeLink(link: Record<string, any>, domainById: Map<number, string>) {
  let path = typeof link.path === "string" ? link.path.trim() : "";
  while (path.startsWith("/")) path = path.slice(1);
  while (path.endsWith("/")) path = path.slice(0, -1);

  const domainId = Number(link.DomainId || link.domainId);
  const domainHost = domainById.get(domainId) || "";
  let url = "";
  for (const candidate of [link.secureShortURL, link.shortURL, link.shortUrl]) {
    if (typeof candidate !== "string" || !candidate.trim()) continue;
    try {
      const parsed = new URL(candidate.trim());
      if (["http:", "https:"].includes(parsed.protocol) && MANAGED_DOMAINS.has(parsed.hostname.toLowerCase())) {
        url = parsed.toString();
        break;
      }
    } catch {
      // Fall back to the known managed domain and path below.
    }
  }
  if (!url && path && domainHost) url = "https://" + domainHost + "/" + encodeURIComponent(path);

  return {
    id: String(link.idString || link.id || ""),
    url,
    path,
    title: link.title || "",
    destination: link.originalURL || "",
    createdAt: link.createdAt || null,
    archived: !!link.archived,
    domain: domainHost,
  };
}

async function getManagedLink(linkId: string, apiKey: string, domains: Array<{ id: number; hostname: string }>) {
  const link = await shortIo("/links/" + encodeURIComponent(linkId), apiKey);
  const domainId = Number(link.DomainId || link.domainId);
  return domains.some((domain) => domain.id === domainId) ? link : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in required." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey) return json({ error: "Account verification is unavailable." }, 503);

  const accessToken = authHeader.slice(7).trim();
  if (!accessToken) return json({ error: "Sign in required." }, 401);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(accessToken);
  if (userError || !userData?.user) {
    console.warn("[shortio-manager] Supabase session verification failed:", userError?.message || "no user returned");
    return json({ error: "Your 360 session could not be verified. Sign in again and retry." }, 401);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("is_admin, banned, account_deleted")
    .eq("id", userData.user.id)
    .maybeSingle();
  if (profileError) return json({ error: "Could not verify account permissions." }, 503);
  if (!profile?.is_admin || profile.banned || profile.account_deleted) {
    return json({ error: "Short-link management is restricted to active 360 administrators." }, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }

  const action = cleanText(body.action, 24);
  const linkId = cleanText(body.linkId, 120);
  const apiKey = Deno.env.get("SHORTIO_API_KEY");
  if (!apiKey) return json({ error: "The short-link service is not configured." }, 503);

  try {
    const domains = await getManagedDomains(apiKey);
    const primaryDomain = domains.find((domain) => domain.hostname === PRIMARY_DOMAIN);
    if (!primaryDomain) {
      return json({ error: "The Short.io domain link.360-search.com was not found in the configured account." }, 404);
    }
    const domainById = new Map(domains.map((domain) => [domain.id, domain.hostname]));

    if (action === "list") {
      const cursor = decodePageState(cleanText(body.pageToken, 2048), domains);
      const pages = await Promise.all(domains.map(async (domain) => {
        const previous = cursor?.[String(domain.id)];
        if (previous && previous.nextPageToken === null) {
          return { domain, result: { links: [], count: previous.count, nextPageToken: null }, totalCount: previous.count };
        }
        const params = new URLSearchParams({
          domain_id: String(domain.id),
          limit: "75",
          dateSortOrder: "desc",
        });
        if (previous?.nextPageToken) params.set("pageToken", previous.nextPageToken);
        const result = await shortIo("/api/links?" + params.toString(), apiKey);
        return {
          domain,
          result,
          totalCount: Math.max(0, Number(result.count) || Number(previous?.count) || 0),
        };
      }));

      const nextState: Record<string, { nextPageToken: string | null; count: number }> = {};
      const links = pages.flatMap((page) => {
        nextState[String(page.domain.id)] = {
          nextPageToken: typeof page.result.nextPageToken === "string" && page.result.nextPageToken
            ? page.result.nextPageToken
            : null,
          count: page.totalCount,
        };
        return (Array.isArray(page.result.links) ? page.result.links : [])
          .map((link: Record<string, any>) => safeLink(link, domainById))
          .filter((link: any) => link.url);
      });

      links.sort((a: any, b: any) => {
        const left = Date.parse(a.createdAt || "") || 0;
        const right = Date.parse(b.createdAt || "") || 0;
        return right - left;
      });

      const hasMore = Object.values(nextState).some((page) => page.nextPageToken !== null);
      return json({
        links,
        count: Object.values(nextState).reduce((total, page) => total + page.count, 0),
        nextPageToken: hasMore ? encodePageState(nextState) : null,
      });
    }

    if (!linkId || !/^(?:lnk_[a-zA-Z0-9_]+|[0-9]+)$/.test(linkId)) {
      return json({ error: "A valid Short.io link ID is required." }, 400);
    }

    if (action === "update") {
      const existing = await getManagedLink(linkId, apiKey, domains);
      if (!existing) return json({ error: "That link is not on a managed 360 short domain." }, 404);
      const update: Record<string, unknown> = {};
      if (typeof body.title === "string") update.title = cleanText(body.title, 100);
      if (typeof body.path === "string") {
        const path = cleanText(body.path, 40);
        if (path && !/^[a-zA-Z0-9_-]{3,40}$/.test(path)) {
          return json({ error: "Slug must be 3–40 letters, numbers, hyphens or underscores." }, 400);
        }
        update.path = path || null;
      }
      if (typeof body.destination === "string") {
        const destination = cleanUrl(body.destination);
        if (!destination) return json({ error: "Destination must be a valid HTTP or HTTPS URL." }, 400);
        update.originalURL = destination;
      }
      if (typeof body.archived === "boolean") update.archived = body.archived;
      if (!Object.keys(update).length) return json({ error: "No supported changes were provided." }, 400);

      const result = await shortIo("/links/" + encodeURIComponent(linkId), apiKey, "POST", update);
      return json({ link: safeLink({ ...existing, ...result }, domainById) });
    }

    return json({ error: "Unknown action." }, 400);
  } catch (error) {
    const providerStatus = Number((error as any)?.status) || 0;
    const providerPath = cleanText((error as any)?.shortIoPath, 180);
    const providerMessage = error instanceof Error ? error.message : "The Short.io request failed.";
    console.error("[shortio-manager] Short.io request failed", {
      action,
      status: providerStatus || 502,
      path: providerPath,
      message: providerMessage.slice(0, 240),
    });
    if (providerStatus === 401) {
      return json({
        error: "Short.io rejected the stored API key for this read operation. Link creation can still work with a key that lacks link-list access.",
        code: "SHORTIO_READ_ACCESS",
        providerStatus,
      }, 502);
    }
    const status = providerStatus || 502;
    return json({
      error: providerMessage,
      code: status === 429 ? "RATE_LIMITED" : "SHORTIO_ERROR",
      providerStatus: providerStatus || null,
    }, status >= 400 && status < 600 ? status : 502);
  }
});

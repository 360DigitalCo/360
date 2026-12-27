import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SERP_API_KEY = Deno.env.get("SERP_API_KEY") || Deno.env.get("SERPAPI_KEY") || "";
const FOURSQUARE_API_KEY = Deno.env.get("FOURSQUARE_API_KEY") || "";
const MAPBOX_API_KEY = Deno.env.get("MAPBOX_API_KEY") || "";
const GEOAPIFY_API_KEY = Deno.env.get("GEOAPIFY_API_KEY") || "";
const rateLimit = new Map<string, { count: number; reset: number }>();
const responseCache = new Map<string, { until: number; value: unknown }>();

function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...CORS, "Content-Type": "application/json" },
    });
}

function clean(value: unknown, max = 300) {
    return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function number(value: unknown) {
    if (value === null || value === undefined || value === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

function rateAllowed(req: Request, action: string) {
    const ip = req.headers.get("cf-connecting-ip")
        || req.headers.get("x-forwarded-for")?.split(",")[0].trim()
        || "unknown";
    const key = ip + ":" + action;
    const now = Date.now();
    const limits: Record<string, number> = {
        places: 40,
        search: 8,
        "yelp-reviews": 20,
        "glassdoor-reviews": 8,
        locate: 8,
    };
    const limit = limits[action] || 20;
    const entry = rateLimit.get(key);
    if (!entry || now > entry.reset) {
        rateLimit.set(key, { count: 1, reset: now + 60_000 });
        return true;
    }
    if (entry.count >= limit) return false;
    entry.count++;
    return true;
}

function cached<T>(key: string): T | null {
    const entry = responseCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.until) {
        responseCache.delete(key);
        return null;
    }
    return entry.value as T;
}

function saveCache(key: string, value: unknown, ttl: number) {
    if (responseCache.size > 250) {
        const now = Date.now();
        for (const [entryKey, entry] of responseCache) {
            if (now > entry.until) responseCache.delete(entryKey);
        }
        if (responseCache.size > 250) responseCache.clear();
    }
    responseCache.set(key, { value, until: Date.now() + ttl });
}

async function serp(engine: string, params: Record<string, string>) {
    if (!SERP_API_KEY) throw new Error("SERP_API_KEY is not configured in Supabase.");
    const url = new URL("https://serpapi.com/search");
    url.searchParams.set("engine", engine);
    url.searchParams.set("api_key", SERP_API_KEY);
    url.searchParams.set("output", "json");
    for (const [key, value] of Object.entries(params)) {
        if (value) url.searchParams.set(key, value);
    }

    const response = await fetch(url, { signal: AbortSignal.timeout(18_000) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.error) {
        throw new Error("SerpApi " + engine + " request failed (" + response.status + ").");
    }
    return data;
}

function coordinate(row: any) {
    const gps = row?.gps_coordinates || row?.coordinates || {};
    const lat = number(gps.latitude ?? row?.latitude ?? row?.lat);
    const lon = number(gps.longitude ?? row?.longitude ?? row?.lon ?? row?.lng);
    if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
    return { lat, lon };
}

function normalizeApple(row: any) {
    const point = coordinate(row);
    if (!point || !clean(row?.title, 180)) return null;

    const attribution = row?.ratings?.attribution || {};
    const vendor = (clean(attribution.vendor_id, 80) + " " + clean(attribution.name, 80)).toLowerCase();
    let yelpPlaceId = vendor.includes("yelp") ? clean(attribution.external_item_id, 100) : "";
    if (!yelpPlaceId && vendor.includes("yelp")) {
        try {
            const reviewLink = clean(attribution.serpapi_yelp_place_link || attribution.serpapi_yelp_reviews_link, 1000);
            yelpPlaceId = clean(new URL(reviewLink).searchParams.get("place_id"), 100);
        } catch {
            yelpPlaceId = "";
        }
    }
    const photos = Array.isArray(row?.photos)
        ? row.photos.map((photo: any) => clean(photo?.link, 1000)).filter(Boolean).slice(0, 5)
        : [];

    const categories = Array.isArray(row?.categories)
        ? row.categories.map((item: any) => clean(item?.name || item, 80)).filter(Boolean)
        : [];

    return {
        name: clean(row.title, 180),
        secondaryName: clean(row.secondary_name, 180),
        lat: point.lat,
        lon: point.lon,
        address: clean(row.address || row.structured_address?.formatted_lines?.join(", "), 400),
        category: categories.join(", ") || clean(row.category || row.primary_category, 120),
        rating: number(row.rating),
        ratingMax: number(row.max_rating) || 5,
        reviewsCount: number(row.reviews),
        phone: clean(row.phone_formatted || row.phone, 80),
        website: clean(row.website, 1000),
        openState: clean(row.open_state, 100),
        photo: photos[0] || "",
        photos,
        applePlaceId: clean(row.place_id, 100),
        yelpPlaceId,
        appleUrl: clean(row.link, 1000),
        yelpUrl: clean(attribution.serpapi_yelp_reviews_link || attribution.link, 1000),
        source: "Apple Maps",
        sources: ["Apple Maps"],
    };
}

function normalizeDuck(row: any) {
    const point = coordinate(row);
    if (!point || !clean(row?.title, 180)) return null;

    const sources = Array.isArray(row?.source)
        ? row.source.map((item: any) => clean(item?.name, 80)).filter(Boolean)
        : [];
    const appleSource = Array.isArray(row?.source)
        ? row.source.find((item: any) => clean(item?.name, 80).toLowerCase() === "apple maps")
        : null;
    const photos = Array.isArray(row?.photos)
        ? row.photos.map((photo: any) => clean(photo?.link || photo, 1000)).filter(Boolean).slice(0, 5)
        : [];

    return {
        name: clean(row.title, 180),
        secondaryName: "",
        lat: point.lat,
        lon: point.lon,
        address: clean(row.address || row.full_address, 400),
        category: clean(row.category, 120),
        rating: number(row.rating),
        ratingMax: 5,
        reviewsCount: number(row.reviews),
        phone: clean(row.phone, 80),
        website: clean(row.website, 1000),
        openState: clean(row.open_state, 100),
        photo: photos[0] || clean(row.thumbnail || row.image, 1000),
        photos,
        applePlaceId: clean(appleSource?.place_id, 100),
        yelpPlaceId: "",
        appleUrl: "",
        yelpUrl: "",
        source: "DuckDuckGo Maps",
        sources: [...new Set(["DuckDuckGo Maps", ...sources])],
        previewReviews: Array.isArray(row.review_details) ? row.review_details.slice(0, 2).map((review: any) => ({
            text: clean(review?.snippet, 700),
            rating: number(review?.rating),
            date: clean(review?.date, 80),
            user: clean(review?.user?.name, 80),
            source: sources[0] || "DuckDuckGo Maps",
        })) : [],
    };
}

function normalizeBing(row: any) {
    const point = coordinate(row);
    if (!point || !clean(row?.title || row?.name, 180)) return null;
    return {
        name: clean(row.title || row.name, 180), secondaryName: "", lat: point.lat, lon: point.lon,
        address: clean(row.address || row.full_address, 400), category: clean(row.type || row.category, 120),
        rating: number(row.rating), ratingMax: 5, reviewsCount: number(row.reviews),
        phone: clean(row.phone, 80), website: clean(row.website, 1000), openState: clean(row.open_state, 100),
        photo: clean(row.thumbnail || row.image, 1000), photos: [], applePlaceId: "", yelpPlaceId: "",
        appleUrl: clean(row.link || row.website, 1000), yelpUrl: "", source: "Bing Maps", sources: ["Bing Maps"],
    };
}

function normalizeFoursquare(row: any) {
    const geo = row?.geocodes?.main || row?.geocodes?.roof || {};
    const point = coordinate({ latitude: geo.latitude ?? row?.latitude, longitude: geo.longitude ?? row?.longitude });
    if (!point || !clean(row?.name, 180)) return null;
    const categories = Array.isArray(row.categories) ? row.categories.map((item: any) => clean(item?.name, 80)).filter(Boolean) : [];
    const photo = Array.isArray(row.photos) && row.photos.length ? clean(row.photos[0]?.prefix, 500) + "300x300" + clean(row.photos[0]?.suffix, 500) : "";
    const location = row.location || {};
    return {
        name: clean(row.name, 180), secondaryName: "", lat: point.lat, lon: point.lon,
        address: clean(location.formatted_address || [location.address, location.locality, location.region, location.postcode, location.country].filter(Boolean).join(", "), 400),
        category: categories.join(", "), rating: number(row.rating), ratingMax: 10,
        reviewsCount: number(row.stats?.total_ratings ?? row.stats?.total_tips),
        phone: clean(row.tel, 80), website: clean(row.website, 1000), openState: clean(row.hours?.display, 100),
        photo, photos: photo ? [photo] : [], applePlaceId: "", yelpPlaceId: "",
        appleUrl: clean(row.link, 1000), yelpUrl: "", fsqPlaceId: clean(row.fsq_place_id, 120),
        source: "Foursquare", sources: ["Foursquare"],
    };
}

function normalizeMapbox(feature: any) {
    const props = feature?.properties || {};
    const point = coordinate(props.coordinates || props) || coordinate({ latitude: feature?.geometry?.coordinates?.[1], longitude: feature?.geometry?.coordinates?.[0] });
    if (!point || !clean(props.name || props.name_preferred || props.full_address, 180)) return null;
    const categories = Array.isArray(props.poi_category) ? props.poi_category : (Array.isArray(props.category) ? props.category : []);
    return {
        name: clean(props.name || props.name_preferred || props.full_address, 180), secondaryName: "", lat: point.lat, lon: point.lon,
        address: clean(props.full_address || props.place_formatted || props.address, 400),
        category: categories.map((item: any) => clean(item, 80)).filter(Boolean).join(", ") || clean(props.feature_type, 100),
        rating: null, ratingMax: 5, reviewsCount: null, phone: clean(props.metadata?.phone || props.phone, 80),
        website: clean(props.metadata?.website || props.website, 1000), openState: "", photo: "", photos: [],
        applePlaceId: "", yelpPlaceId: "", appleUrl: "", yelpUrl: "", mapboxId: clean(props.mapbox_id, 160),
        source: "Mapbox", sources: ["Mapbox"], temporaryData: true,
    };
}

function normalizeGeoapify(feature: any) {
    const props = feature?.properties || {};
    const point = coordinate(props.coordinates || props) || coordinate({ latitude: feature?.geometry?.coordinates?.[1], longitude: feature?.geometry?.coordinates?.[0] });
    if (!point || !clean(props.name || props.address_line1 || props.formatted, 180)) return null;
    const categories = Array.isArray(props.categories) ? props.categories : [];
    const raw = props.datasource?.raw || {};
    return {
        name: clean(props.name || props.address_line1 || props.formatted, 180), secondaryName: "", lat: point.lat, lon: point.lon,
        address: clean(props.formatted || props.address_line2 || props.address_line1, 400),
        category: categories.map((item: any) => clean(item, 80)).filter(Boolean).join(", "),
        rating: null, ratingMax: 5, reviewsCount: null, phone: clean(props.datasource?.raw?.phone || raw["contact:phone"] || raw.phone, 80),
        website: clean(props.datasource?.raw?.website || raw.website, 1000), openState: clean(props.opening_hours, 100),
        photo: "", photos: [], applePlaceId: "", yelpPlaceId: "", appleUrl: "", yelpUrl: "",
        geoapifyPlaceId: clean(props.place_id, 160), source: "Geoapify", sources: ["Geoapify"],
    };
}

function flattenBingResults(data: any) {
    const rows = Array.isArray(data?.local_results) ? data.local_results : [];
    return rows.flatMap((group: any) => Array.isArray(group?.items) ? group.items : [group]);
}

async function foursquarePlaces(query: string, north: number, west: number, south: number, east: number) {
    if (!FOURSQUARE_API_KEY) throw new Error("FOURSQUARE_API_KEY is not configured.");
    const url = new URL("https://places-api.foursquare.com/places/search");
    url.searchParams.set("query", query);
    url.searchParams.set("ne", north + "," + east);
    url.searchParams.set("sw", south + "," + west);
    url.searchParams.set("limit", "20");
    url.searchParams.set("fields", "fsq_place_id,name,geocodes,location,categories,distance,tel,website,link,rating,stats,hours,photos");
    const response = await fetch(url, { headers: { Authorization: "Bearer " + FOURSQUARE_API_KEY, "X-Places-Api-Version": "2025-06-17", Accept: "application/json" }, signal: AbortSignal.timeout(12_000) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.error) throw new Error("Foursquare Places failed (" + response.status + ").");
    return Array.isArray(data?.results) ? data.results : [];
}

async function mapboxPlaces(query: string, center: string, bbox: string) {
    if (!MAPBOX_API_KEY) throw new Error("MAPBOX_API_KEY is not configured.");
    const [lat, lon] = center.split(",").map(Number);
    const [north, west, south, east] = bbox.split(",").map(Number);
    const url = new URL("https://api.mapbox.com/search/searchbox/v1/forward");
    url.searchParams.set("q", query);
    url.searchParams.set("access_token", MAPBOX_API_KEY);
    url.searchParams.set("proximity", lon + "," + lat);
    url.searchParams.set("limit", "10");
    url.searchParams.set("language", "en");
    if ([north, west, south, east].every(Number.isFinite) && west < east && north > south && east - west < 180) {
        url.searchParams.set("bbox", [west, south, east, north].join(","));
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.message) throw new Error("Mapbox Search Box failed (" + response.status + ").");
    return Array.isArray(data?.features) ? data.features : [];
}

const GEOAPIFY_CATEGORIES: Record<string, string> = {
    restaurant: "catering.restaurant", cafe: "catering.cafe", fuel: "service.vehicle.fuel",
    atm: "service.financial.atm", pharmacy: "healthcare.pharmacy", hospital: "healthcare.hospital",
    supermarket: "commercial.supermarket", park: "leisure.park",
};

async function geoapifyPlaces(category: string, center: string, bbox: string) {
    if (!GEOAPIFY_API_KEY) throw new Error("GEOAPIFY_API_KEY is not configured.");
    const categories = GEOAPIFY_CATEGORIES[category];
    if (!categories) return [];
    const [lat, lon] = center.split(",").map(Number);
    const [north, west, south, east] = bbox.split(",").map(Number);
    const url = new URL("https://api.geoapify.com/v2/places");
    url.searchParams.set("apiKey", GEOAPIFY_API_KEY);
    url.searchParams.set("categories", categories);
    url.searchParams.set("bias", "proximity:" + lon + "," + lat);
    url.searchParams.set("limit", "20");
    if ([north, west, south, east].every(Number.isFinite) && west < east && north > south && east - west < 180) {
        url.searchParams.set("filter", "rect:" + [west, south, east, north].join(","));
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.error) throw new Error("Geoapify Places failed (" + response.status + ").");
    return Array.isArray(data?.features) ? data.features : [];
}

function mergeNormalizedPlaces(groups: any[][]) {
    const merged: any[] = [];
    for (const row of groups.flat()) {
        if (!row || !row.name || !Number.isFinite(row.lat) || !Number.isFinite(row.lon)) continue;
        const nameKey = row.name.toLowerCase().replace(/[^a-z0-9]+/g, "");
        const existing = merged.find((place) => {
            const existingKey = place.name.toLowerCase().replace(/[^a-z0-9]+/g, "");
            return nameKey === existingKey && distanceMeters(place, row) < 160;
        });
        if (!existing) { merged.push(row); continue; }
        existing.sources = [...new Set([...(existing.sources || [existing.source]), ...(row.sources || [row.source])])];
        existing.source = existing.sources.filter(Boolean).join(" · ");
        for (const key of ["address", "category", "phone", "website", "openState", "photo", "applePlaceId", "yelpPlaceId", "appleUrl", "yelpUrl", "fsqPlaceId", "mapboxId", "geoapifyPlaceId"]) existing[key] = existing[key] || row[key];
        existing.rating = existing.rating ?? row.rating;
        existing.ratingMax = existing.ratingMax || row.ratingMax;
        existing.reviewsCount = existing.reviewsCount ?? row.reviewsCount;
        existing.photos = [...new Set([...(existing.photos || []), ...(row.photos || [])])].slice(0, 5);
        existing.previewReviews = existing.previewReviews || row.previewReviews;
        existing.temporaryData = !!existing.temporaryData && !!row.temporaryData;
    }
    return merged.slice(0, 40);
}

async function approximateLocation(req: Request) {
    if (!GEOAPIFY_API_KEY) throw new Error("GEOAPIFY_API_KEY is not configured for approximate location.");
    const ip = clean(req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0] || req.headers.get("x-real-ip"), 100);
    if (!ip) throw new Error("The visitor IP address was not available for approximate location.");
    const url = new URL("https://api.geoapify.com/v1/ipinfo");
    url.searchParams.set("ip", ip);
    url.searchParams.set("apiKey", GEOAPIFY_API_KEY);
    url.searchParams.set("lang", "en");
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.error) throw new Error("Could not estimate your location from your network.");
    const lat = number(data?.location?.latitude ?? data?.latitude);
    const lon = number(data?.location?.longitude ?? data?.longitude);
    if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180) throw new Error("Geoapify did not return usable location coordinates.");
    return { lat, lon, city: clean(data?.city?.name, 120), region: clean(data?.state?.name, 120), country: clean(data?.country?.name, 120), approximate: true, source: "IP estimate" };
}
function distanceMeters(a: any, b: any) {
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLon = (b.lon - a.lon) * rad;
    const x = Math.sin(dLat / 2) ** 2
        + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 6_371_000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}


async function searchPlaces(body: Record<string, unknown>) {
    const query = clean(body.query, 160);
    const center = clean(body.center, 80);
    const span = clean(body.span, 80);
    const bbox = clean(body.bbox, 180);
    const category = clean(body.category, 40);
    if (!query || !center || !span || !bbox) throw new Error("A query and map bounds are required for place search.");
    const [lat, lon] = center.split(",").map(Number);
    const [north, west, south, east] = bbox.split(",").map(Number);
    const [spanLat, spanLon] = span.split(",").map(Number);
    if (![lat, lon, north, west, south, east, spanLat, spanLon].every(Number.isFinite) || lat < -90 || lat > 90 || lon < -180 || lon > 180 || north <= south) throw new Error("The map bounds are invalid.");
    const calls: Array<{id: string; run: () => Promise<any[]>}> = [];
    if (SERP_API_KEY) {
        calls.push({ id: "apple_maps", run: async () => { const data = await serp("apple_maps", { query, center, span }); return Array.isArray(data?.local_results) ? data.local_results : []; } });
        calls.push({ id: "duckduckgo_maps", run: async () => { const data = await serp("duckduckgo_maps", { q: query, bbox, strict_bbox: "1" }); return Array.isArray(data?.local_results) ? data.local_results : []; } });
        calls.push({ id: "bing_maps", run: async () => flattenBingResults(await serp("bing_maps", { q: query, cp: lat + "~" + lon, count: "25" })) });
    }
    if (FOURSQUARE_API_KEY) calls.push({ id: "foursquare", run: () => foursquarePlaces(query, north, west, south, east) });
    if (MAPBOX_API_KEY) calls.push({ id: "mapbox", run: () => mapboxPlaces(query, center, bbox) });
    if (GEOAPIFY_API_KEY && GEOAPIFY_CATEGORIES[category]) calls.push({ id: "geoapify", run: () => geoapifyPlaces(category, center, bbox) });
    const settled = await Promise.allSettled(calls.map((call) => call.run()));
    const providers: Record<string, string> = {
        apple_maps: SERP_API_KEY ? "unavailable" : "not_configured",
        duckduckgo_maps: SERP_API_KEY ? "unavailable" : "not_configured",
        bing_maps: SERP_API_KEY ? "unavailable" : "not_configured",
        foursquare: FOURSQUARE_API_KEY ? "unavailable" : "not_configured",
        mapbox: MAPBOX_API_KEY ? "unavailable" : "not_configured",
        geoapify: GEOAPIFY_API_KEY && GEOAPIFY_CATEGORIES[category] ? "unavailable" : "not_applicable",
    };
    const groups: any[][] = [];
    const warnings: string[] = [];
    settled.forEach((result, index) => {
        const id = calls[index].id;
        if (result.status === "rejected") { providers[id] = "unavailable"; warnings.push(id.replace(/_/g, " ") + " could not be reached."); return; }
        providers[id] = "ok";
        if (id === "apple_maps") groups.push(result.value.map(normalizeApple).filter(Boolean));
        else if (id === "duckduckgo_maps") groups.push(result.value.map(normalizeDuck).filter(Boolean));
        else if (id === "bing_maps") groups.push(result.value.map(normalizeBing).filter(Boolean));
        else if (id === "foursquare") groups.push(result.value.map(normalizeFoursquare).filter(Boolean));
        else if (id === "mapbox") groups.push(result.value.map(normalizeMapbox).filter(Boolean));
        else if (id === "geoapify") groups.push(result.value.map(normalizeGeoapify).filter(Boolean));
    });
    if (!calls.length || !settled.some((result) => result.status === "fulfilled")) {
        throw new Error("No map listing providers are configured or available. Check SerpApi, Foursquare, Mapbox and Geoapify keys.");
    }
    const places = mergeNormalizedPlaces(groups);
    return { places, providers, warnings };
}
function normalizeWebResults(data: any, engine: string) {
    const rows = data?.organic_results
        || data?.organic
        || data?.web?.results
        || data?.web_results
        || data?.results
        || [];
    return (Array.isArray(rows) ? rows : []).slice(0, 8).map((row: any) => ({
        title: clean(row?.title || row?.name, 240),
        link: clean(row?.link || row?.url, 1200),
        snippet: clean(row?.snippet || row?.description || row?.content, 700),
        source: clean(row?.source || row?.displayed_link, 160),
        date: clean(row?.date || row?.published, 80),
        favicon: clean(row?.favicon, 1000),
        engine,
    })).filter((row: any) => row.title && /^https?:\/\//i.test(row.link));
}

async function searchWeb(query: string) {
    const cacheKey = "web:" + query.toLowerCase();
    const hit = cached<any>(cacheKey);
    if (hit) return hit;

    const engines = [
        { id: "brave", label: "Brave" },
        { id: "bing", label: "Bing" },
        { id: "google", label: "Google" },
    ];

    const results = await Promise.all(engines.map(async (engine) => {
        try {
            const data = await serp(engine.id, { q: query });
            return { engine: engine.id, label: engine.label, results: normalizeWebResults(data, engine.id), error: "" };
        } catch {
            return { engine: engine.id, label: engine.label, results: [], error: engine.label + " Search is unavailable." };
        }
    }));

    saveCache(cacheKey, results, 60_000);
    return results;
}

async function yelpReviews(placeId: string) {
    if (!/^[a-zA-Z0-9_-]{4,100}$/.test(placeId)) throw new Error("The Yelp place ID is invalid.");
    const cacheKey = "yelp:" + placeId;
    const hit = cached<any>(cacheKey);
    if (hit) return hit;

    const data = await serp("yelp_reviews", { place_id: placeId, num: "10" });
    const reviews = Array.isArray(data?.reviews) ? data.reviews.slice(0, 10).map((row: any) => ({
        user: clean(row?.user?.name, 100),
        userPhoto: clean(row?.user?.thumbnail, 1000),
        rating: number(row?.rating),
        date: clean(row?.date, 100),
        text: clean(row?.comment?.text, 1200),
        link: clean(row?.link, 1200),
    })) : [];
    const value = {
        business: clean(data?.place_info?.name || data?.search_information?.business, 180),
        totalReviews: number(data?.search_information?.total_results),
        reviews,
    };
    saveCache(cacheKey, value, 10 * 60_000);
    return value;
}

function normalizedCompanyName(value: string) {
    return value.toLowerCase()
        .replace(/&/g, " and ")
        .replace(/\b(incorporated|inc|llc|ltd|limited|corporation|corp|company|co)\b/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim()
        .replace(/\s+/g, " ");
}

async function glassdoorReviews(companyName: string) {
    const query = clean(companyName, 140);
    if (!query) throw new Error("A company name is required.");
    const cacheKey = "glassdoor:" + normalizedCompanyName(query);
    const hit = cached<any>(cacheKey);
    if (hit) return hit;

    const companies = await serp("glassdoor_companies", { q: query });
    const matches = Array.isArray(companies?.organic_results) ? companies.organic_results : [];
    const wanted = normalizedCompanyName(query);
    const company = matches.find((row: any) => normalizedCompanyName(clean(row?.name, 180)) === wanted);
    if (!company?.employer_id) {
        const value = { company: null, reviews: [] };
        saveCache(cacheKey, value, 10 * 60_000);
        return value;
    }

    const data = await serp("glassdoor_reviews", { employer_id: String(company.employer_id) });
    const reviews = Array.isArray(data?.reviews) ? data.reviews.slice(0, 10).map((row: any) => ({
        title: clean(row?.summary || row?.review_title, 180),
        rating: number(row?.overall_rating || row?.rating),
        date: clean(row?.review_date || row?.date, 100),
        jobTitle: clean(row?.job_title, 120),
        employmentStatus: clean(row?.employment_status, 80),
        location: clean(row?.location, 120),
        pros: clean(row?.pros, 700),
        cons: clean(row?.cons, 700),
        advice: clean(row?.advice, 500),
    })) : [];

    const value = {
        company: {
            name: clean(company.name, 180),
            rating: number(company.rating),
            totalReviews: number(company.reviews),
            link: clean(company.link, 1200),
        },
        reviews,
    };
    saveCache(cacheKey, value, 10 * 60_000);
    return value;
}

Deno.serve(async (req: Request) => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

    let body: Record<string, unknown>;
    try {
        body = await req.json();
    } catch {
        return json({ error: "Request body must be valid JSON." }, 400);
    }

    const action = clean(body.action, 40);
    if (!["places", "search", "yelp-reviews", "glassdoor-reviews", "locate"].includes(action)) {
        return json({ error: "Unsupported maps search action." }, 400);
    }
    if (!rateAllowed(req, action)) return json({ error: "Too many searches. Please try again shortly." }, 429);

    try {
        if (action === "locate") return json(await approximateLocation(req));
        if (action === "places") return json(await searchPlaces(body));

        if (action === "search") {
            const query = clean(body.query, 160);
            if (!query) return json({ error: "A search query is required." }, 400);
            const [placesResult, webResult] = await Promise.allSettled([
                searchPlaces(body),
                searchWeb(query),
            ]);
            const places = placesResult.status === "fulfilled" ? placesResult.value : null;
            const webResults = webResult.status === "fulfilled" ? webResult.value : [];
            if (!places && !webResults.length) throw new Error("Maps and web search providers are unavailable.");
            return json({
                places: places?.places || [],
                placeProviders: places?.providers || {},
                placeWarnings: [
                    ...(places?.warnings || []),
                    ...(placesResult.status === "rejected" ? ["Place listings could not be loaded."] : []),
                    ...(webResult.status === "rejected" ? ["Web search could not be loaded."] : []),
                ],
                webResults,
            });
        }

        if (action === "yelp-reviews") {
            return json(await yelpReviews(clean(body.placeId, 100)));
        }

        return json(await glassdoorReviews(clean(body.companyName || body.query, 140)));
    } catch (error) {
        const message = error instanceof Error ? error.message : "Search failed.";
        return json({ error: message }, 502);
    }
});

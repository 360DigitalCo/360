const ICONS = {
    sun: "M12 3v2m0 14v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M3 12h2m14 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
    weather: "M20 16a5 5 0 0 0-4-8.8A6 6 0 1 0 6 17h12"
};

export function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
}

export function button(label, className) {
    const node = element("button", className || "", label);
    node.type = "button";
    return node;
}

export function icon(name) {
    const path = ICONS[name] || ICONS.weather;
    return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + path + '"></path></svg>';
}

export function openLink(path, label) {
    const link = element("a", "wg-inline-link", label);
    link.href = path;
    return link;
}

export function message(container, text) {
    container.replaceChildren(element("div", "wg-widget-message", text));
}

export function safeRead(key, fallback) {
    try {
        const value = localStorage.getItem(key);
        return value === null ? fallback : value;
    } catch (error) {
        return fallback;
    }
}

export function safeWrite(key, value) {
    try {
        localStorage.setItem(key, value);
        return true;
    } catch (error) {
        return false;
    }
}

export function safeJson(key, fallback) {
    try {
        const value = JSON.parse(localStorage.getItem(key) || "null");
        return value === null ? fallback : value;
    } catch (error) {
        return fallback;
    }
}

export async function fetchJson(url, options) {
    const settings = options || {};
    const controller = new AbortController();
    const sourceSignal = settings.signal;
    const timeout = Number(settings.timeout) || 12000;
    const abortFromSource = () => controller.abort();

    if (sourceSignal) {
        if (sourceSignal.aborted) controller.abort();
        else sourceSignal.addEventListener("abort", abortFromSource, { once: true });
    }

    const timer = window.setTimeout(() => controller.abort(), timeout);
    try {
        const response = await fetch(url, {
            cache: settings.cache || "no-store",
            headers: settings.headers,
            signal: controller.signal
        });
        let data;
        try {
            data = await response.json();
        } catch (error) {
            throw new Error("The service returned an unreadable response.");
        }
        if (!response.ok) {
            throw new Error(data && data.error ? data.error : "The service returned " + response.status + ".");
        }
        return data;
    } finally {
        window.clearTimeout(timer);
        if (sourceSignal) sourceSignal.removeEventListener("abort", abortFromSource);
    }
}

export function isWebUrl(value) {
    try {
        const url = new URL(value);
        return url.protocol === "https:" || url.protocol === "http:";
    } catch (error) {
        return false;
    }
}

const feedCache = new Map();
const feedRequests = new Map();

export function waitForSignal(promise, signal) {
    if (!signal) return promise;
    if (signal.aborted) throw new DOMException("The request was cancelled.", "AbortError");

    return new Promise((resolve, reject) => {
        const abort = () => reject(new DOMException("The request was cancelled.", "AbortError"));
        signal.addEventListener("abort", abort, { once: true });
        promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
    });
}

export async function fetchFeed(feedUrl, signal, forceRefresh) {
    if (forceRefresh) feedCache.delete(feedUrl);
    const cached = feedCache.get(feedUrl);
    if (cached && Date.now() - cached.time < 300000) return cached.items;

    let request = feedRequests.get(feedUrl);
    if (!request) {
        const endpoint = "https://api.rss2json.com/v1/api.json?count=8&rss_url=" + encodeURIComponent(feedUrl);
        request = fetchJson(endpoint, { timeout: 15000 }).then(data => {
            if (data.status && data.status !== "ok") {
                throw new Error(data.message || "The feed service could not read this feed.");
            }
            if (!Array.isArray(data.items)) throw new Error("The feed did not contain any readable items.");
            feedCache.set(feedUrl, { time: Date.now(), items: data.items });
            return data.items;
        }).finally(() => {
            if (feedRequests.get(feedUrl) === request) feedRequests.delete(feedUrl);
        });
        feedRequests.set(feedUrl, request);
    }

    return waitForSignal(request, signal);
}

export function renderFeedItems(container, items, emptyMessage) {
    container.replaceChildren();
    if (!Array.isArray(items) || !items.length) {
        container.appendChild(element("div", "wg-widget-message", emptyMessage));
        return;
    }

    items.slice(0, 8).forEach(item => {
        let href = "";
        try {
            const parsed = new URL(item.link || "");
            if (parsed.protocol === "https:" || parsed.protocol === "http:") href = parsed.href;
        } catch (error) {}

        const row = element(href ? "a" : "div", "wg-news-item");
        if (href) {
            row.href = href;
            row.target = "_blank";
            row.rel = "noopener noreferrer";
        }

        const title = element("strong", "wg-news-headline", item.title || "Untitled story");
        const published = item.pubDate ? new Date(item.pubDate) : null;
        const dateText = published && !Number.isNaN(published.getTime())
            ? published.toLocaleDateString()
            : "";
        row.append(title, element("small", "wg-news-meta", dateText));
        container.appendChild(row);
    });
}

export function localDateTimeValue(date) {
    const value = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(value.getTime())) return "";
    const pad = number => String(number).padStart(2, "0");
    return value.getFullYear() + "-" + pad(value.getMonth() + 1) + "-" + pad(value.getDate()) +
        "T" + pad(value.getHours()) + ":" + pad(value.getMinutes());
}

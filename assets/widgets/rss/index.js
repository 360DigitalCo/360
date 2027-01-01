import { element, button, fetchFeed, renderFeedItems, isWebUrl } from "../shared.js";

const DEFAULT_FEED = "https://feeds.bbci.co.uk/news/rss.xml";

export function mount({ root, widget, persist }) {
    const form = element("form", "wg-rss-form");
    const input = element("input", "wg-rss-url");
    input.type = "url";
    input.placeholder = "https://example.com/feed.xml";
    input.setAttribute("aria-label", "RSS or Atom feed URL");
    input.value = widget.feedUrl || DEFAULT_FEED;
    const submit = element("button", "", "Load feed");
    submit.type = "submit";
    form.append(input, submit);

    const toolbar = element("div", "wg-rss-toolbar");
    const status = element("span", "wg-rss-status");
    const refresh = button("Refresh", "wg-rss-refresh");
    toolbar.append(status, refresh);
    const list = element("div", "wg-rss-list");
    root.append(form, toolbar, list);

    let request = null;
    let sequence = 0;
    let loadedUrl = "";

    async function load(urlValue, forceRefresh) {
        const url = String(urlValue || "").trim();
        if (!isWebUrl(url)) {
            input.setCustomValidity("Enter a valid HTTP or HTTPS feed URL.");
            input.reportValidity();
            status.textContent = "Invalid feed URL";
            return;
        }
        input.setCustomValidity("");
        widget.feedUrl = url;
        persist();
        const current = ++sequence;
        if (request) request.abort();
        request = new AbortController();
        submit.disabled = true;
        refresh.disabled = true;
        status.textContent = "Loading feed…";
        list.replaceChildren(element("div", "wg-widget-message", "Loading posts…"));

        try {
            const items = await fetchFeed(url, request.signal, forceRefresh === true);
            if (!root.isConnected || current !== sequence) return;
            loadedUrl = url;
            status.textContent = items.length + " posts";
            renderFeedItems(list, items, "No posts were found in this feed.");
        } catch (error) {
            if (!root.isConnected || current !== sequence || error.name === "AbortError") return;
            status.textContent = "Feed unavailable";
            list.replaceChildren(element("div", "wg-widget-message", error.message || "This feed could not be loaded."));
            const retry = button("Try again", "wg-widget-retry");
            retry.addEventListener("click", () => load(url, true));
            list.appendChild(retry);
        } finally {
            if (current === sequence) {
                submit.disabled = false;
                refresh.disabled = false;
            }
        }
    }

    form.addEventListener("submit", event => {
        event.preventDefault();
        load(input.value);
    });
    input.addEventListener("input", () => input.setCustomValidity(""));
    refresh.addEventListener("click", () => load(loadedUrl || input.value, true));
    load(input.value);

    return () => {
        sequence++;
        if (request) request.abort();
    };
}

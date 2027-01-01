import { element, button, fetchFeed, renderFeedItems, message } from "../shared.js";

const DEFAULT_FEED = "https://feeds.bbci.co.uk/news/rss.xml";

export function mount({ root, widget }) {
    const feedUrl = widget.feedUrl || DEFAULT_FEED;
    const toolbar = element("div", "wg-feed-toolbar");
    const label = element("span", "wg-feed-label", "BBC News");
    const refresh = button("Refresh", "wg-feed-refresh");
    toolbar.append(label, refresh);
    const list = element("div", "wg-feed-list");
    root.append(toolbar, list);

    let request = null;
    let sequence = 0;
    const timer = window.setInterval(() => load(false), 900000);

    async function load(forceRefresh) {
        const current = ++sequence;
        if (request) request.abort();
        request = new AbortController();
        refresh.disabled = true;
        message(list, "Loading headlines…");
        try {
            const items = await fetchFeed(feedUrl, request.signal, forceRefresh === true);
            if (!list.isConnected || current !== sequence) return;
            renderFeedItems(list, items, "No headlines were found in this feed.");
        } catch (error) {
            if (!list.isConnected || current !== sequence || error.name === "AbortError") return;
            list.replaceChildren(element("div", "wg-widget-message", "News is unavailable right now."));
            const retry = button("Try again", "wg-widget-retry");
            retry.addEventListener("click", () => load(true));
            list.appendChild(retry);
        } finally {
            if (current === sequence) refresh.disabled = false;
        }
    }

    refresh.addEventListener("click", () => load(true));
    load(false);
    return () => {
        sequence++;
        window.clearInterval(timer);
        if (request) request.abort();
    };
}

import { element, button, openLink, message, fetchJson } from "../shared.js";

const ENDPOINT = "https://wiswfpfsjiowtrdyqpxy.supabase.co/functions/v1/stock-data";
const quoteCache = new Map();
const quoteRequests = new Map();
const DEFAULT_TICKERS = ["AAPL", "GOOGL", "MSFT"];

async function fetchStock(symbol, signal, forceRefresh) {
    if (forceRefresh) quoteCache.delete(symbol);
    const cached = quoteCache.get(symbol);
    if (cached && Date.now() - cached.time < 30000) return cached.data;

    let request = quoteRequests.get(symbol);
    if (!request) {
        const url = ENDPOINT + "?symbol=" + encodeURIComponent(symbol) + "&range=1d";
        request = fetchJson(url, { timeout: 12000 }).then(data => {
            if (data.error || !Number.isFinite(Number(data.lastClose))) {
                throw new Error(data.error || "Quote unavailable.");
            }
            if (quoteRequests.get(symbol) === request) {
                quoteCache.set(symbol, { time: Date.now(), data });
            }
            return data;
        }).finally(() => {
            if (quoteRequests.get(symbol) === request) quoteRequests.delete(symbol);
        });
        quoteRequests.set(symbol, request);
    }

    if (!signal) return request;
    if (signal.aborted) throw new DOMException("The request was cancelled.", "AbortError");
    return new Promise((resolve, reject) => {
        const abort = () => reject(new DOMException("The request was cancelled.", "AbortError"));
        signal.addEventListener("abort", abort, { once: true });
        request.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
    });
}

function price(value, currency) {
    try {
        return new Intl.NumberFormat(undefined, {
            style: "currency",
            currency: currency || "USD",
            maximumFractionDigits: 2
        }).format(Number(value));
    } catch (error) {
        return Number(value).toFixed(2);
    }
}

export function mount({ root, widget, persist }) {
    let tickers = Array.isArray(widget.tickers)
        ? widget.tickers.slice(0, 4)
        : DEFAULT_TICKERS.slice();
    tickers = Array.from(new Set(
        tickers.map(value => String(value).toUpperCase()).filter(value => /^[A-Z0-9.^=-]{1,12}$/.test(value))
    ));
    widget.tickers = tickers;

    const controls = element("div", "wg-stocks-tools");
    const form = element("form", "wg-stocks-add");
    const input = element("input", "wg-stocks-symbol");
    input.placeholder = "Add ticker";
    input.maxLength = 12;
    input.autocomplete = "off";
    input.setAttribute("aria-label", "Stock symbol");
    const add = button("Add", "wg-stocks-add-button");
    add.type = "submit";
    form.append(input, add);
    const refresh = button("Refresh", "wg-stocks-refresh");
    controls.append(form, refresh);

    const status = element("div", "wg-stocks-status", "Loading quotes…");
    status.setAttribute("role", "status");
    const list = element("div", "wg-stocks-list");
    root.append(controls, status, list, openLink("/stocks", "Open 360 Stocks"));

    let request = null;
    let sequence = 0;
    let interval = null;

    function renderResults(results) {
        list.replaceChildren();
        results.forEach(result => {
            const row = element("div", "wg-stock-row");
            if (result.error) {
                const identity = element("div", "wg-stock-identity");
                identity.append(element("strong", "", result.symbol));
                const quote = element("div", "wg-stock-quote");
                quote.append(element("span", "wg-stock-error", "Unavailable"));
                row.append(identity, quote);
            } else {
                const data = result.data;
                const identity = element("div", "wg-stock-identity");
                identity.append(
                    element("strong", "", data.symbol || result.symbol),
                    element("small", "", data.companyName || data.exchangeName || "")
                );
                const changeValue = Number(data.changePct);
                const hasChange = data.changePct !== null && data.changePct !== undefined && Number.isFinite(changeValue);
                const change = element("span", "wg-stock-change " + (hasChange ? (changeValue >= 0 ? "up" : "down") : ""),
                    hasChange ? (changeValue >= 0 ? "+" : "") + changeValue.toFixed(2) + "%" : "—");
                const quote = element("div", "wg-stock-quote");
                quote.append(
                    element("strong", "wg-stock-price", price(data.lastClose, data.currency)),
                    change
                );
                row.append(identity, quote);
            }

            const remove = button("×", "wg-stock-remove");
            remove.setAttribute("aria-label", "Remove " + result.symbol);
            remove.title = "Remove " + result.symbol;
            remove.addEventListener("click", () => {
                tickers = tickers.filter(value => value !== result.symbol);
                widget.tickers = tickers;
                persist();
                load();
            });
            row.appendChild(remove);
            list.appendChild(row);
        });
    }

    async function load(forceRefresh) {
        const current = ++sequence;
        if (request) request.abort();
        request = new AbortController();
        refresh.disabled = true;
        add.disabled = tickers.length >= 4;
        status.textContent = "Updating market data…";
        const snapshot = tickers.slice();
        if (!snapshot.length) {
            list.replaceChildren(element("div", "wg-widget-message", "Add a ticker to start tracking stocks."));
            status.textContent = "No tickers selected";
            refresh.disabled = true;
            add.disabled = false;
            return;
        }

        const results = await Promise.all(snapshot.map(async symbol => {
            try {
                return { symbol, data: await fetchStock(symbol, request.signal, forceRefresh === true) };
            } catch (error) {
                return { symbol, error };
            }
        }));

        if (!root.isConnected || current !== sequence) return;
        renderResults(results);
        const available = results.filter(result => !result.error).length;
        status.textContent = available
            ? "Updated " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
            : "Market data is unavailable. Try again.";
        refresh.disabled = false;
        add.disabled = tickers.length >= 4;
    }

    form.addEventListener("submit", event => {
        event.preventDefault();
        const symbol = input.value.trim().toUpperCase();
        if (!/^[A-Z0-9.^=-]{1,12}$/.test(symbol)) {
            input.setCustomValidity("Enter a valid ticker symbol.");
            input.reportValidity();
            return;
        }
        input.setCustomValidity("");
        if (tickers.includes(symbol)) {
            status.textContent = symbol + " is already on this list.";
            return;
        }
        if (tickers.length >= 4) {
            status.textContent = "Remove a ticker before adding another.";
            return;
        }
        tickers.push(symbol);
        widget.tickers = tickers;
        input.value = "";
        persist();
        load();
    });
    input.addEventListener("input", () => input.setCustomValidity(""));
    refresh.addEventListener("click", () => load(true));

    load(false);
    interval = window.setInterval(load, 300000);
    return () => {
        sequence++;
        if (request) request.abort();
        window.clearInterval(interval);
    };
}

import { element, button, message, fetchJson, safeJson, waitForSignal } from "../shared.js";

const ENDPOINT = "https://open.er-api.com/v6/latest/";
const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "CAD", "AUD", "CHF", "CNY", "INR", "BRL", "MXN", "KRW"];
const TARGETS = ["USD", "EUR", "GBP", "JPY", "CAD", "AUD", "CHF", "CNY", "INR"];
const cache = new Map();
const rateRequests = new Map();

async function loadRates(base, signal, forceRefresh) {
    if (forceRefresh) cache.delete(base);
    const cached = cache.get(base);
    if (cached && Date.now() - cached.time < 3600000) return cached.rates;

    const stored = safeJson("360_currency_cache_v2", {});
    const persisted = stored[base];
    if (!forceRefresh && persisted && persisted.rates && Date.now() - persisted.time < 3600000) {
        cache.set(base, persisted);
        return persisted.rates;
    }

    let request = rateRequests.get(base);
    if (!request) {
        request = fetchJson(ENDPOINT + encodeURIComponent(base), { timeout: 12000 }).then(data => {
            if (!data.rates || typeof data.rates !== "object") {
                throw new Error("Exchange rates were not included in the response.");
            }
            const entry = { time: Date.now(), rates: data.rates };
            if (rateRequests.get(base) === request) cache.set(base, entry);
            try {
                const saved = safeJson("360_currency_cache_v2", {});
                saved[base] = entry;
                localStorage.setItem("360_currency_cache_v2", JSON.stringify(saved));
            } catch (error) {}
            return data.rates;
        }).finally(() => {
            if (rateRequests.get(base) === request) rateRequests.delete(base);
        });
        rateRequests.set(base, request);
    }
    return waitForSignal(request, signal);
}

export function mount({ root, widget, persist }) {
    let baseValue = CURRENCIES.includes(widget.baseCurrency) ? widget.baseCurrency : "USD";
    const row = element("div", "wg-cur-row");
    const base = element("select", "wg-cur-base");
    base.setAttribute("aria-label", "Base currency");
    CURRENCIES.forEach(code => {
        const option = element("option", "", code);
        option.value = code;
        option.selected = code === baseValue;
        base.appendChild(option);
    });

    const amount = element("input", "wg-cur-amount");
    amount.type = "number";
    amount.min = "0";
    amount.step = "any";
    amount.inputMode = "decimal";
    amount.required = true;
    amount.value = widget.amount == null ? "1" : String(widget.amount);
    amount.setAttribute("aria-label", "Amount to convert");
    row.append(base, amount);

    const toolbar = element("div", "wg-cur-toolbar");
    const refresh = button("Refresh rates", "wg-cur-refresh");
    const updated = element("span", "wg-cur-updated");
    toolbar.append(refresh, updated);
    const results = element("div", "wg-cur-results");
    root.append(row, toolbar, results);

    let request = null;
    let sequence = 0;
    let rates = null;
    let debounce = null;

    function renderResults() {
        const value = Number(amount.value);
        if (amount.value.trim() === "" || !Number.isFinite(value) || value < 0) {
            message(results, "Enter an amount of 0 or more.");
            return;
        }
        if (!rates) {
            message(results, "Loading exchange rates…");
            return;
        }

        results.replaceChildren();
        const codes = TARGETS.filter(code => code !== base.value).slice(0, 5);
        codes.forEach(code => {
            const rate = Number(rates[code]);
            if (!Number.isFinite(rate)) return;
            const output = element("div", "wg-cur-pair");
            output.append(
                element("span", "wg-cur-code", code),
                element("strong", "wg-cur-val", (rate * value).toLocaleString(undefined, { maximumFractionDigits: 4 }))
            );
            results.appendChild(output);
        });
        if (!results.children.length) message(results, "No rates are available for this currency.");
    }

    async function load(forceRefresh) {
        const current = ++sequence;
        if (request) request.abort();
        request = new AbortController();
        refresh.disabled = true;
        updated.textContent = "Updating…";
        rates = null;
        message(results, "Loading exchange rates…");
        try {
            const data = await loadRates(base.value, request.signal, forceRefresh === true);
            if (!root.isConnected || current !== sequence) return;
            rates = data;
            widget.baseCurrency = base.value;
            persist();
            updated.textContent = "Rates ready";
            renderResults();
        } catch (error) {
            if (!root.isConnected || current !== sequence || error.name === "AbortError") return;
            updated.textContent = "Unavailable";
            message(results, "Exchange rates could not be loaded.");
        } finally {
            if (current === sequence) refresh.disabled = false;
        }
    }

    base.addEventListener("change", () => {
        widget.baseCurrency = base.value;
        persist();
        load();
    });
    amount.addEventListener("input", () => {
        widget.amount = amount.value;
        renderResults();
        window.clearTimeout(debounce);
        debounce = window.setTimeout(persist, 250);
    });
    refresh.addEventListener("click", () => {
        try {
            const stored = JSON.parse(localStorage.getItem("360_currency_cache_v2") || "{}");
            if (stored && typeof stored === "object") {
                delete stored[base.value];
                localStorage.setItem("360_currency_cache_v2", JSON.stringify(stored));
            }
        } catch (error) {}
        load(true);
    });

    load();
    return () => {
        sequence++;
        if (request) request.abort();
        window.clearTimeout(debounce);
        widget.amount = amount.value;
        widget.baseCurrency = base.value;
        persist();
    };
}

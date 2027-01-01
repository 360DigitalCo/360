(() => {
    "use strict";

    const panel = document.getElementById("instant-answer-preview");
    if (!panel) return;

    const STOCK_DATA_URL = "https://wiswfpfsjiowtrdyqpxy.supabase.co/functions/v1/stock-data";
    const TRANSLATOR_URL = "https://wiswfpfsjiowtrdyqpxy.supabase.co/functions/v1/dynamic-endpoint";
    const WEATHER_GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";
    const WEATHER_URL = "https://api.open-meteo.com/v1/forecast";

    const state = {
        requestId: 0,
        controller: null,
        translationController: null,
        clockTimer: null,
        headers: {},
        activeType: ""
    };

    const languages = [
        "English", "Spanish", "French", "German", "Mandarin Chinese",
        "Japanese", "Korean", "Arabic", "Hindi", "Urdu", "Persian", "Portuguese",
        "Italian", "Dutch", "Turkish", "Russian", "Bengali", "Punjabi", "Filipino",
        "Indonesian", "Vietnamese", "Thai", "Greek", "Polish"
    ];

    const languageAliases = {
        chinese: "Mandarin Chinese",
        mandarin: "Mandarin Chinese",
        farsi: "Persian",
        persian: "Persian",
        tagalog: "Filipino"
    };

    const languageLocales = {
        English: "en-US",
        Spanish: "es-ES",
        French: "fr-FR",
        German: "de-DE",
        "Mandarin Chinese": "zh-CN",
        Japanese: "ja-JP",
        Korean: "ko-KR",
        Arabic: "ar",
        Hindi: "hi-IN",
        Urdu: "ur-PK",
        Persian: "fa-IR",
        Portuguese: "pt-PT",
        Italian: "it-IT",
        Dutch: "nl-NL",
        Turkish: "tr-TR",
        Russian: "ru-RU",
        Bengali: "bn-BD",
        Punjabi: "pa-IN",
        Filipino: "fil-PH",
        Indonesian: "id-ID",
        Vietnamese: "vi-VN",
        Thai: "th-TH",
        Greek: "el-GR",
        Polish: "pl-PL"
    };

    const knownTickers = new Set((
        "AAPL MSFT NVDA GOOGL GOOG AMZN TSLA META AMD NFLX INTC ORCL CRM AVGO PLTR SPY QQQ JPM DIS WMT COST COIN IBM BA KO PEP NKE UBER RBLX F T V MA GS BAC C XOM CVX LLY NVO PFE ABBV TSM ASML ARM SHOP SQ PYPL SOFI RIVN LCID BRK-B"
    ).split(/\s+/));

    const tickerAliases = [
        ["AAPL", /\bapple\b/i],
        ["MSFT", /\bmicrosoft\b/i],
        ["NVDA", /\bnvidia\b/i],
        ["GOOGL", /\b(?:google|alphabet)\b/i],
        ["AMZN", /\bamazon\b/i],
        ["TSLA", /\btesla\b/i],
        ["META", /\bmeta platforms?\b/i],
        ["AMD", /\badvanced micro devices\b/i],
        ["NFLX", /\bnetflix\b/i],
        ["INTC", /\bintel\b/i],
        ["ORCL", /\boracle\b/i],
        ["PLTR", /\bpalantir\b/i],
        ["SPY", /\b(?:s\s*&\s*p\s*500|s&p500|sp500)\b/i],
        ["QQQ", /\bnasdaq\s*100\b/i],
        ["JPM", /\bjpmorgan\b/i],
        ["DIS", /\bdisney\b/i],
        ["WMT", /\bwalmart\b/i],
        ["COST", /\bcostco\b/i],
        ["COIN", /\bcoinbase\b/i],
        ["TSM", /\btsmc\b/i],
        ["UBER", /\buber\b/i],
        ["SHOP", /\bshopify\b/i],
        ["PYPL", /\bpaypal\b/i],
        ["SOFI", /\bsofi\b/i],
        ["RIVN", /\brivian\b/i],
        ["XOM", /\bexxon(?: mobil)?\b/i],
        ["LLY", /\beli lilly\b/i],
        ["NVO", /\bnovo nordisk\b/i],
        ["ARM", /\barm holdings\b/i]
    ];

    const timeZoneAliases = {
        "new york": "America/New_York",
        "new york city": "America/New_York",
        "nyc": "America/New_York",
        "ny": "America/New_York",
        "miami": "America/New_York",
        "boston": "America/New_York",
        "washington dc": "America/New_York",
        "los angeles": "America/Los_Angeles",
        "san francisco": "America/Los_Angeles",
        "seattle": "America/Los_Angeles",
        "chicago": "America/Chicago",
        "denver": "America/Denver",
        "phoenix": "America/Phoenix",
        "toronto": "America/Toronto",
        "vancouver": "America/Vancouver",
        "london": "Europe/London",
        "paris": "Europe/Paris",
        "berlin": "Europe/Berlin",
        "rome": "Europe/Rome",
        "madrid": "Europe/Madrid",
        "istanbul": "Europe/Istanbul",
        "moscow": "Europe/Moscow",
        "dubai": "Asia/Dubai",
        "karachi": "Asia/Karachi",
        "lahore": "Asia/Karachi",
        "mumbai": "Asia/Kolkata",
        "delhi": "Asia/Kolkata",
        "dhaka": "Asia/Dhaka",
        "bangkok": "Asia/Bangkok",
        "singapore": "Asia/Singapore",
        "hong kong": "Asia/Hong_Kong",
        "tokyo": "Asia/Tokyo",
        "seoul": "Asia/Seoul",
        "beijing": "Asia/Shanghai",
        "shanghai": "Asia/Shanghai",
        "sydney": "Australia/Sydney",
        "melbourne": "Australia/Melbourne",
        "auckland": "Pacific/Auckland",
        "honolulu": "Pacific/Honolulu"
    };

    function escapeHtml(value) {
        return String(value == null ? "" : value).replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[char]);
    }

    function clearPanel() {
        state.requestId += 1;
        if (state.controller) state.controller.abort();
        if (state.translationController) state.translationController.abort();
        if (state.clockTimer) clearInterval(state.clockTimer);
        state.controller = null;
        state.translationController = null;
        state.clockTimer = null;
        state.activeType = "";
        panel.replaceChildren();
        panel.classList.remove("visible");
        panel.setAttribute("aria-hidden", "true");
    }

    function createController() {
        if (state.controller) state.controller.abort();
        state.controller = new AbortController();
        return state.controller;
    }

    function setPanel(html, type) {
        panel.innerHTML = html;
        panel.classList.add("visible");
        panel.setAttribute("aria-hidden", "false");
        state.activeType = type;
    }

    function cardShell(label, title, content, note) {
        return '<article class="ia-card">' +
            '<header class="ia-card-head">' +
                '<div>' +
                    '<div class="ia-card-label">' + escapeHtml(label) + '</div>' +
                    (title ? '<h2 class="ia-card-title">' + escapeHtml(title) + '</h2>' : '') +
                '</div>' +
                (note ? '<div class="ia-card-note">' + escapeHtml(note) + '</div>' : '') +
            '</header>' +
            content +
        '</article>';
    }

    function showLoading(label, title, message, requestId) {
        if (requestId !== state.requestId) return;
        setPanel(cardShell(label, title, '<div class="ia-loading" role="status">' + escapeHtml(message || "Loading preview…") + '</div>'), "loading");
    }

    function formatNumber(value, digits) {
        const number = Number(value);
        if (value === null || value === undefined || value === "" || !Number.isFinite(number)) return "Not available";
        return number.toLocaleString(undefined, {
            minimumFractionDigits: digits == null ? 0 : digits,
            maximumFractionDigits: digits == null ? 2 : digits
        });
    }

    function formatCurrency(value, currency) {
        const number = Number(value);
        if (value === null || value === undefined || value === "" || !Number.isFinite(number)) return "Not available";
        try {
            return new Intl.NumberFormat(undefined, {
                style: "currency",
                currency: currency || "USD",
                maximumFractionDigits: 2
            }).format(number);
        } catch (_) {
            return (currency || "USD") + " " + formatNumber(number, 2);
        }
    }

    function classifyQuery(query) {
        const q = query.trim();
        const timeMatch = /^(?:what(?:'s| is)\s+)?(?:the\s+)?time\s+in\s+(.+?)\s*\??$/i.exec(q) ||
            /^what time is it in\s+(.+?)\s*\??$/i.exec(q) ||
            /^current time in\s+(.+?)\s*\??$/i.exec(q);
        if (timeMatch) return { type: "time", place: timeMatch[1].trim() };

        const todayMatch = /^(?:(?:what(?:'s| is)\s+)?(?:the\s+)?date(?:\s+today)?|today(?:'s)?\s+date)\??$/i.test(q);
        if (todayMatch) return { type: "date" };

        const daysMatch = /^(?:how many days until|days until|countdown to)\s+(.+?)\s*\??$/i.exec(q);
        const weekdayMatch = /^(?:what day is|what day was)\s+(.+?)\s*\??$/i.exec(q);
        if (daysMatch) return { type: "date-target", dateText: daysMatch[1].trim(), countdown: true };
        if (weekdayMatch) return { type: "date-target", dateText: weekdayMatch[1].trim(), countdown: false };

        const weatherMatch = /^(?:weather|forecast|temperature|rain|snow)\s*(?:(?:in|for|at|near)\s+(.+))?$/i.exec(q) ||
            /^(?:will it rain|is it raining|weather forecast)\s+(?:in|at|for)\s+(.+?)\s*\??$/i.exec(q) ||
            /^(.+?)\s+(?:weather|forecast)\s*\??$/i.exec(q);
        if (weatherMatch) {
            let place = (weatherMatch[1] || "").trim().replace(/\s+(?:today|tomorrow|right now|now)$/i, "").trim();
            if (/^(?:me|here|my location|near me|around me)$/i.test(place)) place = "";
            return { type: "weather", place };
        }

        const translateMatch = /^(?:translate|translation)\s+(.+?)\s+(?:to|into)\s+([a-z][a-z -]*)\s*[.!?]*$/i.exec(q) ||
            /^how do you say\s+(.+?)\s+in\s+([a-z][a-z -]*)\s*\??$/i.exec(q) ||
            /^what is\s+(.+?)\s+in\s+([a-z][a-z -]*)\s*\??$/i.exec(q);
        if (translateMatch) {
            return {
                type: "translate",
                text: translateMatch[1].trim(),
                target: resolveLanguage(translateMatch[2])
            };
        }
        if (/^(?:translate|translator|translation)(?:\s|$)/i.test(q)) {
            const explicitTarget = /\bto\s+([a-z][a-z -]*)$/i.exec(q);
            return {
                type: "translate",
                text: "",
                target: explicitTarget ? resolveLanguage(explicitTarget[1]) : "Spanish"
            };
        }

        const stockIntent = /\b(?:stock|stocks|share price|shares|ticker|quote|market cap|stock price|share price|market data)\b/i.test(q);
        const tickerMatch = /\$([A-Z]{1,5}(?:[-.][A-Z]{1,2})?)\b/i.exec(q) ||
            /^(?:([A-Z]{1,5}(?:[-.][A-Z]{1,2})?))$/i.exec(q);
        if (tickerMatch || stockIntent) {
            let symbol = tickerMatch ? String(tickerMatch[1] || tickerMatch[0]).toUpperCase() : "";
            if (!knownTickers.has(symbol)) symbol = "";
            if (!symbol) {
                for (const [ticker, pattern] of tickerAliases) {
                    if (pattern.test(q)) {
                        symbol = ticker;
                        break;
                    }
                }
            }
            if (symbol || stockIntent) return { type: "stock", symbol, query: q };
        }

        return null;
    }

    function resolveLanguage(value) {
        const normalized = String(value || "").trim().toLowerCase();
        if (languageAliases[normalized]) return languageAliases[normalized];
        return languages.find(language => language.toLowerCase() === normalized) || "";
    }

    async function fetchJson(url, signal) {
        const response = await fetch(url, {
            cache: "no-store",
            signal: signal
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data.error) throw new Error(data.error || "The data service returned HTTP " + response.status + ".");
        return data;
    }

    function stockSearchTerm(query) {
        return String(query || "")
            .replace(/\$[A-Z]{1,5}\b/gi, " ")
            .replace(/\b(?:what|is|the|a|an|about|please|could|would|you|tell|me|how|doing|today|right now|latest|current|recent|stock|stocks|share|shares|price|quote|ticker|symbol|market|market cap|company|performance|trend|history|for|of|and|in|on|to)\b/gi, " ")
            .replace(/[^a-zA-Z0-9 .&-]/g, " ")
            .replace(/\s+/g, " ")
            .trim();
    }

    async function resolveStockSymbol(query, directSymbol, signal) {
        if (directSymbol) return directSymbol;
        const term = stockSearchTerm(query);
        if (term.length < 2 || term.length > 50 || /^(?:stocks?|markets?|shares?|finance|market data)$/i.test(term)) return "";
        const url = STOCK_DATA_URL + "?action=search&q=" + encodeURIComponent(term);
        const data = await fetchJson(url, signal);
        const rows = Array.isArray(data.quotes) ? data.quotes : [];
        if (!rows.length) return "";
        const match = rows.find(item =>
            String(item.name || "").toLowerCase().includes(term.toLowerCase()) ||
            term.toLowerCase().includes(String(item.name || "").toLowerCase())
        ) || rows[0];
        return String(match.symbol || "").toUpperCase();
    }

    function sparkline(values) {
        const points = (Array.isArray(values) ? values : [])
            .map(Number)
            .filter(Number.isFinite)
            .slice(-36);
        if (points.length < 2) return "";
        const min = Math.min.apply(null, points);
        const max = Math.max.apply(null, points);
        const spread = max - min || 1;
        const coords = points.map((value, index) => {
            const x = 3 + (index / (points.length - 1)) * 494;
            const y = 73 - ((value - min) / spread) * 61;
            return x.toFixed(1) + "," + y.toFixed(1);
        }).join(" ");
        return '<svg viewBox="0 0 500 82" role="img" aria-label="Recent price movement">' +
            '<line class="ia-stock-baseline" x1="0" y1="41" x2="500" y2="41"></line>' +
            '<polyline points="' + coords + '"></polyline>' +
            '</svg>';
    }

    async function loadStockPreview(query, symbol, requestId) {
        const signal = createController().signal;
        showLoading("Stock", symbol || query, "Loading the latest available market quote…", requestId);
        try {
            const resolved = await resolveStockSymbol(query, symbol, signal);
            if (requestId !== state.requestId) return;
            if (!resolved) throw new Error("No matching stock symbol was found.");
            const url = STOCK_DATA_URL + "?symbol=" + encodeURIComponent(resolved) + "&range=1d";
            const data = await fetchJson(url, signal);
            if (requestId !== state.requestId) return;
            if (!data.symbol || !Number.isFinite(Number(data.lastClose))) throw new Error("A market quote is not available for this symbol.");

            const change = Number(data.changePct);
            const changeAvailable = data.changePct !== null && data.changePct !== undefined && data.changePct !== "" && Number.isFinite(change);
            const positive = change >= 0;
            const series = data.series || {};
            const chart = sparkline(series.closes);
            const meta = [
                ["Previous close", formatCurrency(data.prevClose, data.currency)],
                ["Day range", data.dayLow != null && data.dayHigh != null
                    ? formatCurrency(data.dayLow, data.currency) + " – " + formatCurrency(data.dayHigh, data.currency)
                    : "Not available"],
                ["52-week range", data.fiftyTwoWeekLow != null && data.fiftyTwoWeekHigh != null
                    ? formatCurrency(data.fiftyTwoWeekLow, data.currency) + " – " + formatCurrency(data.fiftyTwoWeekHigh, data.currency)
                    : "Not available"]
            ];
            const content = '<div class="ia-stock-main">' +
                '<div>' +
                    '<div class="ia-stock-identity"><span class="ia-stock-symbol">' + escapeHtml(data.symbol) + '</span></div>' +
                    '<div class="ia-stock-price">' + escapeHtml(formatCurrency(data.lastClose, data.currency)) + '</div>' +
                    '<div class="ia-stock-change ' + (changeAvailable ? (positive ? "positive" : "negative") : "") + '">' +
                        (changeAvailable ? (positive ? "+" : "") + formatNumber(change, 2) + "% vs. previous close" : "Daily change not available") +
                    '</div>' +
                '</div>' +
                '<div class="ia-stock-chart">' + (chart || '<div class="ia-muted">Price history is not available.</div>') + '</div>' +
            '</div>' +
            '<div class="ia-stock-meta">' + meta.map(item =>
                '<div><span>' + escapeHtml(item[0]) + '</span><strong>' + escapeHtml(item[1]) + '</strong></div>'
            ).join("") + '</div>' +
            '<div class="ia-card-note" style="margin-top:10px;text-align:left;">Market data may be delayed or unavailable outside trading hours.</div>' +
            '<a class="ia-link" href="/stocks.html?symbol=' + encodeURIComponent(data.symbol) + '">Open 360 Stocks <span aria-hidden="true">→</span></a>';
            if (requestId === state.requestId) setPanel(cardShell("Markets", data.companyName || data.symbol, content, "Latest available quote"), "stock");
        } catch (error) {
            if (requestId !== state.requestId || error.name === "AbortError") return;
            const content = '<p class="ia-error">' + escapeHtml(error.message || "The quote could not be loaded.") + '</p>' +
                '<a class="ia-link" href="/stocks.html">Open 360 Stocks <span aria-hidden="true">→</span></a>';
            setPanel(cardShell("Markets", symbol || query, content, "Quote unavailable"), "stock");
        }
    }

    function weatherDescription(code) {
        const descriptions = {
            0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
            45: "Fog", 48: "Depositing rime fog",
            51: "Light drizzle", 53: "Drizzle", 55: "Dense drizzle",
            56: "Freezing drizzle", 57: "Dense freezing drizzle",
            61: "Slight rain", 63: "Rain", 65: "Heavy rain",
            66: "Freezing rain", 67: "Heavy freezing rain",
            71: "Slight snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains",
            80: "Rain showers", 81: "Rain showers", 82: "Heavy rain showers",
            85: "Snow showers", 86: "Heavy snow showers",
            95: "Thunderstorm", 96: "Thunderstorm with hail", 99: "Thunderstorm with heavy hail"
        };
        return descriptions[Number(code)] || "Weather conditions";
    }

    function weatherSymbol(code) {
        code = Number(code);
        if (code === 0) return "☀";
        if (code === 1 || code === 2) return "◐";
        if (code === 3 || code === 45 || code === 48) return "☁";
        if (code >= 51 && code <= 67 || code >= 80 && code <= 82) return "☂";
        if (code >= 71 && code <= 77 || code === 85 || code === 86) return "❄";
        if (code >= 95) return "ϟ";
        return "°";
    }

    function temperatureUnit() {
        try {
            return localStorage.getItem("360_weather_unit") === "F" ? "F" : "C";
        } catch (_) {
            return "C";
        }
    }

    function weatherTemperature(value, unit) {
        if (value === null || value === undefined || value === "" || !Number.isFinite(Number(value))) return "—";
        return Math.round(Number(value)) + "°" + unit;
    }

    function weatherLocationForm(value) {
        return '<div class="ia-weather-search">' +
            '<input class="ia-field" type="search" data-weather-place placeholder="Enter a city or location" aria-label="Weather location" value="' + escapeHtml(value || "") + '">' +
            '<button class="ia-button primary" type="button" data-weather-search>Search</button>' +
            '<button class="ia-button" type="button" data-weather-location>Use my location</button>' +
        '</div>';
    }

    function renderWeatherPrompt(place, requestId) {
        const content = '<p class="ia-muted" style="margin:0;font-size:13px;">Check current conditions and the near-term forecast for a place.</p>' +
            weatherLocationForm(place);
        if (requestId === state.requestId) setPanel(cardShell("Weather", "Weather forecast", content, "Open-Meteo forecast"), "weather-prompt");
    }

    async function geocodeWeatherPlace(place, signal) {
        const url = WEATHER_GEOCODE_URL + "?name=" + encodeURIComponent(place) + "&count=1&language=en&format=json";
        const data = await fetchJson(url, signal);
        const result = Array.isArray(data.results) ? data.results[0] : null;
        if (!result) throw new Error("No location matched “" + place + "”. Try a city and country.");
        return {
            lat: Number(result.latitude),
            lon: Number(result.longitude),
            name: [result.name, result.admin1, result.country].filter(Boolean).join(", ")
        };
    }

    async function fetchWeatherAt(lat, lon, name, requestId) {
        const signal = createController().signal;
        showLoading("Weather", name, "Loading current conditions and today's forecast…", requestId);
        const unit = temperatureUnit();
        const params = new URLSearchParams({
            latitude: String(lat),
            longitude: String(lon),
            current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m",
            hourly: "temperature_2m,weather_code,precipitation_probability",
            daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max",
            forecast_days: "1",
            temperature_unit: unit === "F" ? "fahrenheit" : "celsius",
            wind_speed_unit: unit === "F" ? "mph" : "kmh",
            timezone: "auto"
        });
        try {
            const data = await fetchJson(WEATHER_URL + "?" + params.toString(), signal);
            if (requestId !== state.requestId) return;
            if (!data.current || !data.daily) throw new Error("Current weather is not available for this location.");

            const current = data.current;
            const daily = data.daily;
            const weatherUnit = unit;
            const windUnit = unit === "F" ? "mph" : "km/h";
            const hourly = data.hourly || {};
            const hourTimes = Array.isArray(hourly.time) ? hourly.time : [];
            let start = hourTimes.findIndex(value => value >= current.time);
            if (start < 0) start = 0;
            const hours = hourTimes.slice(start, start + 6).map((time, index) => {
                const itemIndex = start + index;
                const hourLabel = index === 0 ? "Now" : String(time).slice(11, 16);
                return '<div class="ia-hour">' +
                    '<div class="ia-hour-time">' + escapeHtml(hourLabel) + '</div>' +
                    '<div class="ia-hour-symbol" aria-hidden="true">' + weatherSymbol(hourly.weather_code?.[itemIndex]) + '</div>' +
                    '<div class="ia-hour-temp">' + escapeHtml(weatherTemperature(hourly.temperature_2m?.[itemIndex], weatherUnit)) + '</div>' +
                    '</div>';
            }).join("");

            const content = '<div class="ia-weather-hero">' +
                '<div class="ia-weather-symbol" aria-hidden="true">' + weatherSymbol(current.weather_code) + '</div>' +
                '<div>' +
                    '<div class="ia-weather-temperature">' + escapeHtml(weatherTemperature(current.temperature_2m, weatherUnit)) + '</div>' +
                    '<div class="ia-weather-description">' + escapeHtml(weatherDescription(current.weather_code)) + '</div>' +
                    '<div class="ia-weather-range">H ' + escapeHtml(weatherTemperature(daily.temperature_2m_max?.[0], weatherUnit)) +
                        ' · L ' + escapeHtml(weatherTemperature(daily.temperature_2m_min?.[0], weatherUnit)) +
                        ' · Feels like ' + escapeHtml(weatherTemperature(current.apparent_temperature, weatherUnit)) + '</div>' +
                '</div>' +
                '<div class="ia-weather-stats">' +
                    '<div class="ia-weather-stat"><span>Humidity</span><strong>' + escapeHtml(formatNumber(current.relative_humidity_2m, 0)) + '%</strong></div>' +
                    '<div class="ia-weather-stat"><span>Wind</span><strong>' + escapeHtml(formatNumber(current.wind_speed_10m, 0)) + ' ' + windUnit + '</strong></div>' +
                    '<div class="ia-weather-stat"><span>Rain chance</span><strong>' + escapeHtml(formatNumber(daily.precipitation_probability_max?.[0], 0)) + '%</strong></div>' +
                    '<div class="ia-weather-stat"><span>Local update</span><strong>' + escapeHtml(String(current.time || "").slice(11, 16) || "—") + '</strong></div>' +
                '</div>' +
            '</div>' +
            '<div class="ia-hourly">' + (hours || '<div class="ia-muted">Hourly forecast is unavailable.</div>') + '</div>' +
            weatherLocationForm(name) +
            '<a class="ia-link" href="/weather.html?city=' + encodeURIComponent(name) + '">Open 360 Weather <span aria-hidden="true">→</span></a>';
            if (requestId === state.requestId) setPanel(cardShell("Weather", name, content, "Current conditions"), "weather");
        } catch (error) {
            if (requestId !== state.requestId || error.name === "AbortError") return;
            const content = '<p class="ia-error">' + escapeHtml(error.message || "Weather data could not be loaded.") + '</p>' +
                weatherLocationForm(name);
            setPanel(cardShell("Weather", name, content, "Forecast unavailable"), "weather");
        }
    }

    async function loadWeatherPlace(place, requestId) {
        if (!place) {
            renderWeatherPrompt("", requestId);
            return;
        }
        const signal = createController().signal;
        showLoading("Weather", place, "Finding this location…", requestId);
        try {
            const result = await geocodeWeatherPlace(place, signal);
            if (requestId !== state.requestId) return;
            await fetchWeatherAt(result.lat, result.lon, result.name, requestId);
        } catch (error) {
            if (requestId !== state.requestId || error.name === "AbortError") return;
            const content = '<p class="ia-error">' + escapeHtml(error.message || "This location could not be found.") + '</p>' +
                weatherLocationForm(place);
            setPanel(cardShell("Weather", place, content, "Location unavailable"), "weather");
        }
    }

    function resolveTimeZone(place) {
        const normalized = String(place || "").trim().toLowerCase();
        if (timeZoneAliases[normalized]) return timeZoneAliases[normalized];
        if (!normalized) return "";
        if (typeof Intl.supportedValuesOf === "function") {
            const values = Intl.supportedValuesOf("timeZone");
            const exact = values.find(zone => zone.toLowerCase() === normalized ||
                zone.split("/").pop().replace(/_/g, " ").toLowerCase() === normalized);
            if (exact) return exact;
            const partial = values.find(zone => zone.split("/").pop().replace(/_/g, " ").toLowerCase().includes(normalized));
            if (partial) return partial;
        }
        return "";
    }

    function renderTimePreview(place, zone, requestId) {
        const content = '<div class="ia-time-main"><div class="ia-time-clock" data-time-clock></div></div>' +
            '<div class="ia-date-value" data-time-date></div>' +
            '<div class="ia-time-zone">' + escapeHtml(place) + ' · ' + escapeHtml(zone) + '</div>';
        if (requestId !== state.requestId) return;
        setPanel(cardShell("Local time", "Current time", content, "Updates automatically"), "time");
        const update = () => {
            if (requestId !== state.requestId || state.activeType !== "time") return;
            const now = new Date();
            const clock = panel.querySelector("[data-time-clock]");
            const date = panel.querySelector("[data-time-date]");
            if (!clock || !date) return;
            clock.textContent = new Intl.DateTimeFormat(undefined, {
                timeZone: zone,
                hour: "numeric",
                minute: "2-digit",
                second: "2-digit"
            }).format(now);
            date.textContent = new Intl.DateTimeFormat(undefined, {
                timeZone: zone,
                weekday: "long",
                year: "numeric",
                month: "long",
                day: "numeric"
            }).format(now);
        };
        update();
        state.clockTimer = setInterval(update, 1000);
    }

    function renderDatePreview(requestId) {
        const now = new Date();
        const date = new Intl.DateTimeFormat(undefined, {
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric"
        }).format(now);
        const content = '<div class="ia-date-value">' + escapeHtml(date) + '</div>';
        if (requestId === state.requestId) setPanel(cardShell("Date", "Today", content, "Your local date"), "date");
    }

    function renderDateTargetPreview(dateText, countdown, requestId) {
        let target;
        const isoDate = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(dateText);
        if (isoDate) {
            target = new Date(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]), 12);
            if (target.getFullYear() !== Number(isoDate[1]) || target.getMonth() !== Number(isoDate[2]) - 1 || target.getDate() !== Number(isoDate[3])) target = new Date(NaN);
        } else {
            target = new Date(dateText);
            if (!/\b\d{4}\b/.test(dateText) && Number.isFinite(target.getTime())) {
                const now = new Date();
                target = new Date(now.getFullYear(), target.getMonth(), target.getDate(), 12);
                if (countdown && target < new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12)) {
                    target.setFullYear(target.getFullYear() + 1);
                }
            }
        }
        if (!Number.isFinite(target.getTime())) {
            const content = '<p class="ia-error">I could not interpret that date. Try a format such as January 5, 2027.</p>';
            if (requestId === state.requestId) setPanel(cardShell("Date", "Date calculator", content, ""), "date");
            return;
        }
        const date = new Date(target.getFullYear(), target.getMonth(), target.getDate(), 12);
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
        const days = Math.round((date.getTime() - today.getTime()) / 86400000);
        const formatted = new Intl.DateTimeFormat(undefined, {
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric"
        }).format(date);
        const content = '<div class="ia-date-value">' + escapeHtml(formatted) + '</div>' +
            (countdown ? '<p class="ia-muted" style="margin:7px 0 0;font-size:13px;">' +
                (days === 0 ? "That date is today." : days > 0 ? days + " days from today." : Math.abs(days) + " days ago.") +
                '</p>' : '');
        if (requestId === state.requestId) setPanel(cardShell("Date", countdown ? "Days until" : "Day of the week", content, ""), "date");
    }

    function renderTranslatorCard(text, target, requestId, autoTranslate) {
        if (requestId !== state.requestId) return;
        const supportedTarget = languages.includes(target);
        const sourceOptions = ['<option value="Auto-Detect">Detect language</option>'].concat(
            languages.map(language => '<option value="' + escapeHtml(language) + '">' + escapeHtml(language) + '</option>')
        ).join("");
        const targetOptions = languages.map(language =>
            '<option value="' + escapeHtml(language) + '">' + escapeHtml(language) + '</option>'
        ).join("");
        const content = '<div class="ia-translate-grid">' +
            '<div class="ia-translate-field"><label for="ia-translate-input">Text</label>' +
                '<textarea id="ia-translate-input" class="ia-field ia-translate-input" maxlength="5000" placeholder="Enter text to translate"></textarea></div>' +
            '<div class="ia-translate-field"><label for="ia-translate-result">Translation</label>' +
                '<div id="ia-translate-result" class="ia-translate-output" aria-live="polite"></div></div>' +
            '</div>' +
            '<div class="ia-translate-controls">' +
                '<div class="ia-translate-field"><label for="ia-translate-source">From</label><select id="ia-translate-source" class="ia-select">' + sourceOptions + '</select></div>' +
                '<button class="ia-button" type="button" data-translate-swap aria-label="Swap languages" title="Swap languages">⇄</button>' +
                '<div class="ia-translate-field"><label for="ia-translate-target">To</label><select id="ia-translate-target" class="ia-select">' + targetOptions + '</select></div>' +
                '<button class="ia-button primary" type="button" data-translate-submit>Translate</button>' +
            '</div>' +
            '<div class="ia-translate-actions" hidden data-translate-actions>' +
                '<button class="ia-button" type="button" data-translate-copy>Copy translation</button>' +
                '<button class="ia-button" type="button" data-translate-speak>Listen</button>' +
                '<a class="ia-link" style="margin:0 0 0 auto;" href="/translator.html">Open 360 Translator <span aria-hidden="true">→</span></a>' +
            '</div>';
        setPanel(cardShell("Translate", "Translate text", content, "Powered by 360 Translator"), "translate");
        panel.querySelector("#ia-translate-input").value = text || "";
        panel.querySelector("#ia-translate-target").value = supportedTarget ? target : "Spanish";
        if (text && !supportedTarget) {
            const message = document.createElement("p");
            message.className = "ia-error";
            message.dataset.translateLanguageError = "1";
            message.textContent = "The requested language is not in this preview. Choose a supported language above.";
            panel.querySelector(".ia-translate-grid").before(message);
        }
        if (autoTranslate && text && supportedTarget) translateText(requestId);
    }

    async function translateText(requestId) {
        const input = panel.querySelector("#ia-translate-input");
        const source = panel.querySelector("#ia-translate-source");
        const target = panel.querySelector("#ia-translate-target");
        const result = panel.querySelector("#ia-translate-result");
        const button = panel.querySelector("[data-translate-submit]");
        const actions = panel.querySelector("[data-translate-actions]");
        const text = input ? input.value.trim() : "";
        if (!text) {
            if (result) result.textContent = "Enter some text to translate.";
            return;
        }
        if (text.length > 5000) {
            if (result) result.textContent = "Translations are limited to 5,000 characters.";
            return;
        }
        if (!target || !target.value) return;
        if (source && source.value !== "Auto-Detect" && source.value === target.value) {
            result.textContent = "Choose two different languages.";
            return;
        }
        if (state.translationController) state.translationController.abort();
        const controller = new AbortController();
        state.translationController = controller;
        button.disabled = true;
        button.textContent = "Translating…";
        result.textContent = "Translating…";
        if (actions) actions.hidden = true;
        try {
            const response = await fetch(TRANSLATOR_URL, {
                method: "POST",
                headers: Object.assign({
                    "Content-Type": "application/json"
                }, state.headers),
                body: JSON.stringify({
                    text: text,
                    from: source ? source.value : "Auto-Detect",
                    to: target.value
                }),
                signal: controller.signal
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || data.error) throw new Error(data.error || "Translation service returned HTTP " + response.status + ".");
            if (requestId !== state.requestId || controller.signal.aborted) return;
            if (!data.translated) throw new Error("No translation was returned.");
            result.textContent = data.translated;
            if (actions) actions.hidden = false;
        } catch (error) {
            if (error.name === "AbortError" || requestId !== state.requestId) return;
            result.textContent = error.message || "Translation could not be completed.";
        } finally {
            if (requestId === state.requestId && !controller.signal.aborted) {
                button.disabled = false;
                button.textContent = "Translate";
            }
        }
    }

    function startWeatherLocation(requestId) {
        if (!navigator.geolocation) {
            const status = panel.querySelector(".ia-weather-search");
            if (status) status.insertAdjacentHTML("beforebegin", '<p class="ia-error">Location is not supported by this browser.</p>');
            return;
        }
        const button = panel.querySelector("[data-weather-location]");
        if (button) {
            button.disabled = true;
            button.textContent = "Finding location…";
        }
        navigator.geolocation.getCurrentPosition(position => {
            if (requestId !== state.requestId) return;
            fetchWeatherAt(position.coords.latitude, position.coords.longitude, "Your location", requestId);
        }, error => {
            if (requestId !== state.requestId) return;
            const message = error.code === 1 ? "Location permission was denied." : "Your location could not be determined.";
            const form = panel.querySelector(".ia-weather-search");
            if (form) form.insertAdjacentHTML("beforebegin", '<p class="ia-error">' + escapeHtml(message) + '</p>');
            if (button) {
                button.disabled = false;
                button.textContent = "Use my location";
            }
        }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
    }

    function handleQuery(query, tab, headers) {
        clearPanel();
        if (tab !== "web" || !query) return;
        state.headers = headers && typeof headers === "object" ? headers : {};
        const intent = classifyQuery(query);
        if (!intent) return;
        const requestId = state.requestId;

        if (intent.type === "stock") {
            loadStockPreview(intent.query, intent.symbol, requestId);
            return;
        }
        if (intent.type === "weather") {
            if (intent.place) loadWeatherPlace(intent.place, requestId);
            else renderWeatherPrompt("", requestId);
            return;
        }
        if (intent.type === "translate") {
            renderTranslatorCard(intent.text, intent.target, requestId, Boolean(intent.text && intent.target));
            return;
        }
        if (intent.type === "time") {
            const zone = resolveTimeZone(intent.place);
            if (!zone) {
                const content = '<p class="ia-error">I could not identify a time zone for “' + escapeHtml(intent.place) + '”. Try a major city name.</p>';
                setPanel(cardShell("Local time", "Time zone", content, ""), "time");
                return;
            }
            renderTimePreview(intent.place, zone, requestId);
            return;
        }
        if (intent.type === "date") {
            renderDatePreview(requestId);
            return;
        }
        if (intent.type === "date-target") {
            renderDateTargetPreview(intent.dateText, intent.countdown, requestId);
        }
    }

    panel.addEventListener("click", event => {
        const target = event.target;
        if (!(target instanceof Element)) return;

        const weatherSearch = target.closest("[data-weather-search]");
        if (weatherSearch) {
            const input = panel.querySelector("[data-weather-place]");
            const place = input ? input.value.trim() : "";
            const requestId = state.requestId;
            if (!place) {
                if (input) input.focus();
                return;
            }
            loadWeatherPlace(place, requestId);
            return;
        }

        const weatherLocation = target.closest("[data-weather-location]");
        if (weatherLocation) {
            startWeatherLocation(state.requestId);
            return;
        }

        const translateButton = target.closest("[data-translate-submit]");
        if (translateButton) {
            translateText(state.requestId);
            return;
        }

        const swapButton = target.closest("[data-translate-swap]");
        if (swapButton) {
            const input = panel.querySelector("#ia-translate-input");
            const source = panel.querySelector("#ia-translate-source");
            const targetLanguage = panel.querySelector("#ia-translate-target");
            const output = panel.querySelector("#ia-translate-result");
            const previousOutput = output ? output.textContent.trim() : "";
            if (source && targetLanguage && source.value !== "Auto-Detect") {
                const oldSource = source.value;
                source.value = targetLanguage.value;
                targetLanguage.value = oldSource;
                if (previousOutput && input) input.value = previousOutput;
                if (output) output.textContent = "";
                const actions = panel.querySelector("[data-translate-actions]");
                if (actions) actions.hidden = true;
            }
            return;
        }

        const copyButton = target.closest("[data-translate-copy]");
        if (copyButton) {
            const output = panel.querySelector("#ia-translate-result");
            const text = output ? output.textContent.trim() : "";
            if (text && navigator.clipboard?.writeText) {
                navigator.clipboard.writeText(text).then(() => {
                    copyButton.textContent = "Copied";
                    setTimeout(() => { if (copyButton.isConnected) copyButton.textContent = "Copy translation"; }, 1300);
                }).catch(() => { copyButton.textContent = "Copy unavailable"; });
            } else if (output) {
                const range = document.createRange();
                range.selectNodeContents(output);
                const selection = window.getSelection();
                selection.removeAllRanges();
                selection.addRange(range);
            }
            return;
        }

        const speakButton = target.closest("[data-translate-speak]");
        if (speakButton) {
            const output = panel.querySelector("#ia-translate-result");
            const targetLanguage = panel.querySelector("#ia-translate-target");
            const text = output ? output.textContent.trim() : "";
            if (text && "speechSynthesis" in window) {
                window.speechSynthesis.cancel();
                const utterance = new SpeechSynthesisUtterance(text);
                utterance.lang = languageLocales[targetLanguage?.value] || "en-US";
                window.speechSynthesis.speak(utterance);
            }
        }
    });

    panel.addEventListener("change", event => {
        if (event.target && event.target.id === "ia-translate-target") {
            panel.querySelector("[data-translate-language-error]")?.remove();
        }
    });

    panel.addEventListener("keydown", event => {
        if (event.key !== "Enter" || !event.target.matches("[data-weather-place]")) return;
        event.preventDefault();
        panel.querySelector("[data-weather-search]")?.click();
    });

    document.addEventListener("360-search-query", event => {
        const detail = event.detail || {};
        handleQuery(String(detail.query || "").trim(), detail.tab || "web", detail.headers || {});
    });

    const initialParams = new URLSearchParams(window.location.search);
    const initialQuery = initialParams.get("q") || "";
    const initialTab = initialParams.get("tab") || "web";
    if (initialQuery && initialTab === "web") {
        handleQuery(initialQuery, initialTab, window.__360SearchPreviewHeaders || {});
    }
})();
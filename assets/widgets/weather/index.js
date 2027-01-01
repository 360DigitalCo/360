import { element, button, icon, openLink, message, fetchJson, safeRead, waitForSignal } from "../shared.js";

let locationPromise = null;
const weatherCache = new Map();
const weatherRequests = new Map();
const WEATHER = {
    0: ["Clear sky", "sun"], 1: ["Mainly clear", "sun"], 2: ["Partly cloudy", "weather"],
    3: ["Overcast", "weather"], 45: ["Fog", "weather"], 48: ["Icy fog", "weather"],
    51: ["Light drizzle", "weather"], 53: ["Drizzle", "weather"], 55: ["Heavy drizzle", "weather"],
    61: ["Light rain", "weather"], 63: ["Rain", "weather"], 65: ["Heavy rain", "weather"],
    71: ["Light snow", "weather"], 73: ["Snow", "weather"], 75: ["Heavy snow", "weather"],
    77: ["Snow grains", "weather"], 80: ["Rain showers", "weather"], 81: ["Heavy showers", "weather"],
    82: ["Violent showers", "weather"], 85: ["Snow showers", "weather"], 86: ["Heavy snow showers", "weather"],
    95: ["Thunderstorm", "weather"], 96: ["Thunderstorm with hail", "weather"], 99: ["Thunderstorm with heavy hail", "weather"]
};

function getPosition() {
    if (locationPromise) return locationPromise;
    if (!navigator.geolocation) {
        return Promise.reject(new Error("Location is not available in this browser."));
    }

    locationPromise = new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
            position => resolve({
                latitude: position.coords.latitude,
                longitude: position.coords.longitude
            }),
            error => {
                locationPromise = null;
                reject(new Error(error.code === 1 ? "Allow location access to see local weather." : "Your location could not be determined."));
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 }
        );
    });
    return locationPromise;
}

async function getWeather(position, unit, signal, forceRefresh) {
    const key = [position.latitude.toFixed(2), position.longitude.toFixed(2), unit].join(":");
    if (forceRefresh) weatherCache.delete(key);
    const cached = weatherCache.get(key);
    if (cached && Date.now() - cached.time < 300000) return cached.data;

    const temperatureUnit = unit === "F" ? "fahrenheit" : "celsius";
    const url = "https://api.open-meteo.com/v1/forecast?latitude=" + position.latitude +
        "&longitude=" + position.longitude +
        "&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m,apparent_temperature" +
        "&temperature_unit=" + temperatureUnit + "&wind_speed_unit=mph&timezone=auto";
    let request = weatherRequests.get(key);
    if (!request) {
        request = fetchJson(url, { timeout: 12000 }).then(data => {
            if (!data.current || !Number.isFinite(Number(data.current.temperature_2m))) {
                throw new Error("Weather data is not available for this location.");
            }

            const current = data.current;
            const condition = WEATHER[current.weather_code] || ["Current conditions", "weather"];
            const result = {
                temperature: Math.round(current.temperature_2m),
                feels: Number.isFinite(Number(current.apparent_temperature)) ? Math.round(current.apparent_temperature) : null,
                humidity: Number.isFinite(Number(current.relative_humidity_2m)) ? current.relative_humidity_2m : null,
                wind: Number.isFinite(Number(current.wind_speed_10m)) ? Math.round(current.wind_speed_10m) : null,
                unit,
                description: condition[0],
                icon: condition[1]
            };
            weatherCache.set(key, { time: Date.now(), data: result });
            return result;
        }).finally(() => {
            if (weatherRequests.get(key) === request) weatherRequests.delete(key);
        });
        weatherRequests.set(key, request);
    }
    return waitForSignal(request, signal);
}

export function mount({ root, widget, persist }) {
    let unit = widget.unit || safeRead("tempUnit", safeRead("360_weather_unit", "C"));
    unit = unit === "F" ? "F" : "C";
    let request = null;
    let sequence = 0;

    const toolbar = element("div", "wg-weather-toolbar");
    const unitButton = button("°" + unit, "wg-weather-unit");
    const refresh = button("Refresh", "wg-weather-refresh");
    unitButton.setAttribute("aria-label", "Switch temperature unit");
    toolbar.append(unitButton, refresh);
    const content = element("div", "wg-weather-content");
    root.append(toolbar, content);

    async function load(forceRefresh) {
        const current = ++sequence;
        if (request) request.abort();
        request = new AbortController();
        refresh.disabled = true;
        message(content, "Finding your local forecast…");
        try {
            const position = await getPosition();
            if (!content.isConnected || current !== sequence) return;
            const data = await getWeather(position, unit, request.signal, forceRefresh === true);
            if (!content.isConnected || current !== sequence) return;

            const main = element("div", "wg-weather-main");
            const weatherIcon = element("span", "wg-weather-icon");
            weatherIcon.innerHTML = icon(data.icon);
            const details = element("div", "wg-weather-details");
            details.append(
                element("div", "wg-weather-temp", data.temperature + "°" + data.unit),
                element("div", "wg-weather-desc", data.description)
            );
            main.append(weatherIcon, details);

            const extra = element("div", "wg-weather-extra");
            extra.append(
                element("span", "", data.feels === null ? "Feels like unavailable" : "Feels " + data.feels + "°" + data.unit),
                element("span", "", data.humidity === null ? "Humidity unavailable" : "Humidity " + data.humidity + "%"),
                element("span", "", data.wind === null ? "Wind unavailable" : "Wind " + data.wind + " mph")
            );
            const footer = element("div", "wg-weather-footer", "Nearby conditions");
            content.replaceChildren(main, footer, extra, openLink("/weather", "Open full forecast"));
        } catch (error) {
            if (!content.isConnected || current !== sequence) return;
            content.replaceChildren(element("div", "wg-widget-message", error.name === "AbortError" ? "Request cancelled." : error.message || "Weather is unavailable."));
            const retry = button("Try again", "wg-weather-retry");
            retry.addEventListener("click", () => load(true));
            content.append(retry, openLink("/weather", "Open Weather"));
        } finally {
            if (current === sequence) refresh.disabled = false;
        }
    }

    unitButton.addEventListener("click", () => {
        unit = unit === "F" ? "C" : "F";
        widget.unit = unit;
        persist();
        unitButton.textContent = "°" + unit;
        try { localStorage.setItem("360_weather_unit", unit); } catch (error) {}
        load(false);
    });
    refresh.addEventListener("click", () => load(true));
    load(false);

    return () => {
        sequence++;
        if (request) request.abort();
    };
}

import { element, button } from "../shared.js";

export function mount({ root, widget, persist }) {
    const time = element("div", "wg-clock-time", "--:--");
    const date = element("div", "wg-clock-date");
    const footer = element("div", "wg-clock-footer");
    const greeting = element("div", "wg-clock-greeting");
    const format = button(widget.format24 === true ? "24-hour" : "12-hour", "wg-clock-format");
    format.setAttribute("aria-label", "Switch clock time format");
    footer.append(greeting, format);
    root.append(time, date, footer);

    function render() {
        const now = new Date();
        const timeOptions = {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: widget.format24 !== true
        };
        const dateOptions = { weekday: "long", month: "long", day: "numeric" };
        let hour = now.getHours();

        if (widget.timezone) {
            timeOptions.timeZone = widget.timezone;
            dateOptions.timeZone = widget.timezone;
            try {
                const parts = new Intl.DateTimeFormat("en-US", {
                    hour: "numeric",
                    hourCycle: "h23",
                    timeZone: widget.timezone
                }).formatToParts(now);
                const part = parts.find(item => item.type === "hour");
                if (part) hour = Number(part.value) % 24;
            } catch (error) {
                delete timeOptions.timeZone;
                delete dateOptions.timeZone;
            }
        }

        try {
            time.textContent = new Intl.DateTimeFormat(widget.locale || undefined, timeOptions).format(now);
            date.textContent = new Intl.DateTimeFormat(widget.locale || undefined, dateOptions).format(now);
        } catch (error) {
            time.textContent = now.toLocaleTimeString();
            date.textContent = now.toLocaleDateString();
        }

        greeting.textContent = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : hour < 21 ? "Good evening" : "Good night";
        format.textContent = widget.format24 === true ? "24-hour" : "12-hour";
    }

    format.addEventListener("click", () => {
        widget.format24 = widget.format24 !== true;
        persist();
        render();
    });

    render();
    const timer = window.setInterval(render, 1000);
    return () => window.clearInterval(timer);
}

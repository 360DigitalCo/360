import { element, button } from "../shared.js";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function dateKey(year, month, day) {
    return year + "-" + String(month + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
}

function parseDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const parts = value.split("-").map(Number);
    const date = new Date(parts[0], parts[1] - 1, parts[2]);
    if (date.getFullYear() !== parts[0] || date.getMonth() !== parts[1] - 1 || date.getDate() !== parts[2]) return null;
    return date;
}

export function mount({ root, widget, persist }) {
    function currentDateKey() {
        const current = new Date();
        return dateKey(current.getFullYear(), current.getMonth(), current.getDate());
    }
    const initial = parseDate(widget.selectedDate) || new Date();
    let selected = parseDate(widget.selectedDate) ? widget.selectedDate : currentDateKey();
    let year = initial.getFullYear();
    let month = initial.getMonth();

    const header = element("div", "wg-cal-nav");
    const previous = button("‹", "wg-cal-month");
    const title = element("strong", "", "");
    const next = button("›", "wg-cal-month");
    previous.setAttribute("aria-label", "Previous month");
    next.setAttribute("aria-label", "Next month");
    header.append(previous, title, next);

    const grid = element("div", "wg-cal-grid");
    const footer = element("div", "wg-cal-footer");
    const selectedLabel = element("span", "wg-cal-selected");
    const today = button("Today", "wg-cal-today");
    footer.append(selectedLabel, today);
    root.append(header, grid, footer);

    function render() {
        title.textContent = MONTHS[month] + " " + year;
        grid.replaceChildren();
        DAYS.forEach(day => grid.appendChild(element("div", "wg-cal-daylabel", day)));

        const offset = new Date(year, month, 1).getDay();
        const count = new Date(year, month + 1, 0).getDate();
        for (let i = 0; i < offset; i++) grid.appendChild(element("div", "wg-cal-empty"));

        for (let day = 1; day <= count; day++) {
            const key = dateKey(year, month, day);
            const cell = button(String(day), "wg-cal-day");
            cell.setAttribute("aria-label", new Date(year, month, day).toLocaleDateString(undefined, {
                weekday: "long", month: "long", day: "numeric", year: "numeric"
            }));
            cell.setAttribute("aria-pressed", String(key === selected));
            if (key === currentDateKey()) cell.classList.add("today");
            if (key === selected) cell.classList.add("selected");
            cell.addEventListener("click", () => {
                selected = key;
                widget.selectedDate = selected;
                persist();
                render();
            });
            grid.appendChild(cell);
        }

        const selectedDate = parseDate(selected);
        selectedLabel.textContent = selectedDate
            ? selectedDate.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })
            : "";
    }

    previous.addEventListener("click", () => {
        month--;
        if (month < 0) { month = 11; year--; }
        render();
    });
    next.addEventListener("click", () => {
        month++;
        if (month > 11) { month = 0; year++; }
        render();
    });
    today.addEventListener("click", () => {
        const current = new Date();
        selected = currentDateKey();
        year = current.getFullYear();
        month = current.getMonth();
        widget.selectedDate = selected;
        persist();
        render();
    });

    render();
}

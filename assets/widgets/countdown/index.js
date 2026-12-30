import { element, button, localDateTimeValue } from "../shared.js";

export function mount({ root, widget, persist }) {
    const eventName = element("div", "wg-cd-event");
    const display = element("div", "wg-cd-display");
    const parts = ["days", "hours", "minutes", "seconds"];
    const labels = ["days", "hrs", "min", "sec"];
    const values = {};

    parts.forEach((part, index) => {
        const block = element("div", "wg-cd-block");
        values[part] = element("strong", "", index === 0 ? "0" : "00");
        block.append(values[part], element("small", "", labels[index]));
        block.dataset.part = part;
        display.appendChild(block);
    });

    const edit = button("Set countdown", "wg-cd-edit");
    const form = element("form", "wg-cd-form");
    form.hidden = true;

    const nameLabel = element("label", "", "Event");
    const nameInput = element("input");
    nameInput.name = "event";
    nameInput.maxLength = 60;
    nameInput.placeholder = "What are you waiting for?";
    nameInput.value = widget.eventName || "";
    nameLabel.appendChild(nameInput);

    const dateLabel = element("label", "", "Date and time");
    const dateInput = element("input");
    dateInput.type = "datetime-local";
    dateInput.name = "target";
    dateInput.required = true;
    dateInput.value = widget.targetDate ? localDateTimeValue(widget.targetDate) : "";
    dateLabel.appendChild(dateInput);

    const save = element("button", "", "Save countdown");
    save.type = "submit";
    form.append(nameLabel, dateLabel, save);
    root.append(eventName, display, edit, form);

    function render() {
        const target = widget.targetDate ? new Date(widget.targetDate).getTime() : NaN;
        if (!Number.isFinite(target)) {
            eventName.textContent = "Choose a date to start.";
            display.hidden = true;
            form.hidden = false;
            edit.hidden = true;
            return;
        }

        display.hidden = false;
        edit.hidden = false;
        form.hidden = true;
        edit.textContent = "Edit";
        const difference = target - Date.now();
        eventName.textContent = widget.eventName || "Countdown";

        if (difference <= 0) {
            parts.forEach(part => { values[part].textContent = part === "days" ? "0" : "00"; });
            eventName.textContent = (widget.eventName || "Your event") + " is here!";
            return;
        }

        const remaining = Math.floor(difference / 1000);
        const units = {
            days: Math.floor(remaining / 86400),
            hours: Math.floor(remaining % 86400 / 3600),
            minutes: Math.floor(remaining % 3600 / 60),
            seconds: remaining % 60
        };
        Object.entries(units).forEach(([part, value]) => {
            values[part].textContent = part === "days" ? String(value) : String(value).padStart(2, "0");
        });
    }

    edit.addEventListener("click", () => {
        form.hidden = !form.hidden;
        if (!form.hidden) nameInput.focus();
    });

    form.addEventListener("submit", event => {
        event.preventDefault();
        if (!dateInput.value) {
            dateInput.focus();
            return;
        }
        const target = new Date(dateInput.value);
        if (Number.isNaN(target.getTime())) {
            dateInput.setCustomValidity("Choose a valid date and time.");
            dateInput.reportValidity();
            return;
        }
        dateInput.setCustomValidity("");
        widget.eventName = nameInput.value.trim() || "Countdown";
        widget.targetDate = target.toISOString();
        persist();
        render();
    });
    dateInput.addEventListener("input", () => dateInput.setCustomValidity(""));

    render();
    const timer = window.setInterval(render, 1000);
    return () => window.clearInterval(timer);
}

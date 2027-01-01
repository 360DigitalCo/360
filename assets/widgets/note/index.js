import { element, safeRead, safeWrite } from "../shared.js";

export function mount({ root, widget }) {
    const key = "360_widget_note_" + widget.id;
    const textarea = element("textarea", "wg-note-area");
    textarea.placeholder = "Write something to remember…";
    textarea.maxLength = 1200;
    textarea.setAttribute("aria-label", "Widget note");
    textarea.value = safeRead(key, widget.text || "");
    const status = element("div", "wg-note-status", "Saved on this device");
    root.style.padding = "0";
    root.append(textarea, status);

    let timer = null;
    function save() {
        timer = null;
        status.textContent = safeWrite(key, textarea.value)
            ? "Saved on this device"
            : "Could not save in this browser";
    }

    textarea.addEventListener("input", () => {
        status.textContent = "Saving…";
        window.clearTimeout(timer);
        timer = window.setTimeout(save, 300);
    });

    return () => {
        window.clearTimeout(timer);
        if (textarea.value !== safeRead(key, "")) safeWrite(key, textarea.value);
    };
}

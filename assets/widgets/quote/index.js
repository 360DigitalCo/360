import { element, button } from "../shared.js";

const QUOTES = [
    ["The secret of getting ahead is getting started.", "Mark Twain"],
    ["It does not matter how slowly you go, as long as you do not stop.", "Confucius"],
    ["Build. Break. Learn. Repeat.", "360"],
    ["Simplicity is the soul of efficiency.", "Austin Freeman"],
    ["Make it work, make it right, make it fast.", "Kent Beck"],
    ["Every expert was once a beginner.", "Helen Hayes"],
    ["Progress, not perfection.", "Unknown"],
    ["The best way to predict the future is to create it.", "Peter Drucker"],
    ["Focus is the art of knowing what to ignore.", "Unknown"],
    ["Small steps every day lead to big results.", "Unknown"],
    ["Discipline is the bridge between goals and accomplishment.", "Jim Rohn"],
    ["Great things are done by a series of small things brought together.", "Vincent van Gogh"]
];

export function mount({ root, widget, persist }) {
    if (!Number.isInteger(widget.quoteIndex)) {
        widget.quoteIndex = new Date().getDate() % QUOTES.length;
    } else {
        widget.quoteIndex = ((widget.quoteIndex % QUOTES.length) + QUOTES.length) % QUOTES.length;
    }

    const mark = element("div", "wg-quote-mark", "“");
    const text = element("div", "wg-quote-text");
    const footer = element("div", "wg-quote-footer");
    const author = element("div", "wg-quote-author");
    const next = button("Another quote", "wg-quote-next");
    footer.append(author, next);
    root.append(mark, text, footer);

    function render() {
        const quote = QUOTES[widget.quoteIndex % QUOTES.length];
        text.textContent = quote[0];
        author.textContent = quote[1];
    }

    next.addEventListener("click", () => {
        widget.quoteIndex = (widget.quoteIndex + 1) % QUOTES.length;
        persist();
        render();
    });

    render();
}

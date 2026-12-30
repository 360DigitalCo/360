/* ============================================================
   360 — PINNED WIDGET BOARD
   Widget implementations are lazy-loaded from /assets/widgets/.
   A module is shared by type; mount() creates independent state
   for every visible instance of that type.
   ============================================================ */
(function () {
    "use strict";

    const STORAGE_KEY = "360_widgets_v3";
    const WIDGET_MODULES = {
        clock: "/assets/widgets/clock/index.js",
        weather: "/assets/widgets/weather/index.js",
        note: "/assets/widgets/note/index.js",
        notes: "/assets/widgets/notes/index.js",
        stocks: "/assets/widgets/stocks/index.js",
        countdown: "/assets/widgets/countdown/index.js",
        quote: "/assets/widgets/quote/index.js",
        news: "/assets/widgets/news/index.js",
        todo: "/assets/widgets/todo/index.js",
        calendar: "/assets/widgets/calendar/index.js",
        pomodoro: "/assets/widgets/pomodoro/index.js",
        currency: "/assets/widgets/currency/index.js",
        rss: "/assets/widgets/rss/index.js"
    };

    const WIDGET_TYPES = {
        clock: { label: "Clock", description: "Time, date and greeting.", icon: "clock", width: 240, height: 175 },
        weather: { label: "Weather", description: "Current conditions near you.", icon: "weather", width: 270, height: 220 },
        note: { label: "Note", description: "A private scratchpad on this device.", icon: "note", width: 260, height: 220 },
        notes: { label: "My Notes", description: "Your latest saved 360Notes.", icon: "notes", width: 300, height: 250 },
        stocks: { label: "Stocks", description: "Live market quotes from 360 Stocks.", icon: "stocks", width: 340, height: 285 },
        countdown: { label: "Countdown", description: "Count down to a date that matters.", icon: "countdown", width: 290, height: 220 },
        quote: { label: "Quote", description: "A thought for the day.", icon: "quote", width: 270, height: 200 },
        news: { label: "News", description: "Latest headlines from BBC News.", icon: "news", width: 310, height: 300 },
        todo: { label: "To-Do", description: "A checklist saved on this device.", icon: "todo", width: 270, height: 280 },
        calendar: { label: "Calendar", description: "Browse dates and select a day.", icon: "calendar", width: 280, height: 315 },
        pomodoro: { label: "Pomodoro", description: "A persistent focus timer with breaks.", icon: "timer", width: 270, height: 250 },
        currency: { label: "Currency", description: "Convert with live exchange rates.", icon: "currency", width: 285, height: 250 },
        rss: { label: "RSS Feed", description: "Follow any RSS or Atom feed.", icon: "rss", width: 320, height: 300 }
    };

    const ICON_PATHS = {
        clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
        weather: "M20 16a5 5 0 0 0-4-8.8A6 6 0 1 0 6 17h12",
        note: "M5 3h10l4 4v14H5zM15 3v5h4M8 12h8M8 16h8",
        notes: "M4 4h16v16H4zM8 8h8M8 12h8M8 16h5",
        stocks: "M4 19V5m0 14h16M7 15l4-4 3 2 5-7",
        countdown: "M6 3h12M6 21h12M7 3c0 4 5 5 5 9s-5 5-5 9m10-18c0 4-5 5-5 9s5 5 5 9",
        quote: "M5 5h14v11H9l-4 3zM8 9h8M8 12h5",
        news: "M4 4h16v16H4zM8 8h8M8 12h8M8 16h5",
        todo: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2",
        calendar: "M4 5h16v15H4zM8 3v4M16 3v4M4 9h16",
        timer: "M12 8v4l3 2M9 2h6M12 2v3M20 8l-2 2M12 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z",
        currency: "M4 8h14l-3-3m5 11H6l3 3",
        rss: "M5 19h.01M5 12a7 7 0 0 1 7 7M5 5a14 14 0 0 1 14 14",
        close: "M6 6l12 12M18 6 6 18"
    };

    const moduleCache = new Map();
    const disposers = new Map();
    let topZIndex = 40;

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = text;
        return node;
    }

    function icon(name) {
        const path = ICON_PATHS[name] || ICON_PATHS.note;
        return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + path + '"></path></svg>';
    }

    function isMobile() {
        return window.matchMedia("(max-width: 640px)").matches;
    }

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function loadWidgets() {
        try {
            const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
            if (!Array.isArray(stored)) return [];
            const seen = new Set();
            return stored.filter(widget => {
                if (!widget || !widget.id || !widget.type) return false;
                if (widget.type === "time") widget.type = "clock";
                if (!WIDGET_MODULES[widget.type] || seen.has(String(widget.id))) return false;
                seen.add(String(widget.id));
                return true;
            });
        } catch (error) {
            return [];
        }
    }

    function saveWidgets(widgets) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(widgets));
            return true;
        } catch (error) {
            console.warn("360 widgets could not be saved in this browser.", error);
            return false;
        }
    }

    function uid() {
        return "w_" + Date.now() + "_" + Math.random().toString(36).slice(2, 9);
    }

    function setDefaultPosition(widget, index) {
        const definition = WIDGET_TYPES[widget.type];
        const width = Math.min(definition.width, Math.max(190, window.innerWidth - 32));
        const columns = Math.max(1, Math.floor((window.innerWidth - 32) / (width + 16)));
        const column = index % columns;
        const row = Math.floor(index / columns);
        widget.width = Number(widget.width) || width;
        widget.height = Number(widget.height) || definition.height;
        widget.x = 16 + column * (width + 16);
        widget.y = 88 + row * (widget.height + 14);
        if (widget.y + widget.height > window.innerHeight - 12) {
            widget.y = Math.max(76, window.innerHeight - widget.height - 76);
            widget.x = Math.min(widget.x, Math.max(8, window.innerWidth - widget.width - 8));
        }
    }

    function loadWidgetModule(type) {
        const path = WIDGET_MODULES[type];
        if (!path) return Promise.reject(new Error("This widget is not available."));
        if (!moduleCache.has(type)) {
            const pending = import(path).catch(error => {
                moduleCache.delete(type);
                throw error;
            });
            moduleCache.set(type, pending);
        }
        return moduleCache.get(type);
    }

    function createWidgetCard(widget, board, persist, removeWidget) {
        const definition = WIDGET_TYPES[widget.type];
        const card = element("section", "home-widget");
        card.dataset.id = widget.id;
        card.dataset.type = widget.type;
        card.setAttribute("aria-label", definition.label + " widget");

        const width = clamp(Number(widget.width) || definition.width, 190, Math.max(190, window.innerWidth - 24));
        const height = clamp(Number(widget.height) || definition.height, 140, Math.max(140, window.innerHeight - 88));
        widget.width = width;
        widget.height = height;
        widget.x = clamp(Number(widget.x) || 8, 8, Math.max(8, window.innerWidth - width - 8));
        widget.y = clamp(Number(widget.y) || 76, 72, Math.max(72, window.innerHeight - height - 8));

        card.style.left = widget.x + "px";
        card.style.top = widget.y + "px";
        card.style.width = width + "px";
        card.style.height = height + "px";

        const header = element("div", "home-widget-header");
        header.title = "Drag to move";
        const widgetIcon = element("span", "home-widget-icon");
        widgetIcon.innerHTML = icon(definition.icon);
        const title = element("span", "home-widget-title", widget.title || definition.label);
        const close = element("button", "home-widget-close");
        close.type = "button";
        close.title = "Remove widget";
        close.setAttribute("aria-label", "Remove " + (widget.title || definition.label));
        close.innerHTML = icon("close");
        header.append(widgetIcon, title, close);

        const body = element("div", "home-widget-body");
        body.setAttribute("aria-label", definition.label + " content");
        const resize = element("button", "home-widget-resizer");
        resize.type = "button";
        resize.title = "Drag or use arrow keys to resize";
        resize.setAttribute("aria-label", "Resize " + definition.label + " widget");
        card.append(header, body, resize);
        board.appendChild(card);

        let removed = false;
        function removeNow() {
            if (removed) return;
            removed = true;
            const dispose = disposers.get(widget.id);
            if (dispose) {
                try { dispose(); } catch (error) { console.warn("Widget cleanup failed.", error); }
                disposers.delete(widget.id);
            }
            removeWidget(widget.id);
            card.remove();
        }

        close.addEventListener("click", event => {
            event.stopPropagation();
            card.classList.add("is-removing");
            window.setTimeout(removeNow, 200);
        });

        makeDraggable(card, header, widget, persist);
        makeResizable(card, resize, widget, persist);

        loadWidgetModule(widget.type).then(module => {
            if (removed || !card.isConnected) return;
            if (!module || typeof module.mount !== "function") {
                throw new Error("The widget module does not export mount().");
            }
            const dispose = module.mount({
                root: body,
                widget,
                persist
            });
            if (typeof dispose === "function") {
                if (removed || !card.isConnected) dispose();
                else disposers.set(widget.id, dispose);
            }
        }).catch(error => {
            if (removed || !body.isConnected) return;
            console.error("360 widget failed to load:", widget.type, error);
            body.replaceChildren(element("div", "wg-widget-message", "This widget could not be loaded."));
            const retry = element("button", "wg-widget-retry", "Try again");
            retry.type = "button";
            retry.addEventListener("click", () => {
                body.replaceChildren(element("div", "wg-widget-message", "Loading widget…"));
                loadWidgetModule(widget.type).then(module => {
                    if (!body.isConnected || removed) return;
                    const dispose = module.mount({
                        root: body,
                        widget,
                        persist
                    });
                    if (typeof dispose === "function") disposers.set(widget.id, dispose);
                }).catch(() => {
                    if (body.isConnected) body.replaceChildren(element("div", "wg-widget-message", "The widget is still unavailable. Reload the page to try again."));
                });
            });
            body.appendChild(retry);
        });

        return card;
    }

    function makeDraggable(card, header, widget, persist) {
        let dragging = false;
        let startX = 0;
        let startY = 0;
        let originX = 0;
        let originY = 0;

        header.addEventListener("pointerdown", event => {
            if (isMobile() || event.target.closest("button,a,input,textarea,select")) return;
            if (event.pointerType === "mouse" && event.button !== 0) return;
            dragging = true;
            startX = event.clientX;
            startY = event.clientY;
            originX = widget.x;
            originY = widget.y;
            card.style.zIndex = String(++topZIndex);
            card.classList.add("is-dragging");
            header.setPointerCapture(event.pointerId);
        });

        header.addEventListener("pointermove", event => {
            if (!dragging) return;
            widget.x = clamp(originX + event.clientX - startX, 8, Math.max(8, window.innerWidth - card.offsetWidth - 8));
            widget.y = clamp(originY + event.clientY - startY, 72, Math.max(72, window.innerHeight - card.offsetHeight - 8));
            card.style.left = widget.x + "px";
            card.style.top = widget.y + "px";
        });

        function finish() {
            if (!dragging) return;
            dragging = false;
            card.classList.remove("is-dragging");
            persist();
        }

        header.addEventListener("pointerup", finish);
        header.addEventListener("pointercancel", finish);
        header.addEventListener("lostpointercapture", finish);
    }

    function makeResizable(card, handle, widget, persist) {
        let resizing = false;
        let startX = 0;
        let startY = 0;
        let startWidth = 0;
        let startHeight = 0;

        handle.addEventListener("pointerdown", event => {
            if (isMobile()) return;
            if (event.pointerType === "mouse" && event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            resizing = true;
            startX = event.clientX;
            startY = event.clientY;
            startWidth = card.offsetWidth;
            startHeight = card.offsetHeight;
            card.style.zIndex = String(++topZIndex);
            card.classList.add("is-resizing");
            handle.setPointerCapture(event.pointerId);
        });

        handle.addEventListener("pointermove", event => {
            if (!resizing) return;
            widget.width = clamp(startWidth + event.clientX - startX, 190, Math.max(190, window.innerWidth - widget.x - 8));
            widget.height = clamp(startHeight + event.clientY - startY, 140, Math.max(140, window.innerHeight - widget.y - 8));
            card.style.width = widget.width + "px";
            card.style.height = widget.height + "px";
        });

        function finish() {
            if (!resizing) return;
            resizing = false;
            card.classList.remove("is-resizing");
            persist();
        }

        handle.addEventListener("pointerup", finish);
        handle.addEventListener("pointercancel", finish);
        handle.addEventListener("lostpointercapture", finish);
        handle.addEventListener("keydown", event => {
            if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
            event.preventDefault();
            const step = event.shiftKey ? 48 : 16;
            if (event.key === "ArrowLeft") widget.width = Math.max(190, widget.width - step);
            if (event.key === "ArrowRight") widget.width = Math.min(window.innerWidth - widget.x - 8, widget.width + step);
            if (event.key === "ArrowUp") widget.height = Math.max(140, widget.height - step);
            if (event.key === "ArrowDown") widget.height = Math.min(window.innerHeight - widget.y - 8, widget.height + step);
            card.style.width = widget.width + "px";
            card.style.height = widget.height + "px";
            persist();
        });
    }

    function setupPicker() {
        const picker = document.getElementById("widgetPicker");
        const pickerList = document.getElementById("widgetPickerList");
        const addButton = document.getElementById("widgetAddToggle");
        const closeButton = document.getElementById("widgetPickerClose");
        const board = document.getElementById("widgetBoard");
        const area = document.getElementById("widgetArea");
        if (!picker || !pickerList || !addButton || !board || !area) return;

        let widgets = loadWidgets();

        function persist() {
            saveWidgets(widgets);
            area.classList.toggle("has-widgets", widgets.length > 0);
        }

        function removeWidget(id) {
            widgets = widgets.filter(widget => widget.id !== id);
            persist();
        }

        function openPicker(open, restoreFocus) {
            picker.hidden = !open;
            addButton.setAttribute("aria-expanded", String(open));
            if (open) pickerList.querySelector("button")?.focus();
            else if (restoreFocus) addButton.focus();
        }

        function addWidget(type) {
            const definition = WIDGET_TYPES[type];
            if (!definition) return;
            const widget = {
                id: uid(),
                type,
                title: definition.label,
                width: definition.width,
                height: definition.height
            };
            if (type === "stocks") widget.tickers = ["AAPL", "GOOGL", "MSFT"];
            if (type === "currency") {
                widget.baseCurrency = "USD";
                widget.amount = "1";
            }
            if (type === "rss") widget.feedUrl = "https://feeds.bbci.co.uk/news/rss.xml";
            if (type === "news") widget.feedUrl = "https://feeds.bbci.co.uk/news/rss.xml";
            if (type === "pomodoro") {
                widget.workMin = 25;
                widget.breakMin = 5;
                widget.timerState = { phase: "focus", remainingSeconds: 1500, endsAt: null };
            }
            if (type === "calendar") {
                const today = new Date();
                widget.selectedDate = [
                    today.getFullYear(),
                    String(today.getMonth() + 1).padStart(2, "0"),
                    String(today.getDate()).padStart(2, "0")
                ].join("-");
            }
            setDefaultPosition(widget, widgets.length);
            widgets.push(widget);
            persist();
            createWidgetCard(widget, board, persist, removeWidget);
            openPicker(false, false);
        }

        function renderPicker() {
            pickerList.replaceChildren();
            Object.entries(WIDGET_TYPES).forEach(([type, definition]) => {
                const button = element("button", "widget-picker-item");
                button.type = "button";
                const widgetIcon = element("span", "widget-picker-icon");
                widgetIcon.innerHTML = icon(definition.icon);
                const copy = element("span", "widget-picker-copy");
                copy.append(
                    element("strong", "", definition.label),
                    element("small", "", definition.description)
                );
                button.append(widgetIcon, copy);
                button.addEventListener("click", () => addWidget(type));
                pickerList.appendChild(button);
            });
        }

        function renderAll() {
            board.replaceChildren();
            widgets.forEach(widget => createWidgetCard(widget, board, persist, removeWidget));
            area.classList.toggle("has-widgets", widgets.length > 0);
        }

        addButton.addEventListener("click", () => openPicker(picker.hidden, false));
        closeButton.addEventListener("click", () => openPicker(false, true));
        document.addEventListener("pointerdown", event => {
            if (!picker.hidden && !event.target.closest("#widgetDock")) openPicker(false, false);
        });
        document.addEventListener("keydown", event => {
            if (event.key === "Escape" && !picker.hidden) openPicker(false, true);
        });

        window.addEventListener("resize", () => {
            if (isMobile()) return;
            widgets.forEach(widget => {
                const card = Array.from(board.children).find(item => item.dataset.id === widget.id);
                if (!card) return;
                widget.x = clamp(widget.x, 8, Math.max(8, window.innerWidth - card.offsetWidth - 8));
                widget.y = clamp(widget.y, 72, Math.max(72, window.innerHeight - card.offsetHeight - 8));
                card.style.left = widget.x + "px";
                card.style.top = widget.y + "px";
            });
            persist();
        });

        renderPicker();
        renderAll();
    }

    function boot() {
        if (window.__360PinnedWidgetsLoaded) return;
        window.__360PinnedWidgetsLoaded = true;
        setupPicker();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot, { once: true });
    } else {
        boot();
    }
})();

# Homepage widgets

Each widget type has its own folder and entry module:

- `clock/`
- `weather/`
- `note/`
- `notes/`
- `stocks/`
- `countdown/`
- `quote/`
- `news/`
- `todo/`
- `calendar/`
- `pomodoro/`
- `currency/`
- `rss/`

The homepage controller in `assets/js/widgets.js` imports a widget module when its type is first needed. The browser caches that module. Every card then calls the module's `mount({ root, widget, persist })` function independently, so multiple copies of the same type have their own DOM, state and storage key.

A module should return a cleanup function when it starts timers, pending requests or other work that needs to stop when its card is removed. Use `assets/widgets/shared.js` for common DOM, storage, request and feed helpers.

When adding a widget, add its folder and `index.js`, then register the module, picker metadata and icon in `assets/js/widgets.js`. Add its styles to the pinned-widget section in `assets/css/home.css`. Keep existing `360_widgets_v3` layout data and per-widget storage keys compatible.

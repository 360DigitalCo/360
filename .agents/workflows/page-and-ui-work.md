# Page and UI workflow

Use this for new pages, redesigns, component changes, responsive work and visual bug fixes.

## 1. Find the real page and shell

- Identify the exact route and page file.
- Read its current HTML head, CSS and script references.
- Trace shared components and page-specific modules.
- Compare a maintained page with a similar purpose.
- Read .templates/README.md before choosing a starter.

## 2. Choose the correct template

- .templates/pageTemplate.html: standard pages, documentation, settings-style content and utilities.
- .templates/appTemplate.html: apps with their own workspace layout and shared 360 shell.
- .templates/fullScreenTemplate.html: maps, editors, games, canvases and tools that need most of the viewport.
- .templates/NAV_SNIPPET.html: shared body chrome for an existing page that already owns its head and scripts.

Follow the template README for CSS/JS order, required IDs, sidebar slot behavior and root-relative paths. Do not manually rebuild the injected sidebar.

## 3. Follow the 360 identity

Read .agents/design-system/DESIGN-RULES.md and UX-QUALITY.md. Initialize .agents/design-system/reference/ and inspect the relevant original design rules and screenshots.

- Use shared theme tokens such as --bg, --bgd, --txt, --txtd, --mut, --mutd, --a, --a2 and --br.
- Do not hardcode the default accent; users can change the theme.
- Use Didact Gothic and self-hosted fonts. Do not add Google Fonts or remote icon-font dependencies.
- Use inline outline SVG for interface icons, not emoji or icon fonts.
- Reuse the component naming grammar and style/shape attributes already documented.
- Scope page CSS under the page root. Do not add global resets or replace shared body styling.
- Avoid generic visual conventions by default. Each control, label, layout and transition needs a product reason.

## 4. Preserve behavior

Keep shared navigation, auth, theme preferences, settings, cursor, cookie notice and mobile navigation unless the task changes them. Keep feature behavior in page-specific modules. Check callers before changing APIs, database schema, storage keys or routes. Provide loading, error, empty and success states.

## 5. Accessibility and responsive behavior

Use semantic HTML and native controls first. Provide labels and accessible names; icon-only buttons need an aria-label. Preserve keyboard focus and tab order. Do not communicate status with color alone. Respect reduced motion and touch target sizes. Test desktop and narrow phone layouts; the design rules use 640px as the main phone breakpoint.

## 6. Visual verification

When browser preview and screenshot tools are available, capture desktop and phone layouts, check light and dark themes, compare with the matching 360 reference, inspect relevant states, check overflow and fixed elements, and review console/network errors.

If the environment cannot render the page, say that visual verification was not performed. Do not describe code inspection as screenshot verification.

## 7. Finish

Inspect the full diff, remove debug output, verify asset paths, run relevant checks and record what was checked. Complete the AI disclosure in the PR whenever AI contributed.
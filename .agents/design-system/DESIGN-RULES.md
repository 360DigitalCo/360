# 360 visual identity

360 has an existing, user-customizable visual identity. Do not replace it with the default look of a third-party UI kit or a generic dashboard theme.

## Core rules

- Use the locally served Didact Gothic font stack and system fallbacks. Do not add remote Google Fonts.
- Use shared theme variables: --bg, --bgd, --txt, --txtd, --mut, --mutd, --a, --a2 and --br. Do not hardcode the default accent into new components.
- The main action may use the shared accent gradient: linear-gradient(120deg, var(--a), var(--a2)). Do not turn every heading, card or surface into a gradient.
- Use inline outline SVG for interface icons. Do not use emoji as UI icons or introduce remote icon fonts.
- Use semantic elements and existing component/class naming before adding custom CSS.
- Support light/dark theme and user-selected accent colors.
- Respect keyboard access, visible focus, reduced motion, responsive widths and touch targets.

## Two established visual modes

Signature is the 360 identity: soft, rounded, mostly flat, pill navigation and a gradient on the main action. Use it for home/search/new-tab/welcome/marketing surfaces, the shared app shell, app launcher, confirmations and loading states.

Workbench is for task-focused work surfaces: lists, forms, tables, settings and account management. It uses structured rows, outlined fields and restrained card depth.

Dialogs, menus, loaders, toasts and the cookie bar keep the Signature treatment. A Workbench screen still uses 360 colors, typography and main-action treatment. Keep each component consistent. Use existing data-style and data-shape controls when supported by current CSS; do not improvise a new styling system.

## Layout and components

- Use established dimensions and component rules in assets/css/main.css and .templates/.
- Use the existing spacing rhythm and corner treatments rather than inventing styles.
- Use one clear primary action per screen or task region.
- Keep buttons and fields aligned and consistently sized.
- Prefer specific action labels over generic OK or Submit.
- Use cards when grouping information or actions improves scanning; do not wrap every element in the same card.
- Keep page CSS scoped to the page root. Do not overwrite shared body styles or reset the entire application.
- Keep the shared app shell and choose the template that matches the page purpose.

## Legacy code

The repository contains pages with different ages and inconsistent styling. Existing code is evidence of behavior, not automatic approval to copy it. Clean up legacy inconsistencies only when directly related and safe to fix. Do not turn a focused request into an unrelated redesign.

Read UX-QUALITY.md for interaction and product-quality rules. These standards apply to human contributors as well as AI agents.
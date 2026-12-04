# 360 interaction and product-design quality

Good interface work is not a collection of fashionable components. Each element should help a person understand where they are, what they can do and what happens next. These rules apply to humans and AI agents alike.

## Make controls communicate the real action

- Icons must match the action and the actual interaction. A menu that opens upward should not display a downward arrow as though it opens below. Choose an icon that reflects the real direction, state or function, or omit it when it adds no information.
- Do not use an icon as decoration when it looks like an affordance. A chevron, arrow, plus, external-link mark or disclosure indicator must correspond to real behavior.
- Icon-only controls need an accessible name and a useful hit target. Use the 360 inline SVG style and theme-aware currentColor.
- Keep the visual state and actual interaction in sync.

## Show only information that helps the current task

- Do not add content to a popover, menu or dialog merely because other products display it.
- Avoid repeating information already visible in the surrounding interface.
- Do not expose personal data, including an email address, in a popover unless it is needed to identify an account or complete the action. Prefer a clear account label and relevant actions.
- Remove decorative metadata, repeated headings, generic helper copy and empty labels that do not help a decision.
- Consider privacy and data minimization. Less information is not automatically better; relevant information is better.

## Use natural controls for data entry

- Prefer one accessible date picker or native date input over separate month, day and year dropdowns.
- Use an appropriate calendar control for date selection and support keyboard navigation, clear labels, sensible range limits and mobile input.
- For date ranges, make start and end values clear and prevent impossible ranges. Do not add a large custom calendar when a native control meets the need.
- Choose controls based on the data: searchable selection for long lists, radio groups for a small exclusive set, checkboxes for independent options, and text fields for free-form input.

## Teach through the product

- Prefer contextual, interactive onboarding over static slides that only describe features.
- Let people perform the real task using an example, preview, guided first action, inline hint or focused walkthrough connected to the actual control.
- Explain a feature when it becomes relevant. Keep guidance short, optional where possible and easy to dismiss or revisit.
- Do not block the main task without a clear reason. Never claim a user completed an action they have not performed.
- Make empty states useful: explain what belongs here and provide the next meaningful action.

## Build a connected product, not isolated destinations

- The sidebar is useful for major areas, but should not be the only way to discover related features.
- Add contextual links when a real workflow connects features: related content, next steps, shared objects, back links, breadcrumbs or in-context actions.
- Keep routes and deep links stable so people can move between related tasks and return to context.
- Do not add artificial links just to make the app appear interconnected.
- Preserve shared 360 navigation, account controls and mobile navigation when using app templates.

## Keep the 360 identity instead of copying a familiar software aesthetic

The existing theme, templates and components are the design authority. Do not make a new page look like a generic SaaS dashboard merely because that pattern is common.

- Do not default to purple/indigo gradient accents. Use the active 360 theme tokens; gradients are reserved for the established main-action treatment and limited uses in the design rules.
- Do not replace Didact Gothic with a fashionable display font or a generic safe choice such as Space Grotesk merely to make a page feel modern. Use the site's locally served font and established type scale.
- Do not make every section an identical rounded card, put every page into the same predictable dashboard grid, or add shadows and borders without a hierarchy or grouping reason.
- Do not copy another product's signature layout or Linear-like visual language. Tailwind CSS and shadcn/ui do not define the 360 design; using a framework does not mean adopting its default aesthetic.
- Avoid generic corporate taglines and abstract jargon. Use specific labels and copy that explain what a feature does, what information it contains or why an action matters.
- These are not absolute bans on a color, typeface or layout. A different choice needs a real product or accessibility reason, must remain compatible with 360 theming and should be explained in the PR.

## Examples already in this repository

Use examples from the actual 360 project rather than unrelated product galleries:

| What to study | Source files | What they demonstrate |
|---|---|---|
| Main site identity | index.html, assets/css/main.css | Site typography, theme tokens, search-first hierarchy and shared shell |
| Standard page structure | .templates/pageTemplate.html, .templates/docsTemplate.html | Existing page width, spacing, metadata and shared navigation |
| App/workspace structure | .templates/appTemplate.html, apps.html | Shared shell around a focused app surface |
| Full-screen tool | .templates/fullScreenTemplate.html | A tool layout that genuinely needs the viewport |
| Component behavior | .templates/buttonTemplate.html, confirmationTemplate.html, dropdownTemplate.html, loadingTemplate.html | Existing action, confirmation, menu and loading patterns |
| Shared navigation and behavior | assets/js/main.js, assets/js/mobile-nav.js | How global navigation and the mobile experience are provided |

The root .templates/README.md documents actual stylesheet/script order and required shell elements. Start there before copying any template.

## Design review checklist

1. Does each icon accurately describe the action and direction?
2. Is all visible content useful in context, and is personal data minimized?
3. Is the input control natural for the data being entered?
4. Does onboarding let the person do something rather than only read?
5. Can related work be discovered without returning to the sidebar every time?
6. Does the page clearly belong to 360 in light and dark mode?
7. Are typography, color, spacing, shape and motion consistent with existing rules?
8. Are controls keyboard accessible and usable on a phone?
9. Was the page rendered and visually checked, or is verification outstanding?

These are quality checks, not a demand to add more UI. Often the right improvement is removing a redundant label, misleading icon or unnecessary step.
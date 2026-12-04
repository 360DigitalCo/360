# 360 design guidance

This folder combines a concise 360-specific guide with the full original design reference.

- DESIGN-RULES.md: project-facing rules for the live 360 site, themes, fonts, components and templates.
- UX-QUALITY.md: purposeful controls, useful content, onboarding, connected navigation and product-specific design decisions.
- reference/: the complete 360DigitalCo/Design repository as a Git submodule, including the original DESIGN-RULES.md, README, LICENSE and screenshots.

Initialize the reference with `git submodule update --init .agents/design-system/reference`. Keep the upstream reference intact; add 360-specific guidance here rather than editing upstream materials to hide differences.

For implementation details, the live CSS and real page templates remain authoritative. Use .templates/README.md and inspect the actual page dependencies.
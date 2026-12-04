# Design guidance source

The original design repository is included as a Git submodule at .agents/design-system/reference/, sourced from https://github.com/360DigitalCo/Design. It preserves the upstream DESIGN-RULES.md, README, LICENSE and original design screenshots. The submodule is pinned to a specific commit so the reference does not change silently.

Initialize it with:

```bash
git submodule update --init .agents/design-system/reference
```

The 360-specific rules in this folder are a practical companion to that reference, not a replacement for it. They are grounded in live 360 source files, especially assets/css/main.css, assets/js/main.js and the real starter templates in .templates/. Those source files are authoritative for implementation details.

Do not duplicate .editorconfig, page templates or page source files in this folder. Read and use the originals in their existing repository locations.
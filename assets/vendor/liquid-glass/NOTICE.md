# Liquid Glass UI attribution

360 Liquid Glass uses the `GlassLayer` rendering component from [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass), by Bilal Abdullah Gürşen.

- Upstream revision: `ce60ac1563d41a28db965233eeb793e6608b7774`
- License: MIT. See `LICENSE` in this directory.
- The upstream `GlassLayer`, WebGL engine and DOM snapshot implementation are imported from the pinned upstream revision through esm.sh. They are not reimplemented or modified by this integration.
- `assets/js/liquid-glass-runtime.js` is 360-specific integration code that mounts the upstream component onto existing 360 HTML surfaces. The `gallium.js` filename and legacy Gallium API/storage key remain for compatibility with existing pages and settings sync.

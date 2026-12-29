/*
 * 360 Liquid Glass integration.
 * The rendering engine is imported unchanged from Bilal Abdullah Gürşen's
 * MIT-licensed Liquid Glass UI repository at a pinned commit. This file only
 * connects its GlassLayer primitive to 360's existing HTML surfaces.
 */
import { createElement, Fragment } from "https://esm.sh/react@19.2.8";
import { createPortal, flushSync } from "https://esm.sh/react-dom@19.2.8?deps=react@19.2.8";
import { createRoot } from "https://esm.sh/react-dom@19.2.8/client?deps=react@19.2.8";
import { GlassLayer } from "https://esm.sh/gh/bilalgursen/liquid-glass@ce60ac1563d41a28db965233eeb793e6608b7774/src/components/liquid-glass/glass-layer.tsx?deps=react@19.2.8";

const SURFACE_SELECTOR = [
    ".sidebar",
    ".settings-panel",
    ".chat-left",
    ".chat-header",
    ".search-bar-strip",
    ".st-topbar",
    ".st-sidebar",
    ".st-card",
    ".result-card",
    ".game-card",
    ".stat-card",
    ".news-card",
    ".notes-card",
    ".docs-card",
    ".vids-card",
    ".rp-card",
    ".extra-card",
    ".infobox",
    ".knowledge-panel",
    ".paa-section",
    ".translator-box",
    ".ai-bubble.assistant",
    "#quoteCard",
    "#weatherContent",
    "#ai-output",
    "#shortResult",
    ".auth-box",
    ".modal-box",
    "#profile-popup",
    "#suggestions-dropdown",
    ".emoji-picker"
].join(",");

const MAX_SURFACES = 12;
const GLASS_PROPS = Object.freeze({
    material: "clear",
    tint: 0.24,
    blur: 1.5,
    swell: false,
    pull: false,
    optics: Object.freeze({ cursorLight: false })
});

let active = false;
let root = null;
let rootContainer = null;
let observer = null;
let readyListener = null;
let renderFrame = 0;
let nextSurfaceId = 0;
const surfaces = new Map();

function hasManagedAncestor(element) {
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (surfaces.has(parent) || parent.hasAttribute("data-glass-host")) return true;
    }
    return false;
}

function canUseSurface(element) {
    if (!(element instanceof HTMLElement)) return false;
    if (!element.isConnected || element.hasAttribute("data-glass-host")) return false;
    if (hasManagedAncestor(element)) return false;

    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") return false;
    if (style.backgroundImage && style.backgroundImage !== "none") return false;

    const rect = element.getBoundingClientRect();
    return rect.width >= 64 && rect.height >= 32;
}

function releaseSurface(element) {
    if (!surfaces.has(element)) return false;
    surfaces.delete(element);
    element.removeAttribute("data-glass-host");
    element.classList.remove("liquid-glass-surface");
    return true;
}

function registerSurface(element) {
    if (surfaces.has(element) || !canUseSurface(element)) return false;

    // A newly-created parent surface replaces any already-managed child surfaces.
    let changed = false;
    for (const child of [...surfaces.keys()]) {
        if (element.contains(child)) changed = releaseSurface(child) || changed;
    }

    if (surfaces.size >= MAX_SURFACES) return changed;
    surfaces.set(element, ++nextSurfaceId);
    element.setAttribute("data-glass-host", "");
    element.classList.add("liquid-glass-surface");
    return true;
}

function registerSubtree(node) {
    if (!(node instanceof Element)) return false;
    const candidates = [];
    if (node.matches(SURFACE_SELECTOR)) candidates.push(node);
    candidates.push(...node.querySelectorAll(SURFACE_SELECTOR));

    let changed = false;
    for (const candidate of candidates) {
        changed = registerSurface(candidate) || changed;
    }
    return changed;
}

function renderSurfaces() {
    if (!root) return;
    const portals = [];
    for (const [element, id] of surfaces) {
        portals.push(createPortal(createElement(GlassLayer, GLASS_PROPS), element, String(id)));
    }
    root.render(createElement(Fragment, null, ...portals));
}

function scheduleRender() {
    if (!root || renderFrame) return;
    renderFrame = requestAnimationFrame(() => {
        renderFrame = 0;
        renderSurfaces();
    });
}

function createReactRoot() {
    if (root || !document.body) return;
    rootContainer = document.createElement("div");
    rootContainer.id = "liquid-glass-runtime-root";
    rootContainer.hidden = true;
    rootContainer.setAttribute("aria-hidden", "true");
    document.body.appendChild(rootContainer);
    root = createRoot(rootContainer);
}

function start() {
    if (!active || observer) return;
    if (!document.body) {
        if (!readyListener) {
            readyListener = () => {
                readyListener = null;
                start();
            };
            document.addEventListener("DOMContentLoaded", readyListener, { once: true });
        }
        return;
    }

    createReactRoot();
    registerSubtree(document.body);
    renderSurfaces();

    observer = new MutationObserver((records) => {
        let changed = false;
        for (const record of records) {
            for (const removed of record.removedNodes) {
                if (!(removed instanceof Element)) continue;
                for (const element of [...surfaces.keys()]) {
                    if (removed === element || removed.contains(element)) {
                        changed = releaseSurface(element) || changed;
                    }
                }
            }
            for (const added of record.addedNodes) {
                if (added === rootContainer) continue;
                changed = registerSubtree(added) || changed;
            }
        }
        if (changed) scheduleRender();
    });
    observer.observe(document.body, { childList: true, subtree: true });
}

function stop() {
    if (readyListener) {
        document.removeEventListener("DOMContentLoaded", readyListener);
        readyListener = null;
    }
    if (observer) {
        observer.disconnect();
        observer = null;
    }
    if (renderFrame) {
        cancelAnimationFrame(renderFrame);
        renderFrame = 0;
    }
    if (root) flushSync(() => root.render(null));
    for (const element of [...surfaces.keys()]) releaseSurface(element);
}

export function setEnabled(value) {
    const next = Boolean(value);
    if (active === next) return;
    active = next;
    if (active) start();
    else stop();
}

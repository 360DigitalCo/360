/* ============================================================
   360 — MAIN.JS V.3.6.2
      ____    __   ___  
     |___ \  / /  / _ \ 
       __) |/ /_ | | | |
      |__ <| '_ \| | | |
      ___) | (_) | |_| |
     |____/ \___/ \___/ 
   ============================================================ */

//CHANGE THE FOLLOWING TO CHANGE ALL THE PAGE'S VERSION!!
const version = "3.6.2";

/* 360 Zero-G (experimental): auto-load its CSS + JS on every page.
   The visual stays OFF unless switched on from /zerog.html. */
(function load360ZeroG() {
  if (!document.querySelector('link[href$="360ZeroG.css"]')) {
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = "/assets/css/360ZeroG.css";
    document.head.appendChild(l);
  }
  if (!document.querySelector('script[src$="360ZeroG.js"]')) {
    const s = document.createElement("script");
    s.src = "/assets/js/360ZeroG.js";
    document.head.appendChild(s);
  }
})();


//EDIT THE FOLLOWING TO CHANGE THE POPUP SETTINGS!
/* UNCOMMENT OUT FOR NEW VERSION (most likely 4.0)
        const popupConfig = {
          enabled: true,
          title: "&l&c360 Announcement",
          body: "&tWelcome to 360 V.4.0! &aEnjoy the new updates and customize your experience in Settings. Thank you all so much for your support! 360 is now 1 year old ❤️"
        };
*/
// Apply the site-wide bold font preference before the rest of the page initializes.
// Load Electron game detector client when running inside the desktop app
(function loadElectronGameDetector() {
  if (!window.electronGames) return;
  const s = document.createElement('script');
  s.src = '/assets/js/game-detector-client.js';
  s.defer = true;
  document.head.appendChild(s);
})();

(function applyBoldFontPreference() {
  try {
    if (localStorage.getItem("360_bold_font") === "true") {
      document.documentElement.classList.add("bold-font-preference");
      document.addEventListener("DOMContentLoaded", () => document.body.classList.add("bold-font"), { once: true });
    }
  } catch (e) {}
})();

/* Helper function to safely escape HTML special characters */
function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/[&<>"']/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[ch]));
}

/* ============================================================
   1. FORMATTING & UNICODE PARSER (§ AND & CODES)
   Supports Java, Bedrock, Hex (&#123456 / §#123456), & styles.
   ============================================================ */

function getStyleString(styles) {
  let str = "";
  if (styles.color) str += `color:${styles.color};`;
  if (styles.bold) str += `font-weight:bold;`;
  if (styles.italic) str += `font-style:italic;`;
  let textDec = [];
  if (styles.strikethrough) textDec.push("line-through");
  if (styles.underline) textDec.push("underline");
  if (textDec.length) str += `text-decoration:${textDec.join(" ")};`;
  return str;
}

/**
 * Parses Minecraft formatting codes (& and §) into HTML.
 * @param {string} text - The input string containing codes.
 * @param {boolean} keepCodes - If true, displays the code token itself (blurred/dimmed).
 */
function parseMinecraftCodes(text, keepCodes = false) {
  if (!text || typeof text !== "string") return "";

  const colorMap = {
    // Java Edition Colors
    '0': '#000000', '1': '#0000AA', '2': '#00AA00', '3': '#00AAAA',
    '4': '#AA0000', '5': '#AA00AA', '6': '#FFAA00', '7': '#AAAAAA',
    '8': '#555555', '9': '#5555FF', 'a': '#55FF55', 'b': '#55FFFF',
    'c': '#FF5555', 'd': '#FF55FF', 'e': '#FFFF55', 'f': '#FFFFFF',
    // Bedrock Edition Colors
    'g': '#DDD605', 'h': '#E3D4D1', 'i': '#CECECE', 'j': '#443A3B',
    'p': '#DEB12D', 'q': '#47A036', 's': '#2CBAA8', 't': '#21497B',
    'u': '#9A5CC6'
  };

  let html = "";
  let activeStyles = {
    color: "",
    bold: false,
    strikethrough: false,
    underline: false,
    italic: false,
    obfuscated: false
  };

  // Match Hex tags (&#123456 / §#123456) or single color/style codes (&c / §c / &l etc.)
  const regex = /([§&]#(?:[0-9a-fA-F]{6})|[§&][0-9a-fA-Fg-uG-U])/g;
  const tokens = text.split(regex);

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token) continue;

    if (token.match(/^([§&]#(?:[0-9a-fA-F]{6})|[§&][0-9a-fA-Fg-uG-U])$/)) {
      const code = token.slice(1).toLowerCase();

      // Update active formatting state (Without wiping active bold/italic styles)
      if (code.startsWith('#')) {
        activeStyles.color = code;
      } else if (colorMap[code] !== undefined) {
        activeStyles.color = colorMap[code];
      } else if (code === 'k') {
        activeStyles.obfuscated = true;
      } else if (code === 'l') {
        activeStyles.bold = true;
      } else if (code === 'm') {
        activeStyles.strikethrough = true;
      } else if (code === 'n') {
        activeStyles.underline = true;
      } else if (code === 'o') {
        activeStyles.italic = true;
      } else if (code === 'r') {
        activeStyles = { color: "", bold: false, strikethrough: false, underline: false, italic: false, obfuscated: false };
      }
        
      if (keepCodes) {
        html += `<span class="mc-code-token" style="opacity:0.6; filter:blur(0.3px); font-size:0.9em; font-family:monospace; user-select:none; font-style:normal; font-weight:normal; text-decoration:none;">${escapeHtml(token)}</span>`;
      }
    } else {
      const styleStr = getStyleString(activeStyles);
      const escapedText = escapeHtml(token);
      const classes = activeStyles.obfuscated ? ' class="mc-obfuscated"' : '';

      if (styleStr || classes) {
        html += `<span${classes} style="${styleStr}">${escapedText}</span>`;
      } else {
        html += escapedText;
      }
    }
  }

  return html;
}

/* Formats ANY tag, anywhere in the document — no [data-mc]/.mc-text
   opt-in required. Any element whose own text contains a code (§/& style)
   gets parsed automatically. Containers that only wrap other elements are     /| THIS SHOULDONLY APPLY TO POPUPS AND CHAT
                                                                                /| also should have link detection for & symbols. if it is in a string that begins with https:// then null out the parsing.
   left alone; only "leaf" text-holding elements are touched. */
const MC_CODE_TEST = /[§&](?:#[0-9a-fA-F]{6}|[0-9a-fA-Fg-uG-U])/;
const MC_SKIP_TAGS = new Set([
  "SCRIPT", "STYLE", "NOSCRIPT", "IFRAME", "SVG", "TEXTAREA", "INPUT",
  "CANVAS", "TEMPLATE", "MC-CODE-TOKEN"
]);

function isMcLeafElement(el) {
  if (!el || el.nodeType !== 1) return false;
  if (MC_SKIP_TAGS.has(el.tagName)) return false;
  if (el.isContentEditable) return false;
  if (el.closest && el.closest(".mc-code-token")) return false;
  // Obfuscated (§k/&k) spans are owned by the glitch engine below — never
  // let the code-parser/mutation-observer re-parse their constantly
  // changing random text as if it were new source content.
  if (el.classList && el.classList.contains("mc-obfuscated")) return false;
  // Only elements that contain text directly or exclusively text-node
  // children qualify — elements with element children are just containers
  // and get skipped in favor of their individual text-holding children.
  for (const child of el.childNodes) {
    if (child.nodeType === 1) return false;
  }
  return true;
}

function formatMcElement(el) {
  const raw = el.textContent;
  if (el.dataset.mcOriginal !== raw && el.dataset.mcParsed === "1") {
    // Visible text no longer matches what we last rendered, so it was
    // updated externally — treat it as a fresh source string.
    el.dataset.mcOriginal = raw;
  } else if (!el.dataset.mcOriginal) {
    el.dataset.mcOriginal = raw;
  }

  const html = parseMinecraftCodes(el.dataset.mcOriginal, false);
  if (el.innerHTML !== html) {
    el.innerHTML = html;
  }
  el.dataset.mcParsed = "1";
}

function applyMinecraftFormattingToDom(root = document.body) {
  if (!root) return;

  if (isMcLeafElement(root) && MC_CODE_TEST.test(root.textContent)) {
    formatMcElement(root);
    return;
  }

  const candidates = root.querySelectorAll
    ? root.querySelectorAll("*")
    : [];
  candidates.forEach(el => {
    if (isMcLeafElement(el) && MC_CODE_TEST.test(el.textContent)) {
      formatMcElement(el);
    }
  });

  setupMcInputs(root);
}

/* Keep formatting live: watch the whole document for new/changed elements
   anywhere, so codes work on every tag, not just elements present at
   initial page load. */
function initMinecraftFormattingObserver() {
  if (window.__mcObserverInitialized) return;
  window.__mcObserverInitialized = true;

  const observer = new MutationObserver(mutations => {
    for (const mutation of mutations) {
      mutation.addedNodes && mutation.addedNodes.forEach(node => {
        if (node.nodeType !== 1) return;
        applyMinecraftFormattingToDom(node);
        collectObfuscatedElements(node);
      });

      if (mutation.type === "characterData") {
        const el = mutation.target.parentElement;
        if (el && isMcLeafElement(el) && MC_CODE_TEST.test(el.textContent)) {
          formatMcElement(el);
        }
      }
    }
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true
  });
}

/* Manually re-run formatting after you inject new content, e.g.:
   el.textContent = "&cHello"; refreshMinecraftFormatting(el); */
function refreshMinecraftFormatting(el) {
  delete el.dataset.mcOriginal;
  delete el.dataset.mcParsed;
  formatMcElement(el);
}

/* ============================================================
   1b. LIVE CODE PREVIEW FOR <input>/<textarea>/[contenteditable]
   Shows the color applied to the text while the codes themselves
   (&c, §l, &#123456...) stay visible but blurred/dimmed, right in
   the typing area — an overlay div mirrors the field underneath it.
   ============================================================ */
const MC_INPUT_COPY_PROPS = [
  "font", "fontKerning", "letterSpacing", "lineHeight", "textTransform",
  "wordSpacing", "textIndent", "padding", "border", "borderRadius",
  "boxSizing", "whiteSpace", "textAlign", "direction"
];

function setupMcInputOverlay(field) {
  if (field.dataset.mcOverlayReady === "1") return;
  field.dataset.mcOverlayReady = "1";

  // IMPORTANT: we never wrap or move the field itself. Wrapping it in a new
  // container broke flex/grid sizing rules and sibling CSS that targeted the
  // field directly (this is what caused the chat input to disappear and the
  // search bar to glitch). Instead we drop a positioned sibling overlay next
  // to the field and keep it pinned to the field's live position/size.
  const parent = field.parentElement;
  if (!parent) return;
  if (getComputedStyle(parent).position === "static") {
    parent.dataset.mcParentPositioned = "1";
    parent.style.position = "relative";
  }

  const backdrop = document.createElement("div");
  backdrop.className = "mc-input-backdrop";
  backdrop.style.position = "absolute";
  backdrop.style.pointerEvents = "none";
  backdrop.style.overflow = "hidden";
  backdrop.style.whiteSpace = field.tagName === "TEXTAREA" ? "pre-wrap" : "pre";
  backdrop.style.wordWrap = "break-word";
  backdrop.style.background = "transparent";
  backdrop.style.zIndex = "0";
  field.style.position = "relative";
  field.style.zIndex = "1";
  field.style.background = "transparent";
  const originalColor = getComputedStyle(field).color;
  field.style.color = "transparent";
  field.style.caretColor = originalColor === "rgba(0, 0, 0, 0)" ? "#000" : originalColor;

  parent.insertBefore(backdrop, field);

  const syncBoxStyle = () => {
    const computed = getComputedStyle(field);
    MC_INPUT_COPY_PROPS.forEach(prop => {
      backdrop.style[prop] = computed[prop];
    });
    backdrop.style.color = computed.color;
    backdrop.style.top = field.offsetTop + "px";
    backdrop.style.left = field.offsetLeft + "px";
    backdrop.style.width = field.offsetWidth + "px";
    backdrop.style.height = field.offsetHeight + "px";
    field.style.caretColor = computed.color === "rgba(0, 0, 0, 0)" ? "#000" : computed.color;
  };

  const render = () => {
    backdrop.innerHTML = parseMinecraftCodes(field.value, true);
    backdrop.scrollTop = field.scrollTop;
    backdrop.scrollLeft = field.scrollLeft;
    syncBoxStyle();
  };

  render();

  field.addEventListener("input", render);
  field.addEventListener("scroll", () => {
    backdrop.scrollTop = field.scrollTop;
    backdrop.scrollLeft = field.scrollLeft;
  });
  window.addEventListener("resize", syncBoxStyle);

  // Auto-growing textareas (e.g. chat message boxes) change size without a
  // window resize event, so watch the field itself too.
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(syncBoxStyle).observe(field);
  }
}

/* Wires the live-preview overlay onto fields that opt in via [data-mc-input]
   or class .mc-input — NOT every input/textarea site-wide. Auto-applying to
   every field (including the main search bar) broke unrelated layouts, so
   this is opt-in only. */
function setupMcInputs(root = document) {
  const scope = root.querySelectorAll ? root : document;
  const selector = "[data-mc-input], .mc-input";
  const fields = root.matches && root.matches(selector) ? [root] : Array.from(scope.querySelectorAll(selector));
  fields.forEach(setupMcInputOverlay);
}

/* ============================================================
   1c. OBFUSCATED TEXT (§k / &k) — LIVE CHARACTER GLITCH
   Any span the parser above tagged class="mc-obfuscated" gets its
   visible characters swapped for random glyphs on an interval,
   matching vanilla Minecraft's §k behavior. Character COUNT is
   locked in once from the first real render (mc-obf-source), so
   it never drifts across frames.
   ============================================================ */
const MC_OBFUSCATE_CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?@#$%&";
const MC_OBFUSCATE_INTERVAL_MS = 50;
const MC_OBFUSCATED_ELEMENTS = new Set();
let mcObfuscateIntervalId = 0;

function injectObfuscatedStyles() {
  if (document.getElementById("mc-obfuscated-style")) return;
  const style = document.createElement("style");
  style.id = "mc-obfuscated-style";
  style.textContent = `
    .mc-obfuscated {
      font-family: 'Courier New', Courier, monospace;
      font-weight: bold;
      letter-spacing: 1px;
    }
  `;
  document.head.appendChild(style);
}

function stopObfuscatedGlitch() {
  if (!mcObfuscateIntervalId) return;
  window.clearInterval(mcObfuscateIntervalId);
  mcObfuscateIntervalId = 0;
  window.__mcObfuscateInterval = 0;
}

function startObfuscatedGlitch() {
  if (
    mcObfuscateIntervalId ||
    document.hidden ||
    MC_OBFUSCATED_ELEMENTS.size === 0
  ) return;

  mcObfuscateIntervalId = window.setInterval(
    glitchObfuscatedElements,
    MC_OBFUSCATE_INTERVAL_MS
  );
  window.__mcObfuscateInterval = mcObfuscateIntervalId;
}

function collectObfuscatedElements(root) {
  if (!root) return;

  if (root.nodeType === 1 && root.matches(".mc-obfuscated")) {
    MC_OBFUSCATED_ELEMENTS.add(root);
  }

  if (root.querySelectorAll) {
    root.querySelectorAll(".mc-obfuscated").forEach(element => {
      MC_OBFUSCATED_ELEMENTS.add(element);
    });
  }

  startObfuscatedGlitch();
}

function glitchObfuscatedElements() {
  if (document.hidden) {
    stopObfuscatedGlitch();
    return;
  }

  for (const element of MC_OBFUSCATED_ELEMENTS) {
    if (!element.isConnected) {
      MC_OBFUSCATED_ELEMENTS.delete(element);
      continue;
    }

    // Keep the original character count while changing only actual obfuscated spans.
    if (!element.dataset.mcObfSource) {
      element.dataset.mcObfSource = element.textContent;
    }

    const length = element.dataset.mcObfSource.length;
    let result = "";

    for (let i = 0; i < length; i++) {
      result += MC_OBFUSCATE_CHARS.charAt(
        Math.floor(Math.random() * MC_OBFUSCATE_CHARS.length)
      );
    }

    element.textContent = result;
  }

  if (MC_OBFUSCATED_ELEMENTS.size === 0) {
    stopObfuscatedGlitch();
  }
}

function initObfuscatedGlitch() {
  if (window.__mcObfuscateInitialized) return;
  window.__mcObfuscateInitialized = true;
  injectObfuscatedStyles();
  collectObfuscatedElements(document.body);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopObfuscatedGlitch();
    else startObfuscatedGlitch();
  });
}

/* ============================================================
   2. POPUP SYSTEM & TITLE-CHANGE DETECTOR
   ============================================================ */
const POPUP_TITLE_STORAGE_KEY = "360_popup_last_title";
// remember to add settings to customize popups - on topic, also save ALL possible user data in their account so they don't change every login to default
function showCustomPopup({ title = "", body = "", buttonText = "OK", onClose = null }) {
  let modal = document.getElementById("custom-popup-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "custom-popup-modal";
    modal.className = "custom-modal-backdrop";
    document.body.appendChild(modal);
  }

  const parsedTitle = parseMinecraftCodes(title, false);
  const parsedBody = parseMinecraftCodes(body, false);

  modal.innerHTML = `
    <div class="custom-modal-card">
      ${parsedTitle ? `<div class="custom-modal-title">${parsedTitle}</div>` : ""}
      ${parsedBody ? `<div class="custom-modal-body">${parsedBody}</div>` : ""}
      <div class="custom-modal-actions">
        <button id="customModalOkBtn" class="custom-modal-btn-primary">${escapeHtml(buttonText)}</button>
      </div>
    </div>
  `;

  modal.style.display = "flex";

  const close = () => {
    modal.style.display = "none";
    if (typeof onClose === "function") onClose();
  };

  const okBtn = modal.querySelector("#customModalOkBtn");
  if (okBtn) okBtn.onclick = close;

  modal.onclick = e => {
    if (e.target === modal) close();
  };
}

// Override default window.alert
window.alert = function(message) {
  showCustomPopup({
    title: "&cAlert",
    body: String(message),
    buttonText: "OK"
  });
};

/* Announcement: reads site_meta row key='announcement' (title = title column,
   body = value column, enabled = boolean). Fires the popup when the title OR
   message differs from what's stored in localStorage. */
const POPUP_BODY_STORAGE_KEY = "360_popup_last_body";
async function checkAndShowAnnouncement() {
  try {
    const { data, error } = await supabaseClient
      .from("site_meta")
      .select("title, value, enabled")
      .eq("key", "announcement")
      .maybeSingle();
    if (error || !data) return;

    if (!data.enabled) {
      // Disabled: store just a space (same as before)
      localStorage.setItem(POPUP_TITLE_STORAGE_KEY, " ");
      localStorage.setItem(POPUP_BODY_STORAGE_KEY, " ");
      return;
    }

    const currentTitle = data.title || "";
    const currentBody = data.value || "";
    const lastTitle = localStorage.getItem(POPUP_TITLE_STORAGE_KEY);
    const lastBody = localStorage.getItem(POPUP_BODY_STORAGE_KEY);

    if (lastTitle !== currentTitle || lastBody !== currentBody) {
      showCustomPopup({ title: currentTitle, body: currentBody, buttonText: "Close" });
      localStorage.setItem(POPUP_TITLE_STORAGE_KEY, currentTitle);
      localStorage.setItem(POPUP_BODY_STORAGE_KEY, currentBody);
    }
  } catch {}
}

// Initialize on page load
function initMinecraftFormatting() {
  applyMinecraftFormattingToDom(document.body);
  setupMcInputs(document);
  initMinecraftFormattingObserver();
  initObfuscatedGlitch();
}

if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", initMinecraftFormatting);
} else {
  initMinecraftFormatting();
}

/* ======================================================================================================================= */
/* ======================================================================================================================= */
/* ======================================================================================================================= */

//Get's the current page's URL (Not including domain)
let currentUrl = window.location.pathname + window.location.search + window.location.hash;

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const body = document.body;

/* ============================================================
   SIDEBAR — SINGLE SOURCE OF TRUTH <-- what 😭
   Every page just contains an empty <span id="sidebar-slot"></span>
   inside its <aside class="sidebar" id="sidebar">. This function
   builds the sidebar HTML (header, nav links, footer) and injects
   it into that slot, so the sidebar can be changed here, once, for
   every page on the site.

   Extra page-specific nav items (e.g. "Accounts", "Report",
   "360Mail") can be added by putting a JSON string in the slot's
   data-extra attribute, e.g.:
   <span id="sidebar-slot" data-extra='[{"label":"Report","href":"/report"}]'></span>
   ============================================================ */

const PINNED_APPS_STORAGE_KEY = "360_pinned_apps";
const PINNED_APPS_POSITION_KEY = "360_pinned_apps_position";
const PINNED_APP_CATALOG = [
  { label: "Vids", href: "/apps/360vids", icon: "🎬" },
  { label: "Pulse", href: "/apps/360Music", icon: "🎶" },
  { label: "Zone", href: "/apps/360zone", icon: "🏫" },
  { label: "Folio", href: "/apps/360Notes", icon: "📖" },
  { label: "Slate", href: "/apps/360Draw", icon: "🎨" },
  { label: "Quill", href: "/apps/360Docs", icon: "📃" },
  { label: "Stack", href: "/apps/360Do", icon: "💡" },
  { label: "Postmark", href: "/apps/360mail-claim", icon: "✉️" },
  { label: "360Studio", href: "/apps/360Studio", icon: "🎛️" },
  { label: "Anchor", href: "/apps/360MySite", icon: "🌐" },
  { label: "360Canvas", href: "/apps/360Canvas", icon: "🎨" },
  { label: "Gather", href: "/apps/360Meet", icon: "👥" },
{ label: "360VPN", href: "/vpn/360vpn", icon: "🛜" },
{ label: "Maps", href: "/apps/360Maps", icon: "🗺️" },
    { label: "Pomodoro", href: "/apps/Pomodoro", icon: "🕥" },
    { label: "WebCell", href: "/apps/WebCell", icon: "📞" },
    { label: "Stack", href: "/apps/Stack", icon: "✅" },// please always leave a comma on last item in case we add a new app ty :)

];

function safeParseJSON(raw, fallback) {
  try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}

function normalizeAppHref(href) {
  try { return new URL(href, window.location.origin).pathname.replace(/\.html$/, "").replace(/\/+$/, "") || "/"; }
  catch { return href.replace(/\.html$/, "").replace(/\/+$/, "") || "/"; }
}

function getPinnedAppHrefs() {
  const saved = safeParseJSON(localStorage.getItem(PINNED_APPS_STORAGE_KEY), []);
  return Array.isArray(saved) ? saved.map(normalizeAppHref) : [];
}

function savePinnedAppHrefs(hrefs) {
  const unique = Array.from(new Set(hrefs.map(normalizeAppHref)));
  localStorage.setItem(PINNED_APPS_STORAGE_KEY, JSON.stringify(unique));
}

function getPinnedApps() {
  const pinned = getPinnedAppHrefs();
  return pinned.map(href => PINNED_APP_CATALOG.find(app => normalizeAppHref(app.href) === href)).filter(Boolean);
}

function getPinnedAppsPosition() {
  return localStorage.getItem(PINNED_APPS_POSITION_KEY) || "after-apps";
}

const SIDEBAR_NAV_ITEMS = [
  { label: "Home", href: "/" },
  { label: "Weather", href: "/weather" },
  { label: "Translator", href: "/translator" },
  { label: "Stocks", href: "/stocks" },
  { label: "URL Shortener", href: "/url-shortener" },
  { label: "Chat (Age Restricted)", href: "/chat" },
  { label: "News", href: "/news" },
  { label: "AI", href: "/ai" },
  { label: "Apps", href: "/apps" },
  { label: "Games", href: "/games" }
];

function renderSidebar() {
  const slot = document.getElementById("sidebar-slot");
  if (!slot) return;

  let extraItems = [];
  if (slot.dataset.extra) {
    try { extraItems = JSON.parse(slot.dataset.extra); } catch {}
  }

  const pinnedApps = getPinnedApps();
  const position = getPinnedAppsPosition();
  const appItemHtml = pinnedApps
    .map(it => `<a class="nav-item pinned-app-item" href="${it.href}" data-href="${it.href}"><span class="pinned-app-icon">${it.icon}</span>${escapeHtml(it.label)}</a>`)
    .join("");
  const pinnedSectionHtml = pinnedApps.length
    ? `<div class="nav-section pinned-apps-section"><div class="nav-section-label">Pinned Apps</div>${appItemHtml}</div>`
    : "";

  let allItems = SIDEBAR_NAV_ITEMS.concat(extraItems);
  if (position === "after-apps") {
    const appsIndex = allItems.findIndex(it => it.label === "Apps");
    allItems = appsIndex >= 0
      ? allItems.slice(0, appsIndex + 1).concat(pinnedApps.map(app => ({ ...app, pinned: true })), allItems.slice(appsIndex + 1))
      : allItems.concat(pinnedApps.map(app => ({ ...app, pinned: true })));
  }

  const navHtml = allItems
    .map(it => `<a class="nav-item${it.pinned ? " pinned-app-item" : ""}" href="${it.href}" data-href="${it.href}">${it.icon ? `<span class="pinned-app-icon">${it.icon}</span>` : ""}${escapeHtml(it.label)}</a>`)
    .join("");

  slot.innerHTML = `
    <div class="sidebar-header">
      <div class="logo-mark"><button onClick="window.location.href='/';" class="image-only-button"><img src="/favicon-32x32.png"></button></div>
      <button id="settingsBtn"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="currentColor"> <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/> </svg></button>
    </div>
    ${position === "top" ? pinnedSectionHtml : ""}
    <nav class="nav-list">${navHtml}</nav>
    ${position === "bottom" ? pinnedSectionHtml : ""}
    <div class="sidebar-footer"><span id="sidebar-ver"></span></div>                        
  `; //                                             removed loading for now, find a better way to insert version variable

  //CHANGES THE FOOTER IN ALL PAGES!!
  const _sidebarVer = document.getElementById("sidebar-ver");
  if (_sidebarVer) _sidebarVer.textContent = "© " + new Date().getFullYear() + " 360Digital, Co. · " + "V." + version;
}
renderSidebar();

/* ============================================================
   SUPABASE CLIENT
   ============================================================ */
const supabaseClient = supabase.createClient(
  "https://wiswfpfsjiowtrdyqpxy.supabase.co",
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indpc3dmcGZzamlvd3RyZHlxcHh5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjgzMzg4OTcsImV4cCI6MjA4MzkxNDg5N30.z_4FtM2c8UwgrRlafPYjolQuod4IoHQats95XHio1zM"
);
window.supabaseClient = supabaseClient;

// Load emoji → SVG renderer on all non-chat pages
(function(){
  var s = document.createElement('script');
  s.src = '/assets/js/emoji.js';
  s.defer = true;
  document.head.appendChild(s);
})();

/* Initialize shared preferences once. Pages that need to wait for the
   remote settings (for example, settings.html after Wide/Gallium load)
   can await window.settings360Ready instead of registering another
   auth listener by calling Settings360.init() a second time. */
window.settings360Ready = typeof Settings360 !== "undefined"
  ? Settings360.init(supabaseClient).then(() => {
      /* Re-apply theme/dark/bg/bold after remote values land, since
         main.js runs those init paths before auth resolves. */
      const theme = Settings360.get("theme");
      if (theme) {
        document.body.classList.forEach(c => { if (c.startsWith("theme-")) document.body.classList.remove(c); });
        document.body.classList.add("theme-" + theme);
        const swatch = document.querySelector(`.swatch[data-theme="${theme}"]`);
        if (swatch) { document.querySelectorAll(".swatch").forEach(s => s.classList.remove("active")); swatch.classList.add("active"); }
      }
      const dark = Settings360.get("darkMode");
      if (typeof dark === "boolean") {
        document.body.classList.toggle("dark", dark);
        const dt = document.getElementById("darkToggle");
        if (dt) dt.checked = dark;
      }
      const bg = Settings360.get("customBG");
      if (bg && !document.body.style.backgroundImage && typeof paintBackground === "function") paintBackground(bg);
      const bold = Settings360.get("boldFont");
      if (bold === true) document.body.classList.add("bold-font");
      const wide = Settings360.get("wideMode");
      if (typeof wide === "boolean" && window.WideMode) {
        if (wide && !window.WideMode.isOn) window.WideMode.enable();
        else if (!wide && window.WideMode.isOn) window.WideMode.disable();
      }
      const gallium = Settings360.get("galliumMode");
      if (typeof gallium === "boolean" && window.GalliumMode) {
        if (gallium && !window.GalliumMode.isOn) window.GalliumMode.enable();
        else if (!gallium && window.GalliumMode.isOn) window.GalliumMode.disable();
      }
      return Settings360.getAll();
    }).catch(error => {
      console.warn("Unable to initialize synced settings:", error);
      return null;
    })
  : Promise.resolve(null);

/* ============================================================
   VERSION DETECTION / FORCE-UPDATE SYSTEM
   Checks the "site_meta" table (key='version') on load. If the
   remote version is newer than the local `version` const above,
   prompts the user to update — then purges the browser's Cache
   Storage (and any Service Worker registrations) and hard-reloads.
   localStorage, sessionStorage, and cookies are never touched.
   ============================================================ */
const VERSION_UPDATING_FLAG_KEY = "360_version_updating";
const VERSION_UPDATE_ATTEMPTED_KEY = "360_version_update_attempted";
const VERSION_UPDATE_RELOAD_PARAM = "__360_version_reload";
let cachePurgeInProgress = false;

function getVersionUpdateAttempt() {
  try {
    const value = localStorage.getItem(VERSION_UPDATE_ATTEMPTED_KEY);
    if (value) return value;
  } catch {}

  try {
    return sessionStorage.getItem(VERSION_UPDATE_ATTEMPTED_KEY);
  } catch {
    return null;
  }
}

function setVersionUpdateAttempt(remoteVersion) {
  try { localStorage.setItem(VERSION_UPDATE_ATTEMPTED_KEY, remoteVersion); } catch {}
  try { sessionStorage.setItem(VERSION_UPDATE_ATTEMPTED_KEY, remoteVersion); } catch {}
}

function clearVersionUpdateAttempt() {
  try { localStorage.removeItem(VERSION_UPDATE_ATTEMPTED_KEY); } catch {}
  try { sessionStorage.removeItem(VERSION_UPDATE_ATTEMPTED_KEY); } catch {}
}

function consumeVersionUpdateFlag() {
  let flagged = false;

  try {
    flagged = sessionStorage.getItem(VERSION_UPDATING_FLAG_KEY) === "1";
    if (flagged) sessionStorage.removeItem(VERSION_UPDATING_FLAG_KEY);
  } catch {}

  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get(VERSION_UPDATE_RELOAD_PARAM) === "1") {
      url.searchParams.delete(VERSION_UPDATE_RELOAD_PARAM);
      try {
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      } catch {}
      flagged = true;
    }
  } catch {}

  return flagged;
}

/* Compares two "x.y.z" (any number of numeric segments) version
   strings. Returns >0 if a > b, <0 if a < b, 0 if equal. Falls
   back gracefully on malformed/missing segments (treated as 0). */
function compareVersions(a, b) {
  const pa = String(a || "0").split(".").map(n => parseInt(n, 10) || 0);
  const pb = String(b || "0").split(".").map(n => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/* Wipes everything reasonably considered "local cache" for this
   origin, then hard-reloads straight from the server. */
async function purgeCacheAndReload(remoteVersion) {
  if (cachePurgeInProgress) return;
  cachePurgeInProgress = true;

  if (remoteVersion) setVersionUpdateAttempt(remoteVersion);
  try { sessionStorage.setItem(VERSION_UPDATING_FLAG_KEY, "1"); } catch {}

  // Refresh this page's same-origin scripts and stylesheets, but don't wipe
  // every origin cache or unregister unrelated PWA workers. A slow asset
  // request must not leave the page stuck on the update screen.
  const controller = new AbortController();
  const refreshTimeout = setTimeout(() => controller.abort(), 5000);

  try {
    const urls = new Set();
    document.querySelectorAll("script[src], link[rel~='stylesheet'][href]").forEach(el => {
      const u = new URL(el.src || el.href, window.location.href);
      if (u.origin === window.location.origin) urls.add(u.href);
    });

    await Promise.all([...urls].map(url =>
      fetch(url, { cache: "reload", signal: controller.signal }).catch(() => {})
    ));
  } catch {}
  finally {
    clearTimeout(refreshTimeout);
  }

  // The URL marker is a fallback for embedded browsers where sessionStorage
  // can be unavailable or reset during navigation.
  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.set(VERSION_UPDATE_RELOAD_PARAM, "1");
  window.location.replace(nextUrl.href);
}

function showUpdatePopup(remoteVersion) {
  showCustomPopup({
    title: "&l&a360 Update Available",
    body: `&rA new version &e(${escapeHtml(remoteVersion)})&r is available — you're on &c${escapeHtml(version)}&r. Update now to get the latest fixes and features?`,
    buttonText: "Update Now",
  });
  const updateBtn = document.getElementById("customModalOkBtn");
  const modalEl = document.getElementById("custom-popup-modal");
  if (modalEl) modalEl.onclick = null; // backdrop click must not trigger an update
  if (updateBtn) updateBtn.onclick = () => {
    updateBtn.disabled = true;
    updateBtn.textContent = "Updating...";
    purgeCacheAndReload(remoteVersion);
  };

  // Add a lightweight "Later" link under the popup card, if the modal exists.
  const card = document.querySelector("#custom-popup-modal .custom-modal-card .custom-modal-actions");
  if (card && !card.querySelector("#versionUpdateLaterBtn")) {
    const laterBtn = document.createElement("button");
    laterBtn.id = "versionUpdateLaterBtn";
    laterBtn.className = "custom-modal-btn-secondary";
    laterBtn.textContent = "Later";
    // Inline fallback styling in case .custom-modal-btn-secondary isn't
    // defined in the site CSS yet — safe to remove once it is.
    laterBtn.style.marginLeft = "8px";
    laterBtn.style.background = "transparent";
    laterBtn.style.border = "1px solid var(--br, #444)";
    laterBtn.style.color = "inherit";
    laterBtn.style.borderRadius = "8px";
    laterBtn.style.padding = "8px 12px";
    laterBtn.style.cursor = "pointer";
    laterBtn.onclick = e => {
      e.stopPropagation();
      // Dismiss this prompt for the current page only.
      document.getElementById("custom-popup-modal").style.display = "none";
    };
    card.appendChild(laterBtn);
  }
}

async function checkSiteVersion() {
  // The reload is the end of the update action. Do not show the same
  // update prompt again on the immediately following page load.
  if (consumeVersionUpdateFlag()) return;

  try {
    const { data, error } = await supabaseClient
      .from("site_meta")
      .select("value, enabled")
      .eq("key", "version")
      .maybeSingle();

    if (error || !data || !data.value || !data.enabled) return;

    const remoteVersion = String(data.value).trim();
    const versionGap = compareVersions(remoteVersion, version);

    if (versionGap <= 0) {
      clearVersionUpdateAttempt();
      return;
    }

    // Once an update has been attempted for this exact remote version,
    // don't reopen the prompt on every reload while a stale document is
    // still being served. A newer remote version can still prompt normally.
    if (getVersionUpdateAttempt() === remoteVersion) return;

    showUpdatePopup(remoteVersion);
  } catch {
    // Network/table issues shouldn't break the page — fail silently.
  }
}

/* ============================================================
   GRAVATAR HELPER
   MD5 is needed for Gravatar — we use a lightweight implementation
   ============================================================ */
async function getGravatarUrl(email, size = 40) {
  const clean = email.trim().toLowerCase();
  const msgBuffer = new TextEncoder().encode(clean);
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
  // Gravatar now accepts SHA-256
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
  return `https://www.gravatar.com/avatar/${hashHex}?s=${size}&d=404`;
}

function getInitials(name) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  return parts.length === 1
    ? parts[0][0].toUpperCase()
    : (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/* ============================================================
   BUILD USER CHIP
   Replaces the three auth buttons (signIn / signUp / signOut)
   with a single pill containing PFP + @username + dropdown.
   ============================================================ */
async function buildUserChip(user) {
  // Claim the spot synchronously before any awaits — if a chip already
  // exists (real or placeholder) every concurrent call bails out here.
  const container = document.querySelector(".auth-top-right") || document.body;
  if (container.querySelector(".user-chip")) return;
  const chip = document.createElement("div");
  chip.className = "user-chip";
  chip.style.display = "none"; // hidden until fully built
  container.appendChild(chip); // in the DOM NOW — blocks all other calls

  // Hide the three legacy buttons
  const signInBtn  = $("#signInBtn");
  const signUpBtn  = $("#signUpBtn");
  const signOutBtn = $("#signOutBtn");
  if (signInBtn)  signInBtn.style.display  = "none";
  if (signUpBtn)  signUpBtn.style.display  = "none";
  if (signOutBtn) signOutBtn.style.display = "none";

  // Fetch profile for username + avatar_url
  let username = user.user_metadata?.username
              || user.user_metadata?.full_name
              || user.email?.split("@")[0]
              || "User";
  let avatarUrl = user.user_metadata?.avatar_url || null;

  try {
    const { data: profile } = await supabaseClient
      .from("profiles")
      .select("username, avatar_url")
      .eq("id", user.id)
      .maybeSingle();
    if (profile?.username)   username  = profile.username;
    if (profile?.avatar_url) avatarUrl = profile.avatar_url;
  } catch {}

  // Try Gravatar if no avatar
  if (!avatarUrl) {
    try {
      const gUrl = await getGravatarUrl(user.email || "", 80);
      const probe = await fetch(gUrl, { method: "HEAD" });
      if (probe.ok) avatarUrl = gUrl;
    } catch {}
  }

  const initials = getInitials(username);
  const displayName = "@" + username;

  // Populate the chip that's already in the DOM
  chip.setAttribute("role", "button");
  chip.setAttribute("aria-haspopup", "true");
  chip.setAttribute("aria-expanded", "false");

  const avatarHTML = avatarUrl
    ? `<div class="user-chip-avatar-wrap">
         <img class="user-chip-avatar" src="${avatarUrl}" alt="${initials}"
              onerror="this.outerHTML='<div class=\\'user-chip-initials\\'>${initials}</div>'" />
       </div>`
    : `<div class="user-chip-avatar-wrap">
         <div class="user-chip-initials">${initials}</div>
       </div>`;

  chip.innerHTML = `
    ${avatarHTML}
    <span class="user-chip-name">${displayName}</span>
    <span class="user-chip-caret">▾</span>
    <div class="user-chip-dropdown">
      <div class="ucd-header">
        ${avatarUrl
          ? `<div class="ucd-avatar-wrap"><img class="user-chip-avatar" src="${avatarUrl}" alt="${initials}"
               onerror="this.outerHTML='<div class=\\'user-chip-initials\\'>${initials}</div>'" /></div>`
          : `<div class="ucd-avatar-wrap"><div class="user-chip-initials">${initials}</div></div>`}
        <div>
          <div class="ucd-username">${username}</div>
          <div class="ucd-email">${user.email || ""}</div>
        </div>
      </div>
      <div class="ucd-divider"></div>
      <a class="ucd-item" href="/settings"><span><img style="height: 1em; width: auto;" src="/assets/images/accounts.png"></img></span> My Account</a>
      <div class="ucd-divider"></div>
      <button class="ucd-item ucd-signout" id="chipSignOut"><span><img style="height: 1em; width: auto;" src="/assets/images/signout.gif"></img></span> Sign Out</button>
    </div>`;

  // Chip is already in the DOM — just make it visible now
  chip.style.display = "";

  // Toggle dropdown
  chip.addEventListener("click", e => {
    e.stopPropagation();
    const isOpen = chip.classList.toggle("open");
    chip.setAttribute("aria-expanded", isOpen);
  });

  // Close on outside click
  document.addEventListener("click", () => {
    chip.classList.remove("open");
    chip.setAttribute("aria-expanded", "false");
  });

  // Sign out
     document.getElementById("chipSignOut")?.addEventListener("click", async e => {
     e.stopPropagation();
   
     const confirmed = await confirmSignOut();
     if (!confirmed) return;
   
     const returnTo = window.location.pathname + window.location.search;
     await supabaseClient.auth.signOut();
     // Return to the same page — auth gates will show sign-in prompt if needed
     location.href = returnTo;
   });
}

// ============================================================
// GLOBAL SIGN-OUT CONFIRM MODAL (created once)
// ============================================================
function createSignOutModal() {
  if (document.getElementById("signout-modal")) return;

  const modal = document.createElement("div");
  modal.id = "signout-modal";
  modal.style.cssText = `
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,.5);
    display: none;
    align-items: center;
    justify-content: center;
    z-index: 10000;
  `;

  modal.innerHTML = `
    <div style="
      background: var(--bg);
      color: var(--txt);
      padding: 20px;
      border-radius: 14px;
      width: 280px;
      text-align: center;
      border: 1px solid var(--br);
      box-shadow: 0 20px 50px rgba(0,0,0,.25);
    ">
      <div style="font-size:15px; font-weight:600; margin-bottom:10px;">
        Sign out?
      </div>
      <div style="font-size:13px; opacity:.7; margin-bottom:16px;">
        Are you sure you want to sign out?
      </div>
      <div style="display:flex; gap:10px; justify-content:center;">
        <button id="confirmSignOutCancel" style="
          padding:8px 12px;
          border-radius:8px;
          border:1px solid var(--br);
          background:transparent;
          cursor:pointer;
        ">Cancel</button>

        <button id="confirmSignOutOk" style="
          padding:8px 12px;
          border-radius:8px;
          border:none;
          background:linear-gradient(110deg, var(--a), var(--a2));
          color:#050816;
          font-weight:600;
          cursor:pointer;
        ">Sign Out</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  // Close handlers
  modal.addEventListener("click", e => {
    if (e.target === modal) modal.style.display = "none";
  });

  document.getElementById("confirmSignOutCancel").onclick = () => {
    modal.style.display = "none";
  };
}

// Show modal and return a Promise
function confirmSignOut() {
  createSignOutModal();

  const modal = document.getElementById("signout-modal");
  modal.style.display = "flex";

  return new Promise(resolve => {
    const okBtn = document.getElementById("confirmSignOutOk");
    const cancelBtn = document.getElementById("confirmSignOutCancel");

    const cleanup = () => {
      okBtn.onclick = null;
      cancelBtn.onclick = null;
    };

    okBtn.onclick = () => {
      modal.style.display = "none";
      cleanup();
      resolve(true);
    };

    cancelBtn.onclick = () => {
      modal.style.display = "none";
      cleanup();
      resolve(false);
    };
  });
}

/* ============================================================
   AUTH SYSTEM
   ============================================================ */
const authPopup    = $("#auth-popup");
const authEmail    = $("#auth-email");
const authPassword = $("#auth-password");
const authLoginBtn = $("#auth-login-btn");
const authSignupBtn= $("#auth-signup-btn");
const authCloseBtn = $("#auth-close-btn");
const authError    = $("#auth-error");
const signInBtn    = $("#signInBtn");
const signUpBtn    = $("#signUpBtn");
const signOutBtn   = $("#signOutBtn");

function openAuth()  { if (authPopup) authPopup.classList.remove("hidden"); }
function closeAuth() {
  if (authPopup) authPopup.classList.add("hidden");
  if (authError) authError.textContent = "";
}

if (signInBtn) signInBtn.onclick = () => location.href = "account?from=" + encodeURIComponent(currentUrl);
if (signUpBtn) signUpBtn.onclick = () => location.href = "account?from=" + encodeURIComponent(currentUrl);
if (authCloseBtn) authCloseBtn.onclick = closeAuth;

if (authPopup) {
  authPopup.addEventListener("click", e => {
    if (e.target === authPopup) closeAuth();
  });
}

if (authSignupBtn) {
  authSignupBtn.onclick = async () => {
    const email    = authEmail?.value.trim();
    const password = authPassword?.value.trim();
    if (!email || !password) { if (authError) authError.textContent = "Email and password required."; return; }
    const { error } = await supabaseClient.auth.signUp({ email, password });
    if (authError) authError.textContent = error ? error.message : "Check your email to confirm your account!";
  };
}

if (authLoginBtn) {
  authLoginBtn.onclick = async () => {
    const email    = authEmail?.value.trim();
    const password = authPassword?.value.trim();
    if (!email || !password) { if (authError) authError.textContent = "Email and password required."; return; }
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) {
      if (authError) authError.textContent = error.message.includes("Email not confirmed")
        ? "Please confirm your email first — check your inbox."
        : error.message;
    } else { closeAuth(); updateAuthUI(); }
  };
}

const githubBtn = $("#github-login");
if (githubBtn) {
  githubBtn.onclick = async () => {
    await supabaseClient.auth.signInWithOAuth({
      provider: "github",
      options: { redirectTo: window.location.origin }
    });
  };
}

const googleBtn = $("#google-login");
if (googleBtn) {
  googleBtn.onclick = async () => {
    await supabaseClient.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin }
    });
  };
}

if (signOutBtn) {
  signOutBtn.onclick = async () => {
    const returnTo = window.location.pathname + window.location.search;
    await supabaseClient.auth.signOut();
    location.href = returnTo;
  };
}

async function updateAuthUI() {
  // /account manages its own auth UI — skip the chip there
  if (window.SKIP_AUTH_CHIP) return;

  const { data: { session } } = await supabaseClient.auth.getSession();
  const user = session?.user ?? null;

  if (user) {
    // Show chip, hide legacy buttons
    await buildUserChip(user);
  } else {
    // Remove chip if present
    document.querySelector(".user-chip")?.remove();
    // Show sign in / sign up buttons
    if (signInBtn)  signInBtn.style.display  = "inline-block";
    if (signUpBtn)  signUpBtn.style.display  = "inline-block";
    if (signOutBtn) signOutBtn.style.display = "none";
  }
}

// Run on load
updateAuthUI();
checkSiteVersion();
checkAndShowAnnouncement();

// React to auth state changes (e.g. OAuth redirect)
supabaseClient.auth.onAuthStateChange((event, session) => {
  // /account manages its own auth UI — skip the chip there
  if (window.SKIP_AUTH_CHIP) return;
  // INITIAL_SESSION is handled by updateAuthUI() above — skip it here
  // TOKEN_REFRESHED, USER_UPDATED etc. don't need a chip rebuild
  if (event === "SIGNED_OUT") {
    document.querySelector(".user-chip")?.remove();
    if (signInBtn)  signInBtn.style.display  = "inline-block";
    if (signUpBtn)  signUpBtn.style.display  = "inline-block";
    if (signOutBtn) signOutBtn.style.display = "none";
  } else if (event === "SIGNED_IN" && session?.user && !document.querySelector(".user-chip")) {
    buildUserChip(session.user);
  }
});

/* ============================================================
   SIDEBAR — click outside to close (optimized + animations)
   ============================================================ */

const sidebar       = document.querySelector(".sidebar");
const settingsPanel = document.querySelector(".settings-panel");
const overlay       = document.querySelector(".overlay");
const sidebarToggle = document.querySelector(".sidebar-toggle");
const settingsBtn   = document.getElementById("settingsBtn");
const navItems      = Array.from(document.querySelectorAll(".sidebar .nav-item"));


function trackPageVisit() {
  const key = "navHistory";
  const current = window.location.pathname || "/";
  const raw = sessionStorage.getItem(key);
  const history = raw ? JSON.parse(raw) : [];

  if (!history.length || history[history.length - 1] !== current) {
    history.push(current);
  }

  if (history.length > 30) history.splice(0, history.length - 30);
  sessionStorage.setItem(key, JSON.stringify(history));
}

function goToLastVisitedPage() {
  const key = "navHistory";
  const current = window.location.pathname || "/";
  const raw = sessionStorage.getItem(key);
  const history = raw ? JSON.parse(raw) : [];

  while (history.length && history[history.length - 1] === current) {
    history.pop();
  }

  const target = history.pop();
  sessionStorage.setItem(key, JSON.stringify(history));

  if (target) {
    window.location.href = target;
    return;
  }

  if (window.history.length > 1) {
    window.history.back();
  } else {
    window.location.href = "/";
  }
}

trackPageVisit();


/* Faster nav animation (reduce perceived lag) */
navItems.forEach((item, idx) => {
  // Keep stagger but make it MUCH faster
  item.style.setProperty("--nav-index", idx);

  // Optional override: force quicker timing via JS
  item.style.setProperty("--nav-delay", `${idx * 25}ms`);
});

function updateOverlay() {
  const anyOpen =
    sidebar?.classList.contains("open") ||
    settingsPanel?.classList.contains("open");

  overlay?.classList.toggle("active", !!anyOpen);
}

/* Keep expensive glass filters off the moving menu surfaces. The panels
   still slide with transform; their backdrop filters return after motion. */
const MENU_GLASS_FILTERS = ["backdrop-filter", "-webkit-backdrop-filter"];
const menuGlassOriginals = new Map();
const menuPanelsInTransition = new Set();
let menuGlassRestoreTimer = 0;

function setMenuGlassSuspended(suspended) {
  const elements = [sidebar, settingsPanel, overlay].filter(Boolean);

  if (suspended) {
    for (const element of elements) {
      if (!menuGlassOriginals.has(element)) {
        menuGlassOriginals.set(element, MENU_GLASS_FILTERS.map(property => ({
          property,
          value: element.style.getPropertyValue(property),
          priority: element.style.getPropertyPriority(property)
        })));
      }

      for (const property of MENU_GLASS_FILTERS) {
        element.style.setProperty(property, "none", "important");
      }
    }

    body.classList.add("menu-glass-suspended");
    return;
  }

  for (const [element, properties] of menuGlassOriginals) {
    for (const { property, value, priority } of properties) {
      if (value) element.style.setProperty(property, value, priority);
      else element.style.removeProperty(property);
    }
  }

  menuGlassOriginals.clear();
  body.classList.remove("menu-glass-suspended");
}

function beginMenuTransition(panel) {
  if (!panel) return;

  menuPanelsInTransition.add(panel);
  window.clearTimeout(menuGlassRestoreTimer);
  setMenuGlassSuspended(true);

  // Recover if a transition is canceled or the panel stops rendering.
  menuGlassRestoreTimer = window.setTimeout(() => {
    menuPanelsInTransition.clear();
    setMenuGlassSuspended(false);
    menuGlassRestoreTimer = 0;
  }, 450);
}

function finishMenuTransition(panel) {
  menuPanelsInTransition.delete(panel);
  if (menuPanelsInTransition.size) return;

  window.clearTimeout(menuGlassRestoreTimer);
  menuGlassRestoreTimer = window.setTimeout(() => {
    if (menuPanelsInTransition.size === 0) {
      setMenuGlassSuspended(false);
    }
    menuGlassRestoreTimer = 0;
  }, 40);
}

[sidebar, settingsPanel].forEach(panel => {
  panel?.addEventListener("transitionend", event => {
    if (event.target !== panel || event.propertyName !== "transform") return;
    finishMenuTransition(panel);
  });
});

function toggle360Sidebar() {
  if (!sidebar) return;
  beginMenuTransition(sidebar);
  sidebar.classList.toggle("open");
  updateOverlay();
}

window.toggle360Sidebar = toggle360Sidebar;

/* Sidebar toggle */
sidebarToggle?.addEventListener("click", event => {
  event.stopPropagation();
  toggle360Sidebar();
});

/* Settings toggle */
document.addEventListener("click", event => {
  const button = event.target.closest("#settingsBtn");
  if (!button) return;
  event.stopPropagation();
  beginMenuTransition(settingsPanel);
  settingsPanel?.classList.toggle("open");
  updateOverlay();
});

function closeMenuPanels() {
  if (sidebar?.classList.contains("open")) beginMenuTransition(sidebar);
  if (settingsPanel?.classList.contains("open")) beginMenuTransition(settingsPanel);

  sidebar?.classList.remove("open");
  settingsPanel?.classList.remove("open");
  updateOverlay();
}

/* Click overlay closes everything */
overlay?.addEventListener("click", closeMenuPanels);

/* Click outside closes everything */
document.addEventListener("click", event => {
  if (
    !event.target.closest(".sidebar") &&
    !event.target.closest(".settings-panel") &&
    !event.target.closest(".sidebar-toggle") &&
    !event.target.closest("#settingsBtn") &&
    !event.target.closest("#mobile-nav")
  ) {
    closeMenuPanels();
  }
});

/* Nav item navigation */
sidebar?.addEventListener("mousedown", e => {
  if (e.button !== 0) return; // only left click gets the ripple
  const item = e.target.closest(".nav-item[data-href]");
  if (!item || !sidebar.contains(item)) return;

  const ripple = document.createElement("span");
  ripple.className = "nav-ripple";
  const rect = item.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height) * 2;
  ripple.style.width = ripple.style.height = `${size}px`;
  ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
  ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
  item.appendChild(ripple);
  ripple.addEventListener("animationend", () => ripple.remove(), { once: true });
});

sidebar?.addEventListener("click", e => {
  const item = e.target.closest(".nav-item[data-href]");
  if (!item || !sidebar.contains(item)) return;
  e.stopPropagation();

  // Ctrl/meta/shift: open in new tab (for <div> items; <a> items handle this natively but we also catch it here)
  if (e.ctrlKey || e.metaKey || e.shiftKey) {
    e.preventDefault();
    window.open(item.dataset.href, "_blank", "noopener");
    return;
  }

  e.preventDefault();

  const href = item.dataset.href;
  if (href) {
    const current = window.location.pathname || "/";
    const targetPath = new URL(href, window.location.origin).pathname;
    if (targetPath !== current) {
      const raw = sessionStorage.getItem("navHistory");
      const history = raw ? JSON.parse(raw) : [];
      if (!history.length || history[history.length - 1] !== current) history.push(current);
      sessionStorage.setItem("navHistory", JSON.stringify(history.slice(-30)));
    }
    setTimeout(() => { window.location.href = href; }, 140);
  }

  if (sidebar?.classList.contains("open")) beginMenuTransition(sidebar);
  sidebar?.classList.remove("open");
  updateOverlay();
});

function refreshSidebarAfterPinnedAppChange() {
  renderSidebar();
  markActiveNav();
  initPinnedAppsSettings();
  initAppsPagePinButtons();
}

function togglePinnedApp(href) {
  const normalized = normalizeAppHref(href);
  const pinned = getPinnedAppHrefs();
  const next = pinned.includes(normalized)
    ? pinned.filter(item => item !== normalized)
    : pinned.concat(normalized);
  savePinnedAppHrefs(next);
  refreshSidebarAfterPinnedAppChange();
}

Array.from(document.querySelectorAll(".back-btn")).forEach(btn => {
  btn.addEventListener("click", e => {
    e.preventDefault();
    e.stopPropagation();
    goToLastVisitedPage();
  });
});

/* ============================================================
   THEME SYSTEM
   ============================================================ */
$$(".swatch").forEach(swatch => {
  swatch.onclick = e => {
    e.stopPropagation();
    const theme = swatch.dataset.theme;
    body.classList.forEach(cls => { if (cls.startsWith("theme-")) body.classList.remove(cls); });
    body.classList.add("theme-" + theme);
    localStorage.setItem("theme", theme);
    $$(".swatch").forEach(s => s.classList.remove("active"));
    swatch.classList.add("active");
  };
});

(function loadTheme() {
  const saved = localStorage.getItem("theme");
  if (!saved) return;
  body.classList.add("theme-" + saved);
  const swatch = $(`.swatch[data-theme="${saved}"]`);
  if (swatch) swatch.classList.add("active");
})();

/* ============================================================
   DARK MODE
   ============================================================ */
const darkToggle = $("#darkToggle");

(function loadDarkMode() {
  const saved = localStorage.getItem("darkMode") === "true";
  body.classList.toggle("dark", saved);
  if (darkToggle) darkToggle.checked = saved;
})();

if (darkToggle) {
  darkToggle.onchange = e => {
    const v = e.target.checked;
    body.classList.toggle("dark", v);
    localStorage.setItem("darkMode", v);
  };
}

/* ============================================================
   BACKGROUND ENGINE
   ============================================================ */
function bgToCss(v) {
  v = String(v == null ? "" : v).trim();
  if (!v || v === "null" || v === "undefined") return "";
  if (/^url\(/i.test(v)) return v;            /* already a css url() (legacy "bg" key) */
  return `url("${v.replace(/["\\\n\r]/g, c => encodeURIComponent(c))}")`;
}

function paintBackground(v) {
  const css = bgToCss(v);
  if (!css) {
    body.style.backgroundImage = "";
    body.style.backgroundSize = "";
    body.style.backgroundPosition = "";
    body.style.backgroundAttachment = "";
    body.style.backgroundRepeat = "";
    body.classList.remove("has-custom-bg");
    return false;
  }
  body.style.backgroundImage      = css;
  body.style.backgroundSize       = "cover";
  body.style.backgroundPosition   = "center";
  body.style.backgroundRepeat     = "no-repeat";
  body.style.backgroundAttachment = "fixed";
  body.classList.add("has-custom-bg");
  return true;
}

function applyBackground(url) {
  if (!paintBackground(url)) return;
  try {
    localStorage.setItem("customBG", url);
  } catch (error) {
    console.warn("Background applied but too large to save:", error);
  }
}

const BACKGROUND_MAX_EDGE = 2560;
const BACKGROUND_MAX_PIXELS = 4194304;
const BACKGROUND_MAX_BLOB_BYTES = 2200000;

function readBlobAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Unable to read the selected image."));
    reader.readAsDataURL(blob);
  });
}

function loadBackgroundImage(blob) {
  if (typeof createImageBitmap === "function") {
    return createImageBitmap(blob);
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("The selected file could not be decoded as an image."));
    };
    image.src = objectUrl;
  });
}

/* Resize only when the source is too small for the current screen or exceeds
   sensible texture limits. High-quality browser interpolation smooths the
   enlargement; it does not invent missing image detail. */
async function resizeBackgroundBlob(blob) {
  if (!blob || !String(blob.type || "").startsWith("image/")) return null;

  /* Preserve animated image formats rather than flattening them to one frame. */
  if (blob.type === "image/gif" || blob.type === "image/webp") return null;

  let image;
  try {
    image = await loadBackgroundImage(blob);
    const sourceWidth = image.width || image.naturalWidth;
    const sourceHeight = image.height || image.naturalHeight;
    if (!sourceWidth || !sourceHeight) return null;

    const pixelRatio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
    const targetWidth = Math.max(1, Math.round(window.innerWidth * pixelRatio));
    const targetHeight = Math.max(1, Math.round(window.innerHeight * pixelRatio));
    const coverScale = Math.max(1, targetWidth / sourceWidth, targetHeight / sourceHeight);
    const maxScale = Math.min(
      BACKGROUND_MAX_EDGE / Math.max(sourceWidth, sourceHeight),
      Math.sqrt(BACKGROUND_MAX_PIXELS / (sourceWidth * sourceHeight))
    );
    let scale = Math.min(coverScale, maxScale);

    if (Math.abs(scale - 1) < 0.015 && blob.size <= BACKGROUND_MAX_BLOB_BYTES) return null;

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) return null;

    let quality = 0.88;

    for (let attempt = 0; attempt < 7; attempt++) {
      canvas.width = Math.max(1, Math.round(sourceWidth * scale));
      canvas.height = Math.max(1, Math.round(sourceHeight * scale));
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      const output = await new Promise(resolve => {
        canvas.toBlob(resolve, "image/webp", quality);
      });

      if (!output) break;
      if (output.size <= BACKGROUND_MAX_BLOB_BYTES) {
        return await readBlobAsDataUrl(output);
      }

      if (quality > 0.72) quality -= 0.05;
      else scale *= 0.88;
    }

    return null;
  } finally {
    if (image && typeof image.close === "function") image.close();
  }
}

async function prepareBackgroundUrl(value) {
  try {
    const parsed = new URL(value, window.location.href);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return value;

    const response = await fetch(parsed.href, {
      mode: "cors",
      credentials: "omit"
    });
    if (!response.ok) return value;

    const blob = await response.blob();
    if (!String(blob.type || "").startsWith("image/") || blob.size > 24000000) return value;

    return await resizeBackgroundBlob(blob) || value;
  } catch (error) {
    /* Cross-origin hosts without CORS stay usable as normal CSS backgrounds. */
    return value;
  }
}

(function loadBackground() {
  let saved = null;
  try {
    saved = localStorage.getItem("customBG");
  } catch (error) {}

  if (!saved) return;
  paintBackground(saved);

  /* Older uploaded wallpapers are upgraded once when their stored resolution
     is below the current display target. Remote URLs remain untouched here. */
  if (/^data:image\//i.test(saved)) {
    fetch(saved)
      .then(response => response.blob())
      .then(resizeBackgroundBlob)
      .then(prepared => {
        if (prepared) applyBackground(prepared);
      })
      .catch(() => {});
  }
})();

function initBackgroundSettings() {
  const panel = document.getElementById("settingsPanel");
  if (!panel) return;

  if (!panel.querySelector("#bgUpload")) {
    const section = document.createElement("section");
    section.id = "backgroundSettings";
    section.innerHTML = `
      <h3>Background</h3>
      <div class="settings-box">
        <div class="settings-label">Background image</div>
        <input accept="image/*" class="settings-input" id="bgUpload" type="file" aria-label="Choose a background image"/>
        <input class="settings-input" id="bgUrlInput" placeholder="Paste image URL…" type="url" aria-label="Background image URL"/>
        <button class="settings-btn" id="bgUrlBtn" type="button">Apply URL</button>
        <button class="settings-btn" id="bgResetBtn" type="button">Reset background</button>
      </div>
    `;

    const cursorAnchor = panel.querySelector(".cursor-color-row") || panel.querySelector(".cursor-options");
    const legalHeading = Array.from(panel.querySelectorAll("h3")).find(heading =>
      /^(legal|about)$/i.test(heading.textContent.trim())
    );
    const lowerSection = panel.querySelector("#zerogSettings, #pinnedAppsSettings, #settingsLegalLinks, .about-dropdown");

    if (cursorAnchor) {
      cursorAnchor.after(section);
    } else if (legalHeading) {
      panel.insertBefore(section, legalHeading);
    } else if (lowerSection) {
      panel.insertBefore(section, lowerSection);
    } else {
      panel.appendChild(section);
    }
  }

  const bgUpload = panel.querySelector("#bgUpload");
  if (bgUpload && bgUpload.dataset.backgroundWired !== "true") {
    bgUpload.addEventListener("change", async event => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;

      bgUpload.disabled = true;
      try {
        const prepared = await resizeBackgroundBlob(file);
        applyBackground(prepared || await readBlobAsDataUrl(file));
      } catch (error) {
        console.warn("360 could not process the selected background:", error);
        try {
          applyBackground(await readBlobAsDataUrl(file));
        } catch (readError) {
          console.error("360 could not read the selected background:", readError);
        }
      } finally {
        bgUpload.disabled = false;
      }
    });
    bgUpload.dataset.backgroundWired = "true";
  }

  const bgUrlBtn = panel.querySelector("#bgUrlBtn");
  if (bgUrlBtn && bgUrlBtn.dataset.backgroundWired !== "true") {
    bgUrlBtn.addEventListener("click", async () => {
      const url = panel.querySelector("#bgUrlInput")?.value.trim();
      if (!url) return;

      bgUrlBtn.disabled = true;
      try {
        applyBackground(await prepareBackgroundUrl(url));
      } finally {
        bgUrlBtn.disabled = false;
      }
    });
    bgUrlBtn.dataset.backgroundWired = "true";
  }

  const bgResetBtn = panel.querySelector("#bgResetBtn");
  if (bgResetBtn && bgResetBtn.dataset.backgroundWired !== "true") {
    bgResetBtn.addEventListener("click", () => {
      try {
        localStorage.removeItem("customBG");
        localStorage.removeItem("bg");
      } catch (error) {}
      paintBackground("");
      const urlInput = panel.querySelector("#bgUrlInput");
      if (urlInput) urlInput.value = "";
      const fileInput = panel.querySelector("#bgUpload");
      if (fileInput) fileInput.value = "";
    });
    bgResetBtn.dataset.backgroundWired = "true";
  }
}

/* ============================================================
   RIPPLE EFFECT
   ============================================================ */
document.addEventListener("mousedown", e => {
  const target = e.target.closest("[data-ripple], button, .swatch, .auth-btn");
  if (!target) return;
  if (target.matches("input, textarea, select, .overlay, .auth-popup")) return;

  const rect   = target.getBoundingClientRect();
  const size   = Math.max(rect.width, rect.height);
  const x      = e.clientX - rect.left - size / 2;
  const y      = e.clientY - rect.top  - size / 2;
  const ripple = document.createElement("span");
  ripple.className = "ripple-fx";

  Object.assign(ripple.style, {
    position:      "absolute",
    width:         size + "px",
    height:        size + "px",
    left:          x + "px",
    top:           y + "px",
    borderRadius:  "50%",
    background:    "rgba(255,255,255,0.3)",
    transform:     "scale(0)",
    opacity:       "1",
    pointerEvents: "none",
    transition:    "transform 0.5s ease, opacity 0.5s ease"
  });

  const prevPosition = getComputedStyle(target).position;
  if (prevPosition === "static") target.style.position = "relative";
  target.style.overflow = "hidden";
  target.appendChild(ripple);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      ripple.style.transform = "scale(2.5)";
      ripple.style.opacity   = "0";
    });
  });

  ripple.addEventListener("transitionend", () => {
    ripple.remove();
    if (!target.querySelector(".ripple-fx")) {
      target.style.overflow = "";
      if (prevPosition === "static") target.style.position = "";
    }
  }, { once: true });
});

/* ============================================================
   CLICK SOUND
   ============================================================ */
const clickSound = $("#clickSound");
if (clickSound) {
  document.addEventListener("click", e => {
    const tag = e.target.tagName.toLowerCase();
    if (["button", "a"].includes(tag) || e.target.classList.contains("nav-item")) {
      clickSound.currentTime = 0;
      clickSound.play().catch(() => {});
    }
  });
}

/* ============================================================
   PWA INSTALL
============================================================ */
(function initPwaInstallBanner() {
    const dismissedStorageKey = "360-pwa-install-dismissed";
    const neverShowAgainStorageKey = "360-pwa-install-never-show-again";
    const legacyButtons = document.querySelectorAll("#installBtn");

    legacyButtons.forEach(button => button.remove());

    const banner = document.createElement("aside");
    banner.id = "pwa-install-banner";
    banner.className = "pwa-install-banner";
    banner.setAttribute("role", "region");
    banner.setAttribute("aria-label", "Download 360");
    banner.dataset.position = "bottom-right";
    banner.hidden = true;
    banner.innerHTML = `
        <img class="pwa-install-banner__icon" src="/favicon.ico" alt="" aria-hidden="true">
        <div class="pwa-install-banner__copy">
            <p class="pwa-install-banner__title">Get the 360 app</p>
            <p class="pwa-install-banner__description">Download the version for your device.</p>
            <label class="pwa-install-banner__never">
                <input class="pwa-install-banner__never-checkbox" type="checkbox">
                <span>Do not show again</span>
            </label>
        </div>
        <a class="pwa-install-banner__action" href="/download">
            Download <span class="pwa-install-banner__arrow" aria-hidden="true">→</span>
        </a>
        <button class="pwa-install-banner__close" type="button" aria-label="Dismiss install banner">×</button>
        <span class="pwa-install-banner__accent" aria-hidden="true"></span>
    `;

    document.body.appendChild(banner);

    const closeButton = banner.querySelector(".pwa-install-banner__close");
    const neverShowAgainCheckbox = banner.querySelector(".pwa-install-banner__never-checkbox");

    let installAvailable = false;
    let dismissed = false;
    let neverShowAgain = false;
    let showTimer = null;
    let placementFrame = 0;

    try {
        neverShowAgain = localStorage.getItem(neverShowAgainStorageKey) === "true";
    } catch {
        neverShowAgain = false;
    }

    try {
        dismissed = neverShowAgain || sessionStorage.getItem(dismissedStorageKey) === "true";
    } catch {
        dismissed = neverShowAgain;
    }

    neverShowAgainCheckbox.checked = neverShowAgain;

    function isInstalled() {
        const standalone = window.matchMedia
            ? window.matchMedia("(display-mode: standalone)").matches
            : false;

        return standalone || navigator.standalone === true;
    }

    function getVisibleElementBounds(element) {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();

        if (style.display === "none"
            || style.visibility === "hidden"
            || Number(style.opacity) <= 0.02
            || rect.width <= 1
            || rect.height <= 1
            || rect.bottom <= 0
            || rect.right <= 0
            || rect.top >= window.innerHeight
            || rect.left >= window.innerWidth) {
            return null;
        }

        return { rect, style };
    }

    function isVisibleElement(element) {
        return getVisibleElementBounds(element) !== null;
    }

    function hasBlockingOverlay() {
        const blockers = document.querySelectorAll(
            ".overlay.active, .custom-modal-backdrop, dialog[open], [aria-modal='true'], .settings-panel.open, .sidebar.open"
        );

        return Array.from(blockers).some(isVisibleElement);
    }

    function getObstacleWeight(element, style) {
        const className = typeof element.className === "string" ? element.className.toLowerCase() : "";
        const isControl = element.matches(
            "button, a[href], input:not([type='hidden']), textarea, select, [role='button']"
        );
        const isMedia = element.matches("video, canvas, iframe");
        const isHeading = element.matches("h1, h2, h3");
        const isText = element.matches("p, li, pre, table");
        const isOverlay = element.matches("[role='dialog'], [aria-modal='true'], dialog[open]")
            || /modal|cookie|toast|consent|notification/.test(className);
        const isFixed = style.position === "fixed" || style.position === "sticky";

        let weight = 0.8;

        if (isControl) weight = 4.5;
        else if (isMedia) weight = 3;
        else if (isHeading) weight = 1.7;
        else if (isText) weight = 1.1;

        if (isOverlay) weight = 8;
        if (element.hasAttribute("data-pwa-avoid")) weight = 10;
        if (isFixed) weight += 2;

        if (element.tagName.toLowerCase() === "button" && element.disabled) weight = 1;

        return weight;
    }

    function getOverlapScore(candidate, obstacles, bannerWidth, bannerHeight) {
        const bannerArea = Math.max(1, bannerWidth * bannerHeight);
        let score = candidate.preference * 0.01;

        obstacles.forEach(obstacle => {
            const rect = obstacle.rect;
            const overlapWidth = Math.max(
                0,
                Math.min(candidate.left + bannerWidth, rect.right)
                    - Math.max(candidate.left, rect.left)
            );
            const overlapHeight = Math.max(
                0,
                Math.min(candidate.top + bannerHeight, rect.bottom)
                    - Math.max(candidate.top, rect.top)
            );

            if (!overlapWidth || !overlapHeight) return;

            const overlapRatio = (overlapWidth * overlapHeight) / bannerArea;
            score += overlapRatio * obstacle.weight;
        });

        return score;
    }

    function positionBanner() {
        placementFrame = 0;

        if (banner.hidden || !installAvailable || dismissed) return;

        if (hasBlockingOverlay()) {
            banner.classList.remove("is-visible");
            banner.classList.add("is-suspended");
            return;
        }

        banner.classList.remove("is-suspended");

        const viewportWidth = document.documentElement.clientWidth;
        const viewportHeight = window.visualViewport
            ? window.visualViewport.height
            : window.innerHeight;
        const bannerWidth = Math.min(banner.offsetWidth, viewportWidth);
        const bannerHeight = banner.offsetHeight;
        const margin = viewportWidth <= 640 ? 12 : 18;
        const right = Math.max(margin, viewportWidth - bannerWidth - margin);
        const bottom = Math.max(margin, viewportHeight - bannerHeight - margin);
        const center = Math.max(margin, (viewportWidth - bannerWidth) / 2);

        const candidates = [
            { position: "bottom-right", left: right, top: bottom, preference: 0 },
            { position: "bottom-left", left: margin, top: bottom, preference: 1 },
            { position: "top-right", left: right, top: margin, preference: 2 },
            { position: "top-left", left: margin, top: margin, preference: 3 },
            { position: "top-center", left: center, top: margin, preference: 4 },
            { position: "bottom-center", left: center, top: bottom, preference: 5 }
        ];

        const obstacles = Array.from(document.querySelectorAll([
            "button",
            "a[href]",
            "input:not([type='hidden'])",
            "textarea",
            "select",
            "[role='button']",
            "[role='dialog']",
            "[aria-modal='true']",
            "[data-pwa-avoid]",
            "h1",
            "h2",
            "h3",
            "p",
            "li",
            "pre",
            "table",
            "video",
            "canvas",
            "iframe",
            ".cookie-banner",
            ".cookie-notice",
            ".cookie-consent",
            ".toast",
            ".toast-container",
            ".search-shell",
            ".search-box",
            ".chat-window",
            ".app-toolbar",
            ".sidebar-toggle",
            ".auth-top-right",
            ".settings-panel.open",
            ".sidebar.open"
        ].join(",")))
            .filter(element => element !== banner && !banner.contains(element))
            .map(element => {
                const bounds = getVisibleElementBounds(element);
                if (!bounds) return null;

                return {
                    rect: bounds.rect,
                    weight: getObstacleWeight(element, bounds.style)
                };
            })
            .filter(Boolean);

        let bestCandidate = candidates[0];
        let bestScore = Infinity;

        candidates.forEach(candidate => {
            const score = getOverlapScore(candidate, obstacles, bannerWidth, bannerHeight);

            if (score < bestScore) {
                bestScore = score;
                bestCandidate = candidate;
            }
        });

        banner.dataset.position = bestCandidate.position;
        banner.style.setProperty("--pwa-install-left", bestCandidate.left + "px");
        banner.style.setProperty("--pwa-install-top", bestCandidate.top + "px");
        banner.classList.add("is-visible");
    }

    function schedulePlacement() {
        if (placementFrame || banner.hidden || !installAvailable || dismissed) return;

        placementFrame = requestAnimationFrame(positionBanner);
    }

    function hideBanner() {
        banner.classList.remove("is-visible", "is-suspended");

        window.setTimeout(() => {
            if (!banner.classList.contains("is-visible")) {
                banner.hidden = true;
            }
        }, 420);
    }

    function dismissBanner() {
        dismissed = true;

        try {
            sessionStorage.setItem(dismissedStorageKey, "true");
        } catch {
            dismissed = true;
        }

        hideBanner();
    }

    closeButton.addEventListener("click", dismissBanner);

    neverShowAgainCheckbox.addEventListener("change", () => {
        if (!neverShowAgainCheckbox.checked) return;

        neverShowAgain = true;

        try {
            localStorage.setItem(neverShowAgainStorageKey, "true");
        } catch {
            // The banner is still dismissed for this session if storage is unavailable.
        }

        dismissBanner();
    });

    window.addEventListener("beforeinstallprompt", event => {
        event.preventDefault();

        if (isInstalled() || dismissed) return;

        installAvailable = true;
        window.clearTimeout(showTimer);

        showTimer = window.setTimeout(() => {
            if (!installAvailable || dismissed || isInstalled()) return;

            banner.hidden = false;
            schedulePlacement();
        }, 650);
    });

    window.addEventListener("appinstalled", () => {
        installAvailable = false;
        dismissed = true;
        window.clearTimeout(showTimer);
        hideBanner();
    });

    window.addEventListener("resize", schedulePlacement, { passive: true });
    window.addEventListener("orientationchange", schedulePlacement, { passive: true });
    window.addEventListener("scroll", schedulePlacement, { passive: true, capture: true });

    if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", schedulePlacement, { passive: true });
        window.visualViewport.addEventListener("scroll", schedulePlacement, { passive: true });
    }

    if ("ResizeObserver" in window) {
        const resizeObserver = new ResizeObserver(schedulePlacement);
        resizeObserver.observe(document.documentElement);
    }

    const mutationObserver = new MutationObserver(mutations => {
        const pageChanged = mutations.some(mutation => {
            const target = mutation.target.nodeType === 1
                ? mutation.target
                : mutation.target.parentElement;

            return target && target !== banner && !banner.contains(target);
        });

        if (pageChanged) schedulePlacement();
    });

    mutationObserver.observe(document.body, {
        attributes: true,
        attributeFilter: ["class", "style", "hidden", "open", "aria-modal"],
        childList: true,
        subtree: true
    });
})();

/* ============================================================
   ACTIVE NAV MARK
   ============================================================ */
function markActiveNav() {
  const path = location.pathname.replace(/\/+$/, "") || "/";
  $$(".nav-item[data-href]").forEach(item => {
    const href = item.dataset.href.replace(/\/+$/, "") || "/";
    // Normalise: strip leading ../
    const normHref = href.replace(/^(\.\.\/)+/, "/");
    item.classList.toggle("active", path === normHref || path.endsWith(normHref));
  });
}
markActiveNav();


/* ============================================================
   PINNED APPS CUSTOMIZATION
   ============================================================ */
function initPinnedAppsSettings() {
  const panel = document.getElementById("settingsPanel");
  if (!panel || panel.querySelector("#pinnedAppsSettings")) return;

  const section = document.createElement("div");
  section.id = "pinnedAppsSettings";
  section.className = "pinned-apps-settings";
  section.innerHTML = `
    <h3>Pinned Apps</h3>
    <div class="settings-label">Menu bar location</div>
    <select id="pinnedAppsPosition" class="settings-select">
      <option value="after-apps">Under Apps</option>
      <option value="top">Top section</option>
      <option value="bottom">Bottom section</option>
    </select>
    <div class="settings-label">Pinned shortcuts</div>
    <div id="pinnedAppsList" class="pinned-apps-list"></div>
  `;
  panel.appendChild(section);

  const positionSelect = section.querySelector("#pinnedAppsPosition");
  positionSelect.value = getPinnedAppsPosition();
  positionSelect.addEventListener("change", () => {
    localStorage.setItem(PINNED_APPS_POSITION_KEY, positionSelect.value);
    refreshSidebarAfterPinnedAppChange();
  });

  const list = section.querySelector("#pinnedAppsList");
  PINNED_APP_CATALOG.forEach(app => {
    const row = document.createElement("label");
    row.className = "pinned-app-toggle";
    const checked = getPinnedAppHrefs().includes(normalizeAppHref(app.href));
    row.innerHTML = `<span>${app.icon} ${escapeHtml(app.label)}</span><input type="checkbox" ${checked ? "checked" : ""} data-href="${app.href}">`;
    row.querySelector("input").addEventListener("change", () => togglePinnedApp(app.href));
    list.appendChild(row);
  });
}


function initZeroGSettings() {
  const panel = document.getElementById("settingsPanel");
  if (!panel) return;

  let section = panel.querySelector("#zerogSettings");
  if (!section) {
    section = document.createElement("div");
    section.id = "zerogSettings";
    section.innerHTML = `
      <h3 style="margin-top:25px;">360 Zero-G</h3>
      <button type="button" class="appearance-mode-toggle zg-mode-toggle" id="zerogRow" aria-pressed="false">
        <span class="appearance-mode-copy">
          <strong>Enable 360 Zero-G</strong>
          <small>Liquid glass floating over a space background</small>
        </span>
        <span class="appearance-mode-switch zg-sw" id="zerogTrack" aria-hidden="true"></span>
      </button>
      <div class="zg-sunrow">
        <span>Sun side (light mode)</span>
        <button type="button" class="zg-sunbtn" data-side="left">Left</button>
        <button type="button" class="zg-sunbtn" data-side="right">Right</button>
      </div>`;

    const pinned = panel.querySelector("#pinnedAppsSettings");
    if (pinned) panel.insertBefore(section, pinned);
    else panel.appendChild(section);
  }

  let modeControls = panel.querySelector("#appearanceModeControls");
  if (!modeControls) {
    modeControls = document.createElement("div");
    modeControls.id = "appearanceModeControls";
    modeControls.className = "appearance-mode-controls";
    modeControls.setAttribute("role", "group");
    modeControls.setAttribute("aria-label", "Appearance modes");
    section.after(modeControls);
  } else if (modeControls.previousElementSibling !== section) {
    section.after(modeControls);
  }

  const row = section.querySelector("#zerogRow");
  const track = section.querySelector("#zerogTrack");
  if (!row || !track) return;

  const sync = () => {
    const zeroG = window.ZeroG;
    const enabled = !!(zeroG && zeroG.isOn);

    track.classList.toggle("on", enabled);
    row.setAttribute("aria-pressed", String(enabled));
    section.classList.toggle("on", enabled);

    section.querySelectorAll(".zg-sunbtn").forEach(button => {
      const selected = !!zeroG && zeroG.sun === button.dataset.side;
      button.classList.toggle("act", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  };

  if (row.dataset.wired !== "true") {
    row.addEventListener("click", () => {
      if (window.ZeroG) {
        window.ZeroG.toggle();
        sync();
      }
    });
    row.dataset.wired = "true";
  }

  section.querySelectorAll(".zg-sunbtn").forEach(button => {
    if (button.dataset.wired === "true") return;
    button.addEventListener("click", event => {
      event.stopPropagation();
      if (window.ZeroG) {
        window.ZeroG.setSun(button.dataset.side);
        sync();
      }
    });
    button.dataset.wired = "true";
  });

  if (!section.dataset.syncWired) {
    document.addEventListener("zerog-change", sync);
    section.dataset.syncWired = "true";
  }

  (function wait(attempt) {
    if (window.ZeroG) sync();
    else if (attempt < 80) setTimeout(() => wait(attempt + 1), 100);
  })(0);
}



function polishSettingsPanel() {
  const panel = document.getElementById("settingsPanel");
  if (!panel) return;

  panel.querySelectorAll("label").forEach(label => {
    if (label.textContent.trim().startsWith("Dark mode")) {
      label.classList.add("settings-mode-row");
    }
  });

  if (!panel.querySelector("#settingsLegalLinks")) {
    const hasStaticLegalLinks = !!panel.querySelector(".legal-link");
    const legal = document.createElement("details");
    legal.id = "settingsLegalLinks";
    legal.className = "settings-legal";

    const legalSection = hasStaticLegalLinks ? "" : `
      <section class="settings-legal-group" aria-label="Legal">
        <h4>Legal</h4>
        <div class="settings-link-list">
          <a href="/tos"><span data-octicon="law"></span> Terms of Service</a>
          <a href="/privacypolicy"><span data-octicon="lock"></span> Privacy Policy</a>
        </div>
      </section>`;

    legal.innerHTML = `
      <summary>Legal & More Settings</summary>
      <div class="settings-legal-body">
        ${legalSection}
        <section class="settings-legal-group" aria-label="More settings">
          <h4>More Settings</h4>
          <div class="settings-link-list">
            <a href="/settings"><span data-octicon="gear"></span> Advanced Settings</a>
          </div>
        </section>
      </div>`;
    panel.appendChild(legal);
  }

  let about = panel.querySelector(".about-dropdown");
  let aboutHeading = Array.from(panel.querySelectorAll("h3")).find(heading =>
    heading.textContent.trim().toLowerCase() === "about"
  );

  if (!about) {
    about = document.createElement("details");
    about.className = "about-dropdown";
    about.innerHTML = `
      <summary>ℹ️ What is 360?</summary>
      <p>360 is a digital workspace with search, communication, productivity, and web tools in one place.</p>`;
  }

  if (!aboutHeading) {
    aboutHeading = document.createElement("h3");
    aboutHeading.textContent = "About";
    panel.append(aboutHeading);
  }

  if (!about.isConnected) {
    aboutHeading.after(about);
  } else if (about.previousElementSibling !== aboutHeading) {
    aboutHeading.after(about);
  }

  if (window.Octicons?.hydrate) window.Octicons.hydrate(panel);
}

function initAppsPagePinButtons() {
  document.querySelectorAll(".app-card[href]").forEach(card => {
    const href = normalizeAppHref(card.getAttribute("href"));
    const app = PINNED_APP_CATALOG.find(item => normalizeAppHref(item.href) === href);
    if (!app) return;

    let btn = card.querySelector(".app-pin-btn");
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "app-pin-btn";
      btn.dataset.href = app.href;
      btn.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        togglePinnedApp(app.href);
      });
      card.appendChild(btn);
    }

    const pinned = getPinnedAppHrefs().includes(normalizeAppHref(app.href));
    btn.classList.toggle("pinned", pinned);
    btn.innerHTML = pinned ? '<span data-octicon="star-fill"></span> Pinned!' : '<span data-octicon="star"></span> Pin';
    btn.setAttribute("aria-label", `${pinned ? "Unpin" : "Pin"} ${app.label} on the menu bar`);
  });
}

initPinnedAppsSettings();
initZeroGSettings();
polishSettingsPanel();
initBackgroundSettings();
initAppsPagePinButtons();

console.log("%c360 V.3.6.2 — main.js loaded.", "color:#4ade80;font-weight:bold;font-size:14px;");

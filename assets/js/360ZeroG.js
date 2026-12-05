/* ============================================================
   360 ZERO-G — 360ZeroG.js  (EXPERIMENTAL)
   Applies the Zero-G liquid glass visual site-wide when enabled
   and makes every glass element drift freely (translation only).
   Loaded on every page by main.js, but it only turns ON when the
   flag set by /zerog.html exists. No settings-panel injection.
   ============================================================ */
(function () {
  "use strict";
  const KEY = "360_zerog_mode";
  const CLS = "zerog-mode";
  const SEL = ".sidebar, .settings-panel, .result-card, .game-card, .stat-card, .ai-bubble.assistant, #quoteCard, #weatherContent, #ai-output, #shortResult, .translator-box, .infobox, .knowledge-panel, .paa-section, .chat-left, .auth-box, .modal-box, .emoji-picker, #profile-popup, #suggestions-dropdown, .msg-actions, .reaction-pill, #search-form, .custom-search-form, #strip-search-form, #chat-input-row, .search-bar-strip, .chat-header, .logo-main, .clock-pill, .weather-chip, .page-btn, .pill-btn, input:not([type=\"checkbox\"]):not([type=\"radio\"]):not([type=\"color\"]):not([type=\"file\"]), textarea, select";
  const SUN_KEY = "360_zerog_sun";
  let on = false, mo = null, space = null;
  /* Make sure the stylesheet is present even on pages without main.js */
  if (!document.querySelector('link[href$="360ZeroG.css"]')) {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = "/assets/css/360ZeroG.css";
    document.head.appendChild(l);
  }
  const ls = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  function syncTheme() {
    /* follow the user's official dark-mode setting (same key main.js uses) */
    document.body.classList.toggle("dark", ls("darkMode") === "true");
  }
  function sunSide() { return ls(SUN_KEY) === "left" ? "left" : "right"; }
  function applySun() {
    document.body.classList.toggle("zg-sun-left", sunSide() === "left");
    document.body.classList.toggle("zg-sun-right", sunSide() === "right");
  }
  function lens() {
    if (document.getElementById("zg-lens-svg")) return;
    const d = document.createElement("div");
    d.id = "zg-lens-svg";
    d.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
    d.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"><filter id="zg-lens" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">' +
      '<feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="7" result="n"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="n" scale="26" xChannelSelector="R" yChannelSelector="G"/></filter></svg>';
    document.body.appendChild(d);
  }
  function buildSpace() {
    lens();
    if (space && document.body.contains(space)) return;
    space = document.createElement("div");
    space.id = "zg-space";
    let h = '<div class="zg-sunwrap"><div class="zg-bloom"></div><div class="zg-rays zg-rays-c"></div><div class="zg-rays zg-rays-a"></div><div class="zg-rays zg-rays-b"></div><div class="zg-sun"></div></div>';
    for (let i = 0; i < 180; i++) {
      const lvl = Math.random(), sz = lvl > .93 ? 3 : lvl > .7 ? 2 : 1.2;
      const o2 = lvl > .93 ? 1 : lvl > .7 ? .85 : lvl > .4 ? .55 : .3;
      h += `<i class="zg-star" style="left:${rnd(0,100)}%;top:${rnd(0,100)}%;width:${sz}px;height:${sz}px;` +
           `--o1:${(o2*.3).toFixed(2)};--o2:${o2};--t:${rnd(2,7)}s;--d:-${rnd(0,7)}s;` +
           (lvl > .93 ? "box-shadow:0 0 8px 2px rgba(200,215,255,.9);" : lvl > .7 ? "box-shadow:0 0 4px 1px rgba(200,215,255,.5);" : "") + '"></i>';
    }
    space.innerHTML = h;
    document.body.prepend(space);
  }
  const rnd = (a, b) => (Math.random() * (b - a) + a).toFixed(1);

  function floatEl(el) {
    if (el.dataset.zg) return;
    el.dataset.zg = "1";
    const s = el.style;
    s.setProperty("--zg-dur", rnd(9, 17) + "s");
    s.setProperty("--zg-delay", "-" + rnd(0, 14) + "s");
    for (let i = 1; i <= 4; i++) {
      s.setProperty("--zg-x" + i, rnd(-20, 20) + "px");
      s.setProperty("--zg-y" + i, rnd(-26, 26) + "px");
    }
    /* intentionally static */
  }
  function scan() {
    if (!on) return;
    /* elements stay still — no floating */
  }
  function clear() {
    document.querySelectorAll("[data-zg]").forEach((el) => {
      el.classList.remove("zg-float");
      el.removeAttribute("data-zg");
      ["--zg-dur", "--zg-delay", "--zg-x1", "--zg-x2", "--zg-x3", "--zg-x4", "--zg-y1", "--zg-y2", "--zg-y3", "--zg-y4"]
        .forEach((p) => el.style.removeProperty(p));
    });
  }
  function bgWatch() {
    const upd = () => document.body.classList.toggle("has-custom-bg", !!document.body.style.backgroundImage);
    upd();
    if (!window.__zgBgMo) {
      window.__zgBgMo = new MutationObserver(upd);
      window.__zgBgMo.observe(document.body, { attributes: true, attributeFilter: ["style"] });
    }
  }
  function apply(v) {
    on = v;
    document.body.classList.toggle(CLS, v);
    if (v) {
      syncTheme(); applySun(); buildSpace(); bgWatch();
      scan();
      if (!mo) {
        let t = 0;
        mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(scan, 150); });
        mo.observe(document.body, { childList: true, subtree: true });
      }
    } else {
      if (mo) { mo.disconnect(); mo = null; }
      clear();
    }
  }
  function set(v) {
    try { localStorage.setItem(KEY, v ? "true" : "false"); } catch (e) {}
    apply(v);
  }
  window.ZeroG = {
    enable: () => set(true),
    disable: () => set(false),
    toggle: () => set(!on),
    setSun: (side) => { try { localStorage.setItem(SUN_KEY, side === "left" ? "left" : "right"); } catch (e) {} applySun(); },
    get sun() { return sunSide(); },
    get isOn() { return on; },
  };
  function init() {
    let v = false;
    try { v = localStorage.getItem(KEY) === "true"; } catch (e) {}
    apply(v);
  }
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) apply(e.newValue === "true");
    else if (on && e.key === "darkMode") syncTheme();
    else if (e.key === SUN_KEY) applySun();
  });
  if (document.body) init(); else document.addEventListener("DOMContentLoaded", init);
})();

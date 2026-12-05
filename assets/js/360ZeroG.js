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
  let on = false, mo = null;
  const rnd = (a, b) => (Math.random() * (b - a) + a).toFixed(1);

  function floatEl(el) {
    if (el.dataset.zg) return;
    el.dataset.zg = "1";
    const s = el.style;
    s.setProperty("--zg-dur", rnd(11, 22) + "s");
    s.setProperty("--zg-delay", "-" + rnd(0, 14) + "s");
    for (let i = 1; i <= 4; i++) {
      s.setProperty("--zg-x" + i, rnd(-9, 9) + "px");
      s.setProperty("--zg-y" + i, rnd(-11, 11) + "px");
    }
    el.classList.add("zg-float");
  }
  function scan() {
    if (!on) return;
    document.querySelectorAll(SEL).forEach(floatEl);
  }
  function clear() {
    document.querySelectorAll("[data-zg]").forEach((el) => {
      el.classList.remove("zg-float");
      el.removeAttribute("data-zg");
      ["--zg-dur", "--zg-delay", "--zg-x1", "--zg-x2", "--zg-x3", "--zg-x4", "--zg-y1", "--zg-y2", "--zg-y3", "--zg-y4"]
        .forEach((p) => el.style.removeProperty(p));
    });
  }
  function apply(v) {
    on = v;
    document.body.classList.toggle(CLS, v);
    if (v) {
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
    get isOn() { return on; },
  };
  function init() {
    let v = false;
    try { v = localStorage.getItem(KEY) === "true"; } catch (e) {}
    apply(v);
  }
  window.addEventListener("storage", (e) => { if (e.key === KEY) apply(e.newValue === "true"); });
  if (document.body) init(); else document.addEventListener("DOMContentLoaded", init);
})();

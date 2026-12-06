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
  /* Apps and Games hubs are excluded on purpose (no effect there). */
  const P = location.pathname.toLowerCase().replace(/\.html$/, "").replace(/\/+$/, "") || "/";
  const EXCLUDED = P === "/apps" || P === "/apps/index" || P === "/games" || P.indexOf("/games/") === 0;
  let seen = new WeakSet();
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

  /* ── Procedural Milky Way (canvas, no image) ── */
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function paintGalaxy(cv) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = cv.width = Math.round(innerWidth * dpr), h = cv.height = Math.round(innerHeight * dpr);
    const ctx = cv.getContext("2d"); if (!ctx) return;
    const R = rng(360), g = () => (R() + R() + R() + R() - 2) / 2;      /* ~gaussian -1..1 */
    const unit = Math.max(h, w * 0.75);                                 /* scale basis */
    const ang = 17 * Math.PI / 180, dx = Math.sin(ang), dy = -Math.cos(ang);
    const px = -dy, py = dx;                                            /* perpendicular */
    const cx = w * 0.47, cy = h * 0.5, L = unit * 1.35;
    const hwAt = (t) => unit * (0.085 + 0.075 * Math.exp(-t * t * 4)) ;  /* bulges at the core */
    const P = (t, o) => [cx + dx * t * L / 2 + px * o, cy + dy * t * L / 2 + py * o];
    let gain = 1;
    const blob = (x, y, r, col, a, sy) => {
      a *= gain;
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(sy || 1, 1);
      const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = gr; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.restore();
    };
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = "lighter";
    /* big faint nebula washes (violet left, rose lower-left, blue right) */
    blob(w * 0.05, h * 0.42, unit * 0.55, "130,80,175", 0.10);
    blob(w * 0.08, h * 0.9, unit * 0.5, "190,80,110", 0.11);
    blob(w * 0.92, h * 0.2, unit * 0.5, "60,90,200", 0.08);
    gain = 0.3;
    /* soft galactic haze along the band */
    for (let i = 0; i < 1000; i++) {
      const t = g() * 0.95, [x, y] = P(t, g() * hwAt(t) * 1.1);
      const core = Math.exp(-t * t * 6), warm = core > 0.35;
      blob(x, y, hwAt(t) * (0.7 + R() * 1.4) * dpr / dpr, warm ? "215,140,105" : "165,125,185", (0.004 + 0.012 * core) * (0.4 + R() * 1.4), 0.3 + R() * 0.5);
    }
    /* blue-violet outer glow of the band */
    for (let i = 0; i < 160; i++) { const t = g() * 1.1, [x, y] = P(t, g() * hwAt(t) * 1.5); blob(x, y, hwAt(t) * 1.6, "90,100,200", 0.01, 0.7); }
    gain = 0.45;
    /* the bright core */
    const [nx, ny] = P(0.02, 0);
    blob(nx, ny, unit * 0.16, "230,130,95", 0.07, 0.6);
    blob(nx, ny, unit * 0.09, "255,190,135", 0.2, 0.6);
    blob(nx - unit * 0.005, ny + unit * 0.01, unit * 0.045, "255,225,190", 0.5, 0.55);
    blob(nx + unit * 0.02, ny - unit * 0.05, unit * 0.04, "255,185,125", 0.16, 0.5);
    gain = 1;
    /* dark dust lanes cutting across the glow */
    ctx.globalCompositeOperation = "source-over";
    for (let i = 0; i < 420; i++) {
      const t = g() * 0.85, off = g() * hwAt(t) * 1.1; if (Math.abs(t) < 0.1 && Math.abs(off) < hwAt(t) * 0.5) continue; const [x, y] = P(t, off);
      const r = unit * (0.015 + R() * 0.05);
      blob(x, y, r, "4,2,12", 0.11 + R() * 0.14, 0.3 + R() * 0.5);
    }
    for (let i = 0; i < 120; i++) {                                     /* long thin rifts */
      const t = (R() - 0.5) * 1.4, [x, y] = P(t, g() * hwAt(t) * 0.5);
      blob(x, y, unit * (0.05 + R() * 0.08), "3,1,9", 0.06 + R() * 0.07, 0.12 + R() * 0.15);
    }
    /* orange-brown dust glowing at the rims */
    ctx.globalCompositeOperation = "lighter"; gain = 0.45;
    for (let i = 0; i < 260; i++) {
      const t = g() * 0.7, s = R() < 0.5 ? -1 : 1, [x, y] = P(t, s * hwAt(t) * (0.35 + R() * 0.5));
      blob(x, y, unit * (0.01 + R() * 0.035), "200,110,70", 0.02 + R() * 0.03, 0.4 + R() * 0.5);
    }
    gain = 1;
    /* stars — thousands, denser inside the band, varied colours */
    const cols = [[205, 222, 255], [255, 255, 255], [255, 238, 200], [255, 190, 140], [150, 185, 255], [255, 160, 130]];
    const wts = [0.34, 0.26, 0.14, 0.12, 0.10, 0.04];
    const pick = () => { let r = R(), k = 0; while (k < 5 && (r -= wts[k]) > 0) k++; return cols[k]; };
    const star = (x, y, sz, a, c) => {
      if (sz < 2.2) { ctx.fillStyle = `rgba(${c},${a})`; ctx.fillRect(x, y, sz, sz); return; }
      const gr = ctx.createRadialGradient(x, y, 0, x, y, sz * 2.6);
      gr.addColorStop(0, `rgba(${c},${a})`); gr.addColorStop(0.25, `rgba(${c},${a * 0.35})`); gr.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = gr; ctx.fillRect(x - sz * 2.6, y - sz * 2.6, sz * 5.2, sz * 5.2);
    };
    const N = Math.round(Math.min(16000, (w * h) / 85));
    for (let i = 0; i < N; i++) {
      const x = R() * w, y = R() * h;
      const d = Math.abs((x - cx) * px + (y - cy) * py), t = ((x - cx) * dx + (y - cy) * dy) / (L / 2);
      const inBand = Math.exp(-(d * d) / (2 * Math.pow(hwAt(t) * 0.8, 2)));
      if (R() > 0.8 + 0.2 * inBand) continue;
      const big = R(), c = pick().join(",");
      if (big > 0.994) star(x, y, 2.6 * dpr, 0.95, c);
      else if (big > 0.975) star(x, y, 1.5 * dpr, 0.9, c);
      else star(x, y, (0.9 + R() * 0.6) * dpr, 0.4 + R() * 0.6, c);
    }
    for (let i = 0; i < 3500; i++) {                                    /* dense faint star-cloud inside the band */
      const t = g() * 0.85, [x, y] = P(t, g() * hwAt(t) * 0.7);
      star(x, y, (0.7 + R() * 0.5) * dpr, 0.2 + R() * 0.45, pick().join(","));
    }
    /* vignette */
    ctx.globalCompositeOperation = "source-over";
    const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
    v.addColorStop(0, "rgba(0,0,10,0)"); v.addColorStop(1, "rgba(0,0,12,.55)");
    ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
  }
  let galTimer = 0;
  window.addEventListener("resize", () => { clearTimeout(galTimer); galTimer = setTimeout(() => { const cv = document.querySelector("#zg-space .zg-gal"); if (cv && on) paintGalaxy(cv); }, 250); });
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
    space.innerHTML = '<canvas class="zg-gal"></canvas>' + h;
    document.body.prepend(space);
    try { paintGalaxy(space.querySelector(".zg-gal")); } catch (e) { console.warn("galaxy", e); }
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
  const rgba = (c) => { const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,/\s]+([\d.]+))?/.exec(c); return m ? (m[4] === undefined ? 1 : +m[4]) : 0; };
  function autoGlass() {
    const vw = innerWidth, vh = innerHeight;
    const els = document.querySelectorAll("div,section,aside,header,nav,main,article,form,dialog,footer,ul,details");
    const lim = Math.min(els.length, 4000);
    for (let i = 0; i < lim; i++) {
      const el = els[i];
      if (seen.has(el) || el.closest("#zg-space,#zg-lens-svg")) continue;
      seen.add(el);
      if (el.matches(SEL) || el.matches(".leaflet-container,.leaflet-pane")) continue;
      if (el.querySelector(":scope > canvas, :scope > video, :scope > iframe")) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.backgroundImage !== "none" || rgba(cs.backgroundColor) < 0.45) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 70 || r.height < 30) continue;
      if (r.width >= vw * 0.96 && r.height >= vh * 0.88 && cs.position !== "fixed") { el.classList.add("zg-clear"); continue; }
      const nested = el.parentElement && el.parentElement.closest(".zg-auto," + SEL);
      el.classList.add(nested ? "zg-flatA" : "zg-auto");
    }
  }
  function scan() {
    if (!on) return;
    autoGlass();
    /* elements stay still — no floating */
  }
  function clear() {
    seen = new WeakSet(); document.querySelectorAll(".zg-auto,.zg-flatA,.zg-clear").forEach((el) => el.classList.remove("zg-auto", "zg-flatA", "zg-clear"));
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
    if (EXCLUDED) v = false;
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

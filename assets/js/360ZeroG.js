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


  /* ── Procedural Andromeda-style galaxy (no image). Float-precision shading
        + dithering → smooth, no banding/grid. Square, centred, never stretched. ── */
  function paintGalaxy(box) {
    const old = box.querySelectorAll("canvas"); old.forEach((c) => c.remove());
    const cssSize = Math.max(innerWidth, innerHeight);
    const dpr = window.devicePixelRatio || 1;
    const NB = 1280;                                                   /* nebula resolution (smooth field) */
    const SS = Math.max(1536, Math.min(4096, Math.round(cssSize * dpr * 1.25))); /* star layer up to 4K */
    const neb = document.createElement("canvas"); neb.width = neb.height = NB;
    const stars = document.createElement("canvas"); stars.width = stars.height = SS;
    [neb, stars].forEach((c) => { c.style.cssText = "position:absolute;inset:0;width:100%;height:100%"; box.appendChild(c); });

    /* smooth value-noise tile (quintic interpolation — no creases) */
    const T = 256, tile = new Float32Array(T * T);
    let sd = 1234567; const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    for (let i = 0; i < tile.length; i++) tile[i] = rnd();
    const q5 = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const vn = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = q5(x - xi), fy = q5(y - yi);
      const x0 = xi & 255, y0 = yi & 255, x1 = (x0 + 1) & 255, y1 = (y0 + 1) & 255;
      const a = tile[y0 * T + x0], b = tile[y0 * T + x1], c = tile[y1 * T + x0], d = tile[y1 * T + x1];
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    };
    const fbm = (x, y) => 0.5 * vn(x, y) + 0.27 * vn(x * 2.03 + 17.1, y * 2.03 + 5.3) + 0.15 * vn(x * 4.1 + 3.7, y * 4.1 + 11.9) + 0.08 * vn(x * 8.3 + 29.3, y * 8.3 + 2.1);
    const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

    const th0 = -33 * Math.PI / 180, ct = Math.cos(th0), st = Math.sin(th0);
    const CX = -0.005, CY = -0.04, A = 1.15, Q = 0.32;
    const ctx = neb.getContext("2d"), img = ctx.createImageData(NB, NB), D = img.data;
    let row = 0;
    function chunk() {
      const end = Math.min(NB, row + 48);
      for (; row < end; row++) {
        for (let px = 0; px < NB; px++) {
          const u = (px + 0.5) / NB * 2 - 1, v = (row + 0.5) / NB * 2 - 1;
          const dx = u - CX, dy = v - CY, xp = dx * ct + dy * st, yp = -dx * st + dy * ct;
          const xd = xp / A, yd = yp / (A * Q), rr = Math.sqrt(xd * xd + yd * yd), th = Math.atan2(yd, xd);
          /* bulge + nucleus */
          const rb = Math.sqrt((xp / 0.4) ** 2 + (yp / 0.3) ** 2);
          const Ib = 1.5 * Math.exp(-3.3 * Math.pow(rb, 0.45)) + 2.2 * Math.exp(-((rb / 0.055) ** 2));
          /* disk + spiral arms */
          const arm = 0.5 + 0.5 * Math.cos(2 * (th + 3.1 * Math.log(rr + 0.06)) + 0.7);
          const Id = Math.exp(-rr * 1.9) * sm(0, 0.1, rr) * (0.7 + 0.35 * arm) * (0.75 + 0.5 * fbm(xd * 9 + 21, yd * 9 + 4));
          /* dust lanes (reddening, strongest on the near/lower side) */
          const near = 0.5 + 0.5 * Math.max(-1, Math.min(1, yd / Math.max(rr, 0.001)));
          const ph = th + 3.1 * Math.log(rr + 0.06), n1 = fbm(Math.cos(ph) * 2.2 + 5, Math.sin(ph) * 2.2 + Math.log(rr + 0.05) * 6 + 9), n2 = fbm(xd * 14 + 40, yd * 14 + 7);
          const ring = Math.exp(-(((rr - 0.4) / 0.09) ** 2)) * 0.9 + Math.exp(-(((rr - 0.62) / 0.12) ** 2)) * 0.7 + Math.exp(-(((rr - 0.9) / 0.15) ** 2)) * 0.5;
          const lanes = (Math.pow(arm, 2.4) * 0.8 + ring) * sm(0.14, 0.34, rr) * (1 - sm(0.95, 1.25, rr));
          const tau = lanes * (0.45 + 1.0 * near) * (0.35 + 1.3 * n1) * (0.7 + 0.6 * n2);
          /* colours */
          const k = sm(0, 0.6, rr), bl = sm(0.45, 1.0, rr) * (0.45 + 0.55 * arm);
          let dr = 255 + (214 - 255) * k, dg = 236 + (166 - 236) * k, db = 205 + (122 - 205) * k;
          dr += (120 - dr) * bl; dg += (136 - dg) * bl; db += (210 - db) * bl;
          let r = Ib * 255 + Id * dr * 1.15, g = Ib * 238 + Id * dg * 1.15, b = Ib * 205 + Id * db * 1.15;
          /* faint outer halo */
          const hl = Math.exp(-Math.sqrt((xp / 1.5) ** 2 + (yp / 0.62) ** 2) * 2.4) * 0.22;
          r += hl * 120; g += hl * 130; b += hl * 175;
          /* reddening dust */
          r *= Math.exp(-tau * 0.7); g *= Math.exp(-tau * 1.25); b *= Math.exp(-tau * 2.1);
          const wm = 1 - bl * 0.8; g *= 1 - 0.06 * wm; b *= 1 - 0.2 * wm;
          /* pink star-forming knots on the outer arms */
          const hh = sm(0.8, 0.9, fbm(xd * 55 + 70, yd * 55 + 13)) * sm(0.4, 0.8, rr) * (1 - sm(1.0, 1.3, rr)) * (0.4 + 0.6 * arm);
          r += hh * 250; g += hh * 70; b += hh * 120;
          /* companion galaxies */
          const m1 = Math.sqrt(((u + 0.62) / 0.045) ** 2 + ((v + 0.07) / 0.036) ** 2), I1 = Math.exp(-m1 * m1 * 0.5) * 1.6 + Math.exp(-m1 * 0.7) * 0.22;
          const ex = u - 0.56, ey = v - 0.66, ex2 = ex * 0.94 + ey * 0.34, ey2 = -ex * 0.34 + ey * 0.94;
          const m2 = Math.sqrt((ex2 / 0.1) ** 2 + (ey2 / 0.06) ** 2), I2 = Math.exp(-m2 * m2 * 0.4) * 0.8 + Math.exp(-m2 * 0.8) * 0.12;
          r += (I1 + I2) * 255; g += (I1 + I2) * 238; b += (I1 + I2) * 210;
          /* filmic tone map → un-premultiplied RGBA so the sky behind shows through */
          r = 1 - Math.exp(-r / 255 * 0.95); g = 1 - Math.exp(-g / 255 * 0.95); b = 1 - Math.exp(-b / 255 * 0.95);
          const m = Math.max(r, g, b), i = (row * NB + px) * 4, nz = Math.random() - 0.5;
          if (m < 1e-4) { D[i + 3] = 0; continue; }
          D[i] = r / m * 255 + nz; D[i + 1] = g / m * 255 + nz; D[i + 2] = b / m * 255 + nz; D[i + 3] = m * 255 + Math.random() - 0.5;
        }
      }
      if (row < NB) setTimeout(chunk, 0);
      else { ctx.putImageData(img, 0, 0); drawStars(); box.classList.add("loaded"); }
    }
    function drawStars() {
      const c = stars.getContext("2d"); c.clearRect(0, 0, SS, SS);
      const R = (() => { let s2 = 360; return () => { s2 = (s2 * 1664525 + 1013904223) >>> 0; return s2 / 4294967296; }; })();
      const cols = [[205, 222, 255], [255, 255, 255], [255, 238, 205], [255, 190, 140], [150, 185, 255]], wt = [0.34, 0.28, 0.16, 0.12, 0.10];
      const pick = () => { let r = R(), k = 0; while (k < 4 && (r -= wt[k]) > 0) k++; return cols[k]; };
      const sc = SS / 2, N = Math.round(SS * SS / 650);
      for (let i = 0; i < N; i++) {
        const u = R() * 2 - 1, v = R() * 2 - 1, dx = u - CX, dy = v - CY;
        const xd = (dx * ct + dy * st) / A, yd = (-dx * st + dy * ct) / (A * Q), rr = Math.sqrt(xd * xd + yd * yd);
        if (R() > 0.55 + 0.45 * Math.exp(-rr * 1.2)) continue;
        const x = (u + 1) * sc, y = (v + 1) * sc, p = R(), col = pick().join(",");
        const r = p > 0.9985 ? 3.4 : p > 0.992 ? 1.9 : p > 0.95 ? 1.15 : 0.55 + R() * 0.45;
        const px = r * (SS / (cssSize * dpr));                                        /* scale with resolution */
        if (px > 1.4) {
          const g = c.createRadialGradient(x, y, 0, x, y, px * 3.2);
          g.addColorStop(0, `rgba(${col},1)`); g.addColorStop(0.3, `rgba(${col},.55)`); g.addColorStop(1, `rgba(${col},0)`);
          c.fillStyle = g; c.beginPath(); c.arc(x, y, px * 3.2, 0, 6.2832); c.fill();
          if (p > 0.9985) {                                                /* diffraction spikes */
            c.strokeStyle = `rgba(${col},.45)`; c.lineWidth = Math.max(1, px * 0.18);
            const L = px * 11; c.beginPath(); c.moveTo(x - L, y); c.lineTo(x + L, y); c.moveTo(x, y - L); c.lineTo(x, y + L); c.stroke();
          }
        } else {
          c.fillStyle = `rgba(${col},${0.35 + R() * 0.6})`; c.beginPath(); c.arc(x, y, Math.max(0.45, px * 0.62), 0, 6.2832); c.fill();
        }
      }
    }
    chunk();
  }
  let galTimer = 0;
  window.addEventListener("resize", () => { clearTimeout(galTimer); galTimer = setTimeout(() => { const b = document.querySelector("#zg-space .zg-galimg"); if (b && on) { b.classList.remove("loaded"); paintGalaxy(b); } }, 400); });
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
    space.innerHTML = '<div class="zg-galimg"></div>' + h;
    document.body.prepend(space);
    try { paintGalaxy(space.querySelector(".zg-galimg")); } catch (e) { console.warn("galaxy", e); }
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

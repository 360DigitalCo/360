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



  /* ── Procedural Andromeda galaxy — GPU shader (no image, no load wait).
        Draws on the very first frame; the arms/dust swirl very slowly. ── */
  const GL_VS = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
  const GL_COMMON = `precision highp float;
uniform vec2 uRes;uniform float uT;uniform float uK;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
 float a=hash(i),b=hash(i+vec2(1.,0.)),c=hash(i+vec2(0.,1.)),d=hash(i+vec2(1.,1.));
 return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
const mat2 RM=mat2(.8,.6,-.6,.8);
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vn(p);p=RM*p*2.03+vec2(17.1,5.3);a*=.5;}return s/.97;}
float sm(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
const float CT=.83867,ST=-.54464;
vec2 diskP(vec2 P){vec2 d=P-vec2(-.005,-.04);return vec2(d.x*CT+d.y*ST,-d.x*ST+d.y*CT);}
`;
  const GL_NEB = GL_COMMON + `
void main(){
 vec2 P=gl_FragCoord.xy/uRes*2.-1.;P.y=-P.y;
 vec2 q=diskP(P);float xp=q.x,yp=q.y;
 vec2 dd=vec2(xp/1.15,yp/(1.15*.32));float rr=length(dd),th=atan(dd.y,dd.x);
 float thR=th;                                            /* arms stay still — only the inner ring orbits */
 vec2 fr=rr*vec2(cos(thR),sin(thR));
 float ph=thR+3.1*log(rr+.06)+.7,arm=mix(.5,.5+.5*cos(2.*ph),sm(.15,.45,rr));
 /* bulge + nucleus */
 float rb=length(vec2(xp/.4,yp/.3));
 float Ib=1.1*exp(-3.1*pow(rb,.45))+1.5*exp(-pow(rb/.06,2.));
 /* disk */
 float Id=exp(-rr*1.8)*(.62+.6*arm)*mix(1.,.72+.55*fbm(fr*9.+21.),sm(.12,.45,rr));
 /* dust */
 float near=.5+.5*clamp(dd.y/max(rr,.001),-1.,1.);
 float n1=fbm(vec2(cos(ph)*2.2+5.,sin(ph)*2.2+log(rr+.05)*6.+9.));
 float n2=fbm(fr*15.+40.);
 float ring=exp(-pow((rr-.62)/.12,2.))*.7+exp(-pow((rr-.9)/.15,2.))*.5;
 /* ring around the core: clumps of glow + dust circle it along the same tilted ellipse */
 float ra=th-.09*uT;
 float c1=fbm(vec2(cos(ra)*2.6+3.+rr*5.,sin(ra)*2.6+7.+rr*4.)),c2=fbm(vec2(cos(ra)*5.+11.+rr*7.,sin(ra)*5.+2.+rr*6.));
 float rg=exp(-pow((rr-.36)/.06,2.)),rd=exp(-pow((rr-.45)/.045,2.));
 float lm=sm(.22,.42,rr)*(1.-sm(.95,1.25,rr));
 float lanes=(pow(arm,2.4)*.8+ring)*lm;
 float tau=lanes*(.45+near)*(.3+1.4*n1)*(.7+.6*n2);
 /* colours: cream core → amber → blue/violet outer */
 float k=sm(0.,.6,rr),bl=sm(.45,1.05,rr)*(.45+.55*arm);
 vec3 dc=mix(vec3(1.,.93,.78),vec3(.88,.62,.42),k);
 dc=mix(dc,vec3(.45,.55,.95),bl);
 vec3 L=vec3(1.,.93,.78)*Ib+dc*Id*1.15;
 /* halo with teal/violet fringe */
 float hl=exp(-length(vec2(xp/1.5,yp/.62))*2.3)*.3;
 L+=hl*mix(vec3(.38,.5,.75),vec3(.55,.35,.8),n2);
 tau+=rd*(.15+1.3*sm(.34,.76,c2))*(.5+.5*near);
 L*=vec3(exp(-tau*.7),exp(-tau*1.2),exp(-tau*2.0));
 L+=vec3(1.,.8,.55)*rg*(.22+1.0*sm(.3,.74,c1))*.8;           /* glowing ring knots */
 float wm=1.-bl*.8;L.g*=1.-.05*wm;L.b*=1.-.18*wm;
 /* companions */
 float m1=length(vec2((P.x+.62)/.045,(P.y+.07)/.036));
 float I1=exp(-m1*m1*.5)*1.8+exp(-m1*.7)*.28;
 vec2 e=P-vec2(.56,.66);vec2 e2=vec2(e.x*.94+e.y*.34,-e.x*.34+e.y*.94);
 float m2=length(vec2(e2.x/.1,e2.y/.06));
 float I2=exp(-m2*m2*.4)*.9+exp(-m2*.8)*.14;
 L+=vec3(1.,.93,.82)*(I1+I2)*.8;
 /* faint coloured space nebulae (violet / blue / rose) */
 L+=vec3(.28,.12,.40)*sm(.5,.9,fbm(P*1.4+vec2(3.,8.)))*.10;
 L+=vec3(.06,.18,.45)*sm(.5,.9,fbm(P*1.1+vec2(11.,2.)))*.10;
 /* filmic tone-map (brighter) → premultiplied RGBA */
 vec3 c=1.-exp(-L*1.4);
 c+=(hash(gl_FragCoord.xy+fract(uT))-.5)/255.;         /* dither: no banding */
 c=clamp(c,0.,1.);
 gl_FragColor=vec4(c,max(c.r,max(c.g,c.b)));
}`;
  const GL_STARS = GL_COMMON + `
vec3 sc(float k){if(k<.34)return vec3(.8,.87,1.);if(k<.62)return vec3(1.);if(k<.78)return vec3(1.,.93,.78);if(k<.9)return vec3(1.,.74,.55);return vec3(.59,.72,1.);}
vec4 layer(vec2 P,float scale,float dens,float sig,float br,float seed,float spk,float spk2){
 vec2 g=(P*.5+.5)*scale,id=floor(g),f=fract(g);
 vec2 pc=((id+.5)/scale)*2.-1.;vec2 dq=diskP(pc);float rr=length(vec2(dq.x/1.15,dq.y/(1.15*.32)));
 if(hash(id+seed)>dens*(.55+.45*exp(-rr*1.2)))return vec4(0.);
 vec2 pos=vec2(hash(id+seed+3.1),hash(id+seed+7.7))*.5+.25;
 float cellPx=uRes.x/scale;vec2 d=(f-pos)*cellPx;
 float b=(.25+.75*pow(hash(id+seed+1.9),2.5))*br;
 b*=1.-spk2*(.5+.5*sin(uT*(.6+2.2*hash(id+seed+2.2))+6.283*hash(id+seed+4.4)));
 float s=sig*uK*(.7+.6*hash(id+seed+9.3));
 float a=b*exp(-dot(d,d)/(2.*s*s))+b*.22*exp(-length(d)/(s*4.));
 if(spk>0.&&b>.55*br){a+=b*.5*(exp(-abs(d.y)/(.6*uK))*exp(-abs(d.x)/(s*9.))+exp(-abs(d.x)/(.6*uK))*exp(-abs(d.y)/(s*9.)));}
 return vec4(sc(hash(id+seed+5.5))*a,a);
}
void main(){
 vec2 P=gl_FragCoord.xy/uRes*2.-1.;P.y=-P.y;
 vec4 s=layer(P,330.,.24,.55,.85,1.,0.,.8)+layer(P,150.,.16,.75,1.,50.,0.,.6)+layer(P,56.,.07,1.1,1.25,90.,1.,.35);
 float a=min(1.,max(s.a,max(s.r,max(s.g,s.b))));
 gl_FragColor=vec4(min(s.rgb,vec3(a)),a);
}`;
  function mkGL(cv, fs) {
    const gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    if (!gl) return null;
    const sh = (t, src) => { const o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(o)); return null; } return o; };
    const v = sh(gl.VERTEX_SHADER, GL_VS), f = sh(gl.FRAGMENT_SHADER, fs); if (!v || !f) return null;
    const p = gl.createProgram(); gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p); gl.useProgram(p);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, "a"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = { r: gl.getUniformLocation(p, "uRes"), t: gl.getUniformLocation(p, "uT"), k: gl.getUniformLocation(p, "uK") };
    return { draw(w, h, t, k) { gl.viewport(0, 0, w, h); gl.uniform2f(U.r, w, h); gl.uniform1f(U.t, t); gl.uniform1f(U.k, k); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3); } };
  }
  const GAL = { box: null, neb: null, stars: null, raf: 0, last: 0, t0: performance.now() };
  function galSize() {
    const css = Math.max(innerWidth, innerHeight), dpr = window.devicePixelRatio || 1;
    return { nb: Math.min(1024, Math.max(640, Math.round(css * dpr * 0.8))), ss: Math.min(2560, Math.max(1024, Math.round(css * dpr))), dpr };
  }
  function galStars() {
    const z = galSize(), cv = GAL.box.querySelector(".zg-gs");
    if (cv.width !== z.ss) cv.width = cv.height = z.ss;
    GAL.stars.draw(z.ss, z.ss, REDUCED ? 0 : (performance.now() - GAL.t0) / 1000, Math.min(2, z.dpr));
  }
  function galFrame(now) {
    GAL.raf = requestAnimationFrame(galFrame);
    if (!on || document.hidden || !document.body.classList.contains("dark")) return;
    if (now - GAL.last < 66) return;                                   /* ~15 fps is plenty for a barely-moving swirl */
    GAL.last = now;
    const z = galSize(), cv = GAL.box.querySelector(".zg-gn");
    if (cv.width !== z.nb) cv.width = cv.height = z.nb;
    GAL.neb.draw(z.nb, z.nb, REDUCED ? 0 : (now - GAL.t0) / 1000, 1);
    galStars();                                                        /* tiny stars blink slowly */
  }
  const REDUCED = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  function startGalaxy(box) {
    if (GAL.box === box && GAL.raf) return;
    box.innerHTML = '<canvas class="zg-gn"></canvas><canvas class="zg-gs"></canvas>';
    box.querySelectorAll("canvas").forEach((c) => { c.style.cssText = "position:absolute;inset:0;width:100%;height:100%"; });
    GAL.box = box;
    GAL.neb = mkGL(box.querySelector(".zg-gn"), GL_NEB);
    GAL.stars = mkGL(box.querySelector(".zg-gs"), GL_STARS);
    if (!GAL.neb || !GAL.stars) { console.warn("WebGL unavailable — galaxy disabled"); return; }
    galStars();
    const z = galSize(), cv = box.querySelector(".zg-gn"); cv.width = cv.height = z.nb;
    GAL.neb.draw(z.nb, z.nb, 0, 1);                                    /* first frame: synchronous, zero wait */
    box.classList.add("loaded");
    GAL.raf = requestAnimationFrame(galFrame);
  }
  let galTimer = 0;
  window.addEventListener("resize", () => { clearTimeout(galTimer); galTimer = setTimeout(() => { if (GAL.stars) galStars(); }, 250); });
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
    try { startGalaxy(space.querySelector(".zg-galimg")); } catch (e) { console.warn("galaxy", e); }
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
        mo = new MutationObserver(() => {
          if (!t) {
            t = setTimeout(() => {
              t = 0;
              scan();
            }, 600);
          }
        });
        mo.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["class", "style", "hidden", "open"]
        });
        [400, 1200, 3000, 6000].forEach(ms => setTimeout(scan, ms));
      }
    } else {
      if (mo) { mo.disconnect(); mo = null; }
      clear();
    }
  }
  function set(v) {
    if (v) {                                  /* mutually exclusive with 360 Wide / Gallium */
      try { if (window.WideMode && window.WideMode.isOn) window.WideMode.disable(); } catch (e) {}
      try { if (window.GalliumMode && window.GalliumMode.isOn) window.GalliumMode.disable(); } catch (e) {}
    }
    try { localStorage.setItem(KEY, v ? "true" : "false"); } catch (e) {}
    apply(v);
    document.dispatchEvent(new CustomEvent("zerog-change", { detail: { on: on } }));
  }
  window.ZeroG = {
    enable: () => set(true),
    disable: () => set(false),
    toggle: () => set(!on),
    setSun: (side) => {
      try { localStorage.setItem(SUN_KEY, side === "left" ? "left" : "right"); } catch (e) {}
      applySun(); document.dispatchEvent(new CustomEvent("zerog-change", { detail: { on: on } }));
    },
    get sun() { return sunSide(); },
    get isOn() { return on; },
  };
  function init() {
    new MutationObserver(() => {            /* Wide / Gallium switched on later → Zero-G steps aside */
      if (on && (document.body.classList.contains("wide-mode") || document.body.classList.contains("gallium-mode"))) set(false);
    }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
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

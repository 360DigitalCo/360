/* ============================================================
   360 — WIDE.JS
   "360 Wide" glassmorphism mode toggle.

   HOW TO USE:
   1. Add to <head> (after main.css):
        <link rel="stylesheet" href="/assets/css/wide.css" />

   2. Add before </body> (after main.js):
        <script src="/assets/js/wide.js"></script>

   3. The script auto-injects a toggle row into .settings-panel.
      No HTML changes required on any existing page.
   ============================================================ */

(function initWideMode() {
  "use strict";

  const STORAGE_KEY = "360_wide_mode";

  /* ── Read persisted state ── */
  let wideOn = localStorage.getItem(STORAGE_KEY) === "true";

  /* ── Apply / remove the class immediately (before paint) ── */
  function applyState(on) {
    document.body.classList.toggle("wide-mode", on);
  }

  applyState(wideOn);

  function getModeControls(panel) {
    let controls = panel.querySelector("#appearanceModeControls");
    if (controls) return controls;

    controls = document.createElement("div");
    controls.id = "appearanceModeControls";
    controls.className = "appearance-mode-controls";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", "Appearance modes");

    const zeroG = panel.querySelector("#zerogSettings");
    const pinned = panel.querySelector("#pinnedAppsSettings");
    if (zeroG) zeroG.after(controls);
    else if (pinned) panel.insertBefore(controls, pinned);
    else panel.appendChild(controls);

    return controls;
  }

  function syncToggle() {
    const button = document.getElementById("wideToggleClickTarget");
    const track = document.getElementById("wideTrack");
    if (button) button.setAttribute("aria-pressed", String(wideOn));
    if (track) track.classList.toggle("on", wideOn);
  }

  function injectToggle() {
    if (document.getElementById("wideToggleRow")) return;

    const panel = document.getElementById("settingsPanel");
    if (!panel) return;

    const controls = getModeControls(panel);
    const wrapper = document.createElement("div");
    wrapper.id = "wideToggleRow";
    wrapper.className = "appearance-mode-item";

    const button = document.createElement("button");
    button.type = "button";
    button.id = "wideToggleClickTarget";
    button.className = "appearance-mode-toggle";
    button.setAttribute("aria-label", "Enable 360 Wide");
    button.setAttribute("aria-pressed", String(wideOn));
    button.innerHTML = `
      <span class="appearance-mode-copy">
        <strong>360 Wide</strong>
        <small>Glass styling across the interface</small>
      </span>
      <span class="appearance-mode-switch wide-toggle-track${wideOn ? " on" : ""}" id="wideTrack" aria-hidden="true"></span>`;

    button.addEventListener("click", toggle);
    wrapper.appendChild(button);
    controls.appendChild(wrapper);
  }

  /* ── Toggle handler ── */
  function toggle() {
    wideOn = !wideOn;
    localStorage.setItem(STORAGE_KEY, wideOn);
    applyState(wideOn);

    /* Mutually exclusive with 360 Gallium — both re-skin the same
       surfaces, so leave only one active at a time. */
    if (wideOn && window.GalliumMode && window.GalliumMode.isOn) {
      window.GalliumMode.disable();
    }

    syncToggle();
  }

  /* ── Expose public API so other scripts can toggle wide mode ── */
  window.WideMode = {
    enable:  () => { if (!wideOn) toggle(); },
    disable: () => { if (wideOn)  toggle(); },
    toggle,
    get isOn() { return wideOn; },
  };

  /* ── Inject when DOM is ready ── */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectToggle);
  } else {
    /* Panel may not exist yet if main.js runs after us — try now and retry */
    injectToggle();
    if (!document.getElementById("wideToggleRow")) {
      const ob = new MutationObserver(() => {
        if (document.getElementById("settingsPanel")) {
          injectToggle();
          ob.disconnect();
        }
      });
      ob.observe(document.body, { childList: true, subtree: true });
    }
  }

  /* ── Also wire to settings.html's visible Bob-style toggle if present ──
     (settings.html has its own inline toggle system)              */
  document.addEventListener("DOMContentLoaded", () => {
    /* settings.html panel wiring — no-op on other pages */
    const visBobSection = document.getElementById("visBobToggle");
    if (!visBobSection) return; /* not settings.html */

    /* Inject a visible toggle row into settings.html preference panel */
    const prefPanel = document.getElementById("panel-preference");
    if (!prefPanel) return;

    const card = document.createElement("div");
    card.className = "st-card";
    card.innerHTML = `
      <div class="st-card-title">360 Wide Mode</div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;">
        <div>
          <div style="font-size:14px;font-weight:500;">Enable 360 Wide</div>
          <div style="font-size:12px;color:var(--mut);margin-top:2px;">
            Deep glassmorphism across every UI surface.
          </div>
        </div>
        <button class="st-toggle${wideOn ? " on" : ""}" id="settingsWideToggle"></button>
      </div>`;

    /* Insert after the Bob card */
    const bobCard = [...prefPanel.querySelectorAll(".st-card")]
      .find(c => c.textContent.includes("Bob"));
    if (bobCard) bobCard.after(card);
    else prefPanel.appendChild(card);

    document.getElementById("settingsWideToggle")?.addEventListener("click", function() {
      toggle();
      this.classList.toggle("on", wideOn);
    });
  });

})();

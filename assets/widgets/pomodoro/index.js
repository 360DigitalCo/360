import { element, button } from "../shared.js";

function duration(minutes) {
    const value = Number(minutes);
    return Number.isFinite(value) && value >= 1 && value <= 180 ? Math.round(value) * 60 : 25 * 60;
}

function validMinutes(value, fallback) {
    const minutes = Number(value);
    return Number.isInteger(minutes) && minutes >= 1 && minutes <= 180 ? minutes : fallback;
}

export function mount({ root, widget, persist }) {
    const workMin = validMinutes(widget.workMin, 25);
    const breakMin = validMinutes(widget.breakMin, 5);
    widget.workMin = workMin;
    widget.breakMin = breakMin;
    const workSeconds = duration(workMin);
    const breakSeconds = duration(breakMin);

    let state = widget.timerState && typeof widget.timerState === "object"
        ? widget.timerState
        : { phase: "focus", remainingSeconds: workSeconds, endsAt: null };
    if (state.phase !== "focus" && state.phase !== "break") state.phase = "focus";
    const phaseDuration = state.phase === "focus" ? workSeconds : breakSeconds;
    if (!Number.isFinite(Number(state.remainingSeconds)) || Number(state.remainingSeconds) < 0) {
        state.remainingSeconds = phaseDuration;
    }
    state.remainingSeconds = Math.min(phaseDuration, Math.ceil(Number(state.remainingSeconds)));
    if (state.endsAt && !Number.isFinite(Number(state.endsAt))) state.endsAt = null;
    widget.timerState = state;

    const label = element("div", "wg-pom-label");
    const progress = element("div", "wg-pom-progress");
    progress.setAttribute("role", "progressbar");
    progress.setAttribute("aria-label", "Session progress");
    progress.setAttribute("aria-valuemin", "0");
    progress.setAttribute("aria-valuemax", "100");
    const time = element("div", "wg-pom-time");
    const controls = element("div", "wg-pom-controls");
    const toggle = button("Start", "wg-pom-btn");
    const reset = button("Reset", "wg-pom-btn reset");
    controls.append(toggle, reset);

    const settingsToggle = button("Timer settings", "wg-pom-settings-toggle");
    const settings = element("form", "wg-pom-settings");
    settings.hidden = true;

    const workLabel = element("label", "", "Focus minutes");
    const workInput = element("input");
    workInput.type = "number";
    workInput.min = "1";
    workInput.max = "180";
    workInput.step = "1";
    workInput.value = String(workMin);
    workInput.required = true;
    workLabel.appendChild(workInput);

    const breakLabel = element("label", "", "Break minutes");
    const breakInput = element("input");
    breakInput.type = "number";
    breakInput.min = "1";
    breakInput.max = "180";
    breakInput.step = "1";
    breakInput.value = String(breakMin);
    breakInput.required = true;
    breakLabel.appendChild(breakInput);

    const saveSettings = element("button", "", "Save settings");
    saveSettings.type = "submit";
    settings.append(workLabel, breakLabel, saveSettings);
    const status = element("div", "wg-pom-status");

    root.append(label, progress, time, controls, settingsToggle, settings, status);

    let timer = null;
    let currentWork = workSeconds;
    let currentBreak = breakSeconds;

    function remaining() {
        if (state.endsAt) return Math.max(0, Math.ceil((Number(state.endsAt) - Date.now()) / 1000));
        return Math.max(0, Number(state.remainingSeconds) || 0);
    }

    function saveState() {
        state.remainingSeconds = remaining();
        widget.timerState = state;
        persist();
    }

    function render() {
        const seconds = remaining();
        const minutesText = String(Math.floor(seconds / 60)).padStart(2, "0");
        const secondsText = String(seconds % 60).padStart(2, "0");
        const phaseLength = state.phase === "focus" ? currentWork : currentBreak;
        const percent = phaseLength ? Math.max(0, Math.min(100, (1 - seconds / phaseLength) * 100)) : 0;
        label.textContent = state.phase === "focus" ? "Focus session" : "Break";
        time.textContent = minutesText + ":" + secondsText;
        toggle.textContent = state.endsAt ? "Pause" : "Start";
        progress.style.setProperty("--wg-progress", percent + "%");
        progress.setAttribute("aria-valuenow", String(Math.round(percent)));
    }

    function stopInterval() {
        if (timer !== null) window.clearInterval(timer);
        timer = null;
    }

    function tick() {
        const seconds = remaining();
        if (seconds <= 0) {
            stopInterval();
            state.endsAt = null;
            state.phase = state.phase === "focus" ? "break" : "focus";
            state.remainingSeconds = state.phase === "focus" ? currentWork : currentBreak;
            status.textContent = state.phase === "break" ? "Focus session complete. Take a break." : "Break complete. Ready to focus?";
            saveState();
        }
        render();
    }

    function start() {
        if (state.endsAt) return;
        state.endsAt = Date.now() + Math.max(1, state.remainingSeconds) * 1000;
        saveState();
        stopInterval();
        timer = window.setInterval(tick, 1000);
        status.textContent = "";
        render();
    }

    function pause() {
        state.remainingSeconds = remaining();
        state.endsAt = null;
        stopInterval();
        saveState();
        render();
    }

    toggle.addEventListener("click", () => {
        if (state.endsAt) pause();
        else start();
    });

    reset.addEventListener("click", () => {
        stopInterval();
        state.phase = "focus";
        state.remainingSeconds = currentWork;
        state.endsAt = null;
        status.textContent = "";
        saveState();
        render();
    });

    settingsToggle.addEventListener("click", () => {
        settings.hidden = !settings.hidden;
    });

    settings.addEventListener("submit", event => {
        event.preventDefault();
        const nextWork = Number(workInput.value);
        const nextBreak = Number(breakInput.value);
        if (!Number.isInteger(nextWork) || nextWork < 1 || nextWork > 180 ||
            !Number.isInteger(nextBreak) || nextBreak < 1 || nextBreak > 180) {
            workInput.reportValidity();
            breakInput.reportValidity();
            return;
        }
        pause();
        widget.workMin = nextWork;
        widget.breakMin = nextBreak;
        currentWork = nextWork * 60;
        currentBreak = nextBreak * 60;
        state.phase = "focus";
        state.remainingSeconds = currentWork;
        state.endsAt = null;
        settings.hidden = true;
        status.textContent = "Timer settings saved.";
        saveState();
        render();
    });

    if (state.endsAt) {
        if (remaining() <= 0) tick();
        else {
            timer = window.setInterval(tick, 1000);
        }
    } else {
        state.remainingSeconds = Math.min(state.remainingSeconds, state.phase === "focus" ? currentWork : currentBreak);
    }

    render();
    return () => {
        if (state.endsAt) {
            state.remainingSeconds = remaining();
            widget.timerState = state;
            persist();
        }
        stopInterval();
    };
}

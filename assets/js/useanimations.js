/* 360 UseAnimations runtime.
   Runs the official Lottie JSON icons with lottie-web in the vanilla frontend.
   Only the control's own label, title, id, class or explicit data attribute is used. */

(function(){
  'use strict';

  if (window.__useAnimations360Loaded) return;
  window.__useAnimations360Loaded = true;

  const LOTTIE_SRC = 'https://cdn.jsdelivr.net/npm/lottie-web@5.13.0/build/player/lottie_light.min.js';
  const ICON_BASE = 'https://useanimations.com/icons/';
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const states = new WeakMap();
  const activeStates = new Set();
  let lottiePromise = null;

  const defaults = {
    microphone: 'click-toggle',
    'search-to-x': 'click-toggle',
    'menu-v2': 'click-toggle',
    'notification-v3': 'click-replay',
    settings: 'hover',
    trash: 'hover',
    'edit-2': 'click-replay',
    download: 'click-replay',
    send: 'click-replay',
    'arrow-right': 'hover-replay',
    'arrow-left': 'hover-replay',
    'log-out': 'click-replay',
    'play-pause': 'click-toggle',
    'video-off': 'click-toggle',
    'camera-off': 'click-toggle',
    refresh: 'click-replay',
    bookmark: 'click-toggle',
    heart: 'click-toggle',
    checkmark: 'click-replay',
    'alert-circle': 'loop',
    home: 'hover',
    mail: 'hover',
    'book-open': 'hover-replay',
    activity: 'loop',
    'map-pin': 'hover-replay',
    navigation: 'hover-replay',
    camera: 'click-replay',
    video: 'click-toggle',
    copy: 'hover',
    lock: 'click-toggle',
    'plus-square': 'click-replay',
    'message-circle': 'hover-replay',
    'message-square': 'hover-replay',
    monitor: 'hover-replay',
    folder: 'hover',
    user: 'hover-replay',
    users: 'hover-replay',
    paperclip: 'hover-replay',
    share: 'hover',
    'phone-off': 'click-replay'
  };

  function safeString(value){
    return typeof value === 'string' ? value.trim() : '';
  }

  function findControl(svg){
    return svg.closest(
      'button,a,label,summary,[role="button"],[role="menuitem"],[role="tab"],[data-action],[data-act],.tbi,.st-nav-item,.nas-icon-button,.rail-discover'
    );
  }

  /* Only animate icons that explicitly opt in. Never guess from labels,
     surrounding text, IDs, or CSS classes: existing SVGs must stay intact. */
  function chooseIcon(svg, control){
    return safeString(
      svg.getAttribute('data-useanimations') ||
      (control && control.getAttribute('data-useanimations'))
    ).toLowerCase();
  }

  function getInteraction(svg, control, id){
    const override = safeString(
      svg.getAttribute('data-useanimations-interaction') ||
      (control && control.getAttribute('data-useanimations-interaction'))
    );

    if (['loop','click-toggle','click-replay','hover','hover-loop','hover-replay'].includes(override)) {
      return override;
    }

    return defaults[id] || 'hover-replay';
  }

  function loadLottie(){
    if (window.lottie && typeof window.lottie.loadAnimation === 'function') {
      return Promise.resolve(window.lottie);
    }
    if (lottiePromise) return lottiePromise;

    lottiePromise = new Promise((resolve, reject) => {
      let script = document.querySelector('script[data-useanimations-player]');
      if (!script) {
        script = document.createElement('script');
        script.src = LOTTIE_SRC;
        script.async = true;
        script.dataset.useanimationsPlayer = '1';
        document.head.appendChild(script);
      }

      script.addEventListener('load', () => {
        if (window.lottie && typeof window.lottie.loadAnimation === 'function') resolve(window.lottie);
        else reject(new Error('The Lottie player loaded without its API.'));
      }, { once: true });

      script.addEventListener('error', () => reject(new Error('The Lottie player could not be loaded.')), { once: true });
    }).catch(error => {
      lottiePromise = null;
      console.warn('360 UseAnimations player unavailable:', error.message);
      throw error;
    });

    return lottiePromise;
  }

  function addStyles(){
    if (document.getElementById('useanimations-360-styles')) return;
    const style = document.createElement('style');
    style.id = 'useanimations-360-styles';
    style.textContent = [
      'body { --ua-knockout: var(--bg, #fff); }',
      'body.dark { --ua-knockout: var(--bgd, #0f172a); }',
      '.ua-icon-wrap { display:inline-flex; position:relative; flex:0 0 auto; align-items:center; justify-content:center; vertical-align:middle; line-height:0; }',
      '.ua-icon-player { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; overflow:visible; }',
      '.ua-icon-player svg { display:block; width:100% !important; height:100% !important; overflow:visible; }',
      '.ua-icon-player svg [fill]:not([fill="none"]) { fill:currentColor !important; }',
      '.ua-icon-player svg [stroke]:not([stroke="none"]) { stroke:currentColor !important; }',
      '.ua-icon-player svg [fill="rgb(255, 255, 255)"], .ua-icon-player svg [fill="#fff"], .ua-icon-player svg [fill="#ffffff"] { fill:var(--ua-knockout) !important; }',
      '.ua-icon-fallback { visibility:hidden !important; }',
      '@media (prefers-reduced-motion: reduce) { .ua-icon-player { animation:none !important; } }'
    ].join('\n');
    document.head.appendChild(style);
  }

  function getSize(svg, host){
    const rect = svg && svg.getBoundingClientRect ? svg.getBoundingClientRect() : null;
    const hostRect = host && host.getBoundingClientRect ? host.getBoundingClientRect() : null;
    let width = rect && rect.width || parseFloat(svg && svg.getAttribute('width')) || hostRect && hostRect.width || 24;
    let height = rect && rect.height || parseFloat(svg && svg.getAttribute('height')) || hostRect && hostRect.height || width;

    if (!Number.isFinite(width) || width < 8 || width > 72) width = 24;
    if (!Number.isFinite(height) || height < 8 || height > 72) height = width;
    return { width, height };
  }

  function initialAtEnd(owner, svg){
    const state = safeString(
      (owner && owner.getAttribute('data-useanimations-state')) ||
      (svg && svg.getAttribute('data-useanimations-state'))
    ).toLowerCase();

    if (state === 'end' || state === 'off' || state === 'muted' || state === 'closed') return true;
    if (state === 'start' || state === 'on' || state === 'unmuted' || state === 'open') return false;
    if (owner && owner.classList && (owner.classList.contains('off') || owner.classList.contains('active-toggle'))) return true;

    const pressed = owner && owner.getAttribute('aria-pressed');
    if (pressed === 'true') return true;
    if (pressed === 'false') return false;
    return false;
  }

  function dispose(owner){
    const state = states.get(owner);
    if (!state) return;
    (state.listeners || []).forEach(entry => {
      entry.element.removeEventListener(entry.name, entry.handler);
    });
    try { state.animation && state.animation.destroy(); } catch (_) {}
    activeStates.delete(state);
    states.delete(owner);
  }

  function listen(state, element, name, handler){
    element.addEventListener(name, handler);
    state.listeners.push({ element, name, handler });
  }

  function moveToggle(state){
    if (!state.animation || !state.ready) return;
    if (motionQuery.matches) {
      state.animation.goToAndStop(state.atEnd ? state.animation.totalFrames - 1 : 0, true);
      return;
    }
    state.animation.setDirection(state.atEnd ? 1 : -1);
    state.animation.play();
  }

  function syncToggleState(owner){
    const state = states.get(owner);
    if (!state || state.interaction !== 'click-toggle' || !state.animation || !state.ready) return;
    const next = initialAtEnd(owner, state.fallback);
    if (next === state.atEnd) return;
    state.atEnd = next;
    moveToggle(state);
  }

  function playHover(state, direction){
    if (!state.animation || !state.ready || motionQuery.matches) return;
    state.animation.setDirection(direction);
    state.animation.play();
  }

  function replay(state){
    if (!state.animation || !state.ready || motionQuery.matches) return;
    state.animation.playSegments([0, state.animation.totalFrames], true);
  }

  const failedIds = new Set();

  async function mount(svg, owner, explicitHost){
    const key = owner || explicitHost || svg;
    if (!key) return;

    const previous = states.get(key);
    if (previous && previous.wrapper && previous.wrapper.isConnected) return;
    if (previous) dispose(key);

    const id = svg ? chooseIcon(svg, owner) : safeString(explicitHost && explicitHost.getAttribute('data-useanimations'));
    if (!id || !/^[a-z0-9-]+$/.test(id) || failedIds.has(id)) return;

    const interaction = getInteraction(svg || explicitHost, owner || explicitHost, id);
    const size = getSize(svg, owner || explicitHost);
    const wrapper = document.createElement('span');
    wrapper.className = 'ua-icon-wrap';
    wrapper.style.width = size.width + 'px';
    wrapper.style.height = size.height + 'px';
    wrapper.setAttribute('aria-hidden', 'true');

    let fallback = null;
    if (svg) {
      fallback = svg;
      wrapper.classList.add('ua-icon-has-fallback');
      svg.parentNode.insertBefore(wrapper, svg);
      wrapper.appendChild(svg);
    } else {
      explicitHost.appendChild(wrapper);
    }

    const player = document.createElement('span');
    player.className = 'ua-icon-player';
    player.setAttribute('aria-hidden', 'true');
    wrapper.appendChild(player);

    const state = {
      id, interaction, owner: owner || explicitHost, wrapper, fallback, player,
      animation: null,
      atEnd: initialAtEnd(owner || explicitHost, svg),
      resetAfterReplay: (owner || explicitHost).getAttribute('data-useanimations-reset') === 'true' ||
        (svg && svg.getAttribute('data-useanimations-reset') === 'true') ||
        (id === 'search-to-x' && interaction === 'click-replay'),
      listeners: [],
      ready: false
    };
    states.set(key, state);
    activeStates.add(state);

    try {
      const lottie = await loadLottie();
      if (!wrapper.isConnected) {
        dispose(key);
        return;
      }

      const animation = lottie.loadAnimation({
        container: player,
        renderer: 'svg',
        loop: interaction === 'loop' || interaction === 'hover-loop',
        autoplay: false,
        path: ICON_BASE + id + '.json'
      });
      state.animation = animation;

      animation.addEventListener('DOMLoaded', () => {
        if (!wrapper.isConnected) return;
        state.ready = true;
        if (fallback) fallback.classList.add('ua-icon-fallback');

        if (interaction === 'click-toggle') {
          state.atEnd = initialAtEnd(state.owner, fallback);
          animation.goToAndStop(state.atEnd ? animation.totalFrames - 1 : 0, true);
        } else {
          animation.goToAndStop(0, true);
          if (interaction === 'loop' && !motionQuery.matches) animation.play();
        }

        const control = owner || explicitHost;
        if (!control) return;

        if (interaction === 'hover') {
          listen(state, control, 'mouseenter', () => playHover(state, 1));
          listen(state, control, 'mouseleave', () => playHover(state, -1));
          listen(state, control, 'focusin', () => playHover(state, 1));
          listen(state, control, 'focusout', () => playHover(state, -1));
        } else if (interaction === 'hover-replay') {
          listen(state, control, 'mouseenter', () => replay(state));
          listen(state, control, 'focusin', () => replay(state));
        } else if (interaction === 'click-toggle') {
          listen(state, control, 'click', () => {
            state.atEnd = !state.atEnd;
            moveToggle(state);
          });
        } else if (interaction === 'click-replay') {
          listen(state, control, 'click', () => replay(state));
        }
      });

      animation.addEventListener('complete', () => {
        if (state.resetAfterReplay && interaction === 'click-replay' && !motionQuery.matches) {
          animation.goToAndStop(0, true);
        }
      });

      animation.addEventListener('data_failed', () => {
        failedIds.add(id);
        if (fallback) {
          fallback.classList.remove('ua-icon-fallback');
          wrapper.parentNode && wrapper.parentNode.insertBefore(fallback, wrapper);
        }
        wrapper.remove();
        dispose(key);
      });
    } catch (error) {
      failedIds.add(id);
      if (fallback) {
        fallback.classList.remove('ua-icon-fallback');
        wrapper.parentNode && wrapper.parentNode.insertBefore(fallback, wrapper);
      }
      wrapper.remove();
      dispose(key);
      console.warn('360 UseAnimations icon "' + id + '" could not be loaded.');
    }
  }

  function scanSvg(svg){
    if (!svg || !svg.isConnected || svg.closest('.ua-icon-wrap,.ua-icon-player')) return;
    if (svg.querySelector('defs,filter,clipPath,mask,linearGradient,radialGradient,pattern,foreignObject,image')) return;

    const control = findControl(svg);
    const id = chooseIcon(svg, control);
    if (!id) return;
    mount(svg, control, null);
  }

  function scanElement(root){
    if (!root || root.nodeType !== 1) return;
    if (root.tagName && root.tagName.toLowerCase() === 'svg') scanSvg(root);

    if (root.querySelectorAll) {
      root.querySelectorAll('svg').forEach(scanSvg);
      root.querySelectorAll('[data-useanimations-direct="true"]').forEach(host => {
        if (!host.querySelector('.ua-icon-wrap')) mount(null, host, host);
      });
    }
  }

  function scan(root){
    if (!root) return;
    if (root.nodeType === 9) {
      root.querySelectorAll('svg').forEach(scanSvg);
      root.querySelectorAll('[data-useanimations-direct="true"]').forEach(host => mount(null, host, host));
      return;
    }
    scanElement(root);
  }

  function start(){
    addStyles();
    scan(document);

    const observer = new MutationObserver(mutations => {
      for (const mutation of mutations) {
        if (mutation.type === 'childList') {
          mutation.addedNodes.forEach(node => {
            if (node.nodeType === 1) scan(node);
          });
        } else if (mutation.type === 'attributes') {
          if (mutation.attributeName === 'class' || mutation.attributeName === 'aria-pressed' || mutation.attributeName === 'data-useanimations-state') {
            syncToggleState(mutation.target);
          }
        }
      }
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class','aria-pressed','data-useanimations-state']
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }

  if (motionQuery.addEventListener) {
    motionQuery.addEventListener('change', event => {
      activeStates.forEach(state => {
        if (!state.animation || !state.ready) return;
        if (event.matches) {
          if (state.interaction === 'click-toggle') {
            state.animation.goToAndStop(state.atEnd ? state.animation.totalFrames - 1 : 0, true);
          } else {
            state.animation.goToAndStop(0, true);
          }
        } else if (state.interaction === 'loop') {
          state.animation.play();
        }
      });
    });
  }

  window.useAnimations360 = { scan };
})();

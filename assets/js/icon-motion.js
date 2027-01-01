/* 360 icon motion.
   Every icon inside a control plays a short motion the moment it is pressed
   (pointerdown, not release). Pure Web Animations API: no network, no fonts,
   no changes to the SVG markup. Icons already driven by useanimations.js
   (.ua-icon-wrap) are left alone. Honors prefers-reduced-motion. */
(function(){
  'use strict';
  if (window.__iconMotion360) return;
  window.__iconMotion360 = true;

  var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  var EASE = 'cubic-bezier(.34,1.56,.64,1)';

  var MOTIONS = {
    spin:   [{transform:'rotate(0)'},{transform:'rotate(360deg)'}],
    spinBack:[{transform:'rotate(0)'},{transform:'rotate(-360deg)'}],
    bounce: [{transform:'translateY(0)'},{transform:'translateY(-4px)',offset:.35},{transform:'translateY(0)',offset:.6},{transform:'translateY(-2px)',offset:.8},{transform:'translateY(0)'}],
    wiggle: [{transform:'rotate(0)'},{transform:'rotate(-16deg)',offset:.2},{transform:'rotate(14deg)',offset:.45},{transform:'rotate(-9deg)',offset:.7},{transform:'rotate(0)'}],
    pop:    [{transform:'scale(1)'},{transform:'scale(.78)',offset:.25},{transform:'scale(1.18)',offset:.6},{transform:'scale(1)'}],
    slideR: [{transform:'translateX(0)',opacity:1},{transform:'translateX(7px)',opacity:0,offset:.45},{transform:'translateX(-7px)',opacity:0,offset:.46},{transform:'translateX(0)',opacity:1}],
    slideL: [{transform:'translateX(0)',opacity:1},{transform:'translateX(-7px)',opacity:0,offset:.45},{transform:'translateX(7px)',opacity:0,offset:.46},{transform:'translateX(0)',opacity:1}],
    slideUp:[{transform:'translateY(0)',opacity:1},{transform:'translateY(-7px)',opacity:0,offset:.45},{transform:'translateY(7px)',opacity:0,offset:.46},{transform:'translateY(0)',opacity:1}],
    slideDn:[{transform:'translateY(0)',opacity:1},{transform:'translateY(7px)',opacity:0,offset:.45},{transform:'translateY(-7px)',opacity:0,offset:.46},{transform:'translateY(0)',opacity:1}],
    tilt:   [{transform:'rotate(0) scale(1)'},{transform:'rotate(-12deg) scale(1.12)',offset:.4},{transform:'rotate(6deg) scale(1.04)',offset:.7},{transform:'rotate(0) scale(1)'}],
    flip:   [{transform:'rotateY(0)'},{transform:'rotateY(180deg)',offset:.5},{transform:'rotateY(360deg)'}],
    pulse:  [{transform:'scale(1)'},{transform:'scale(1.3)',offset:.3},{transform:'scale(.92)',offset:.6},{transform:'scale(1)'}],
    shake:  [{transform:'translateX(0)'},{transform:'translateX(-3px)',offset:.2},{transform:'translateX(3px)',offset:.4},{transform:'translateX(-2px)',offset:.6},{transform:'translateX(1px)',offset:.8},{transform:'translateX(0)'}]
  };

  /* Ordered keyword rules, matched against the control's own data-icon-motion,
     aria-label, title, id, href and text. First hit wins; default is pop. */
  var RULES = [
    [/search|find|magnif|lens/, 'spin'],
    [/settings|gear|config|preferences|cog/, 'spin'],
    [/refresh|reload|sync|retry|regenerate/, 'spin'],
    [/home|house/, 'bounce'],
    [/mail|inbox|envelope|message|chat|comment/, 'slideUp'],
    [/notif|bell|alert|reminder/, 'wiggle'],
    [/send|submit|share|forward|next|arrow-right|go\b/, 'slideR'],
    [/back|prev|previous|arrow-left/, 'slideL'],
    [/upload|up\b/, 'slideUp'],
    [/download|save|install|down\b/, 'slideDn'],
    [/delete|trash|remove|clear|close|cancel|dismiss|logout|log out|sign out/, 'shake'],
    [/heart|like|favorite|favourite|star|bookmark|pin/, 'pulse'],
    [/menu|more|hamburger|nav/, 'tilt'],
    [/theme|dark|light|mode|sun|moon|weather|cloud/, 'spinBack'],
    [/map|location|locat|gps|navigate|compass/, 'bounce'],
    [/mic|voice|record|camera|video|photo|gallery|image/, 'pulse'],
    [/copy|paste|clipboard|link/, 'flip'],
    [/user|profile|account|people|friend|contact/, 'tilt'],
    [/play|pause|stop/, 'pop'],
    [/edit|pencil|write|compose|new/, 'wiggle'],
    [/translate|language/, 'flip'],
    [/stock|chart|graph|trend|finance/, 'bounce']
  ];

  var CONTROL = 'button,a,label,summary,[role="button"],[role="menuitem"],[role="tab"],[data-action],[data-act],.tbi,.st-nav-item,.nas-icon-button,.rail-discover';

  function hint(control){
    var parts = [
      control.getAttribute('data-icon-motion'),
      control.getAttribute('aria-label'),
      control.getAttribute('title'),
      control.id,
      (control.getAttribute('href') || '').slice(0, 40),
      (control.textContent || '').trim().slice(0, 24)
    ];
    return parts.join(' ').toLowerCase();
  }

  function pick(control, svg){
    var explicit = svg.getAttribute('data-icon-motion') || control.getAttribute('data-icon-motion');
    if (explicit && MOTIONS[explicit]) return explicit;
    var h = hint(control);
    for (var i = 0; i < RULES.length; i++) if (RULES[i][0].test(h)) return RULES[i][1];
    return 'pop';
  }

  function play(svg, name){
    if (!svg.animate) return;
    var prev = svg.__iconMotion;
    if (prev) { try { prev.cancel(); } catch (_) {} }
    svg.style.transformBox = 'fill-box';
    svg.style.transformOrigin = 'center';
    var a = svg.animate(MOTIONS[name], { duration: name === 'spin' || name === 'spinBack' ? 520 : 420, easing: EASE === 'x' ? 'ease' : (name === 'spin' || name === 'spinBack' ? 'cubic-bezier(.4,0,.2,1)' : EASE) });
    svg.__iconMotion = a;
    a.onfinish = a.oncancel = function(){ if (svg.__iconMotion === a) svg.__iconMotion = null; };
  }

  document.addEventListener('pointerdown', function(e){
    if (mq.matches || e.button > 0) return;
    var t = e.target;
    if (!t || !t.closest) return;
    var control = t.closest(CONTROL);
    if (!control || control.disabled || control.getAttribute('aria-disabled') === 'true') return;
    var svgs = control.querySelectorAll('svg');
    if (!svgs.length) return;
    for (var i = 0; i < svgs.length && i < 3; i++) {
      var svg = svgs[i];
      if (svg.closest('.ua-icon-wrap,.ua-icon-player')) continue;
      if (svg.getBoundingClientRect().width > 80) continue; /* only icon-sized graphics */
      play(svg, pick(control, svg));
    }
  }, true);
})();

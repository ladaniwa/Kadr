// Local presentation. No bridge calls, media, external resources or stored state.
const AboutCredits = (() => {
  let active = null, taps = 0, deadline = 0;
  function reset() { taps = 0; }
  function tap() {
    if (active || document.hidden || mode !== 'settings' || clearing) return;
    const now = performance.now();
    if (!taps || now > deadline) { taps = 0; deadline = now + 6500; }
    if (++taps === 3) { reset(); open(); }
  }
  document.addEventListener('visibilitychange',reset);
  function close(restoreFocus = true) {
    reset();
    if (!active) return;
    const roll = active;
    active = null;
    cancelAnimationFrame(roll.frame);
    roll.events.abort();
    roll.dialog.close();
    roll.dialog.remove();
    if (restoreFocus && mode === 'settings' && !clearing)
      document.querySelector('#content [data-do="about-logo"]')?.focus({preventScroll:true});
  }
  function open() {
    if (active || document.hidden || mode !== 'settings' || clearing) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'about-credits';
    dialog.setAttribute('aria-labelledby', 'about-credits-title');
    const role = (key, name) =>
      '<section><h3>'+safe(t(key))+'</h3><strong>'+safe(name)+'</strong></section>';
    dialog.innerHTML = `<div class="about-layout">
      <div class="about-header">
        <h2 id="about-credits-title">${safe(t('aboutCreditsLabel'))}</h2>
        <button type="button" class="about-close" data-about="close" autofocus aria-label="${safe(t('close'))}">${icon('close',22)}</button>
      </div>
      <div class="about-viewport">
        <div class="about-roll" tabindex="0" role="region" aria-label="${safe(t('aboutCreditsLabel'))}">
          <div class="about-credit-content">
            <section class="about-opening">
              <button type="button" class="about-mark" data-about="mark" aria-label="${safe(t('brand'))}">${icon('logo',60)}</button>
              <h3>${safe(t('brand'))}</h3><p>${safe(buildInfo.display)}</p>
            </section>
            ${role('aboutLead','ladaniwa')}
            ${role('aboutCoDevelopment','Codex')}
            <section><h3>${safe(t('aboutTechnologies'))}</h3><strong>Objective-C · JavaScript</strong>
              <p>Apple SDK · UIKit · AVFoundation · WebKit</p><p>Android · Kotlin · Media3</p></section>
            <section class="about-ending"><h3>${safe(t('aboutThanks'))}</h3>
              <p>Copyright © 2026 ladaniwa · MIT License</p></section>
          </div>
        </div>
        <section class="about-cut" hidden></section>
      </div>
    </div>`;
    const scroller = dialog.querySelector('.about-roll'),
      cut = dialog.querySelector('.about-cut'),
      exit = dialog.querySelector('[data-about="close"]'),
      reduce = matchMedia('(prefers-reduced-motion: reduce)'),
      events = new AbortController(), options = {signal:events.signal};
    const roll = {dialog, events, frame:0};
    active = roll;
    const duration = 13400;
    let paused = reduce.matches, last = null, target = 0, markTaps = 0, markDeadline = 0;
    const travel = () => Math.max(0,scroller.scrollHeight-scroller.clientHeight);
    function stopFrame() {
      cancelAnimationFrame(roll.frame);
      roll.frame = 0;
      last = null;
    }
    function pause() { paused = true; stopFrame(); }
    function animate(time) {
      roll.frame = 0;
      if (active !== roll || paused || reduce.matches || document.hidden || !cut.hidden) return;
      if (last !== null) {
        const distance = travel();
        // Fractional accumulation survives integer WebKit scroll rounding; adaptive speed keeps
        // the roll brief on a short phone, a large screen, or a landscape viewport.
        target = Math.min(distance,target + Math.min(50,time-last)*Math.max(1,distance)/duration);
        scroller.scrollTop = target;
        if (target >= distance) { pause(); return; }
      }
      last = time;
      roll.frame = requestAnimationFrame(animate);
    }
    function sync() {
      markTaps = 0;
      stopFrame();
      dialog.classList.toggle('about-suspended',document.hidden);
      if (!paused && !reduce.matches && !document.hidden && cut.hidden) {
        target = scroller.scrollTop;
        roll.frame = requestAnimationFrame(animate);
      }
    }
    function showCut() {
      if (active !== roll || !cut.hidden || document.hidden || mode !== 'settings' || clearing) return;
      pause(); markTaps = 0;
      // All art is original inline geometry. Gentle light/grain displacement, not flashes.
      cut.innerHTML = `<div class="about-projector" aria-hidden="true">
        <svg viewBox="0 0 380 222" fill="none" focusable="false">
          <defs>
            <linearGradient id="about-beam" x1="108" y1="105" x2="356" y2="105" gradientUnits="userSpaceOnUse">
              <stop stop-color="#e5b779" stop-opacity=".16"/><stop offset="1" stop-color="#f2d5a3" stop-opacity=".42"/>
            </linearGradient>
            <linearGradient id="about-film" x1="185" y1="24" x2="345" y2="188" gradientUnits="userSpaceOnUse">
              <stop stop-color="#f6d7a1"/><stop offset="1" stop-color="#9f724f"/>
            </linearGradient>
          </defs>
          <path d="M9 202H370" stroke="#b08759" stroke-opacity=".3" stroke-width="1"/>
          <g class="about-beam"><path d="M112 100L351 31v164L112 120z" fill="url(#about-beam)"/>
            <path d="M116 108L351 54M115 115l236 54" stroke="#e8c78f" stroke-opacity=".22"/></g>
          <g stroke="#bd9a67" stroke-width="1.7">
            <path d="M35 185l29-48 26 48m-53-14h50M22 198h79" stroke-linecap="round" stroke-linejoin="round"/>
            <rect x="24" y="78" width="80" height="60" rx="8" fill="#251d1b"/>
            <path d="M103 95l20-7v39l-20-7z" fill="#483528"/><rect x="119" y="96" width="6" height="23" rx="2" fill="#d0ab73"/>
            <path d="M32 126h63M64 136v13M34 88h29" stroke-opacity=".6"/>
            <circle cx="39" cy="105" r="5" fill="#d5ae70"/>
            <circle cx="46" cy="52" r="24" fill="#302522"/><circle cx="88" cy="57" r="19" fill="#302522"/>
            <g class="about-reel-a"><path d="M46 34v36M28 52h36M33 39l26 26M59 39L33 65" stroke-opacity=".75"/><circle cx="46" cy="52" r="5" fill="#d8b47c"/></g>
            <g class="about-reel-b"><path d="M88 43v28M74 57h28M78 47l20 20M98 47L78 67" stroke-opacity=".75"/><circle cx="88" cy="57" r="4" fill="#d8b47c"/></g>
          </g>
          <rect x="169" y="23" width="196" height="176" rx="3" fill="#160f0c" stroke="#9d764e" stroke-width="2"/>
          <rect x="179" y="33" width="176" height="156" rx="1" fill="url(#about-film)"/>
          <g stroke="#34231c" stroke-opacity=".42"><rect x="187" y="41" width="160" height="140"/>
            <circle cx="267" cy="111" r="43"/><circle cx="267" cy="111" r="34"/>
            <path d="M267 42v23m0 92v23M188 111h25m108 0h25"/></g>
          <g fill="#332319"><path fill-rule="evenodd" d="M242 90h50v42h-50zm7 7v28h36V97z"/>
            <path d="M259 101l19 10-19 11z"/></g>
          <path class="about-film-scratch" d="M203 36l2 149m130-149l-2 149M183 150h168" stroke="#fff3cf" stroke-opacity=".22" stroke-width=".8"/>
          <g fill="#fff0ce" fill-opacity=".45"><circle cx="201" cy="68" r="1.4"/><circle cx="328" cy="143" r="1.1"/><circle cx="313" cy="48" r="1"/><circle cx="238" cy="165" r="1.2"/></g>
        </svg>
      </div>
      <div class="about-cut-title"><p>${safe(t('aboutCut'))}</p><strong>${safe(t('brand'))}</strong>
        <p>${safe(t('aboutCutLine'))}</p></div>`;
      scroller.hidden = true;
      cut.hidden = false;
      dialog.classList.add('about-cut-open');
      dialog.classList.toggle('about-still',reduce.matches);
      dialog.querySelector('#about-credits-title').textContent = t('aboutCut');
      exit.focus({preventScroll:true});
    }
    dialog.addEventListener('click',event=>{
      const action = event.target.closest('button')?.dataset.about;
      if (action === 'close') { close(); return; }
      if (action !== 'mark' || !cut.hidden) { markTaps=0; return; }
      // Deliberate sequence inside this modal only; never carried between presentations.
      const now=performance.now();
      if (!markTaps || now>markDeadline) { markTaps=0;markDeadline=now+4500; }
      if (++markTaps===5) showCut();
    },options);
    dialog.addEventListener('keydown',event=>{
      if (event.repeat && (event.key==='Enter' || event.key===' ') && event.target.closest('[data-about="mark"]'))
        event.preventDefault();
    },options);
    dialog.addEventListener('cancel',event=>{event.preventDefault();close();},options);
    dialog.addEventListener('close',()=>{if (active===roll)close();},options);
    // Touch, keyboard or assistive navigation can take over the roll and scroll normally.
    for (const event of ['pointerdown','wheel','touchstart','keydown','focusin'])
      scroller.addEventListener(event,pause,{...options,passive:true});
    reduce.addEventListener('change',()=>{
      if (reduce.matches) { pause(); dialog.classList.add('about-still'); }
    },options);
    document.addEventListener('visibilitychange',sync,options);
    if (reduce.matches) dialog.classList.add('about-still');
    document.body.append(dialog);
    dialog.showModal();
    sync();
  }
  return {tap,reset,close};
})();

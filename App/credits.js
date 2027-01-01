// The About roll is local presentation only. No bridge messages or stored state.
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
    if (active || mode !== 'settings' || clearing) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'about-credits';
    dialog.setAttribute('aria-labelledby', 'about-credits-title');
    const role = (key, name) =>
      '<section><h3>'+safe(t(key))+'</h3><strong>'+safe(name)+'</strong></section>';
    dialog.innerHTML = `<div class="about-layout">
      <div class="about-header">
        <h2 id="about-credits-title">${safe(t('aboutTitle'))}</h2>
        <button type="button" class="about-close" data-about="close" autofocus aria-label="${safe(t('close'))}">${icon('close',22)}</button>
      </div>
      <div class="about-roll" tabindex="0" role="region" aria-label="${safe(t('aboutCreditsLabel'))}">
        <div class="about-credit-content">
          <section class="about-opening">${icon('logo',62)}<h3>${safe(t('brand'))}</h3><p>${safe(buildInfo.display)}</p></section>
          ${role('aboutLead','ladaniwa')}
          ${role('aboutCoDevelopment','Codex')}
          ${role('aboutCoordination','С.Р.Е.Д.А.')}
          <section><h3>${safe(t('aboutTechnologies'))}</h3><strong>Objective-C · JavaScript</strong>
            <p>Apple SDK · UIKit · AVFoundation · WebKit</p><p>${safe(t('aboutAndroid'))}: Kotlin · Media3</p></section>
          <section><h3>${safe(t('aboutAcknowledgments'))}</h3><strong>AdAway</strong>
            <p>${safe(t('aboutAdAway'))}</p></section>
          <section><h3>${safe(t('creditsRole'))}</h3><strong>${safe(t('creditsYou'))}</strong>
            <p>${safe(t('creditsThanks'))}</p></section>
          <section class="about-ending"><h3>${safe(t('aboutThanks'))}</h3>
            <p>Copyright © 2026 ladaniwa</p><p>MIT License</p>
            <p>${safe(t('aboutVersion',{version:buildInfo.display}))}</p></section>
        </div>
      </div>
      <div class="about-actions">
        <button type="button" class="secondary" data-about="motion">${safe(t('aboutPause'))}</button>
        <button type="button" class="secondary" data-about="skip">${safe(t('aboutSkip'))}</button>
      </div>
    </div>`;
    const scroller = dialog.querySelector('.about-roll'),
      motion = dialog.querySelector('[data-about="motion"]'),
      reduce = matchMedia('(prefers-reduced-motion: reduce)'),
      events = new AbortController(), options = {signal:events.signal};
    const roll = {dialog, events, frame:0};
    active = roll;
    let paused = reduce.matches, last = null, target = 0;
    const atEnd = () => scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 1;
    function updateMotion() {
      motion.hidden = reduce.matches;
      motion.textContent = t(!paused?'aboutPause':atEnd()?'aboutReplay':'aboutResume');
    }
    function stopFrame() {
      cancelAnimationFrame(roll.frame);
      roll.frame = 0;
      last = null;
    }
    function pause() {
      paused = true;
      stopFrame();
      updateMotion();
    }
    function animate(time) {
      roll.frame = 0;
      if (active !== roll || paused || reduce.matches || document.hidden) return;
      if (last !== null) {
        // Use a fractional position so integer scrollTop rounding cannot stall the roll.
        target += Math.min(50,time-last)*0.03;
        scroller.scrollTop = target;
      }
      last = time;
      if (atEnd()) {pause();return;}
      roll.frame = requestAnimationFrame(animate);
    }
    function run() {
      stopFrame();
      target = scroller.scrollTop;
      if (!paused && !reduce.matches && !document.hidden)
        roll.frame = requestAnimationFrame(animate);
      updateMotion();
    }
    dialog.addEventListener('click',event=>{
      const action = event.target.closest('button')?.dataset.about;
      if (action === 'close') close();
      else if (action === 'skip') {
        scroller.scrollTop = scroller.scrollHeight;
        pause();
      } else if (action === 'motion' && !reduce.matches) {
        if (!paused) pause();
        else {
          if (atEnd()) scroller.scrollTop = 0;
          paused = false;
          run();
        }
      }
    },options);
    dialog.addEventListener('cancel',event=>{event.preventDefault();close();},options);
    dialog.addEventListener('close',()=>{if (active===roll)close();},options);
    for (const event of ['pointerdown','wheel','touchstart','keydown','focusin'])
      scroller.addEventListener(event,pause,{...options,passive:true});
    reduce.addEventListener('change',()=>{
      if (reduce.matches) pause();
      else updateMotion();
    },options);
    document.addEventListener('visibilitychange',run,options);
    document.body.append(dialog);
    dialog.showModal();
    run();
  }
  return {tap,reset,close};
})();

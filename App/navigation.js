// Keep tab state in memory only. Never retain an input URL after opening playback.
const kadrNavigation = (() => {
  const sections = ['library', 'sites', 'traffic', 'settings'];
  const settingsPages = ['language', 'themes', 'wifi', 'lte', 'limit', 'erase', 'updates', 'playerTools', 'usage', 'preferencesTransfer'];
  const positions = new Map();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const ease = 'cubic-bezier(.22,.74,.2,1)';
  let draft = '',
    draftMode = 'site',
    returnPage,
    outgoing,
    gesture;
  function reset() {
    positions.clear();
    returnPage = null;
    draft = '';
    draftMode = 'site';
    gesture = null;
    outgoing?.remove();
    outgoing = null;
  }
  function chrome() {
    const labels = [libraryName(), t('sources'), t('trafficTab'), t('settings')];
    const symbols = [
      'M3 5.5h4V20H3zM11 4v16m3.5-14 4-1 3 14-4 1z',
      iconPath('globe'),
      'M3 4v14a2 2 0 0 0 2 2h16M7 14l4-5 4 3 6-7m-5 0h5v5',
      iconPath('menu')
    ];
    $('tabs').setAttribute('aria-label', t('sections'));
    $('tabs')
      .querySelectorAll('button')
      .forEach((b, i) => {
        b.setAttribute('aria-label', labels[i]);
        b.innerHTML =
          '<svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
          symbols[i] +
          '"/></svg><span>' +
          safe(labels[i]) +
          '</span>';
      });
  }
  // Take the old layout out of the live controls before the transition.
  // No duplicate button targets, text field values or active focus.
  function dismiss(sheet) {
    const layer = document.createElement('div');
    layer.className = 'sheet-exit';
    layer.inert = true;
    layer.setAttribute('aria-hidden', 'true');
    const wrap = sheet.firstElementChild.cloneNode(true);
    wrap.querySelector('.solstice')?.remove();
    for (const input of wrap.querySelectorAll('input')) {
      const empty = document.createElement('div');
      empty.className = 'exit-field';
      input.replaceWith(empty);
    }
    for (const el of wrap.querySelectorAll('[id],[data-do]')) {
      el.removeAttribute('id');
      el.removeAttribute('data-do');
    }
    layer.append(wrap);
    document.body.append(layer);
    layer.scrollTop = sheet.scrollTop;
    outgoing = layer;
    const exit = layer.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: 'translateY(32%)', opacity: 0 }
      ],
      { duration: 210, easing: 'cubic-bezier(.38,0,.42,1)' }
    );
    const finish = () => {
      layer.remove();
      if (outgoing === layer) outgoing = null;
    };
    exit.onfinish = exit.oncancel = finish;
    setTimeout(finish, 420);
  }
  function syncClose() {
    const where=mode,next=sections.indexOf(where);
    const close = $('close'),
      resume = opened && next >= 0;
    const back = settingsPages.includes(where) || ['sourceEdit','extraSites'].includes(where) ||
      (!opened && !direct && next > 0);
    close.classList.toggle('resume', resume);
    close.innerHTML = resume
      ? icon('play', 17) + t('toVideo')
      : icon(back ? 'back' : 'close', 21);
    close.setAttribute(
      'aria-label',
      resume ? t('toVideo') : back ? t('back') : t('close')
    );
  }
  function show(where) {
    const old = mode;
    if(old==='preferencesTransfer' && where!==old)PreferenceFiles.leave();
    if (old !== where) {
      if (settingsPages.includes(where) && !settingsPages.includes(old)) {
        returnPage = old === 'traffic' ? 'traffic' :
          old === 'stats' ? 'stats' : opened && ['quick','watch'].includes(old) ? 'watch' : null;
      } else if (!settingsPages.includes(where)) {
        if (returnPage && where === 'settings' && settingsPages.includes(old))
          where = ['stats','watch'].includes(returnPage) && !opened ? 'settings' : returnPage;
        returnPage = null;
      }
    }
    const watch = where === 'watch',
      sheet = $('sheet'),
      tabs = $('tabs');
    post('panel', { full: !watch });
    const prev = sections.indexOf(old),
      next = sections.indexOf(where);
    const animate = old !== where && !reduced.matches && old !== 'wait' && !document.hidden;
    gesture = null;
    outgoing?.remove();
    outgoing = null;
    if (prev >= 0) positions.set(old, sheet.scrollTop);
    if (watch) positions.delete('settings');
    if (old === 'sites' && $('domain')) {
      draft = $('domain').value;
      draftMode = inputMode;
    }
    if (watch || where === 'gate' || where === 'erase') {
      draft = '';
      draftMode = 'site';
    }
    if (where === 'sites') inputMode = draftMode;
    if (old === 'library' && where !== old) Library.cancelDialog();
    for (const node of [sheet, tabs, $('content')]) node.getAnimations().forEach((a) => a.cancel());
    if (watch && animate) dismiss(sheet);
    if (where !== 'gate' && where !== 'wait') queuedSite = '';
    mode = where;
    sheet.dataset.mode = where;
    sheet.dataset.art = settingsPages.includes(where) ? 'settings' :
      ['sourceEdit','extraSites'].includes(where) ? 'sites' : where;
    document.documentElement.classList.toggle('playback-active', !!opened);
    sheet.classList.remove('header-away');
    if (where !== 'player') selectedVideo = null;
    const nativeBar = watch && direct?.lens === true;
    document.body.classList.toggle('lens-watch', nativeBar);
    $('nav').hidden = !watch || nativeBar;
    sheet.hidden = watch;
    tabs.hidden = next < 0;
    if (next >= 0) {
      tabs.style.setProperty('--index', next);
      tabs.querySelectorAll('button').forEach((b, i) => {
        b.setAttribute('aria-pressed', String(i === next));
        if (i === next) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
      });
    }
    render();
    PanelPolling.sync();
    if (watch) return;
    syncClose();
    const close=$('close');
    if (where === 'sites' && $('domain')) $('domain').value = draft;
    sheet.scrollTop = positions.get(where) || 0;
    scrollAnchor = sheet.scrollTop;
    // Restore the invoking control after returning from an auxiliary page.
    if (where === 'settings' && (settingsPages.includes(old) || old === 'intro')) {
      const action = ({intro:'intro-open',playerTools:'pt-open',usage:'usage-open',updates:'update-open',preferencesTransfer:'preferences-open'})[old] || old;
      $('content').querySelector('[data-do="' + action + '"]')?.focus({preventScroll:true});
    } else if ((settingsPages.includes(where) || where === 'tracks') && old !== where) {
      close.focus({preventScroll:true});
    }
    sheet.classList.toggle('scrolled', scrollAnchor > 8);
    if (!animate) return;
    if (old === 'watch') {
      sheet.animate(
        [
          { transform: 'translateY(24%)', opacity: 0.5 },
          { transform: 'none', opacity: 1 }
        ],
        { duration: 230, easing: ease }
      );
      if (next >= 0)
        tabs.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], {
          duration: 215,
          easing: ease
        });
    } else {
      const horizontal = prev >= 0 && next >= 0;
      const start = horizontal
        ? 'translateX(' + Math.sign(next - prev) * 12 + 'px)'
        : settingsPages.includes(old)
          ? 'translateX(-18px)'
          : 'translateY(18px)';
      $('content').animate(
        [
          { transform: start, opacity: 0.5 },
          { transform: 'none', opacity: 1 }
        ],
        { duration: horizontal ? 175 : 210, easing: ease }
      );
    }
  }
  function select(where) {
    if (clearing || !sections.includes(where)) return;
    if (mode === where) {
      $('sheet').scrollTo({ top: 0, behavior: reduced.matches ? 'auto' : 'smooth' });
      return;
    }
    if(supports('haptics'))post('haptic');
    show(where);
  }
  document.getElementById('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation();
    select(b.dataset.do);
  });
  function syncSeasonActivity() {
    document.documentElement.classList.toggle('season-inactive', document.hidden);
  }
  document.addEventListener('visibilitychange', syncSeasonActivity);
  syncSeasonActivity();
  const sheet = document.getElementById('sheet');
  let scrollAnchor = 0;
  // Clamp elastic overscroll. Use cumulative movement so slow swipes still work.
  sheet.addEventListener('scroll', () => {
    const y = Math.max(0, Math.min(sheet.scrollTop, sheet.scrollHeight - sheet.clientHeight));
    sheet.classList.toggle('scrolled', y > 8);
    if (y < 60 || y < scrollAnchor - 9 || y > scrollAnchor + 16) {
      sheet.classList.toggle('header-away', y >= 60 && y > scrollAnchor && sections.includes(mode));
      scrollAnchor = y;
    }
  }, { passive: true });
  // The host owns safe areas. Only adjust the scroll position of the active field.
  function revealField() {
    const field = document.activeElement;
    if (!field || !['domain','lib-search'].includes(field.id) || sheet.hidden) return;
    const view = window.visualViewport;
    const top = (view?.offsetTop || 0) + sheet.querySelector('header').offsetHeight + 6;
    const bottom = Math.min(sheet.getBoundingClientRect().bottom,
      (view?.offsetTop || 0) + (view?.height || innerHeight)) - 8;
    const rect = field.getBoundingClientRect();
    const action = field.id === 'domain' && sheet.querySelector('[data-do="add"]');
    const end = action ? action.getBoundingClientRect().bottom : rect.bottom;
    const last = end - rect.top <= bottom - top ? end : rect.bottom;
    if (rect.top < top) sheet.scrollTop += rect.top - top;
    else if (last > bottom) sheet.scrollTop += last - bottom;
  }
  sheet.addEventListener('focusin', () => requestAnimationFrame(revealField));
  window.visualViewport?.addEventListener('resize', revealField);
  sheet.querySelector('header').addEventListener('focusin', () => sheet.classList.remove('header-away'));
  sheet.addEventListener(
    'touchstart',
    (e) => {
      gesture = null;
      if (
        e.touches.length !== 1 ||
        e.target.closest('input,button,select,textarea,.lib-dialog,[role=slider]')
      )
        return;
      const p = e.touches[0];
      gesture = { x: p.clientX, y: p.clientY, time: e.timeStamp };
    },
    { passive: true }
  );
  sheet.addEventListener('touchcancel', () => (gesture = null), { passive: true });
  sheet.addEventListener(
    'touchend',
    (e) => {
      const g = gesture;
      gesture = null;
      if (!g || e.touches.length || !e.changedTouches.length || clearing || e.timeStamp - g.time > 650)
        return;
      const p = e.changedTouches[0],
        dx = p.clientX - g.x,
        dy = p.clientY - g.y;
      if (Math.abs(dx) < Math.max(66, Math.abs(dy) * 2.5)) return;
      const i = sections.indexOf(mode);
      if (i >= 0) select(sections[i - Math.sign(dx)]);
      else if (g.x < 40 && dx > 0 && settingsPages.includes(mode)) leave();
    },
    { passive: true }
  );
  function chooseSource(kind) {
    draft = '';
    draftMode = kind === 'video' ? 'video' : 'site';
    positions.delete('sites');
    show('sites');
    if (kind === 'list') $('content').querySelector('.kicker')?.scrollIntoView({ block: 'start' });
    else $('domain').focus();
  }
  return { chrome, show, reset, chooseSource, syncClose };
})();
function show(where) {
  kadrNavigation.show(where);
}
function navChrome() {
  kadrNavigation.chrome();
}
function resetNavigation() {
  kadrNavigation.reset();
}

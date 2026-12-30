// Only the native installation event can start the tour automatically.
const Intro = (() => {
  let step = 0,
    replay = false;
  function start(manual = false) {
    if ((!manual && (opened || direct)) || clearing || mode !== (manual ? 'settings' : 'library')) return;
    replay = manual;
    step = 0;
    show('intro');
    $('intro-title').focus({preventScroll:true});
  }
  function finish(destination) {
    // An existing settings file also serves as the completion marker on the next launch.
    if (!replay) save();
    if (destination === 'library') show(replay ? 'settings' : 'library');
    else kadrNavigation.chooseSource(destination);
  }
  function action(key) {
    if (key === 'intro-open') return start(true);
    if (mode !== 'intro') return;
    if (key === 'intro-skip' || key === 'intro-done') return finish('library');
    if (key === 'intro-next' && step < 2) step++;
    else if (key === 'intro-back' && step) step--;
    else if (!step && ['intro-ru', 'intro-en'].includes(key)) {
      language = prefs.language = key.slice(6);
      if (direct && opened)
        post('gestures', { ...prefs.gestures, id: streamID, step: prefs.player.step, ru: language === 'ru' });
      renderChrome();
      if (replay) save();
    } else if (step === 1 && profiles().some(([id]) => key === 'intro-' + id)) {
      prefs.wifi = key.slice(6);
      Adaptive.reset();
      bufferGoal = 0;
      if (direct && opened) post('buffer', { id: streamID, seconds: 0 });
      post('wifi', { wifi: prefs.wifi });
      if (replay) save();
      render();
      return;
    } else if (step === 2 && ['intro-site', 'intro-video', 'intro-list'].includes(key)) {
      if(!supports(key==='intro-video'?'playback':'web'))return;
      return finish(key.slice(6));
    } else return;
    show('intro');
    $('sheet').scrollTop = 0;
    $('intro-title').focus({ preventScroll: true });
  }
  function renderStep() {
    const titles = [t('introTitle'), t('introNetwork'), t('introSource')];
    const descriptions = [t('introAbout'), t('introBuffer'), t('introChoice')];
    const heading = `<h1 id="intro-title" tabindex="-1">${titles[step]}</h1><p>${descriptions[step]}</p>`;
    let body;
    if (!step) {
      body = `<div class="intro-art">${coastline}</div>${heading}
        <div class="segmented" role="group" aria-label="${t('language')}">${Object.entries(languageNames)
          .map(([id, label]) =>
            button(
              'intro-' + id,
              label,
              language === id ? 'active' : '',
              '',
              ' aria-pressed="' + (language === id) + '"'
            )
          )
          .join('')}</div>`;
    } else if (step === 1) {
      const hints = [t('introFast'), t('introNormal'), t('introSlow'), t('introUnstable'), t('introSave')];
      body =
        heading +
        '<div class="card list">' +
        profiles()
          .map(([id, name], i) =>
            item(
              'intro-' + id,
              prefs.wifi === id ? 'check' : 'wifi',
              id === 'adsl' ? t('introADSL') : name,
              hints[i],
              ''
            )
          )
          .join('') +
        '</div>';
    } else {
      body = `<div class="intro-art compact">${coastline}</div>${heading}
        <div class="card list">${supports('web')?item('intro-site', 'globe', t('introWebsite'), t('siteLink')):''}
        ${supports('playback')?item('intro-video', 'play', t('link'), t('introFormats')):''}
        ${supports('web')?item('intro-list', 'menu', t('introList')):''}</div>`;
    }
    return `<div class="intro"><div class="intro-rail">
      <strong>${t('introStep')} ${step+1} / 3</strong>
      <div aria-hidden="true">${[0, 1, 2].map((n) => '<i class="' + (step === n ? 'current' : '') + '"></i>').join('')}</div>
      ${button('intro-skip', replay ? t('close') : t('introSkip'), '')}</div>
      ${body}<div class="intro-actions">
        ${step ? button('intro-back', t('back'), '', 'back') : ''}${
        step < 2
          ? button('intro-next', t('introNext'), 'primary')
          : button('intro-done', replay ? t('settings') : t('introLibrary'), 'secondary')
      }</div></div>`;
  }
  return { start, action, render: renderStep };
})();

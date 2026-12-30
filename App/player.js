// Persistent playback preferences and per-stream controls. AVPlayer owns the sleep timer.
const PlayerTools = (() => {
  const rates = [0.75, 1, 1.25, 1.5, 2],
    steps = [0, 5, 10, 15, 30],
    minutes = [10, 15, 30, 45, 60, 90];
  const options = [
    ['brightness', 'sun', 'playerBrightness', 'playerSwipeVerticallyOnTheLeft'],
    ['volume', 'sound', 'playerVideoVolume', 'playerSwipeVerticallyOnTheRight'],
    ['scrub', 'scrub', 'playerSeek', 'playerDragSidewaysAndReleaseToSeek'],
    ['boost', 'play', 'playerSpeedUpTo2', 'playerTouchAndHoldEitherSide'],
    ['pinch', 'wide', 'playerZoom', 'playerPinchToFillOrFitTheScreen'],
    ['autoHide', 'clock', 'playerAutoHide', 'playerLandscapeExitAndLockButtons'],
    ['feedback', 'feedback', 'playerHaptics', 'playerWhenUsingGestures']
  ];
  const heightOK = (h) => Number.isInteger(h) && h >= 144 && h <= 4320;
  const active = () => !!direct && opened;
  const title = () => t('playerPlayerControls');
  const off = () => t('usageOff');
  const timerName = () => t('playerSleepTimer');
  const endName = () => t('playerUntilVideoEnds');
  const send = (op, data) => post(op, { id: streamID, ...data });
  let owner, until, end, ended, rate, changedAt;
  function stop() {
    owner = null;
    until = 0;
    end = ended = false;
    rate = 1;
    changedAt = 0;
  }
  function init(raw) {
    stop();
    const p = raw?.player;
    const c = raw?.comfort;
    prefs.comfort = {
      rewind: [3, 5].includes(c?.rewind) ? c.rewind : 0,
      threshold: [90, 95, 98].includes(c?.threshold) ? c.threshold : 0,
      ask: c?.ask === true,
      adapt: c?.adapt !== false,
      preload: [15, 30, 60, 90].includes(c?.preload) ? c.preload : 0
    };
    prefs.gestures = {};
    for (const [key] of options) {
      const value = raw?.gestures?.[key];
      prefs.gestures[key] = typeof value === 'boolean' ? value : key !== 'feedback';
    }
    prefs.player = {
      step: steps.includes(p?.step) ? p.step : 10,
      rate: rates.includes(p?.rate) ? p.rate : 1,
      height: heightOK(p?.height) ? p.height : 0
    };
  }
  const matte = () => prefs.lensMatte === 'theme' ? prefs.theme :
    prefs.lensMatte === 'graphite' ? 'graphite' : 'oled';
  function refreshMatte() {
    if (active() && direct.lens) send('gestures', { matte: matte() });
  }
  function gestures() {
    send('gestures', { ...prefs.gestures, matte: matte(), step: prefs.player.step, ru: language === 'ru' });
  }
  function speed() {
    if(!supports('rate')){direct.speed=rate=1;return;}
    direct.speed = rate = prefs.player.rate;
    send('speed', { rate });
  }
  function start(recovery = false) {
    if (owner !== direct) stop();
    owner = direct;
    if (!recovery) {
      requestedHeight = supports('quality')?prefs.player.height:0;
      speed();
    }
    gestures();
    if (!recovery && (until || end)) send('sleep', { until, end });
  }
  function quality(height) {
    if ((height === 0 || heightOK(height)) && prefs.player.height !== height) {
      prefs.player.height = height;
      save();
    }
  }
  function remaining() {
    if (
      !active() ||
      !media ||
      !(media.duration > 0 && media.duration < 31536000) ||
      !Number.isFinite(media.pos)
    )
      return null;
    return Math.ceil(Math.max(0, media.duration - Math.max(0, media.pos)) / rate);
  }
  function finishTime() {
    const left = remaining();
    if (left === null || !left || media.paused || media.stalled) return '—';
    const finish = new Date(Date.now() + left * 1000);
    const time = finish.toLocaleTimeString(t('localeCode'), { hour: '2-digit', minute: '2-digit' });
    return finish.toDateString() === new Date().toDateString()
      ? time
      : finish.toLocaleDateString(t('localeCode')) + ' · ' + time;
  }
  function sleepLabel() {
    if (end) return endName() + (remaining() === null ? '' : ' · ' + clock(remaining()));
    if (until) return clock(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    return ended ? t('playerPlaybackStopped') : off();
  }
  function summary() {
    const p = prefs.player;
    if (active() && (end || until || ended)) return timerName() + ' · ' + sleepLabel();
    return [
      speedLabel(p.rate),
      p.height ? p.height + 'p' : t('autoShort'),
      p.step ? p.step + t('sec') : off()
    ].join(' · ');
  }
  function settings() {
    return '<div class="card list" id="ptSummary">' + item('pt-open', 'clock', title(), summary()) + '</div>';
  }
  function update(selector, text) {
    const node = document.querySelector(selector);
    if (node && node.textContent !== text) node.textContent = text;
  }
  function paint() {
    if (mode === 'settings') update('#ptSummary small', summary());
    if (mode !== 'playerTools' && mode !== 'quick') return;
    if (mode === 'quick') {
      for (const el of document.querySelectorAll('.watch-quick [data-do^="speed-"]')) {
        const selected = el.dataset.do === 'speed-' + rate;
        el.classList.toggle('active',selected);
        el.setAttribute('aria-pressed',String(selected));
      }
    }
    const left = remaining();
    update('#ptRemaining', left === null ? '—' : clock(left));
    update('#ptFinish', finishTime());
    update('#ptActual', actualQuality());
    update('.pt [data-do="quality"] small', actualQuality());
    update('#ptTimer', sleepLabel());
    const endButton = document.querySelector('[data-do="pt-end"]');
    if (endButton) {
      endButton.disabled = !left;
      endButton.classList.toggle('primary', end);
      endButton.classList.toggle('secondary', !end);
      endButton.setAttribute('aria-pressed', String(end));
    }
    const cancel = $('ptCancel'),
      extend = $('ptExtend');
    if (cancel) cancel.hidden = !(until || end);
    if (extend) extend.hidden = !until || until - Date.now() > 1430 * 60000;
  }
  function sample(v) {
    if (!active() || v.id !== streamID) return;
    if (rates.includes(v.speed)) rate = v.speed;
    // Allow a tick already in flight to drain before reconciling with AVKit.
    if (
      Date.now() - changedAt > 1400 &&
      Number.isSafeInteger(v.sleepUntil) &&
      v.sleepUntil >= 0 &&
      v.sleepUntil <= Date.now() + 86400000 &&
      [0, 1, false, true].includes(v.sleepEnd)
    ) {
      end = !!v.sleepEnd;
      until = end ? 0 : v.sleepUntil;
      if (end || until) ended = false;
    }
    if (ended && !v.paused) ended = false;
    paint();
  }
  function receive(v) {
    if (!active() || v?.id !== streamID || !(until || end) || until > Date.now() + 1000) return;
    until = 0;
    end = false;
    ended = true;
    changedAt = Date.now();
    paint();
  }
  function metric(id, name, value) {
    return '<div><small>' + name + '</small><strong id="' + id + '">' + value + '</strong></div>';
  }
  function choice(op, name, selected) {
    return button(op, name, selected ? 'active' : '', '', ' aria-pressed="' + selected + '"');
  }
  function timer() {
    const left = remaining();
    return `<div class="card pt-now"><div class="pt-metrics">
      ${metric('ptRemaining', t('playerRemaining'), left === null ? '—' : clock(left))}
      ${metric('ptFinish', t('playerEndsAround'), finishTime())}
      ${metric('ptActual', t('playerPlayingAt'), actualQuality())}</div>
      <div class="spread pt-timer"><h2>${timerName()}</h2><strong id="ptTimer">${sleepLabel()}</strong></div>
      <div class="pt-presets">${minutes.map((m) => button('pt-sleep-' + m, m + t('playerMin'), 'pt-value')).join('')}</div>
      <div class="pt-custom">
        <input id="ptMinutes" aria-describedby="ptError" maxlength="4" inputmode="numeric" autocomplete="off"
          placeholder="${t('playerMinutes')}" aria-label="${t('playerMinutes1To1440')}">
        ${button('pt-custom', t('playerSetTimer'), 'pt-value')}
      </div>
      <p id="ptError" role="alert" class="danger"></p>
      ${button('pt-end', endName(), end ? 'primary' : 'secondary', 'clock', ' aria-pressed="' + end + '"' + (left ? '' : ' disabled'))}
      <div class="pt-actions">
        ${button('pt-extend', t('player10Min'), 'pt-value', '', ' id="ptExtend"' + (!until || until - Date.now() > 1430 * 60000 ? ' hidden' : ''))}
        ${button('pt-cancel', t('playerCancelTimer'), 'pt-value danger', '', ' id="ptCancel"' + (!until && !end ? ' hidden' : ''))}
      </div>
    </div>`;
  }
  function quick() {
    return `<section class="pt watch-quick"><h1>${t('watchTitle')}</h1>
      <div class="card">
        <div class="spread"><h2>${t('watchSpeed')}</h2>${button('pt-lock',t('playerLockTouchControls'),'pt-value','shield')}</div>
        <div class="segmented">${rates.map(n => choice('speed-' + n,speedLabel(n),n === rate)).join('')}</div>
        <div class="watch-links">
          ${button('quality',t('quality'),'pt-value','quality')}
          ${button('stats',t('watchInspect'),'pt-value','other')}
        </div>${watchSummary()}
      </div>
      ${timer()}
      ${button('pt-open', t('watchMore'), 'secondary','menu')}
    </section>`;
  }
  function screen() {
    const p = prefs.player;
    return `<section class="pt"><h1>${title()}</h1>
      ${active() ? timer() + '<p class="hint">' + t('playerTheFinishTimeDependsOnPlaybackSpeed') + '</p>' : ''}
      <div class="kicker">${t('playerResumePlayback')}</div>
      <div class="card list">${item('pt-ask', 'play', t('playerResumeOrRestart'), t('playerAskInTheLibrary'), prefs.comfort.ask)}</div>
      <p>${t('playerRewindWhenResuming')}</p>
      <div class="segmented">${[0, 3, 5].map((n) => choice('pt-rewind-' + n, n ? n + t('sec') : off(), prefs.comfort.rewind === n)).join('')}</div>
      <p>${t('playerMarkWatchedAt')}</p>
      <div class="segmented pt-threshold">${[0, 90, 95, 98].map((n) => choice('pt-threshold-' + n, n ? n + '%' : t('auto'), prefs.comfort.threshold === n)).join('')}</div>
      <div class="kicker">${t('playerDoubleTap')}</div>
      <div class="segmented">${steps.map((s) => choice('pt-step-' + s, s ? s + t('sec') : off(), s === p.step)).join('')}</div>
      <p class="hint">${t('playerTapTwiceOnTheLeftToRewind')}</p>
      ${
        active()
          ? button('pt-lock', t('playerLockTouchControls'), 'secondary', 'shield') +
            '<p class="hint">' +
            t('playerTapTheVideoThenTapUnlock') +
            '</p>'
          : ''
      }
      <div class="kicker">${t('playerGesturesAndButtons')}</div>
      <div class="card list">${options
        .map(([key, icon, label, hint]) =>
          item('pt-toggle-' + key, icon, t(label), t(hint), prefs.gestures[key])
        )
        .join('')}</div>
      <p class="hint">${t('playerSwipeAcrossTheMiddleOfTheVideo')}</p>
      <div class="kicker">${t('playerPlaybackSpeed')}</div>
      <div class="segmented">${rates.map((n) => choice('speed-' + n, speedLabel(n), n === p.rate)).join('')}</div>
      <div class="card list">${row(t('playerPreferredLimit'), p.height ? p.height + 'p' : t('auto'))}
        ${active() ? item('quality', 'quality', t('quality'), actualQuality()) : ''}</div>
      <p class="hint">${t('playerSpeedAndQualityPreferencesApplyToThe')}</p>
      ${button('pt-reset', t('playerResetSpeedAndQuality'), 'secondary', 'reload')}
    </section>`;
  }
  function setSleep(deadline, toEnd = false) {
    until = deadline;
    end = toEnd;
    ended = false;
    changedAt = Date.now();
    send('sleep', { until, end });
    render();
  }
  function action(a) {
    if (a === 'pt-quick') {
      if (active() && mode === 'watch') show('quick');
      return;
    }
    if (a === 'pt-open') {
      show('playerTools');
      return;
    }
    const p = prefs.player;
    if (a.startsWith('speed-')) {
      const n = Number(a.slice(6));
      if (!rates.includes(n)) return;
      p.rate = n;
      if (active()) speed();
      save();
      render();
      return;
    }
    if (mode !== 'playerTools' && mode !== 'quick') return;
    if (a === 'pt-ask') {
      prefs.comfort.ask = !prefs.comfort.ask;
      save();
      render();
      return;
    }
    const setting = /^pt-(rewind|threshold)-(\d+)$/.exec(a);
    if (setting) {
      const [, key, value] = setting;
      if ((key === 'rewind' ? [0, 3, 5] : [0, 90, 95, 98]).includes(+value)) {
        prefs.comfort[key] = +value;
        save();
        render();
      }
      return;
    }
    if (a.startsWith('pt-toggle-')) {
      const key = a.slice('pt-toggle-'.length);
      if (!options.some(([name]) => name === key)) return;
      prefs.gestures[key] = !prefs.gestures[key];
      if (active()) gestures();
      save();
      render();
      return;
    }
    if (a.startsWith('pt-step-')) {
      const step = Number(a.slice(8));
      if (!steps.includes(step)) return;
      p.step = step;
      if (active()) gestures();
      save();
      render();
      return;
    }
    if (a === 'pt-reset') {
      if(!supports('rate')&&!supports('quality'))return;
      if(supports('rate')){
        p.rate=1;
        if(active())speed();
      }
      if(supports('quality')){
        p.height=requestedHeight=0;
        if(active())send('quality',{height:0});
      }
      save();
      refresh();
      render();
      return;
    }
    if (!active()) return;
    if (a === 'pt-lock') {
      show('watch');
      send('lock', { ru: language === 'ru' });
      return;
    }
    const now = Date.now();
    if (a === 'pt-cancel') setSleep(0);
    else if (a === 'pt-end' && remaining()) setSleep(0, true);
    else if (a === 'pt-extend' && until && until - now <= 1430 * 60000)
      setSleep(Math.max(now, until) + 600000);
    else if (a === 'pt-custom') {
      const input = $('ptMinutes'),
        s = input.value.trim();
      if (!/^\d{1,4}$/.test(s) || +s < 1 || +s > 1440) {
        input.setAttribute('aria-invalid', 'true');
        $('ptError').textContent = t('playerEnter1To1440Minutes');
        return;
      }
      setSleep(now + Number(s) * 60000);
    } else if (a.startsWith('pt-sleep-')) {
      const m = Number(a.slice(9));
      if (minutes.includes(m)) setSleep(now + m * 60000);
    }
  }
  return { init, start, settings, quick, refreshMatte, currentSpeed: () => speedLabel(rate || prefs.player.rate), render: screen, action, sample, receive, stop, quality };
})();

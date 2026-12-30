// Local estimates only. Interface counters are intentionally not used for alerts.
const Usage = (() => {
  const kinds = ['cell', 'wifi'],
    periods = ['session', 'day', 'month'],
    actions = ['notify', 'pause', 'ask'];
  const title = () => t('usageDataAlerts');
  const labels = () => [t('usageSession'), t('usageDay'), t('usageMonth')];
  const valid = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;
  let state, alarm, timer, observer, serial = 0;
  function dismiss() {
    observer?.disconnect();
    observer = null;
    if (alarm) post('alertArea', { height: 0, text: '' });
    clearTimeout(timer);
    alarm = null;
    document.getElementById('usage-alert')?.remove();
  }
  function start() {
    dismiss();
    state = { wifi: 0, cell: 0, player: 0, web: 0, seconds: 0, last: null, falling: 0, latest: null };
  }
  function init(p) {
    const config = p?.usage;
    const buffer = config?.buffer;
    prefs.usage = { buffer: valid(buffer, 90) && buffer >= 10 ? buffer : 0 };
    for (const k of kinds) {
      const n = config?.[k];
      const values = periods.map((_, i) => (valid(n?.limits?.[i], 1000000) ? n.limits[i] : 0));
      prefs.usage[k] = { limits: values, action: actions.includes(n?.action) ? n.action : 'notify' };
    }
    start();
  }
  function reset() {
    init(null);
  }
  function sample(v, native) {
    if (!v || !Number.isFinite(v.pos) || v.pos < 0) return;
    const now = performance.now(),
      prev = state.last,
      dt = prev ? (now - prev.time) / 1000 : 0;
    const speed = native ? (v.speed > 0 ? v.speed : direct?.speed || 1) : 1;
    const advance = prev ? v.pos - prev.pos : 0;
    if (
      prev &&
      prev.id === v.id &&
      prev.native === native &&
      dt > 0 &&
      dt <= 5 &&
      advance > 0 &&
      advance <= dt * speed + 2 &&
      !prev.paused &&
      !prev.stalled
    ) {
      // Time spent watching, not the playback cursor. A seek never adds minutes.
      state.seconds += dt;
      state.falling = prev.buffer - v.buffer > 0.3 * dt ? state.falling + dt : 0;
    } else state.falling = 0;
    state.last = {
      time: now,
      id: v.id,
      native,
      pos: v.pos,
      buffer: v.buffer,
      paused: v.paused,
      stalled: v.stalled
    };
    state.latest = { rate: v.rate, peak: v.peak, duration: v.duration, speed };
  }
  function bytes(delta, native, ambiguous = false) {
    if (!valid(delta, 4e12 - 1) || !delta || !net.allowed) return;
    const field = native ? 'player' : 'web';
    if (!Number.isSafeInteger(state[field] + delta)) return;
    state[field] += delta;
    if (ambiguous) return;
    const k = net.kind;
    if (!kinds.includes(k) || !Number.isSafeInteger(state[k] + delta)) return;
    // Web navigation is stopped when AVPlayer takes over. Each delta arrives
    // from just one mode and is charged once, including reloaded fragments.
    state[k] += delta;
    const totals = [state[k], ...Traffic.charge(k, delta)];
    const cfg = prefs.usage[k];
    const hits = [];
    for (let i = 0; i < 3; i++) {
      const limit = cfg.limits[i] * 1e6;
      if (!limit) continue;
      const threshold = [100, 80, 50].find(
        (n) => totals[i] >= (limit * n) / 100 && totals[i] - delta < (limit * n) / 100
      );
      if (threshold) hits.push(labels()[i] + ' ' + threshold + '%');
    }
    if (!hits.length) return;
    // A crossed boundary is durable before presenting the prompt.
    Traffic.flush();
    alarm = { k, action: cfg.action, native, hits, owner: native ? streamID : null };
    if (cfg.action !== 'notify') {
      if (native && direct?.lens) {
        alarm.ticket = ++serial;
        post('pauseUsage', { id: streamID, ticket: alarm.ticket, ask: cfg.action === 'ask' });
      } else post('pauseUsage');
    }
    notice();
  }
  // A closed Ask stays paused. Play reopens the question, including after WK recovery.
  function prompt(v) {
    if (!direct?.lens || !opened || v?.id !== streamID || !Number.isSafeInteger(v.ticket) ||
        v.ticket <= 0 || v.ticket < serial || typeof v.ask !== 'boolean') return;
    serial = v.ticket;
    if (alarm?.ticket !== serial)
      alarm = { native: true, owner: streamID, ticket: serial, action: v.ask ? 'ask' : 'pause', hits: [] };
    notice();
  }
  function endLens() {
    if (alarm?.ticket) dismiss();
  }
  function notice() {
    if (!alarm) return;
    const { k, action, native, hits } = alarm;
    clearTimeout(timer);
    const box = document.getElementById('usage-alert') || document.createElement('div');
    box.id = 'usage-alert';
    box.setAttribute('role', 'alert');
    const text = hits.length ? networkName(k) + ' · ' + hits.join(' · ') : title();
    const detail =
      action === 'notify'
        ? t('usageEstimatedUsage')
        : !native
          ? t('usageResumeInTheWebPlayer')
          : action === 'ask'
            ? t('usageContinueWatching')
            : t('usagePaused');
    box.innerHTML =
      `<div><b>${safe(text)}</b><small>${detail}</small></div>` +
      (native && action === 'ask' ? button('usage-resume', t('usageYes'), 'usage-yes') : '') +
      button('usage-dismiss', icon('close', 17), '', '', ` aria-label="${t('close')}"`);
    document.body.append(box);
    // The host only catches the bottom strip. Re-measure when a rotation
    // wraps the alert, without restarting the notification deadline.
    observer?.disconnect();
    let previous = -1;
    const measure = () => {
      if (!alarm || alarm !== owner) return;
      const height = Math.ceil(innerHeight - box.getBoundingClientRect().top);
      if (height !== previous) post('alertArea', { height, text });
      previous = height;
    };
    const owner = alarm;
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(box);
    }
    if (action === 'notify') timer = setTimeout(dismiss, 8000);
  }
  function diagnosis() {
    if (!net.allowed && net.costly) return t('usageWaitingForMeteredNetworkPermission');
    if (!net.allowed || !media || media.paused || media.mediaError) return '';
    if (direct && completeRange(media)) return '';
    const demand = media.peak * (direct?.speed || 1);
    if (media.rate > 0 && demand > 0 && media.rate < demand) {
      return t('usageDownloadSpeedIsBelowTheStreamBitrate');
    }
    if (state.falling >= 3 && media.buffer < 16) return t('usageThePlaybackBufferIsSteadilyShrinking');
    return '';
  }
  function stats(field = row) {
    const last = state.last,
      latest = state.latest;
    const fresh = last && performance.now() - last.time <= 5000 && media?.id === last.id;
    const peak = fresh && last.native && latest.peak > 0 ? latest.peak : 0;
    const hourly = peak ? peak * latest.speed * 450 : 0;
    const end = peak && latest.duration > last.pos ? (peak * (latest.duration - last.pos)) / 8 : 0;
    const amount = (n) => (n > 0 && Number.isFinite(n) ? size(n) : '—');
    return `<div class="kicker">${t('usageCurrentSession')}</div><div class="card list">
      ${field(t('usageTimeWatched'), last ? clock(state.seconds) : '—')}
      ${field(t('usageNativePlayer'), amount(state.player))}
      ${field(t('usageVisibleWebResources'), amount(state.web))}
      ${field(t('usageEstimatedPerHour'), amount(hourly))}
      ${field(t('usageUntilTheEnd'), amount(end))}
      </div><p class="hint">${t('usageEstimatesUseTheVariantBitrateBufferingSeeking')}</p>`;
  }
  function settings(filter = 'all') {
    const summary = kinds.filter(k => filter === 'all' || k === filter).map(k => {
      const cfg = prefs.usage[k];
      const limits = cfg.limits.map((n,i) => n ? labels()[i] + ' ' + size(n*1e6) : '').filter(Boolean);
      const action = [t('usageNotify'),t('usagePause'),t('usageAsk')][actions.indexOf(cfg.action)];
      return networkName(k) + ' · ' + (limits.length ? limits.join(', ') + ' · ' + action : t('usageOff'));
    });
    return `<div class="card list">${item('usage-open', 'cell', title(), summary.join(' / '))}</div>`;
  }
  function render() {
    const cfg = prefs.usage;
    const field = (name, value, max, label) =>
      `<input id="usage-${name}" type="number" inputmode="numeric" min="0" max="${max}" step="1" value="${value || ''}" placeholder="${t('usageOff')}" aria-label="${label}">`;
    const network = (k) => {
      const values = [state[k], ...Traffic.charge(k)];
      return `<h2>${networkName(k)}</h2><div class="card list">${labels()
        .map(
          (name, i) =>
            `<label class="row"><span>${name}<small>${values[i] ? size(values[i]) : '—'}</small></span>${field(k + i, cfg[k].limits[i], 1000000, networkName(k) + ' · ' + name)} ${t('usageMB')}</label>`
        )
        .join('')}
        <label class="row"><span>${t('usageAtThreshold')}</span><select id="usage-${k}action">
        ${actions.map((a, i) => `<option value="${a}" ${cfg[k].action === a ? 'selected' : ''}>${[t('usageNotify'), t('usagePause'), t('usageAsk')][i]}</option>`).join('')}</select></label></div>`;
    };
    return `<section class="usage"><h1>${title()}</h1>
      <p>${t('usageEnterALimitInMBBlankOr')}</p>
      ${kinds.map(network).join('')}
      <p class="hint">${t('usageCountsPlayerReportsAndVisiblePageLoads')}</p>
      <p class="hint">${t('usagePausingMayNotStopDownloadsResumeManually')}</p>
      <div class="card list"><label class="row"><span>${t('usageWiFiBuffer')}<small>AVPlayer · 10–90 ${t('sec')}</small></span>${field('buffer', cfg.buffer, 90, t('target'))}</label></div>
      <p class="hint">${t('usageLeaveBlankForAdaptiveBufferingMeteredAnd')}</p>
      <p id="usage-error" role="alert" class="danger"></p>${button('usage-save', t('usageSave'), 'primary', 'check')}</section>`;
  }
  function action(a) {
    if (a === 'usage-dismiss' || a === 'usage-resume') {
      if (alarm?.ticket) {
        const manual = alarm.action === 'pause';
        if (direct?.lens && opened && net.allowed && alarm.owner === streamID &&
            a === (manual ? 'usage-dismiss' : 'usage-resume'))
          post('resumeUsage', { id: streamID, ticket: alarm.ticket, manual });
      } else if (
        a === 'usage-resume' &&
        alarm?.native &&
        alarm.owner === streamID &&
        alarm.action === 'ask' &&
        net.allowed &&
        direct &&
        opened
      )
        post('resumeUsage');
      dismiss();
      return true;
    }
    if (a === 'usage-open') {
      show('usage');
      return true;
    }
    if (a !== 'usage-save' || mode !== 'usage') return false;
    const values = {};
    for (const input of $('content').querySelectorAll('.usage input')) {
      const value = Number(input.value);
      if (
        !input.validity.valid ||
        !valid(value, +input.max) ||
        (input.id === 'usage-buffer' && value !== 0 && value < 10)
      ) {
        $('usage-error').textContent = t('usageUseWholeNumbersLimitsUpTo1');
        input.focus();
        return true;
      }
      values[input.id] = value;
    }
    for (const k of kinds) {
      const choice = $('usage-' + k + 'action').value;
      prefs.usage[k] = {
        action: actions.includes(choice) ? choice : 'notify',
        limits: periods.map((_, i) => values['usage-' + k + i])
      };
    }
    prefs.usage.buffer = values['usage-buffer'];
    Adaptive.reset();
    save();
    show('settings');
    return true;
  }
  return { init, start, prompt, endLens, sample, bytes, settings, stats, render, action, reset, notice, diagnosis };
})();

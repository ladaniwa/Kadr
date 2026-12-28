// Device interface counters are independent from AVPlayer and website estimates.
const Diagnostics = (() => {
  let historyLog = [];
  function resetCounters() {
    baseline = packetTotals = rate = null;
  }
  function reset() {
    historyLog = [];
    resetCounters();
  }
  let baseline, packetTotals, rate;
  const zeroTraffic = (n) => (n ? size(n) : t('zero'));
  function counters({ kind, stats }) {
    if (kind !== net.kind || !net.allowed) return;
    const now = performance.now(),
      dt = now - (baseline?.now ?? now);
    if (baseline && dt > 500 && dt < 6500 && baseline.found === stats.found) {
      const diff = {};
      for (const key of ['rx', 'tx', 'in', 'out', 'errors', 'drops']) {
        diff[key] = (stats[key] - baseline[key]) >>> 0;
      }
      // Ignore counter resets and implausible deltas. Unsigned subtraction also handles wraparound.
      if (diff.rx < 2e9 && diff.tx < 2e9 && Math.max(diff.in, diff.out, diff.errors, diff.drops) < 1e7) {
        packetTotals ??= { rx: 0, tx: 0, in: 0, out: 0, errors: 0, drops: 0 };
        Traffic.add(kind, diff, dt);
        for (const key in diff) packetTotals[key] += diff[key];
        rate = (diff.rx * 8) / (dt * 1000);
        if (diff.errors || diff.drops)
          record(() => t('errorsLabel') + diff.errors + t('dropsLabel') + diff.drops);
      }
    }
    baseline = { ...stats, now };
  }
  const stamp = () => new Date().toTimeString().slice(0, 8);
  function record(s) {
    historyLog.unshift([stamp(), s]);
    historyLog.length = Math.min(historyLog.length, 12);
  }
  function chart() {
    if (samples.length < 2) return '<p>' + t('chartPending') + '</p>';
    const peak = Math.max(25, ...samples),
      x = (i) => 300 - ((samples.length - i - 1) * 300) / 59;
    const d = samples
      .map((s, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + (74 - (70 * s) / peak).toFixed(1))
      .join(' ');
    return `<svg class="chart" viewBox="0 0 300 80" preserveAspectRatio="none" aria-label="${t('chartLabel')}"><defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#70e6c1" stop-opacity=".35"/><stop offset="1" stop-color="#70e6c1" stop-opacity="0"/></linearGradient></defs><path d="M0 4H300M0 39H300M0 74H300" stroke="#ffffff20" stroke-dasharray="3 4"/><path d="${d}L300 78H${x(0)}Z" fill="url(#fill)"/><path d="${d}" stroke="#70e6c1" stroke-width="2.5" stroke-linejoin="round" fill="none"/></svg>`;
  }
  const nativeTarget = () =>
    bufferGoal && !net.costly && !net.limited
      ? bufferGoal + t('sec')
      : net.costly || net.limited
        ? t('eight')
        : net.kind === 'wifi' && prefs.wifi === 'adsl'
          ? 45 + t('sec')
          : t('auto');
  const filterStatus = () =>
    !prefs.block
      ? t('off')
      : filter === null
        ? t('sitesOn')
        : filter.core && filter.hosts
          ? t('rulesOn')
          : filter.core || filter.hosts
            ? t('partialRules')
            : t('rulesFailed');
  function diagnosis() {
    if (net.kind === 'off') return t('disconnected');
    if (failure) return failure();
    const reason = Usage.diagnosis();
    if (reason) return reason;
    if (direct && !media) return loading ? t('connecting') : t('waitNative');
    if (media?.mediaError)
      return ['', t('interrupted'), t('mediaNetwork'), t('decode'), t('unsupported')][media.mediaError];
    if (!media) return loading ? t('waitPage') : t('noVideo');
    if (
      ['bufferReady', 'bufferTimeout', 'filling', 'enough', 'seekDone', 'seekFailed', 'waitPlayer'].includes(
        media.note
      )
    )
      return t(media.note, { buffer: media.buffer, target: media.target });
    const risk = direct && Adaptive.risk();
    if (risk) return t('bufferRisk', { seconds: risk });
    if (media.stalled) return media.buffer < 2 ? t('lowStall') : t('fullStall');
    if (media.paused) return t('paused');
    if (direct && completeRange(media)) return t('playing');
    if (samples.length >= 6 && samples.at(-6) - media.buffer >= 3 && media.buffer < 10) return t('shrinking');
    if (media.buffer < 3) return t('lowBuffer');
    return t('playing');
  }
  function sessionTiming(data) {
    if (!data) return '';
    const secondsLabel = n => n < 0 ? '—' : decimal(n, 1) + t('sec');
    const perHour = data.played >= 60 ? data.wait * 3600 / data.played : -1;
    return '<div class="kicker">' + t('sessionTiming') + '</div><div class="card list">' +
      row(t('frameReady'), secondsLabel(data.firstFrame)) +
      row(t('playStarted'), secondsLabel(data.start)) +
      row(t('preloadTime'), secondsLabel(data.preload)) +
      row(t('observedPlay'), secondsLabel(data.played)) +
      row(t('waitPerHour'), secondsLabel(perHour)) +
      row(t('lastRecovery'), secondsLabel(data.recovery)) +
      row(t('networkRecovery'), secondsLabel(data.networkRecovery)) +
      row(t('heightChanges'), decimal(data.changes)) +
      row(t('sampleGaps'), secondsLabel(data.missing)) +
      '</div><p class="hint">' + t('timingHint') + '</p>';
  }
  function stats() {
    const m = media,
      times = timing || [];
    const p = baseline && performance.now() - baseline.now < 6500 ? packetTotals : null;
    const metric = (value, title) =>
      `<div><span class="num">${safe(value)}</span><small>${title}</small></div>`;
    const canSeek = previous && m && Math.abs(m.duration - previous.duration) < 4 && m.pos < previous.pos - 3;
    return `<h1>${t('stats')}</h1>
    <div class="spread"><b class="pill">${icon(net.kind, 18)}${networkName(net.kind)}${net.limited ? t('lowData') : ''}</b><span class="small break">${safe(sourceHost())}</span></div>
    <div class="card hero"><div class="spread"><span>${t('buffer')}</span><span class="small">${t('duration')}</span></div>
    <div class="big a">${m ? decimal(m.buffer, 1) + t('sec') : '—'}</div>${chart()}
    <div class="stats">${metric(m?.height ? m.height + 'p' : '—', t('height'))}${metric(m ? (direct && m.timing ? m.timing.stops : m.stalls) : '—', t('stalls'))}${metric(m ? decimal(m.wait, 1) + t('sec') : '—', t('waitingTime'))}</div></div>
    <p class="hint">${safe(diagnosis())}</p>
    ${!direct && m && net.kind === 'wifi' && !net.costly && net.allowed ? button('fill', t('fill', { target: fillTarget() }), 'secondary', 'pause') : ''}
    ${candidate() ? button('player', t('openNative'), 'primary', 'play') : ''}
    ${canSeek ? button('seek', t('resumeAt') + clock(previous.pos), 'primary', 'clock') : ''}
    ${
      direct
        ? ''
        : `<div class="kicker">${t('ads')}</div><div class="card list">
      ${row(t('netRules'), filterStatus())}${row(
        t('hiddenAds'),
        [...hiddenByFrame.values()].reduce((a, b) => a + b, 0)
      )}
      ${row(t('popupCount'), popups)}${row(
        t('adAttempts'),
        [...attemptsByFrame.values()].reduce((a, b) => a + b, 0)
      )}</div><p class="hint">${t('adStatsHint')}</p>`
    }
    ${
      direct
        ? `<div class="kicker">${t('native')}</div><div class="card list">
    ${row(t('playerBytes'), size(m?.bytes))}${row(t('variant'), bitrate(m?.peak))}${row(t('speed'), bitrate(m?.rate))}${row(t('target'), nativeTarget())}</div>
    <p class="hint">${t('playerLog')}</p>${sessionTiming(m?.timing)}`
        : `<div class="kicker">${t('pageTiming')}</div><div class="card list">
    ${row(t('response'), pageStatus ? 'HTTP ' + pageStatus : '—')}${row('DNS', ms(times[0]))}${row(t('tls'), ms(times[1]))}${row(t('ttfb'), ms(times[2]))}${row(t('fullLoad'), ms(times[3]))}</div>
    <p class="hint">${t('pageHint')}</p>`
    }
    <div class="kicker">${t('interface')} · ${networkName(net.kind)}</div>
    <div class="card list">${row(t('rx'), p ? decimal(rate, 2) + t('mbps') : '—')}${row(t('traffic'), p ? zeroTraffic(p.rx) + ' / ' + zeroTraffic(p.tx) : '—')}${row(t('packets'), p ? p.in + ' / ' + p.out : '—')}${row(t('errors'), p ? p.errors + ' / ' + p.drops : '—')}</div>
    <p class="hint">${t('deviceHint')}</p>
    ${
      direct
        ? ''
        : `<div class="kicker">${t('pages')}</div><div class="card list">${row(t('visible'), size(bytes))}${row(t('meteredBytes'), size(cellBytes))}${row(t('unknownSize'), missing + t('of') + count)}</div>
    <p class="hint">${t('webHint')}</p>`
    }
    ${Usage.stats()}
    ${item('traffic', 'other', trafficName())}
    <div class="kicker">${t('events')}</div><div class="card list" id="changes">${historyLog.map(([time, s]) => row(safe(s()), time)).join('')}</div>
    ${button('settings', t('settings'), 'secondary', 'menu')}`;
  }
  return { render: stats, filterStatus, counters, record, reset, resetCounters };
})();

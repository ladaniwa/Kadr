// Device interface counters are independent from AVPlayer and website estimates.
function accumulatedInterfaceCount(previous, delta) {
  const total = previous === null || delta === undefined ? null : previous + delta;
  return Number.isSafeInteger(total) ? total : null;
}
const Diagnostics = (() => {
  let historyLog = [];
  function resetCounters() {
    scope = baseline = packetTotals = rate = null;
  }
  function reset() {
    historyLog = [];
    lastPlot=null;
    resetCounters();
  }
  let scope, baseline, packetTotals, rate;
  const currentScope = () => net.allowed && scope && scope.kind === net.kind && scope.epoch === net.pathEpoch;
  const freshTotals = () => currentScope() && baseline && performance.now()-baseline.now < 6500 ? packetTotals : null;
  const zeroTraffic = (n) => n === null ? '—' : n ? size(n) : t('zero');
  function counters({ kind, stats }) {
    if (kind !== net.kind || !net.allowed) return;
    if (!currentScope()) {
      resetCounters();
      scope = { kind, epoch: net.pathEpoch };
    }
    const now = performance.now(),
      dt = now - (baseline?.now ?? now);
    rate = null;
    if (!['rx','tx','in','out','errors','drops','found'].every(k =>
      ((k==='errors'||k==='drops') && stats && !Object.hasOwn(stats,k)) ||
      (Number.isInteger(stats?.[k]) && stats[k] >= 0 && stats[k] <= 0xffffffff)) || !stats.found) {
      baseline = null;
      return;
    }
    if (baseline && dt > 500 && dt < 6500 && baseline.found === stats.found) {
      const diff = {};
      for (const key of ['rx', 'tx', 'in', 'out', 'errors', 'drops']) {
        if(stats[key]===undefined||baseline[key]===undefined)continue;
        diff[key] = (stats[key] - baseline[key]) >>> 0;
      }
      // Only plausible single-wrap intervals. A same-link reset indistinguishable
      // from a small wrap cannot be recovered from two v2 snapshots.
      if (diff.rx < 2e9 && diff.tx < 2e9 && Math.max(diff.in, diff.out, diff.errors??0, diff.drops??0) < 1e7) {
        packetTotals ??= { rx: 0, tx: 0, in: 0, out: 0, errors: 0, drops: 0 };
        Traffic.add(kind, diff, dt);
        for (const key in packetTotals)
          packetTotals[key]=accumulatedInterfaceCount(packetTotals[key], diff[key]);
        rate = (diff.rx * 8) / (dt * 1000);
        if (diff.errors || diff.drops)
          record(() => t('errorsLabel') + (diff.errors??'—') + t('dropsLabel') + (diff.drops??'—'), 'interfaceError');
      }
    }
    baseline = { ...stats, now };
  }
  function expire() {
    if (!baseline || performance.now() - baseline.now < 6500) return false;
    baseline = rate = null;
    return true;
  }
  const stamp = () => new Date().toTimeString().slice(0, 8);
  function record(s, code) {
    historyLog.unshift([stamp(), s, code, performance.now()]);
    historyLog.length = Math.min(historyLog.length, 12);
  }
  // A single value snapshot, never the live mutable array or any DOM node.
  let lastPlot=null;
  function chart(paths) {
    const points = direct ? nativeChart : samples;
    if (points.length < 2) return '<p>' + t('chartPending') + '</p>';
    if(lastPlot && lastPlot.language===language && lastPlot.points.length===points.length &&
       points.every((value,i)=>value===lastPlot.points[i])){
      paths.push(...lastPlot.paths);
      return lastPlot.svg;
    }
    const peak = Math.max(25, ...points),
      x = (i) => 300 - ((points.length - i - 1) * 300) / 59;
    const d = points
      .map((s, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + (74 - (70 * s) / peak).toFixed(1))
      .join(' ');
    paths.push(d + 'L300 78H' + x(0) + 'Z', d);
    const svg=`<svg class="chart" viewBox="0 0 300 80" preserveAspectRatio="none" aria-label="${t('chartLabel')}"><defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="var(--a)" stop-opacity=".35"/><stop offset="1" stop-color="var(--a)" stop-opacity="0"/></linearGradient></defs><path d="M0 4H300M0 39H300M0 74H300" stroke="#ffffff20" stroke-dasharray="3 4"/><path d="${paths[0]}" fill="url(#fill)"/><path d="${d}" stroke="var(--a)" stroke-width="2.5" stroke-linejoin="round" fill="none"/></svg>`;
    lastPlot={points:points.slice(),paths,svg,language};
    return svg;
  }
  function nativeTarget() {
    if(direct?.localID)return '—';
    if(media && Object.hasOwn(media,'targetSeconds'))
      return media.targetSeconds===null?'—':media.targetSeconds===0?t('auto'):media.targetSeconds+t('sec');
    // Legacy hosts only expose the requested panel setting.
    return bufferGoal && !net.costly && !net.limited
      ? bufferGoal + t('sec')
      : net.costly || net.limited
        ? t('eight')
        : net.kind === 'wifi' && prefs.wifi === 'adsl'
          ? 45 + t('sec')
          : t('auto');
  }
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
    if (direct?.localID) return !media ? t('movieTitle') : media.paused ? t('paused') : media.stalled ? t('dxWaiting') : t('playing');
    if (net.kind === 'off') return t('disconnected');
    if (failure) return failure();
    if (!net.allowed) return Usage.diagnosis() || t('disconnected');
    if (direct && !media) return loading ? t('connecting') : t('waitNative');
    if (media?.mediaError)
      return ['', t('interrupted'), t('mediaNetwork'), t('decode'), t('unsupported')][media.mediaError] || t('pageFailure');
    if (!media) return loading ? t('waitPage') : t('noVideo');
    if (
      ['bufferReady', 'bufferTimeout', 'filling', 'enough', 'seekDone', 'seekFailed', 'waitPlayer'].includes(
        media.note
      )
    )
      return t(media.note, { buffer: media.buffer, target: media.target });
    if (media.stalled) return media.buffer < 2 ? t('lowStall') : t('fullStall');
    if (media.paused) return t('paused');
    if (completeRange(media)) return t('dxFull');
    const risk = direct && Adaptive.risk();
    if (risk) return t('bufferRisk', { seconds: risk });
    const reason = Usage.diagnosis();
    if (reason) return reason;
    if (samples.length >= 6 && samples.at(-6) - media.buffer >= 3 && media.buffer < 10) return t('shrinking');
    if (media.buffer < 3) return t('lowBuffer');
    return t('playing');
  }
  function qualityAdvice() {
    if (!direct || !media || !net.allowed || media.mediaError) return '';
    const manual = requestedHeight || media.quality;
    const adaptive = manual || completeRange(media) ? 0 : Adaptive.cap();
    const saver = net.kind === 'wifi' && !net.costly && !net.limited && prefs.wifi === 'save';
    const notes = [];
    if (manual) notes.push(t('diagHeight', { height:manual }));
    if (net.costly && prefs.limit) notes.push(t('diagPaid', { rate:bitrate(prefs.limit) }));
    else if (saver && (!adaptive || adaptive >= 1500000)) notes.push(t('diagSave', { rate:bitrate(1500000) }));
    else if (adaptive && !net.costly && !net.limited && net.kind === 'wifi') {
      const key = { stall:'diagStall', falling:'diagFall', recovery:'diagRecovery' }[Adaptive.limitReason()];
      notes.push(t(key || 'diagRate', { rate:bitrate(adaptive) }));
    }
    if (net.limited || net.costly) notes.push(t('diagLimited'));
    else if (net.kind === 'wifi' && prefs.usage?.buffer) notes.push(t('diagFixed'));
    if (!notes.length) notes.push(t('diagAuto'));
    return '<div class="card" id="qualityAdvice"><b>' + t('quality') +
      '</b><p class="hint">' + safe(notes.join(' ')) + '</p></div>';
  }
  function sessionTiming(data, field) {
    if (!data) return '';
    const secondsLabel = n => n < 0 ? '—' : decimal(n, 1) + t('sec');
    const perHour = data.played >= 60 ? data.wait * 3600 / data.played : -1;
    return '<div class="kicker">' + t('sessionTiming') + '</div><div class="card list">' +
      field(t('frameReady'), secondsLabel(data.firstFrame)) +
      field(t('playStarted'), secondsLabel(data.start)) +
      (data.firstMovement === undefined ? '' :
        field(t('firstMovement'), secondsLabel(data.firstMovement)) +
        field(t('startupWait'), secondsLabel(data.startupWait))) +
      field(t('preloadTime'), secondsLabel(data.preload)) +
      field(t('observedPlay'), secondsLabel(data.played)) +
      field(t('waitPerHour'), secondsLabel(perHour)) +
      field(t('lastRecovery'), secondsLabel(data.recovery)) +
      field(t('networkRecovery'), secondsLabel(data.networkRecovery)) +
      field(t('heightChanges'), decimal(data.changes)) +
      field(t('sampleGaps'), secondsLabel(data.missing)) +
      '</div><p class="hint">' + t('timingHint') + '</p>';
  }
  function state(m,reason) {
    if (direct?.localID) return !m ? 'dxLoading' : m.paused ? 'dxPaused' : m.stalled ? 'dxWaiting' : 'dxGood';
    if (net.kind === 'off') return 'offline';
    if (failure || m?.mediaError) return 'dxError';
    if (!net.allowed) return net.costly ? 'dxMetered' : 'dxLoading';
    if (!m) return loading || (direct && opened) ? 'dxLoading' : 'dxIdle';
    if (m.stalled) return 'dxWaiting';
    if (m.paused) return 'dxPaused';
    if (completeRange(m) || reason === t('playing')) return 'dxGood';
    return m.note ? 'dxNow' : 'dxLow';
  }
  // Keep the live controls and SVG in place. Only changed fragments are parsed.
  const snapshots = new Map();
  function sync(node, next) {
    if (node.isEqualNode(next)) return;
    if (node.nodeName !== next.nodeName || node.nodeType !== next.nodeType ||
        node.dataset?.do !== next.dataset?.do) {
      node.replaceWith(next);
      return;
    }
    if (node.nodeType === 3) { node.data = next.data; return; }
    for (const attr of [...node.attributes]) {
      if (!next.hasAttribute(attr.name)) node.removeAttribute(attr.name);
    }
    for (const attr of next.attributes) {
      if (node.getAttribute(attr.name) !== attr.value) node.setAttribute(attr.name,attr.value);
    }
    const children = [...next.childNodes];
    children.forEach((child,i) => {
      if (node.childNodes[i]) sync(node.childNodes[i],child);
      else node.append(child);
    });
    while (node.childNodes.length > children.length) node.lastChild.remove();
  }
  // Only scalar text and the two plot paths change within a fixed layout.
  // Never keep detached DOM nodes. A language or layout change uses full sync.
  let snapshotLanguage;
  function patchValues(id, values, paths) {
    if (!values?.length || snapshotLanguage !== language) return false;
    const node = $('dx-' + id);
    const fields = node.querySelectorAll(paths ? '.big, .num' : '.row b');
    if (fields.length !== values.length) return false;
    if (paths) {
      const plot = node.querySelectorAll('svg.chart path');
      if (paths.length !== 2 || plot.length !== 3) return false;
      paths.forEach((d,i) => {
        if (plot[i+1].getAttribute('d') !== d) plot[i+1].setAttribute('d',d);
      });
    }
    fields.forEach((field,i) => {
      if (field.textContent !== values[i]) field.textContent = values[i];
    });
    return true;
  }
  let deferred=false;
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden && deferred){
      deferred=false;
      if(mode==='stats' && $('dx-status'))render();
    }
  });
  // Export only explicit numeric fields and categories; UI event text is never serialized.
  const exportCodes=new Set(['network','playerOpened','streamUnavailable','waiting','found','stalled','resumed','videoError','http','error','interfaceError']);
  function snapshot() {
    // A resumed panel may export before its next expiry tick.
    const m=media && sampleAge()<=4200 ? media : null;
    const number=v=> typeof v==='number' && Number.isFinite(v) && v>=0 && v<=Number.MAX_SAFE_INTEGER ? v : null;
    const timings=m?.timing ? Object.fromEntries(
      'firstFrame start firstMovement recovery networkRecovery startupWait preload played wait missing stops changes'
        .split(' ').map(key=>[key,number(m.timing[key])])) : null;
    const p=freshTotals();
    const local=!!direct?.localID;
    // Same sample as the media counters, including an active native preload.
    const target=direct && !local ? m?.targetSeconds : null;
    const now=performance.now();
    return {
      route:net.kind,profile:prefs.wifi,costly:!!net.costly,limited:!!net.limited,allowed:!!net.allowed,
      source:local?'local':direct?'native':opened?'web':'none',status:state(m,m?diagnosis():''),
      targetSeconds:number(target),
      media:m?{bufferSeconds:number(m.buffer),height:number(m.height)||null,stalls:number(m.timing?.stops??m.stalls),
        waitSeconds:number(m.timing?.wait??m.wait),bytes:direct&&!local?number(m.bytes):null,
        peakBitsPerSecond:direct&&!local?number(m.peak):null,downloadBitsPerSecond:direct&&!local?number(m.rate):null,timing:timings}:null,
      interface:p?{...Object.fromEntries(['rx','tx','in','out','errors','drops'].map(key=>[key,number(p[key])])),
        receiveMbps:number(rate)}:null,
      usage:Usage.diagnosticSnapshot(),
      events:historyLog.filter(([, ,code])=>exportCodes.has(code))
        .map(([, ,code,when])=>({code,secondsAgo:Math.max(0,Math.floor((now-when)/1000))}))
    };
  }
  function exportReport() {
    if(mode!=='stats' || !supports('diagnosticExport'))return;
    const error=post('diagnosticExport',snapshot());
    if(error)exportResult('failed');
  }
  function exportResult(value) {
    const label=$('dx-export-message');
    if(label)label.textContent=value==='closed'?'':value==='busy'?t('diagnosticExportBusy'):t('diagnosticExportFailed');
  }
  function stats(update = false) {
    if(update && document.hidden){deferred=true;return '';}
    deferred=false;
    if (!update) {snapshots.clear();lastPlot=null;}
    const slot = (id, html, values, paths) => {
      if (!update) {
        snapshots.set(id,html);
        return `<div id="dx-${id}">${html}</div>`;
      }
      if (snapshots.get(id) !== html) {
        if (patchValues(id, values, paths)) {
          snapshots.set(id,html);
          return '';
        }
        const fragment = document.createElement('template');
        fragment.innerHTML = html;
        const next = document.createElement('div');
        next.id = 'dx-' + id;
        next.append(fragment.content);
        sync($(next.id),next);
        snapshots.set(id,html);
      }
      return '';
    };
    const m = media,
      times = timing || [];
    const p = freshTotals();
    const paths = [], timingValues = [], usageValues = [];
    const fields = values => (label, value) => {
      values.push(value);
      return row(label, value);
    };
    const graphValues = [m ? decimal(m.buffer, 1) + t('sec') : '—'];
    const metric = (value, title) => {
      graphValues.push(value == null ? '' : String(value));
      return `<div><span class="num">${safe(value)}</span><small>${title}</small></div>`;
    };
    const canSeek = previous && m && Math.abs(m.duration - previous.duration) < 4 && m.pos < previous.pos - 3;
    const reason = diagnosis(), status = state(m,reason);
    const advice = status === 'dxLow' || (status === 'dxWaiting' && m.buffer < 2 && !completeRange(m)) ?
      t('dxTip') : ['offline','dxError'].includes(status) ? t('dxCheck') : '';
    const html = `<h1>${t('stats')}</h1>
    ${slot('network', `<div class="spread"><b class="pill">${icon(net.kind, 18)}${networkName(net.kind)}${net.limited ? t('lowData') : ''}</b><span class="small break">${safe(sourceHost())}</span></div>`)}
    ${slot('status', `<div class="card dx-state" data-state="${status}">
      <h2 role="status">${t(status)}</h2><p id="playbackReason">${safe(reason)}</p>
      ${advice ? '<p class="dx-tip">'+advice+'</p>' : ''}</div>`)}
    ${slot('policy',qualityAdvice())}
    ${slot('fill',!direct && m && net.kind === 'wifi' && !net.costly && net.allowed ? button('fill', t('fill', { target: fillTarget() }), 'secondary', 'pause') : '')}
    ${slot('player',candidate() ? button('player', t('openNative'), 'primary', 'play') : '')}
    ${slot('seek',canSeek ? button('seek', t('resumeAt') + clock(previous.pos), 'primary', 'clock') : '')}
    <div class="kicker">${t('dxDetails')}</div>
    ${slot('link',opened && !direct?.localID ? button(net.costly ? 'limit' : 'wifi',t('sgEntry'),'secondary',net.costly ? 'cell' : 'wifi') : '')}
    ${slot('graph',`<div class="card hero"><div class="spread"><span>${t('buffer')}</span><span class="small">${t('duration')}</span></div>
    <div class="big a">${graphValues[0]}</div>${chart(paths)}
    <div class="stats">${metric(m?.height ? m.height + 'p' : '—', t('height'))}${metric(m ? (direct && m.timing ? m.timing.stops : m.stalls) : '—', t('stalls'))}${metric(m ? decimal(m.wait, 1) + t('sec') : '—', t('waitingTime'))}</div></div>`, graphValues, paths)}
    ${slot('source',`${
      direct
        ? `<div class="kicker">${t('native')}</div><div class="card list">
    ${row(t('playerBytes'), size(m?.bytes))}${row(t('variant'), bitrate(m?.peak))}${row(t('speed'), bitrate(m?.rate))}${row(t('target'), nativeTarget())}</div>
    <p class="hint">${t('playerLog')}</p>`
        : `<div class="kicker">${t('pageTiming')}</div><div class="card list">
    ${row(t('response'), pageStatus ? 'HTTP ' + pageStatus : '—')}${row('DNS', ms(times[0]))}${row(t('tls'), ms(times[1]))}${row(t('ttfb'), ms(times[2]))}${row(t('fullLoad'), ms(times[3]))}</div>
    <p class="hint">${t('pageHint')}</p>`
    }`)}
    <details id="sessionDetails"${direct ? "" : " open"}><summary>${t('diagDetails')}</summary>
    ${slot('timing',direct ? sessionTiming(m?.timing, fields(timingValues)) : '', timingValues)}
    ${slot('interface',`<div class="kicker">${t('interface')} · ${networkName(net.kind)}</div>
    <div class="card list">${row(t('rx'), p && rate != null ? decimal(rate, 2) + t('mbps') : '—')}${row(t('traffic'), p ? zeroTraffic(p.rx) + ' / ' + zeroTraffic(p.tx) : '—')}${row(t('packets'), p ? (p.in??'—') + ' / ' + (p.out??'—') : '—')}${row(t('errors'), p ? (p.errors??'—') + ' / ' + (p.drops??'—') : '—')}</div>
    <p class="hint">${t('deviceHint')}</p>
    ${
      direct
        ? ''
        : `<div class="kicker">${t('pages')}</div><div class="card list">${row(t('visible'), size(bytes))}${row(t('meteredBytes'), size(cellBytes))}${row(t('unknownSize'), missing + t('of') + count)}</div>
    <p class="hint">${t('webHint')}</p>`
    }`)}
    ${slot('extra',`${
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
    }`)}
    ${slot('usage',Usage.stats(fields(usageValues)), usageValues)}
    ${slot('events',`<div class="kicker">${t('events')}</div><div class="card list" id="changes">${historyLog.map(([time, s]) => row(safe(s()), time)).join('')}</div>`)}
    </details>
    ${supports('diagnosticExport') ? '<p id="dx-export-message" role="status" class="hint"></p>' + button('diagnostic-export',t('diagnosticExport'),'secondary','check') + '<p class="hint">'+t('diagnosticExportHint')+'</p>' : ''}
    ${item('traffic', 'other', trafficName())}
    ${button('settings', t('settings'), 'secondary', 'menu')}`;
    snapshotLanguage = language;
    return html;
  }
  return { render: stats, filterStatus, counters, record, reset, resetCounters, expire, expiryPending:()=>!!baseline, exportReport, exportResult };
})();

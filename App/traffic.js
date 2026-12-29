// Local, sparse hourly buckets. Keep interface totals and app observations separate.
const Traffic = (() => {
  const kinds = ['wifi', 'cell', 'other'];
  const fields = ['rx', 'tx', 'in', 'out', 'errors', 'drops'];
  // Indices 6–9 hold measured milliseconds, peak receive bits/s, player and web bytes.
  const blank = () => Array(10).fill(0);
  const pad = (n) => String(n).padStart(2, '0');
  const key = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const days = (now) =>
    Array.from({ length: 90 }, (_, i) =>
      key(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 12))
    );
  let table = new Map(),
    today = '',
    dates = [],
    period = 1,
    offset = 0,
    filter = 'all',
    confirming = false;
  let custom = false;
  let timer = null,
    nextPaint = 0;
  // Hourly charts roll off after 30 days. Preserve the current calendar
  // month's app-only total separately, including day 1 of a 31-day month.
  const fresh = () => ({ day: '', month: '', wifi: [0, 0], cell: [0, 0] });
  let totals = fresh();
  function charge(kind, delta = 0) {
    const date = key(new Date()),
      month = date.slice(0, 7);
    if (totals.month !== month) {
      totals = fresh();
      totals.month = month;
    }
    if (totals.day !== date) {
      totals.day = date;
      totals.wifi[0] = totals.cell[0] = 0;
    }
    if (!['wifi', 'cell'].includes(kind)) return [0, 0];
    if (valid(delta) && delta > 0 && Number.isSafeInteger(totals[kind][1] + delta)) {
      totals[kind][0] += delta;
      totals[kind][1] += delta;
      dirty();
    }
    return totals[kind].slice();
  }
  function flush() {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    post('traffic', { data: JSON.stringify({ version: 1, hours: Object.fromEntries(table), totals }) });
  }
  function dirty() {
    if (timer === null) timer = setTimeout(flush, 30000);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush();
  });
  window.addEventListener('pagehide', flush);
  function calendar(now) {
    if (today === key(now)) return;
    today = key(now);
    dates = days(now);
    compact();
  }
  // After 30 days fold each network into one daily row, retaining all counters.
  function compact() {
    for (const [id, row] of table) {
      const age = dates.indexOf(id.slice(0, 10));
      if (age < 0) {
        table.delete(id);
        dirty();
        continue;
      }
      if (age < 30 || id.slice(11, 13) === '00') continue;
      const day = id.slice(0, 11) + '00' + id.slice(13);
      const total = table.get(day) || blank();
      merge(total, row);
      table.set(day, total);
      table.delete(id);
      dirty();
    }
  }
  function reset() {
    totals = fresh();
    clearTimeout(timer);
    timer = null;
    table.clear();
    custom = false;
    today = '';
    period = 1;
    offset = 0;
    filter = 'all';
    confirming = false;
    nextPaint = 0;
  }
  function init(raw) {
    reset();
    calendar(new Date());
    if (typeof raw !== 'string' || !raw || raw.length > 512000) return;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (
      parsed?.version !== 1 ||
      !parsed.hours ||
      typeof parsed.hours !== 'object' ||
      Array.isArray(parsed.hours)
    )
      return;
    charge('wifi');
    for (const [id, row] of Object.entries(parsed.hours)) {
      if (
        !/^\d{4}-\d\d-\d\dT([01]\d|2[0-3])\/(wifi|cell|other)$/.test(id) ||
        !Array.isArray(row) ||
        row.length !== 10 ||
        !row.every((n) => Number.isSafeInteger(n) && n >= 0 && n < 96e12)
      )
        continue;
      if (dates.includes(id.slice(0, 10))) table.set(id, row);
      else dirty();
      const kind = id.slice(14),
        date = id.slice(0, 10);
      if (kind !== 'other' && date <= today && date.startsWith(totals.month)) {
        const n = row[8] + row[9];
        if (Number.isSafeInteger(totals[kind][1] + n)) {
          totals[kind][1] += n;
          if (date === today) totals[kind][0] += n;
        }
      }
    }
    compact();
    const old = parsed.totals;
    if (old?.month === totals.month) {
      for (const kind of ['wifi', 'cell']) {
        const pair = old[kind];
        if (
          Array.isArray(pair) &&
          pair.length === 2 &&
          pair.every((n) => Number.isSafeInteger(n) && n >= 0) &&
          pair[1] >= pair[0]
        ) {
          totals[kind][1] = Math.max(totals[kind][1], pair[1]);
          if (old.day === today) totals[kind][0] = Math.max(totals[kind][0], pair[0]);
        }
      }
    }
  }
  const valid = (n) => Number.isSafeInteger(n) && n >= 0 && n < 4e12;
  function merge(dst, src) {
    for (let i = 0; i < 10; i++) dst[i] = i === 7 ? Math.max(src[i], dst[i]) : dst[i] + src[i];
  }
  function record(kind, data) {
    if (!kinds.includes(kind)) return;
    const now = new Date();
    calendar(now);
    const id = today + 'T' + pad(now.getHours()) + '/' + kind;
    const row = table.get(id)?.slice() || blank();
    merge(row, data);
    if (!row.every(valid)) return;
    table.set(id, row);
    dirty();
    if (mode === 'traffic' && !custom && !confirming && Date.now() >= nextPaint && !document.hidden) {
      nextPaint = Date.now() + 5000;
      render();
    }
  }
  function add(kind, diff, dt) {
    if (!diff || !['wifi', 'cell'].includes(kind) || !(dt > 500 && dt < 6500)) return;
    const data = fields.map((k) => diff[k]);
    if (data.some((n, i) => !valid(n) || n >= (i < 2 ? 2e9 : 1e7))) return;
    record(kind, [...data, Math.round(dt), Math.round((diff.rx * 8000) / dt), 0, 0]);
  }
  function observed(index, delta, kind = net.kind) {
    if (!valid(delta) || !delta) return;
    const data = blank();
    data[index] = delta;
    record(kind, data);
  }
  const size = (n) => {
    const units = [t('trafficB'), t('trafficKB'), t('usageMB'), t('trafficGB'), t('trafficTB')];
    let i = 0;
    while (n >= 1000 && i < 4) {
      n /= 1000;
      i++;
    }
    return decimal(n, i && n < 100 ? 2 : 0) + ' ' + units[i];
  };
  const speed = (n) => decimal(n / 1e6, 2) + t('mbps');
  const time = (ms) =>
    [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60].map(pad).join(':');
  const date = (id) => id.slice(8, 10) + '.' + id.slice(5, 7);
  const volume = (row) => row[0] + row[1];
  const bytes = (n) => (n ? size(n) : t('sgUnknown'));
  const pair = (name, value) => `<div class="row"><span>${name}</span><b>${value}</b></div>`;
  function segments(label, options, selected) {
    return `<div class="segmented" role="group" aria-label="${label}">${options
      .map(
        ([value, title]) =>
          `<button data-do="traffic-${value}" aria-pressed="${selected === value}" class="${selected === value ? 'active' : ''}">${title}</button>`
      )
      .join('')}</div>`;
  }
  function chart(points) {
    const max = Math.max(1, ...points.map((p) => volume(p.data)));
    const stride = Math.max(1, Math.ceil(points.length / 6));
    const bars = points
      .map(({ label, data }, i) => {
        const height = (100 * volume(data)) / max;
        const title = label + ' · ' + (data[6] ? size(volume(data)) : '—');
        return `<div class="tr-bin" role="img" aria-label="${title}">
        <div style="height:${height}%"><i style="height:${(100 * data[0]) / (volume(data) || 1)}%"></i></div>
        ${i % stride === 0 ? `<small aria-hidden="true" style="white-space:nowrap">${label.slice(0, 2)}</small>` : ''}</div>`;
      })
      .join('');
    return `<div class="tr-chart">${bars}</div>`;
  }
  function view() {
    calendar(new Date());
    nextPaint = Date.now() + 5000;
    const single = period === 1,
      selected = dates[offset],
      hourly = single && offset < 30;
    const list = single ? [selected] : dates.slice(offset, offset + period).reverse();
    const points = hourly
      ? Array.from({ length: 24 }, (_, i) => ({ label: pad(i) + ':00', data: blank() }))
      : list.map((id) => ({ label: date(id), data: blank() }));
    const total = blank(),
      wifi = blank(),
      cell = blank();
    for (const [id, row] of table) {
      const index = list.indexOf(id.slice(0, 10));
      if (index === -1) continue;
      const kind = id.slice(14);
      if (kind === 'wifi') merge(wifi, row);
      if (kind === 'cell') merge(cell, row);
      if (filter !== 'all' && filter !== kind) continue;
      merge(total, row);
      merge(points[hourly ? +id.slice(11, 13) : index].data, row);
    }
    const previous = blank();
    const prior = dates.slice(offset + period, offset + period * 2);
    if (prior.length === period)
      for (const [id, row] of table) {
        if (prior.includes(id.slice(0, 10)) && (filter === 'all' || filter === id.slice(14)))
          merge(previous, row);
      }
    const comparison =
      previous[6] && total[6]
        ? pair(t('trafficPreviousPeriod'), size(volume(previous))) +
          pair(
            t('trafficChange'),
            (volume(total) >= volume(previous) ? '+' : '−') + size(Math.abs(volume(total) - volume(previous)))
          )
        : '';
    const now = new Date(),
      left = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const forecast =
      offset === 0 && period === now.getDate() && total[6]
        ? pair(t('trafficMonthEndEstimate'), size((volume(total) * left) / period))
        : '';
    const measured = !!total[6];
    const range = single
      ? offset
        ? date(selected)
        : t('trafficToday')
      : date(list[0]) + ' – ' + date(list.at(-1));
    const metric = (title, number) =>
      `<div><small>${title}</small><strong>${measured ? size(number) : '—'}</strong></div>`;
    const interval = t('trafficPeriod'),
      networks = t('trafficNetworks'),
      mobile = t('cellShort');
    const rows = points
      .map(({ label, data }, i) => {
        if (!data[6] && !data[8] && !data[9]) return '';
        const line = `<span>${label}</span><b>${data[6] ? size(volume(data)) : '—'}</b>`;
        return single
          ? `<div class="row">${line}</div>`
          : `<button class="row" data-do="traffic-day-${offset + period - 1 - i}">${line}<span class="tr-arrow" aria-hidden="true">›</span></button>`;
      })
      .reverse()
      .join('');
    return `<section class="traf">
      <h1>${t('trafficTab')}</h1>
      <div class="tr-select">
      <h2>${interval}</h2>
      ${segments(
        interval,
        [
          [1, t('trafficDay')],
          [7, t('traffic7Days')],
          [30, t('traffic30Days')],
          [90, t('traffic90Days')]
        ],
        custom ? 0 : period
      )}
      <div class="tr-range">
        <button data-do="traffic-month">${t('trafficMonthToDate')}</button>
        <button data-do="traffic-range">${t('trafficChooseDates')}</button>
      </div>
      ${
        custom
          ? '<div class="tr-dates">' +
            [
              ['from', offset + period - 1, t('trafficFrom')],
              ['to', offset, t('trafficTo')]
            ]
              .map(
                ([id, value, label]) =>
                  '<label>' +
                  label +
                  ' <span class="tr-picker"><select id="tr-' +
                  id +
                  '">' +
                  dates
                    .map(
                      (day, i) =>
                        '<option value="' +
                        i +
                        '" ' +
                        (i === value ? 'selected' : '') +
                        '>' +
                        date(day) +
                        '</option>'
                    )
                    .join('') +
                  '</select></span></label>'
              )
              .join('') +
            '<button data-do="traffic-apply">' +
            t('trafficApply') +
            '</button></div>'
          : ''
      }
      <h2>${networks}</h2>
      ${segments(
        networks,
        [
          ['all', t('trafficAll')],
          ['wifi', 'Wi-Fi'],
          ['cell', mobile]
        ],
        filter
      )}
      </div>
      <div class="card tr-hero" id="tr-phone">
        <div class="spread"><small>${t('trafficDeviceInterfaces')}</small>
          <div class="tr-date">${single ? `<button data-do="traffic-prev" aria-label="${t('trafficPreviousDay')}" ${offset >= 89 ? 'disabled' : ''}>‹</button>` : ''}
          <b>${range}</b>${single ? `<button data-do="traffic-next" aria-label="${t('trafficNextDay')}" ${!offset ? 'disabled' : ''}>›</button>` : ''}</div></div>
        <strong class="tr-total">${measured ? size(volume(total)) : '—'}</strong>
        ${measured ? chart(points) : `<p>${t('trafficNoSamplesForThisPeriodWatchA')}</p>`}
        <div class="tr-key">${metric(t('trafficReceived'), total[0])}${metric(t('trafficSent'), total[1])}</div>
      </div>
      ${typeof Usage !== 'undefined' ? Usage.settings(filter) : ''}
      ${comparison || forecast ? '<div class="card list">' + comparison + forecast + '</div>' : ''}
      <p class="hint">${t('trafficIncludesTrafficFromOtherAppsDuringSampling')}</p>
      ${filter === 'all' ? `<div class="card list">${pair('Wi-Fi', wifi[6] ? size(volume(wifi)) : '—')}${pair(mobile, cell[6] ? size(volume(cell)) : '—')}</div>` : ''}
      <div class="kicker">${t('trafficAppObservations')}</div>
      <div class="tr-split">
        <div class="card" id="tr-native"><small>${t('trafficPlayer')}</small><strong>${bytes(total[8])}</strong></div>
        <div class="card" id="tr-web"><small>${t('trafficPageResources')}</small><strong>${bytes(total[9])}</strong></div>
      </div>
      <p class="tr-note">${t('sgSeparate')}</p>
      <p class="hint">${t('trafficPlayerReportsCanBeDelayedSomePage')}</p>
      ${
        measured
          ? `<div class="kicker">${t('trafficNetworkMetrics')}</div>
      <div class="card list">${pair(t('trafficSampledTime'), time(total[6]))}
      ${pair(t('trafficAverageDownload'), speed((total[0] * 8000) / total[6]))}
      ${pair(t('trafficPeakDownloadSample'), speed(total[7]))}
      ${pair(t('packets'), total[2] + ' / ' + total[3])}
      ${pair(t('trafficInterfaceErrors'), total[4])}${pair(t('trafficInputQueueDrops'), total[5])}</div>
      <p class="hint">${t('trafficInterfaceErrorsAndQueueDropsAreLocal')}</p>`
          : ''
      }
      ${
        rows
          ? `<div class="kicker">${hourly ? t('trafficByHour') : t('trafficByDay')} · ${t('trafficInterfaces')}</div>
      <div class="card list">${rows}</div>`
          : ''
      }
      <p class="hint">${t('trafficStoredFor90DaysHourlyForThe')}</p>
      ${
        confirming
          ? `<div class="card"><h2>${t('trafficDeleteAll90DaysOfData')}</h2>
      <button class="secondary danger" data-do="traffic-erase">${t('trafficDeleteData')}</button>
      <button class="secondary" data-do="traffic-cancel">${t('cancel')}</button></div>`
          : `<button class="secondary" data-do="traffic-clear">${t('trafficClearStatistics')}</button>`
      }
    </section>`;
  }
  function action(a) {
    if (mode !== 'traffic' || !a.startsWith('traffic-')) return false;
    const op = a.slice(8);
    if (['1', '7', '30', '90'].includes(op)) {
      period = +op;
      offset = 0;
      custom = false;
    } else if (op === 'month') {
      period = new Date().getDate();
      offset = 0;
      custom = false;
    } else if (op === 'range') {
      custom = !custom;
    } else if (op === 'apply' && custom) {
      const a = +document.getElementById('tr-from').value,
        b = +document.getElementById('tr-to').value;
      if (!dates[a] || !dates[b]) return false;
      offset = Math.min(a, b);
      period = Math.abs(a - b) + 1;
      custom = false;
    } else if (['wifi', 'cell', 'all'].includes(op)) filter = op;
    else if (op === 'prev' && period === 1 && offset < 89) offset++;
    else if (op === 'next' && period === 1 && offset > 0) offset--;
    else if (/^day-\d{1,2}$/.test(op) && +op.slice(4) >= offset && +op.slice(4) < offset + period) {
      offset = +op.slice(4);
      period = 1;
      custom = false;
      document.getElementById('sheet').scrollTop = 0;
    } else if (op === 'erase' && confirming) {
      reset();
      if (typeof Usage !== 'undefined') Usage.start();
      dirty();
      flush();
    } else if (op !== 'clear' && op !== 'cancel') return false;
    confirming = op === 'clear';
    render();
    return true;
  }
  return {
    init,
    render: view,
    action,
    reset,
    add,
    charge,
    flush,
    player: (n, kind) => observed(8, n, kind),
    web: (n) => observed(9, n)
  };
})();

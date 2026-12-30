// Local, sparse hourly buckets. Keep interface totals and app observations separate.
const Traffic = (() => {
  const ledger=createLedger(()=>new Date(),dirty,paint);
  const {table,pad,blank,merge,charge,add,calendar}=ledger;
  let period=1,offset=0,filter='all',confirming=false,custom=false,timer=null,nextPaint=0;
  function flush() {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    post('traffic', { data: ledger.encode() });
  }
  function dirty() {
    if (timer === null) timer = setTimeout(flush, 30000);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush();
  });
  window.addEventListener('pagehide', flush);
  function reset(){
    clearTimeout(timer);
    timer=null;nextPaint=offset=0;period=1;filter='all';custom=confirming=false;
    ledger.reset();
  }
  function init(raw){ reset();ledger.init(raw); }
  function paint(){
    if (mode === 'traffic' && !custom && !confirming && Date.now() >= nextPaint && !document.hidden) {
      nextPaint = Date.now() + 5000;
      render();
    }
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
    const dates=ledger.dates();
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
      ${pair(t('trafficInterfaceErrors'), total[4]??'—')}${pair(t('trafficInputQueueDrops'), total[5]??'—')}</div>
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
    const dates=ledger.dates();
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
    player: (n, kind) => ledger.observed(8,n,kind ?? net.kind),
    web: (n) => ledger.observed(9,n,net.kind)
  };
})();

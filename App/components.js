const $ = (id) => document.getElementById(id);
const safe = (v) =>
  (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const iconPath = (() => {
  const paths = {
    library: 'M4 4v16M9 4v16M14 5l5 15M3 7h7M3 17h7',
    up: 'M5 13l7-7 7 7M12 6v13',
    sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0',
    sound: 'M3 9h4l5-4v14l-5-4H3Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
    scrub: 'M3 12h18M7 8l-4 4 4 4m10-8 4 4-4 4',
    feedback: 'M8 5h8v14H8ZM5 9v6m14-6v6M2 11v2m20-2v2',
    wide: 'M3 9V5h5m8 0h5v4m0 6v4h-5m-8 0H3v-4M9 12h6',
    pip: 'M20 11V5H3v14h6m3-6h9v7h-9ZM7 8l3 3m0-3v3H7',
    quality: 'M3 17h4v3H3zm7-6h4v9h-4zm7-7h4v16h-4z',
    logo: 'M8 3H5a2 2 0 0 0-2 2v4m18 0V5a2 2 0 0 0-2-2h-3M3 15v4a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-4M9 7l8 5-8 5Z',
    back: 'm15 5-7 7 7 7',
    next: 'm9 5 7 7-7 7',
    close: 'm6 6 12 12M18 6 6 18',
    home: 'm3 10 9-7 9 7v9a2 2 0 0 1-2 2h-5v-7h-4v7H5a2 2 0 0 1-2-2Z',
    snow: 'M12 2v20M4 7l16 10M4 17L20 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11l4-1-1-4M17 18l-1-4 4-1M4 13l4 1-1 4M17 6l-1 4 4 1',
    wifi: 'M2 8a16 16 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0M12 19h.01',
    cell: 'M4 19v-3m5 3v-7m5 7V8m5 11V4',
    other: 'M3 12h4l3-8 4 16 3-8h4',
    off: 'M3 3l18 18M2 8l2-1m4-2a17 17 0 0 1 14 3M6 12l2-1m6-1 4 2m-9 4 3-1m0 4h.01',
    reload: 'M20 10a8 8 0 1 0 0 5M20 4v6h-6',
    menu: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 5v4h4V5ZM13 15v4h4v-4Z',
    shield: 'M12 3 4 6v5q0 7 8 10 8-3 8-10V6ZM9 12l2 2 4-5',
    globe: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0Zm0 0h18M12 3q-8 9 0 18 8-9 0-18',
    check: 'm4 12 5 5L20 6',
    trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
    play: 'M6 4v16l13-8Z',
    pause: 'M8 5v14m8-14v14',
    clock: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0Zm9-5v5l4 2',
    plus: 'M5 12h14M12 5v14'
  };
  return (key) => (Object.hasOwn(paths, key) ? paths[key] : paths.other);
})();
function icon(k, size = 22) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${iconPath(k)}"/></svg>`;
}
const button = (act, label, style = 'secondary', ico = '', attrs = '') =>
  `<button class="${style}" data-do="${act}"${attrs}>${ico ? icon(ico, 19) : ''}${label}</button>`;
const row = (label, value) => `<div class="row"><span>${label}</span><b>${safe(value)}</b></div>`;
function item(act, ico, title, detail = '', right = icon('next', 18)) {
  let attrs = '';
  if (typeof right === 'boolean') {
    attrs = ` role="switch" aria-checked="${right}"`;
    right = '<div class="toggle" aria-hidden="true"><i></i></div>';
  } else if (!right) attrs = ` aria-pressed="${ico === 'check'}"`;
  return button(
    act,
    icon(ico) + `<span>${safe(title)}${detail ? '<small>' + safe(detail) + '</small>' : ''}</span>` + right,
    'row',
    '',
    attrs
  );
}
const networkName = (kind) =>
  ({ wait: t('searchNetwork'), cell: t('cellular'), wifi: 'Wi-Fi', off: t('offline'), other: t('other') })[
    kind
  ];

const episodeID = (value) => {
  if (typeof value !== 'string') return '';
  const id = value.replace(/^Сезон (\d+) · Серия (\d+)$/, 'S$1E$2');
  return /^S\d{1,4}E\d{1,4}$/.test(id) ? id : '';
};
const episodeLabel = (value) => {
  const match = /^S(\d+)E(\d+)$/.exec(episodeID(value));
  return match ? t('episode', { season: match[1], episode: match[2] }) : '';
};
const bitrate = (n) => (n > 0 ? decimal(n / 1e6, 2) + t('mbps') : '—');
function clock(sec) {
  const whole = Math.floor(sec),
    h = Math.floor(whole / 3600);
  return (
    (h ? h + ':' : '') +
    String(Math.floor(whole / 60) % 60).padStart(2, '0') +
    ':' +
    String(whole % 60).padStart(2, '0')
  );
}
const size = (n) =>
  n > 0 ? (n >= 1e6 ? decimal(n / 1e6, 2) + t('mb') : Math.ceil(n / 1000) + t('kb')) : t('noData');
const ms = (n) => (n ? Math.round(n) + t('ms') : '—');
const seconds = (x) => (Number.isFinite(x) && x >= 0 && x < 31536000 ? x : 0);

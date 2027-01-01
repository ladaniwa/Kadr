'use strict';
let language = systemLanguage();
function pageURL(text) {
  const u = Address.https(text);
  if (u && u.hostname === prefs.host) return u;
}
let libraryNotice = '';
let pagePoster = '',
  pageType = '',
  pageTitle = '',
  bufferGoal = 0;
const libraryName = () => t('libraryHeading');
const trafficName = () => t('trafficTitle');
// A saved policy permits asking native for a single foreground document.
// It is never a general path grant or permission to start a stream.
let queuedSite = '', awaitingSite = null;
function savedSitePolicy() {
  const m = net.meter;
  return m?.mode > 0 && !m.revokePending && (m.mode === 3 || m.remaining > 0) &&
    net.pathEpoch > 0 && !['off','wait'].includes(net.kind) && prefs.hosts.includes(prefs.host);
}
// Saved-site policy applies in the foreground. A current-viewing grant
// has a different lifetime; displaying or expanding it must not grant access.
function meterPolicyCaption(m) {
  if (m.revokePending) return t('meterRetry');
  const mode = (m.mode === 1 || m.mode === 2) && !m.remaining ? 0 : m.mode;
  return t('meterSavedStatus',{status:t(['meterAsk','meterHourStatus','meterDayStatus','meterAlwaysStatus'][mode])});
}
function meterSessionCard() {
  if (direct?.localID) return '';
  if (net.networkSession)
    return `<div class="card list meter-session">${item('end-network','shield',t('endNetwork'),
      t('networkActive'),icon('close',18))}</div>`;
  if (!opened || !net.allowed || !net.pathEpoch) return '';
  return `<details class="card list meter-session"><summary class="row">${icon('cell')}
    <span>${t('keepNetwork')}<small>${t('meterSessionOff')}</small></span>${icon('next',18)}</summary>
    <div class="meter-description"><p>${t('keepNetworkHint')}</p>
    ${button('allow-network',t('allowNetwork'),'secondary','cell',` data-path="${net.pathEpoch}"`)}</div></details>`;
}
let ignoredEntry = '',
  resumeRequest = null;
const entryKey = (url, episode) => url + '|' + (episode || '');
function suppressHistory(e) {
  const current = currentLibraryEntry();
  if (
    direct &&
    opened &&
    (!e ||
      (current &&
        e.kind === current.kind &&
        entryKey(e.url, e.episode) === entryKey(current.url, current.episode)))
  ) {
    post('checkpointOff', { id: streamID });
    direct.noProgress = true;
  }
  if (!current || current.kind !== 'site') return;
  const key = entryKey(current.url, current.episode);
  if (!e || entryKey(e.url, e.episode) === key) {
    resumeRequest = null;
    ignoredEntry = key;
    previous = null;
    tracked = '';
  }
}
function currentLibraryEntry() {
  if(direct?.localID)return null;
  if (direct && prefs.pinned?.url === direct.url && Address.stableVideo(direct.url)) {
    return {
      kind: 'video',
      url: direct.url,
      title: direct.title || direct.host,
      pos: prefs.pinned.time,
      duration: media?.duration || 0,
      episode: direct.episode
    };
  }
  const url = Address.bookmark(pageURL(openURL));
  if (!url || (!committed && !direct?.fromPage) || pageStatus >= 400) return null;
  const part = direct?.episode || episode;
  const saved = last()?.url === url && (!part || !last().episode || last().episode === part) ? last() : null;
  return {
    kind: 'site',
    url,
    poster: pagePoster,
    type: part ? 'series' : pageType,
    title: pageTitle || prefs.host,
    episode: direct?.episode || episode || saved?.episode || '',
    pos: saved?.pos || 0,
    duration: saved?.duration || 0
  };
}
function saveProgress() {
  const entry = currentLibraryEntry();
  if (entry && prefs.remember && entry.duration > 0) {
    if (
      media?.pos > 0 &&
      media.duration > 0 &&
      finished(media.pos, media.duration, entry.kind === 'video' ? 10 : 15)
    )
      entry.watched = true;
    Library.record(entry);
  }
}
let resumeChoice = null;
function finished(pos, duration, tail) {
  return (
    duration > 0 &&
    (prefs.comfort.threshold ? pos * 100 >= duration * prefs.comfort.threshold : duration - pos <= tail)
  );
}
function openLibraryEntry(entry, decided = false) {
  if(!supports(entry?.kind==='video'?'playback':'web'))return;
  const u = Address.https(entry?.url);
  if (!u || !['site', 'video'].includes(entry.kind)) return;
  const permanent = entry.kind === 'video' ? Address.stableVideo(entry.url) : Address.bookmark(u);
  if (!permanent) return;
  if (!decided && prefs.comfort.ask && prefs.remember && entry.pos > 10) {
    resumeChoice = entry;
    show('resumeChoice');
    return;
  }
  Library.begin();
  if (entry.kind === 'video') {
    NativeStream.forget();
    Usage.start();
    PlayerTools.stop();
    direct = {
      url: u.href,
      host: u.hostname,
      title: entry.title,
      episode: entry.episode,
      time: Math.max(0, seconds(entry.pos) - prefs.comfort.rewind),
      fromPage: false,
      choices: []
    };
    if (prefs.remember) {
      prefs.pinned = { url: u.href, time: direct.time, fromPage: false };
      save();
    }
    requestedHeight = 0;
    NativeStream.start();
    return;
  }
  if (!prefs.hosts.includes(u.hostname) && prefs.hosts.length >= 15) {
    show('sites');
    invalidSource('removeFirst');
    return;
  }
  if (prefs.remember)
    prefs.last[u.hostname] = {
      url: permanent,
      pos: seconds(entry.pos),
      episode: episodeID(entry.episode),
      duration: seconds(entry.duration)
    };
  choose(u.hostname, permanent);
  resumeRequest = queueResume(entry);
}
const sourceHost = () => direct?.host || prefs.host;
let prefs = Preferences.defaults(),
  net = { kind: 'wait' },
  mode = 'wait',
  openURL = '',
  committed = false,
  loading = false,
  opened = false,
  filter = null,
  pageStatus = 0,
  failure = '',
  warning = '',
  samples = [],
  nativeChart = [],
  media = null,
  timing = null,
  episode = '',
  previous = null,
  updated = 0, receivedAt = 0,
  tracked = '',
  bytes = 0,
  cellBytes = 0,
  count = 0,
  missing = 0;
const fillTarget = () => (prefs.wifi === 'adsl' && !net.limited ? 25 : 10);
const last = () => prefs.last[prefs.host];
const resume = () => pageURL(last()?.url)?.href || home();
let direct = null,
  streamID = 0,
  inputMode = 'site';
let heights = null,
  requestedHeight = 0,
  pipSupport = null,
  storageError = false,
  clearing = false;
let popups = 0;
const hiddenByFrame = new Map();
const attemptsByFrame = new Map();
function settingsIssue() {
  return ['','backupLocked','backupInvalid','settingsConflict'][installation?.settingsIssue] || '';
}
let installation = null,
  backupError = false;
// A site handoff is scoped to this panel and one exact top-level document.
let webSession = 0, webPoint = null;
let selectedVideo = null;
// Monotonic time covers clock adjustments. Wall time also catches suspended clocks.
function sampleAge(now = Date.now(), receipt = performance.now()) {
  if (now < updated || receipt < receivedAt) return Infinity;
  return Math.max(now - updated, receipt - receivedAt);
}
function acceptSampleTime(now) {
  const receipt = performance.now();
  // A suspended panel can receive the next sample before its expiry timer runs.
  if (sampleAge(now, receipt) > 4200) {
    samples = [];
    if (direct) nativeChart = [];
  }
  updated = now;
  receivedAt = receipt;
}
const candidate = () => !direct && media && sampleAge() < 4200 && Address.https(media.direct);
function freshWebPoint(point) {
  const age = Date.now() - point.capturedAt, observed = performance.now() - point.observedAt;
  return age >= 0 && age < 120000 && observed >= 0 && observed < 120000;
}
function reopen() {
  if (direct) NativeStream.start();
  else if (prefs.host) {
    const request = resumeRequest?.transient ?
      (freshWebPoint(resumeRequest) ? resumeRequest : { transient:true, manual:true, paused:true }) :
      resumeRequest && { ...resumeRequest, until: Date.now() + 120000 };
    // Rebuilding a live policy site (e.g. a filter change) tears down its
    // native owner. Request a fresh scoped decision for that exact page.
    const renew = opened && committed && net.loaded && net.allowed && net.networkSession &&
      net.meter?.viewing && net.meter.canRequest && savedSitePolicy() &&
      !!openURL && pageURL(openURL)?.href === openURL && !Sources.suppressed(prefs.host);
    openPage(openURL || resume(), request, true, 0, renew);
  } else show('sites');
}
// sensor.js assigns a new id when the video element or currentSrc changes.
const videoEpisodes = new Map();
function reset() {
  webPoint = null;
  videoEpisodes.clear();
  popups = 0;
  hiddenByFrame.clear();
  attemptsByFrame.clear();
  committed = false;
  media = null;
  timing = null;
  pageStatus = 0;
  failure = warning = episode = tracked = '';
  previous = null;
  samples = [];
  nativeChart = [];
  updated = receivedAt = 0;
}
function queueResume(entry) {
  if (!prefs.remember || !entry || entry.pos <= 10 || !entry.duration) return null;
  return { ...entry, until: Date.now() + 120000 };
}
function openPage(url, request = null, reconnecting = false, returning = 0, userSelected = false) {
  if(!supports('web'))return;
  PlayerTools.stop();
  if (!reconnecting) Usage.start();
  if (!prefs.host) {
    show('sites');
    return;
  }
  NativeStream.forget();
  direct = null;
  resumeRequest = request;
  pagePoster = pageType = pageTitle = '';
  openURL = pageURL(url)?.href || home();
  const policyLaunch = userSelected && savedSitePolicy();
  queuedSite = '';
  awaitingSite = null;
  if (!net.allowed && !policyLaunch) {
    if (userSelected && ['off','wait'].includes(net.kind) && !request?.returnToken)
      queuedSite = openURL;
    closeViewing();
    opened = loading = false;
    reset();
    show('gate');
    return;
  }
  reset();
  loading = true;
  opened = true;
  filter = null;
  webSession++;
  if (policyLaunch && !request?.returnToken)
    awaitingSite = { webSession, epoch:net.pathEpoch, revision:net.meter.revision };
  const rejected = post(policyLaunch?'policyOpen':'open', {
    ...(policyLaunch ? { revision:net.meter.revision, pathEpoch:net.pathEpoch } : {}),
    ...(net.pathEpoch === undefined ? {} : { webSession }),
    ...(returning ? { returning } : {}),
    ...(request?.returnToken ? { returnToken:request.returnToken, frame:request.id,
      episode:request.episode, requireGesture:true } :
      policyLaunch || (request?.transient && request.paused) ? { requireGesture: true } : {}),
    url: openURL,
    host: prefs.host,
    block: prefs.block,
    loginHints: prefs.sources?.items[prefs.host]?.loginHints === true,
    privateMode: prefs.sources?.items[prefs.host]?.privateMode === true,
    adapter: Sources.adapter(prefs.host)
  });
  if (rejected) {
    awaitingSite = null;
    opened = loading = false;
    failure = () => t('pageFailure');
    show('error');
    return;
  }
  show('watch');
  refresh();
}
function remember(raw) {
  const u = pageURL(raw);
  if (!u || !prefs.remember || pageStatus >= 400 || !committed) return;
  // Discard search, credentials and arbitrary tokens. Preserve only recognised episode fragments.
  if (!/\/[^/]+\.html$/i.test(u.pathname) && !(media?.duration > 300)) return;
  const url = Address.bookmark(u);
  if (!url) { previous = null; tracked = ""; return; }
  if (ignoredEntry === entryKey(url, episode) || Library.suppressed({ kind: 'site', url, episode })) return;
  if (episode) ignoredEntry = '';
  const old = last();
  const samePage = old?.url === url;
  if (
    old?.episode &&
    episode &&
    old.episode !== episode &&
    samePage &&
    (!media || media.paused || media.pos < 10)
  ) {
    previous = null;
    return;
  }
  if (old?.url !== url || (episode && episode !== old?.episode)) {
    const same = samePage && (!episode || !old.episode || episode === old.episode);
    prefs.last[prefs.host] = {
      url,
      episode: episode || (same ? old.episode : ''),
      pos: same ? old.pos : 0,
      duration: same ? old.duration : 0
    };
    save();
  }
  if (!tracked || tracked !== url + '|' + episode) {
    tracked = url + '|' + episode;
    previous = last().pos > 10 ? { ...last() } : null;
  }
  if (media && media.duration > 300 && media.pos >= 10) {
    const position = !finished(media.pos, media.duration, 15) ? Math.floor(media.pos) : 0;
    if (Math.abs(position - last().pos) < 5) return;
    if (previous && media.pos >= previous.pos - 3) previous = null;
    // Preserve a bookmark while the site is still starting a video at 00:00.
    if (previous && media.pos < 45 && previous.pos > 60) return;
    last().pos = position;
    last().duration = media.duration;
    save(true);
    saveProgress();
  }
}
function unavailableReason() {
  if (direct || !opened || !media || sampleAge() >= 4200) return '';
  const key = { local:'watchLocal', insecure:'watchSecure', protected:'watchKeys' };
  return Object.hasOwn(key, media.unavailable) ? t(key[media.unavailable]) : '';
}
function updateCandidate() {
  const u = candidate();
  if ($('playButton').hidden !== !u) $('playButton').hidden = !u;
  const reason = u ? '' : unavailableReason();
  $('whyPlayer').hidden = !reason;
  const node = $('detected');
  if (node && mode === 'settings') {
    const host = u?.hostname || '';
    const detail = host || reason;
    if (node.dataset.host !== detail) {
      node.dataset.host = detail;
      node.innerHTML = u ? item('player', 'play', t('openNative'), host) :
        detail ? '<p class="hint">' + safe(detail) + '</p>' : '';
    }
  }
}
function refresh() {
  PreferenceFiles.refresh();
  document.documentElement.classList.toggle('playback-active', !!opened);
  document.body.classList.toggle('loading', !!loading);
  if (media && sampleAge() > 4200) {
    media = null;
    samples = [];
    if (direct) nativeChart = [];
  }
  updateCandidate();
  markUnavailable();
  const nav = $('nav'),
    player = direct ? 'native' : 'web';
  if (nav.dataset.player !== player) {
    nav.dataset.player = player;
    nav.querySelector('[data-do="home"]').hidden = nav.querySelector('[data-do="reload"]').hidden = !!direct;
    for (const id of ['wide', 'quality', 'pt-quick']) nav.querySelector('[data-do="' + id + '"]').hidden = !direct;
  }
  if (direct) {
    const speed = PlayerTools.currentSpeed();
    const quickRate = $('quickRate');
    if (quickRate.textContent !== speed) {
      quickRate.textContent = speed;
      quickRate.parentElement.setAttribute('aria-label',
        t('watchQuick') + ' · ' + t('watchSpeed') + ' ' + speed + ' · ' + t('playerSleepTimer'));
    }
    for (const id of ['watchPolicy','watchEconomy']) {
      const node = $(id);
      if (!node) continue;
      const value = id === 'watchPolicy' ? watchPolicy() : watchEconomy();
      if (node.textContent !== value) node.textContent = value;
    }
  }
  const label = qualityLabel();
  if ($('qualityLabel').textContent !== label) {
    $('qualityLabel').textContent = label;
    $('qualityLabel').parentElement.setAttribute('aria-label', t('quality') + ' · ' + label);
  }
  const el = $('signal');
  const danger = (!net.allowed && !direct?.localID) || media?.stalled || media?.mediaError || (media && media.buffer < 3 && !media.paused && !(direct && completeRange(media)));
  el.classList.toggle('amber', !!danger);
  const summary = direct?.localID ? (media ? clock(media.pos) : '…') :
    net.kind === 'off'
      ? t('offline')
      : media
        ? Math.round(media.buffer) + t('sec')
        : loading
          ? t('loading')
          : net.kind === 'wifi'
            ? 'Wi-Fi'
            : net.kind === 'cell'
              ? t('cellShort')
              : t('network');
  if (el.dataset.kind !== net.kind) {
    el.dataset.kind = net.kind;
    el.innerHTML = icon(net.kind, 18) + '<span></span>';
  }
  const signalLabel = t('stats') + ' · ' + (media ? t('buffer') + ' · ' : '') + summary;
  if (el.lastElementChild.textContent !== summary) el.lastElementChild.textContent = summary;
  if (el.getAttribute('aria-label') !== signalLabel) el.setAttribute('aria-label', signalLabel);
  if (mode === 'stats' || mode === 'gate' || mode === 'error') render();
  else if (mode === 'quality' && $('actual') && $('actual').textContent !== actualQuality())
    $('actual').textContent = actualQuality();
  PanelPolling.sync();
}
function actualQuality() {
  return media?.height ? Math.round(media.height) + 'p' : '—';
}
function qualityLabel() {
  if (!direct) return t('auto');
  const exact = direct.choices?.find((opt) => opt.url === direct.url);
  if (heights?.length > 1) return requestedHeight ? requestedHeight + 'p' : t('autoShort');
  return exact ? exact.height + 'p' : t('autoShort');
}
function watchPolicy() {
  if(direct?.localID)return t('movieTitle');
  if (heights?.length > 1) return requestedHeight ? t('watchManual', {height:requestedHeight}) : t('auto');
  const file = direct?.choices?.find(opt => opt.url === direct.url);
  return file ? t('watchFile', {height:file.height}) : !heights && loading ? t('readingQuality') : t('auto');
}
function watchEconomy() {
  if(direct?.localID)return '';
  if (!net.allowed) return '';
  if (net.costly && prefs.limit) return t('diagPaid', {rate:bitrate(prefs.limit)});
  if (net.limited || net.costly) return t('diagLimited');
  if (net.kind !== 'wifi') return '';
  const cap = requestedHeight ? 0 : Adaptive.cap();
  if (prefs.wifi === 'save') return t('watchSave', {rate:bitrate(Math.min(cap || 1500000,1500000))});
  return cap ? t('diagRate',{rate:bitrate(cap)}) : '';
}
function watchSummary() {
  return `<div class="watch-policy"><small>${t('watchCap')}</small><strong id="watchPolicy">${watchPolicy()}</strong><small id="watchEconomy">${watchEconomy()}</small></div>`;
}
function qualityPanel() {
  const choices = direct?.choices || [];
  const now = `<div class="card hero"><div class="spread"><span>${t('actual')}</span><strong id="actual" class="big a">${actualQuality()}</strong></div>${watchSummary()}<p class="break">${safe(sourceHost())}</p></div>`;
  let list = '',
    hint = t('oneQuality');
  if (heights?.length > 1) {
    hint = t('adaptiveHint');
    list = [0, ...heights]
      .map((h) =>
        item(
          'height-' + h,
          requestedHeight === h ? 'check' : 'quality',
          h ? h + 'p' : t('auto'),
          h ? t('maxQuality') : t('autoQuality'),
          ''
        )
      )
      .join('');
  } else if (choices.length > 1) {
    hint = t('sourceHint');
    list = choices
      .map((opt, i) =>
        item('source-' + i, direct.url === opt.url ? 'check' : 'quality', opt.height + 'p', direct.host, '')
      )
      .join('');
  } else if (!heights && loading) hint = t('readingQuality');
  return `<h1>${t('quality')}</h1>${now}${list ? '<div class="card list">' + list + '</div>' : ''}<p class="hint">${hint}</p>
    ${button('close', t('goBack'), 'secondary', 'back')}`;
}
function profiles() {
  return [
    ['fast', t('fast'), t('fastHint')],
    ['normal', t('balancedWifi'), t('balancedTarget')],
    ['adsl', t('slow'), t('lowSpeedTarget')],
    ['unstable', t('unstableWifi'), t('unstableTarget')],
    ['save', t('dataSaver'), t('dataSaverTarget')]
  ];
}
function preloadPanel() {
  return (
    '<div class="kicker">' +
    t('preloadTitle') +
    '</div><div class="segmented">' +
    [0, 15, 30, 60, 90]
      .map((n) =>
        button('preload-' + n, n ? n + t('sec') : t('usageOff'), prefs.comfort.preload === n ? 'active' : '')
      )
      .join('') +
    '</div><p class="hint">' +
    t('preloadHint') +
    '</p><div class="card list">' +
    (WifiHistory.available() ? item('learn-wifi', 'wifi', t('learnWifi'), t('learnHint'), WifiHistory.enabled())
      : '<p class="warning" role="status">' + t('learningUnavailable') + '</p>') +
    (WifiHistory.enabled() ? item('forget-wifi', 'trash', t('forgetWifi'), '') : '') +
    item('adapt-rate', 'quality', t('adaptiveHls'), t('adaptiveHlsHint'), prefs.comfort.adapt) +
    '</div>'
  );
}
function sources() {
  if(!supports('web')&&supports('playback'))inputMode='video';
  const video = inputMode === 'video';
  const saved = video ? '' : Sources.list();
  const primary = video ? '' : Sources.list(true);
  const blocked = Sources.connection();
  const examples = catalog
    .map(({ host, name }, i) =>
      Sources.hidden(host)
        ? ''
        : button(
            'pick-' + i,
            `<span class="badge b${i}">${name[0]}</span><span>${name}<small>${host}</small></span>${icon('next', 18)}`,
            'row'
          )
    )
    .join('');
  return `<h1>${t('sources')}</h1>
  ${storageError ? '<div class="warning">' + t('storageError') + '</div>' : ''}
  ${prefs.pinned && direct ? `<div class="card list">${item('pinned', 'play', t('resumeStream'), direct.host + ' · ' + clock(direct.time))}</div>` : ''}
  <div class="src-modes" role="group" aria-label="${t('sources')}">
    ${button('webTab', t('srcWeb'), video ? '' : 'active', 'globe', ' aria-pressed="' + !video + '"')}
    ${button('videoTab', t('srcVideo'), video ? 'active' : '', 'play', ' aria-pressed="' + video + '"')}
  </div>
  <p id="src-network" role="status">${blocked ? t(blocked) : ''}</p>
  ${primary}
  <div class="card source src-entry">
  <label for="domain">${t(video ? 'videoLink' : 'srcEnter')}</label>
  <input id="domain" maxlength="8192" aria-describedby="invalid" enterkeyhint="go" aria-label="${video ? t('videoLink') : t('siteLink')}" type="url" placeholder="${video ? 'https://…/video.m3u8' : t('address')}" autocorrect="off" autocapitalize="none" autocomplete="off" spellcheck="false">
  <p id="invalid" role="alert" class="danger"></p>
  ${button('add', video ? t('srcVideoOpen') : t('openSite'), 'primary', video ? 'play' : 'next')}
  <p>${video ? t('formats') : t('srcLinkHint')}</p></div>
  ${saved ? `<div class="kicker">${t('saved')}</div><div class="src-saved">${saved}</div>` : ''}
  ${examples && !video ? `<div class="kicker">${saved ? t('moreSites') : t('pickSite')}</div><div class="card list">${examples}</div>` : ''}
  ${!video && prefs.sources?.hidden.some((h) => !Sources.suppressed(h) && !prefs.hosts.includes(h)) ? button('restore-sites', t('restoreSites'), 'secondary') : ''}
  ${video ? '' : button('extra-sites', prefs.extraSites ? t('hideExtraSites') : t('showExtraSites'), 'secondary', 'shield')}
  <p class="hint">${video ? t('srcVideoHint') : t('sitesHint')}</p>`;
}
function decorateHeading() {
  const title = $('content').querySelector('h1');
  if (title && !title.closest('.intro,.focus')) {
    const mark = document.createElement('span'), text = document.createElement('span');
    mark.className = 'title-mark';
    mark.setAttribute('aria-hidden','true');
    text.className = 'title-text';
    text.append(...title.childNodes);
    title.classList.add('section-title');
    title.append(mark,text);
  }
}
const settingTitles = ['sg0','sg1','sg2','sg3','sg4','sg5'];
const settingIcons = ['sun','play','wifi','shield','library','reload'];
function groupHeading(i) {
  return `<div class="sg-head"><h2 tabindex="-1" id="sg-${i}">${t(settingTitles[i])}</h2>
    ${button('sections',icon('up',18),'sg-up','',' aria-label="'+t('sgIndex')+'"')}</div>`;
}
let presenceSerial = 0;
function showPresence(v) {
  const node = $('site-presence');
  const local = mode === 'sourceEdit' && v.webSession === -1 && v.temporary === false;
  if (!node || (!local && (mode !== 'settings' || !opened || direct || v.webSession !== webSession)) ||
      v.id !== presenceSerial || node.dataset.request !== String(v.id) ||
      typeof v.temporary !== 'boolean' || ![v.cookies,v.storage].every(n => [-1,0,1].includes(n))) return;
  delete node.dataset.request;
  const label = n => t(['sessionUnknown','sessionAbsent','sessionPresent'][n+1]);
  node.textContent = [t(v.temporary ? 'sourcesTemporarySession' : 'sessionStandard'),
    'Cookies · ' + label(v.cookies), 'localStorage · ' + label(v.storage)].join(' — ');
  if (local && Number.isInteger(v.lifetime) && v.lifetime >= 0 && v.lifetime <= 15) {
    const labels = ['sessionOnly','sessionPersistent','sessionExpiryUnknown','sessionParent']
      .filter((_,i) => v.lifetime & (1 << i)).map(key => t(key));
    node.textContent += ' — ' + (labels.join(', ') || t('sessionAbsent')) + '. ' + t('sessionCaution');
  }
}
function settingsIndex() {
  const flag = value => t(value ? 'sgOn' : 'sgOff');
  const values = [
    languageNames[language] + ' · ' + t(currentTheme()),
    speedLabel(prefs.player.rate) + ' · ' + (prefs.player.height ? prefs.player.height+'p' : t('autoShort')),
    profiles().find(row=>row[0]===prefs.wifi)[1] + ' · ' + (prefs.limit ? bitrate(prefs.limit) : t('autoShort')),
    t('sgRules') + ' · ' + flag(prefs.block),
    t('sgHistory') + ' · ' + flag(prefs.remember),
    buildInfo.display
  ];
  return '<div class="sg-index">'+settingIcons.map((key,i)=>button('section-'+i,
    icon(key,19)+'<span>'+t(settingTitles[i])+'</span><small>'+safe(values[i])+'</small>','sg-jump')).join('')+'</div>';
}
const supports=cap=>hostState().capabilities.includes(cap);
const requirements=[
  ['preferencesFile',/^preferences-/],['diagnosticExport',/^diagnostic-export$/],['backup',/^backup$/],['pip',/^pip$/],['updates',/^update-/],['artwork',/^cover-/],
  ['probe',/^src-probe$/],['haptics',/^pt-toggle-feedback$/],['tracks',/^tracks$/],
  ['quality',/^(quality|quality-|height-|pt-height|adapt-rate)/],['rate',/^(speed-|pt-rate)/],
  ['localMedia',/^movie-/],['web',/^(pick-|site-|src-|webTab$|home$|resume$|presence$|zoom$|resetZoom$|ad$|restore-sites$|extra-sites$)/],
  ['playback',/^(player$|startPlayer$|videoTab$|lens$|wide$|pt-|speed-|quality|pip$|tracks$)/]
];
function available(action){
  if(action==='reload')return supports(direct?'playback':'web')&&!direct?.localID;
  if(action==='sites')return supports('web')||supports('playback');
  if(action==='add')return supports(inputMode==='video'?'playback':'web');
  if(action.startsWith('lib-open-'))return supports(Library.kind(+action.slice(9))==='video'?'playback':'web');
  return requirements.every(([cap,match])=>!match.test(action)||supports(cap));
}
// Registry-only extensions do not make a full panel partial or replace a missing UI capability.
const fullPanel=caps=>bridgeSchema.offers.ios.every(cap=>caps.includes(cap));
function markUnavailable(){
  const caps=hostState().capabilities;
  if(!caps.length || fullPanel(caps))return;
  for(const control of document.querySelectorAll('button[data-do]')){
    if(available(control.dataset.do))continue;
    control.disabled=true;
    control.setAttribute('aria-disabled','true');
    control.title=t('featureUnavailable');
  }
}
function render() {
  if (mode !== 'settings' || clearing) AboutCredits.close(false);
  if (mode === 'stats' && $('dx-status')) {
    const y = $('sheet').scrollTop;
    Diagnostics.render(true);
    if ($('sheet').scrollTop !== y) $('sheet').scrollTop = y;
    return;
  }
  const back = mode === 'intro' || clearing || mode === 'gate' || mode === 'wait' || (mode === 'library' && !opened && !direct);
  $('close').style.visibility = back ? 'hidden' : 'visible';
  if (mode !== 'resumeChoice') resumeChoice = null;
  if (mode === 'watch') {
    $('content').replaceChildren();
    return;
  }
  const message = (ico, title, body, actions) =>
    `<div class="focus"><div class="emblem">${icon(ico, 34)}</div><h1>${safe(title)}</h1><p>${safe(body)}</p>${actions}</div>`;
  const sites = button('sites', t('pick'), 'secondary', 'globe');
  let html = '';
  if (mode === 'intro') html = Intro.render();
  else if (mode === 'resumeChoice' && resumeChoice)
    html = message(
      'play',
      t('resumePrompt'),
      resumeChoice.title || Address.https(resumeChoice.url)?.hostname,
      button('choice-resume', t('resumeAt') + clock(resumeChoice.pos), 'primary') +
        button('choice-start', t('playFromStart')) +
        button('close', t('cancel'))
    );
  else if (mode === 'sourceEdit') html = Sources.render();
  else if (mode === 'quick' && direct && opened) html = PlayerTools.quick();
  else if (mode === 'preferencesTransfer') html = PreferenceFiles.settings();
  else if (mode === 'playerTools') html = PlayerTools.render();
  else if (mode === 'usage') html = Usage.render();
  else if (mode === 'updates') html = Updates.render();
  else if (mode === 'archive') html = LocalMovies.page();
  else if (mode === 'library') html = Library.render();
  else if (mode === 'traffic') html = Traffic.render();
  else if (mode === 'stats') html = Diagnostics.render();
  else if (mode === 'quality') html = qualityPanel();
  else if (mode === 'erase')
    html = message(
      'shield',
      t('erase'),
      t('confirmErase'),
      clearing
        ? '<p>' + t('erasing') + '</p>'
        : button('confirmErase', t('eraseNow'), 'secondary danger', 'trash') + button('settings', t('cancel'))
    );
  else if (mode === 'gate') {
    const mobile = net.kind === 'cell';
    html = net.costly
      ? message(
          net.kind,
          mobile ? t('allowCell') : t('meteredTitle'),
          t('stopped') + sourceHost() + t('permitHint') + (resumeRequest?.manual ? ' ' + t('webManual') : ''),
          (!direct && savedSitePolicy() ?
            button('policy-use',t('meterUse'),'primary','cell', ` data-path="${net.pathEpoch ?? 0}" data-revision="${net.meter.revision}"`) : '') +
          button('permit', t('permit'), 'secondary', '', ` data-path="${net.pathEpoch ?? 0}"`) + button('stay', t('stay')) + sites
        )
      : message(
          'off',
          t('noConnection'),
          t('willOpen') + sourceHost() + t('reconnectHint'),
          sites + button('stats', t('stats'))
        );
    html += button('movie-list',t('movieTitle'),'secondary','play');
    if (direct?.recovery || resumeRequest?.transient) html += button('cancel-recovery', t('cancel'));
  } else if (mode === 'stay')
    html = message('wifi', t('waitWifi'), t('wifiHint'), button('permit', t('allowNow'), '', '', ` data-path="${net.pathEpoch ?? 0}"`) + sites);
  else if (mode === 'error')
    html = message(
      'globe',
      sourceHost(),
      failure ? failure() : t('pageFailure'),
      (direct?.fromPage ? button('return', t('return'), 'primary', 'back') : '') +
        button('reload', t('retry'), direct?.fromPage ? 'secondary' : 'primary', 'reload') +
        sites +
        button('stats', t('stats')) +
        button('settings', t('settings'))
    );
  else if (mode === 'sites') html = sources();
  else if (mode === 'extraSites')
    html = message(
      'shield',
      t('extraSitesTitle'),
      t('extraSitesWarning'),
      button('extra-confirm', t('revealSites'), 'primary') + button('extra-cancel', t('cancel'))
    );
  else if (mode === 'player') {
    const u = candidate();
    const changed = selectedVideo && u && (u.href !== selectedVideo.url || selectedVideo.id !== media.id);
    selectedVideo = u ? { url: u.href, id: media.id } : null;
    html = u
      ? message(
          'play',
          changed ? t('watchChanged') : t('confirm'),
          u.hostname + ' · ' + clock(media.pos) + t('handoff'),
          button('startPlayer', t('continue'), 'primary', 'play') + button('close', t('staySite'))
        )
      : message('globe', t('noLink'), unavailableReason() || t('replay'), button('close', t('goBack')));
  } else if (mode === 'themes') {
    const selected = currentTheme();
    const samples = {
      classicTheme: '<path fill="#74efc4" d="M68 8v28l24-14Z"/>',
      winter: '<use href="#snow-peaks" />',
      holidayTheme: '<use href="#home-screen" />'
    };
    const backdrop = ['oled','graphite','theme'].map((value,i) => {
      const active = value === prefs.lensMatte;
      return button('matte-' + value,
        '<i aria-hidden="true">' + (active ? icon('check',16) : '') + '</i>' +
        t(['matteOLED','matteGraphite','matteTheme'][i]), 'matte-option', '',
        ' aria-pressed="' + active + '"');
    }).join('');
    html = '<h1>' + t('themes') + '</h1><div class="card matte-card"><h2 id="matte-name">' +
      t('lensMatte') + '</h2><div class="matte-options" role="group" aria-labelledby="matte-name">' +
      backdrop + '</div><p class="hint">' + t('lensMatteHint') + '</p></div><div class="card list theme-list">' +
      Preferences.themes
        .map(name => button('theme-' + name,
          `<i aria-hidden="true" class="swatch swatch-${name}"><svg viewBox="0 0 166 80" focusable="false">${samples[name] || `<use href="#obj-${name.slice(0,-5)}-settings"/>`}<rect x="10" y="50" width="146" height="22" rx="8" fill="#ffffff17"/><rect x="16" y="56" width="52" height="10" rx="5" fill="var(--a)"/><path stroke="#c7d4da" stroke-width="4" d="M80 61h34m6 0h20"/></svg></i><span>${t(name)}<small>${t(name === 'winter' ? 'winterHint' : name.replace('Theme','Hint'))}</small></span>` +
          (name === selected ? icon('check') : ''), 'row', '', ' aria-pressed="' + (name === selected) + '"'))
        .join('') + '</div>';
  } else if (mode === 'lte' && net.meter) {
    const policy=net.meter;
    const labels=['meterAsk','meterHour','meterDay','meterAlways'];
    html=`<h1>${t('meterPolicy')}</h1>
      ${policy.revokePending?`<p role="alert">${t('meterRevokeUnsaved')}</p>`:''}
      <h2>${t('meterSavedSites')}</h2><div class="card list">${labels.map((label,i)=>{
        const chosen=policy.mode===i && !(i===0 && policy.revokePending);
        return button('meter-'+i,`<span>${t(label)}</span>${chosen?icon('check',18):''}`,'row',
          ['shield','clock','clock','cell'][i],
          ` aria-pressed="${chosen}" data-revision="${policy.revision}"${chosen?' disabled':''}`);
      }).join('')}</div>
      ${policy.remaining>0?`<p>${t('meterRemaining')} ${Math.ceil(policy.remaining/60)}${t('playerMin')}</p>`:''}
      <p class="hint">${t('meterScope')}</p>
      ${!direct?.localID && (net.networkSession || (net.costly && net.allowed)) ?
        button('end-network',t('endNetwork'),'secondary','shield'):''}`;
  } else if (mode === 'language' || mode === 'wifi') {
    const picker = mode === 'language';
    const choices = picker
      ? Object.entries(languageNames).map(([code, name]) => [code, name, ''])
      : profiles();
    html =
      '<h1>' +
      t(picker ? 'language' : 'wifiProfile') +
      '</h1><div class="card list">' +
      choices
        .map(([value, label, hint]) =>
          item('set-' + value, prefs[mode] === value ? 'check' : picker ? 'globe' : 'wifi', label, hint, '')
        )
        .join('') +
      '</div><p class="hint">' +
      t(picker ? 'languageHint' : 'wifiHint2') +
      '</p>' +
      (picker ? '' : preloadPanel());
  } else if (mode === 'limit') {
    html = `<h1>${t('limit')}</h1><p>${t('limitHint')}</p>
      <div class="card list">${[0, 1000000, 1500000, 2000000, 3000000].map((n) => item('cap-' + n, prefs.limit === n ? 'check' : 'cell', n ? bitrate(n) : t('auto'), n ? t('about') + Math.round(n * 0.00045) + t('perHour') : t('unlimited'), '')).join('')}</div>
      <p class="hint">${t('estimateHint')}</p>`;
  } else if (mode === 'tracks') {
    html = `<h1>${t('tracksTitle')}</h1><div class="card hero"><div id="media-tracks" aria-live="polite"></div></div>`;
  } else if (mode === 'settings') {
    const recent = last();
    const progress = recent?.pos > 0 && recent.duration > recent.pos;
    const elapsed = recent?.pos ? clock(recent.pos) + (progress ? ' / ' + clock(recent.duration) : '') : '';
    html = `<h1>${t('settings')}</h1>${warning ? '<div class="warning">' + safe(warning()) + '</div>' : ''}
    ${settingsIssue() ? '<div class="warning" role="status">' + t(settingsIssue()) + '</div>' :
      storageError ? '<div class="warning">' + t('storageError') + '</div>' : ''}
    ${settingsIndex()}
    ${groupHeading(0)}
    <div class="card list">${item('themes', 'snow', t('themes'), t(currentTheme()))}
    ${item('language', 'globe', t('language'), languageNames[language])}</div>
    ${groupHeading(1)}
    ${PlayerTools.settings()}
    ${
      direct
        ? `<div class="card hero"><h2>${t('native')}</h2><p class="break">${safe(direct.host)}</p>
      ${opened ? '<div id="media-tracks" aria-live="polite"></div>' : ''}
      ${opened ? item('quality', 'quality', t('quality'), qualityLabel()) + item('wide', 'wide', direct.lens ? t('lensRotate') : t('wide'), direct.lens ? t('lensRotateHint') : t('wideHint')) : ''}
      ${opened ? '<div class="kicker">' + t('playerPlaybackSpeed') + '</div><div class="segmented">' + [0.75, 1, 1.25, 1.5, 2].map((x) => button('speed-' + x, speedLabel(x), (direct.speed || 1) === x ? 'active' : '')).join('') + '</div>' : ''}
      ${pipSupport === false ? '<p>' + t('pipUnavailable') + '</p>' : ''}
      ${
        direct.localID ? '' : prefs.remember && Address.stableVideo(direct.url)
          ? item('pin', 'clock', t('pin'), t('pinHint'), !!prefs.pinned)
          : '<p>' + t('temporary') + '</p>'
      }
      ${direct.localID?'':button('reload', t('reload'), 'secondary', 'reload')}
      ${button('return', direct.fromPage ? t('return') : t('closeVideo'), 'secondary', 'back')}</div>`
        : '<div class="card list" id="detected"></div>' +
          (opened ? button('home', t('home') + ' · ' + safe(prefs.host), 'secondary', 'home') : '')
    }
    <div class="card list">
    ${item('lens', 'play', t('lens'), t('lensHint'), prefs.lens === true)}
    ${item('pip', 'pip', t('pip'), t('pipHint'), prefs.pipAuto)}
    ${item('zoom', 'wide', t('pageZoom'), t('pageZoomHint'), prefs.zoom)}
    ${opened && !direct ? item('resetZoom', 'reload', t('resetPageZoom'), '100%') : ''}</div>
    ${groupHeading(2)}
    <div class="card list">
    ${item('wifi', 'wifi', t('wifiProfile'), profiles().find((row) => row[0] === prefs.wifi)[1])}
    ${item('stats', 'other', t('stats'), networkName(net.kind))}
    ${item('limit', 'cell', t('limit'), prefs.limit ? bitrate(prefs.limit) : t('automaticPlayer'))}
    ${net.meter ? item('lte','cell',t('meterShort'),meterPolicyCaption(net.meter)) : item('mobile', net.kind, t('metered'), net.networkSession ? t('networkActive') : net.costly && net.allowed ? t('stop') : t('ask'), net.costly && net.allowed ? icon('pause') : icon('shield'))}</div>
    ${meterSessionCard()}
    <p class="hint">${t('disableHint')}</p>
    ${Usage.settings()}
    ${groupHeading(3)}
    <div class="card list">
    ${item('sites', 'globe', t('sources'), prefs.sources?.primary && !Sources.suppressed(prefs.sources.primary) ? prefs.sources.primary : prefs.host && !Sources.suppressed(prefs.host) ? prefs.host : t('chooseVideo'))}
    ${item('auto', 'home', t('lastSource'), t('onLaunch'), prefs.auto)}
    ${item('ad', 'shield', t('ads'), Diagnostics.filterStatus(), prefs.block)}</div>
    <p class="hint">${t('adHint')}</p>
    <p class="hint">${t('loginHint')}</p>
    ${opened && !direct ? `<div class="card list">${item('presence','shield',t('sessionCheck'),t('sessionScope'))}</div>
      <p class="hint" role="status" id="site-presence"></p>` : ''}
    ${groupHeading(4)}
    ${libraryNotice !== 'libraryDamaged' && currentLibraryEntry()?.kind === 'site' ? '<div class="card list">' + item('later', 'clock', Library.hasLater(currentLibraryEntry()) ? t('removeLater') : t('libraryWatchLater'), currentLibraryEntry().title) + '</div>' : ''}
    <div class="card list">
    ${recent && supports('web') ? item('resume', 'play', t('recent'), [episodeLabel(recent.episode), elapsed].filter(Boolean).join(' · ') || prefs.host) : ''}
    ${progress ? `<div class="progress" aria-hidden="true"><div style="width:${(100 * recent.pos) / recent.duration}%"></div></div>` : ''}
    ${item('remember', 'clock', t('remember'), t('rememberHint'), prefs.remember)}</div>
    ${Posters.settings()}
    <div class="card list">
    ${settingsIssue() ? row(t('backup'),t('settingsSession')) : item('backup', 'shield', t('backup'), t('backupHint'), !!prefs.backup)}</div>
    ${backupError ? '<div class="warning">' + t('backupError') + '</div>' : ''}
    <div class="card list">${item('erase', 'trash', t('erase'), t('eraseHint'))}</div>
    ${groupHeading(5)}
    ${Updates.settings()}
    <div class="card list guide-link">${item('intro-open', 'logo', t('introGuide'), t('introGuideHint'))}</div>
    <div class="card list">
    ${row('Bundle ID', installation?.bundle || '—')}
    ${row(t('onStart'), settingsIssue() ? t('settingsSession') : installation ? t(installation.restored ? 'fromBackup' : installation.existing ? 'dataFound' : 'newData') : '—')}</div>
    ${PreferenceFiles.entry()}
    <footer class="about-footer">
      <small>© 2026 ladaniwa · MIT</small>
      ${button('about-logo',safe(t('brand')+' · '+buildInfo.display),'about-logo','logo',' aria-haspopup="dialog" aria-describedby="about-logo-hint"')}
      <span id="about-logo-hint" hidden>${safe(t('aboutLogoHint'))}</span>
    </footer>`;
  } else html = '<h1>' + t('checking') + '</h1>';
  const focused = document.activeElement?.dataset?.do;
  if (['settings', 'library', 'sites', 'traffic'].includes(mode)) html = Updates.banner() + html;
  if (libraryNotice && mode === 'settings')
    html = '<p class="warning" role="status">' + t(libraryNotice) + '</p>' + html;
  if(mode==='settings'&&!fullPanel(hostState().capabilities))
    html+='<p role="status" data-unavailable>'+t('featureUnavailable')+'</p>';
  $('content').innerHTML = html;
  if (['settings','tracks'].includes(mode) && direct && opened) Tracks.render();
  decorateHeading();
  updateCandidate();
  markUnavailable();
  if (focused && document.activeElement === document.body) {
    for (const control of $('content').querySelectorAll('button[data-do]')) {
      if (control.dataset.do === focused) {
        control.focus({ preventScroll: true });
        break;
      }
    }
  }
}
function leave() {
  if(mode==='archive'){show('library');return;}
  if (mode === 'resumeChoice') {
    resumeChoice = null;
    show('library');
    return;
  }
  if (mode === 'sourceEdit' || mode === 'extraSites') {
    show('sites');
    return;
  }
  if (!opened && !direct && ['sites', 'settings', 'traffic'].includes(mode)) {
    show('library');
    return;
  }
  if (mode === 'library' && !opened) {
    if (!net.allowed) show('gate');
    else show('sites');
    return;
  }
  if (['limit', 'wifi', 'lte', 'language', 'themes', 'erase', 'updates', 'playerTools', 'usage', 'preferencesTransfer'].includes(mode)) {
    show('settings');
    return;
  }
  if (mode === 'sites' && direct?.failed) {
    show('error');
    return;
  }
  if (!opened) {
    if (direct?.failed) {
      show('error');
      return;
    }
    if (!net.allowed && (prefs.host || direct)) {
      show('gate');
      return;
    }
    if (direct && mode !== 'settings') {
      reopen();
      return;
    }
    show('sites');
    return;
  }
  show('watch');
}
function invalidSource(key) {
  $('domain').setAttribute('aria-invalid', 'true');
  $('invalid').textContent = t(key);
}
function choose(h, url) {
  if(!supports('web'))return;
  if (!prefs.hosts.includes(h)) {
    if (prefs.hosts.length >= 15) return invalidSource('removeFirst');
    prefs.hosts.push(h);
  }
  prefs.host = h;
  delete prefs.pinned;
  save();
  openPage(url || home(),null,false,0,true);
}
function addSource() {
  const raw = $('domain').value.trim();
  const url = Address.https(raw);
  if (inputMode === 'video' || (url && Address.isVideo(url.pathname))) {
    if(!supports('playback'))return invalidSource('featureUnavailable');
    if (!url || url.pathname === '/' || /\.html?$/i.test(url.pathname)) {
      return invalidSource(url ? 'srcPage' : 'invalidVideo');
    }
    NativeStream.open(url.href, false);
    return;
  }
  const h = Address.host(raw);
  if (h) {
    choose(h);
    return;
  }
  if (!url || !Address.publicPath(url.pathname)) {
    return invalidSource(url || /^http:|@/i.test(raw) ? 'srcRestricted' : 'invalidSite');
  }
  choose(url.hostname, url.href);
}
function action(a) {
  if (clearing || (PreferenceFiles.busy() && a!=='preferences-cancel') || !available(a)) return;
  if(a.startsWith('preferences-'))return PreferenceFiles.action(a);
  if(a==='diagnostic-export')return Diagnostics.exportReport();
  if (a==='about-logo') {AboutCredits.tap();return;}
  if (a.startsWith('movie-')) return LocalMovies.action(a);
  if (a.startsWith('intro-')) return Intro.action(a);
  if (mode === 'intro') return;
  if (a === 'later') {
    const entry = currentLibraryEntry();
    if (entry?.kind === 'site') {
      if (!Library.later(entry)) warning = () => t('laterFull');
      render();
    }
    return;
  }
  if (a === 'presence' && mode === 'settings' && opened && !direct && $('site-presence')) {
    const node = $('site-presence');
    node.textContent = t('sessionUnknown');
    node.dataset.request = String(++presenceSerial);
    post('sessionPresence', { id: presenceSerial, webSession });
    return;
  }
  if (mode === 'settings' && (a === 'sections' || /^section-[0-5]$/.test(a))) {
    const target = a === 'sections' ? document.querySelector('.sg-jump') : $('sg-'+a.slice(-1));
    const sheet = $('sheet');
    const top = a === 'sections' ? 0 :
      sheet.scrollTop + target.getBoundingClientRect().top - sheet.getBoundingClientRect().top - sheet.querySelector('header').offsetHeight - 12;
    target.focus({preventScroll:true});
    sheet.scrollTo({top,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    return;
  }
  if (a.startsWith('cover-')) {
    Posters.action(a);
    return;
  }
  if (a.startsWith('src-') || a.startsWith('del-')) {
    Sources.action(a);
    return;
  }
  if (a.startsWith('update-')) {
    Updates.action(a);
    return;
  }
  if (a.startsWith('lib-')) {
    Library.action(a);
    return;
  }
  if (a.startsWith('traffic-')) {
    Traffic.action(a);
    return;
  }
  if (a === 'library' || a === 'traffic') {
    show(a);
    return;
  }
  if (a === 'resetZoom' && opened && !direct) {
    post('resetZoom');
    show('watch');
    return;
  }
  if (mode === 'resumeChoice' && resumeChoice && ['choice-start', 'choice-resume'].includes(a)) {
    const entry = resumeChoice;
    resumeChoice = null;
    if (a === 'choice-start') entry.pos = 0;
    openLibraryEntry(entry, true);
    return;
  }
  if (mode === 'themes' && ['matte-oled','matte-graphite','matte-theme'].includes(a)) {
    prefs.lensMatte = a.slice(6);
    save();
    PlayerTools.refreshMatte();
    render();
    $('content').querySelector('[data-do="' + a + '"]').focus({preventScroll:true});
    return;
  }
  if (mode === 'themes' && a.startsWith('theme-') && Preferences.themes.includes(a.slice(6))) {
    Preferences.selectTheme(prefs, a.slice(6));
    if (prefs.lensMatte === 'theme') PlayerTools.refreshMatte();
    save();
    paintSeason();
    render();
    return;
  }
  if (mode === 'wifi' && (a === 'learn-wifi' || a === 'forget-wifi')) {
    WifiHistory.clear(a === 'forget-wifi' ? WifiHistory.enabled() : !WifiHistory.enabled());
    Adaptive.reset();
    render();
    return;
  }
  if (mode === 'wifi' && (/^preload-(0|15|30|60|90)$/.test(a) || a === 'adapt-rate')) {
    if (a === 'adapt-rate') {
      prefs.comfort.adapt = !prefs.comfort.adapt;
      Adaptive.reset();
      bufferGoal = 0;
      if (direct && opened) post('buffer', { id: streamID, seconds: 0, cap: 0 });
    } else prefs.comfort.preload = +a.slice(8);
    save();
    render();
    return;
  }
  if (a === 'restore-sites' && mode === 'sites') {
    Sources.restore(false);
    save();
    render();
    return;
  }
  if (a === 'extra-sites' && mode === 'sites') {
    if (prefs.extraSites) {
      prefs.extraSites = false;
      save();
      render();
    } else show('extraSites');
    return;
  }
  if (mode === 'extraSites' && (a === 'extra-confirm' || a === 'extra-cancel')) {
    if (a === 'extra-confirm') {
      prefs.extraSites = true;
      Sources.restore(true);
      save();
    }
    show('sites');
    return;
  }
  if (a === 'zoom') {
    prefs[a] = !prefs[a];
    post(a, { enabled: prefs[a] });
    save();
    render();
    return;
  }
  if (a.startsWith('pt-') || a.startsWith('speed-')) {
    PlayerTools.action(a);
    return;
  }
  if (a.startsWith('usage-')) {
    Usage.action(a);
    return;
  }
  if (a === 'close') leave();
  else if (a === 'wide' && direct && opened) {
    show('watch');
    post('wide', { ru: language === 'ru' });
  } else if (a === 'quality' && direct && opened) show('quality');
  else if (a === 'lens') {
    prefs.lens = !prefs.lens;
    save();
    render();
  } else if (a === 'pip') {
    prefs.pipAuto = !prefs.pipAuto;
    save();
    post('pip', { auto: prefs.pipAuto });
    render();
  } else if (a === 'backup') {
    if(settingsIssue())return;
    prefs.backup = !prefs.backup;
    backupError = false;
    save();
    if (!prefs.backup) post('backup', { enabled: false });
    render();
  } else if (a === 'erase') show('erase');
  else if (a === 'confirmErase' && mode === 'erase') {
    clearing = true;
    render();
    post('clear');
  } else if (a.startsWith('height-') && mode === 'quality' && direct && opened && heights?.length > 1) {
    const height = Number(a.slice(7));
    if (height !== 0 && !heights.includes(height)) return;
    requestedHeight = height;
    PlayerTools.quality(height);
    post('quality', { id: streamID, height });
    show('watch');
    refresh();
  } else if (a.startsWith('source-') && mode === 'quality' && direct && opened) {
    const opt = direct.choices?.[Number(a.slice(7))],
      u = Address.https(opt?.url);
    if (!u || u.hostname !== direct.host) return;
    if (u.href === direct.url) {
      show('watch');
      return;
    }
    PlayerTools.quality(opt.height);
    NativeStream.forget();
    direct.url = u.href;
    requestedHeight = 0;
    NativeStream.start();
  } else if (a === 'sites') show('sites');
  else if (a==='lte' && net.meter) show('lte');
  else if (['settings', 'stats', 'stay', 'player', 'limit', 'language', 'themes', 'wifi'].includes(a)) show(a);
  else if (mode === 'language' && ['set-ru', 'set-en'].includes(a)) {
    prefs.language = language = a.slice(4);
    if (direct && opened)
      post('gestures', { ...prefs.gestures, id: streamID, step: prefs.player.step, ru: language === 'ru' });
    save();
    renderChrome();
    show('settings');
    refresh();
  } else if (mode === 'wifi' && profiles().some(([key]) => a === 'set-' + key)) {
    prefs.wifi = a.slice(4);
    Adaptive.reset();
    bufferGoal = 0;
    if (direct && opened) post('buffer', { id: streamID, seconds: 0 });
    save();
    post('wifi', { wifi: prefs.wifi });
    show('settings');
  } else if (a === 'why-player' && !direct) show('player');
  else if (a === 'startPlayer') {
    const u = candidate();
    if (u && u.href === selectedVideo?.url && media.id === selectedVideo.id) NativeStream.open(u.href, true);
    else render();
  } else if (a === 'return') NativeStream.returnToSite();
  else if (a === 'home') {
    if (direct) show('sites');
    else openPage(home(),null,false,0,true);
  } else if (a === 'resume') openPage(resume(), queueResume(last()),false,0,true);
  else if (a === 'back') {
    if (direct) NativeStream.returnToSite();
    else post('back');
  } else if (a === 'reload') {
    if (!direct && opened && committed && net.allowed && net.pathEpoch) {
      resumeRequest = null;
      post('reloadPage');
      show('watch');
    }
    else reopen();
  }
  else if (a === 'pinned' && direct && prefs.pinned) {
    if (opened) show('watch');
    else reopen();
  } else if (a === 'pin' && direct && prefs.remember && Address.stableVideo(direct.url)) {
    if (prefs.pinned) {
      direct.noProgress = true;
      post('checkpointOff', { id: streamID });
      Library.unpin(direct.url);
      NativeStream.forget();
    } else {
      prefs.pinned = { url: direct.url, time: Math.floor(direct.time), fromPage: direct.fromPage };
      direct.noProgress = false;
      save();
      saveProgress();
      const checkpoint = NativeStream.checkpoint();
      if (checkpoint) post('checkpointOn', { id: streamID, checkpoint });
    }
    render();
  } else if (a === 'cancel-recovery' && mode === 'gate') {
    closeViewing();
    Usage.endLens();
    PlayerTools.stop();
    direct = resumeRequest = null;
    opened = loading = false;
    reset();
    show('library');
  } else if (a === 'policy-use' && mode==='gate' && !direct && savedSitePolicy())
    openPage(openURL || resume(), {transient:true,manual:true,paused:true,url:openURL},false,0,true);
  else if (/^meter-[0-3]$/.test(a) && mode==='lte' && net.meter)
    post('meterPolicy',{mode:Number(a.slice(6)),revision:net.meter.revision});
  else if (a === 'permit' && net.costly) post('permit', { kind: net.kind, pathEpoch: net.pathEpoch });
  else if (a === 'allow-network' && mode === 'settings' && opened && net.allowed && !net.networkSession)
    post('networkSession',{kind:net.kind,pathEpoch:net.pathEpoch,...(direct ? {streamID} : {webSession,pageURL:openURL,episode})});
  else if (a === 'end-network' && ['settings','lte'].includes(mode) && (net.networkSession || (net.costly && net.allowed))) post('revoke');
  else if (a === 'mobile') {
    if(direct?.localID){show('stats');return;}
    if (net.costly && net.allowed) {
      show('gate');
      post('revoke');
    } else show('stats');
  } else if (a === 'ad') {
    prefs.block = !prefs.block;
    save();
    if (opened && !direct) reopen();
    else render();
  } else if (a === 'auto') {
    prefs.auto = !prefs.auto;
    save();
    render();
  } else if (a === 'remember') {
    prefs.remember = !prefs.remember;
    if (!prefs.remember) {
      prefs.last = {};
      delete prefs.pinned;
      previous = null;
      tracked = '';
      Library.clearHistory();
    }
    save();
    render();
  } else if (a === 'fill' && !direct && media && net.kind === 'wifi' && !net.costly) {
    post('command', { action: 'fill', id: media.id, target: fillTarget() });
    media.note = 'waitPlayer';
    refresh();
  } else if (a === 'seek' && media && previous) {
    post('command', { action: 'seek', id: media.id, time: previous.pos });
    previous = null;
    show('watch');
  } else if (a === 'videoTab' || a === 'webTab') {
    const raw = $('domain').value;
    inputMode = a === 'webTab' ? 'site' : 'video';
    render();
    $('domain').value = raw;
    $('sheet').scrollTop = 0;
    document.querySelector('#content [data-do="' + a + '"]').focus({preventScroll:true});
  } else if (a === 'add') addSource();
  else if (a.startsWith('cap-')) {
    prefs.limit = Number(a.slice(4));
    save();
    post('limit', { limit: prefs.limit });
    show('settings');
  } else if (a.startsWith('pick-')) {
    const h = catalog[Number(a.slice(5))]?.host;
    if (mode === 'sites' && h && !Sources.hidden(h)) choose(h);
  } else if (mode === 'sites' && inputMode === 'site' && /^site-\d+$/.test(a)) {
    const h = prefs.hosts[Number(a.slice(5))];
    if (h && !Sources.suppressed(h)) choose(h);
  }
}
function currentTheme() {
  return prefs.theme;
}
function paintSeason() {
  const root = document.documentElement;
  if (Preferences.themes.includes(prefs.theme)) root.dataset.theme = prefs.theme;
  document.documentElement.classList.toggle('new-year', prefs.newYear);
  document.documentElement.classList.toggle('winter', prefs.winter);
}
function renderChrome() {
  paintSeason();
  document.documentElement.lang = language;
  document.title = t('brand');
  navChrome();
  $('brand').innerHTML = icon('logo', 25) + t('brand');
  kadrNavigation.syncClose();
  $('close').dataset.do = 'close';
  delete $('nav').dataset.player;
  $('nav').innerHTML = [
    ['back', 'back', t('back')],
    ['pt-quick', 'clock', t('watchQuick') + ' · ' + t('watchSpeed') + ' · ' + t('playerSleepTimer')],
    ['quality', 'quality', t('quality')],
    ['stats', 'other', t('stats')],
    ['player', 'play', t('native')],
    ['why-player', 'play', t('noLink')],
    ['wide', 'wide', t('wide')],
    ['home', 'home', t('home')],
    ['reload', 'reload', t('reload')],
    ['settings', 'menu', t('settings')]
  ]
    .map(
      ([op, ico, title]) =>
        `<button data-do="${op}" aria-label="${title}" ${op === 'wide' ? 'title="' + t('wideHint') + '"' : ''} ${op === 'stats' ? 'id="signal"' : op === 'player' ? 'id="playButton" hidden' : op === 'why-player' ? 'id="whyPlayer" hidden' : ''}>${op === 'quality' ? '<span id="qualityLabel"></span>' : op === 'pt-quick' ? icon(ico,16) + '<span id="quickRate"></span>' : op === 'player' ? icon(ico,16) + t('native') : op === 'why-player' ? t('watchWhy') : icon(ico)}</button>`
    )
    .join('');
  refresh();
}
// Keep the panel's existing sample-expiry and counter cadence while active.
// An idle or hidden panel needs neither periodic callback. On visibility return
// expire any retained samples immediately (including time spent suspended).
const PanelPolling=(()=>{
  let expiry=null,counters=null;
  function expire(){
    const expired=Diagnostics.expire();
    if(media && sampleAge()>4200)refresh();
    else if(expired && mode==='stats')render();
  }
  function sync(){
    const visible=!document.hidden;
    const needExpiry=visible&&(!!media||Diagnostics.expiryPending());
    const needCounters=visible&&opened&&net.allowed&&!direct?.localID;
    if(needExpiry&&expiry===null)expiry=setInterval(()=>{
      expire();sync();
    },1000);
    else if(!needExpiry&&expiry!==null){clearInterval(expiry);expiry=null;}
    if(needCounters&&counters===null)counters=setInterval(()=>{
      if(!document.hidden&&opened&&net.allowed&&!direct?.localID)post('counters');
      sync();
    },2000);
    else if(!needCounters&&counters!==null){clearInterval(counters);counters=null;}
  }
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)expire();
    sync();
  });
  return {sync};
})();
renderChrome();
render();
document.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  const a = button?.dataset.do;
  if (a !== 'about-logo') AboutCredits.reset();
  if ((a === 'permit' || a === 'allow-network' || a === 'policy-use') && button.dataset.path !== String(net.pathEpoch ?? 0)) return;
  if ((a==='policy-use' || /^meter-[0-3]$/.test(a||'')) && button.dataset.revision!==String(net.meter?.revision)) return;
  if (a) action(a);
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'domain' && e.target.hasAttribute('aria-invalid')) {
    e.target.removeAttribute('aria-invalid');
    $('invalid').textContent = '';
  }
});
document.addEventListener('keydown', (e) => {
  if (e.repeat && (e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-do="about-logo"]')) e.preventDefault();
  if (e.key === 'Enter' && e.target.id === 'domain') action('add');
});
window.receive = event => {
  const result=channel.receive(event);
  PanelPolling.sync();
  return result;
};

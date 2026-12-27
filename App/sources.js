// Declarative source adapters. Never download executable code from a website.
const Sources = (() => {
  const catalog = [
    { name: 'Rezka', extra: true, host: 'rezka.fi', adapter: 'episodes' },
    { name: 'KinoGo', extra: true, host: 'kinogo.luxury' },
    {
      get name() {
        return t('mosfilm');
      },
      host: 'www.mosfilm.ru',
      path: '/cinema/'
    },
    { name: 'HDRezka', extra: true, host: 'act.hdrezka.inc', adapter: 'episodes', path: '/filmy/' },
    { name: 'Korean Film Archive', host: 'www.kmdb.or.kr', path: '/eng/main' }
  ];
  // Host-specific selectors are data, never scripts from a provider.
  function adapter(host) {
    const preset = catalog.find((s) => s.host === host);
    return preset?.adapter || 'html5';
  }
  const preset = (h) => catalog.find((s) => s.host === h);
  const metadata = (h) => prefs.sources?.items[h] || {};
  const alias = (h) => metadata(h).name || preset(h)?.name || h;
  const suppressed = (h) => !!preset(h)?.extra && !prefs.extraSites;
  function restore(extraOnly) {
    prefs.sources.hidden = prefs.sources.hidden.filter((h) => extraOnly ? !preset(h)?.extra : suppressed(h));
  }
  const hidden = (h) =>
    suppressed(h) || prefs.hosts.includes(h) || !!prefs.sources?.hidden.includes(h);
  const clean = (value) =>
    typeof value === 'string'
      ? value
          .slice(0, 72)
          .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ')
          .trim()
      : '';
  let editor = null,
    probe = null,
    serial = 0;
  function home(h) {
    if (!h) return '';
    return 'https://' + h + (metadata(h).path || preset(h)?.path || '/');
  }
  function init(raw) {
    editor = probe = null;
    prefs.extraSites = raw?.extraSites === true;
    const s = raw?.sources,
      items = {};
    for (const h of prefs.hosts) {
      const m = s?.items?.[h];
      if (m && typeof m === 'object')
        items[h] = {
          name: clean(m.name),
          path: Address.homePath(h, m.path) || '',
          pinned: m.pinned === true
        };
      if (m?.privateMode === true) items[h].privateMode = true;
      if (m?.loginHints === true) items[h].loginHints = true;
    }
    const removed = catalog
      .filter((s0) => Array.isArray(s?.hidden) && s.hidden.includes(s0.host))
      .map((s0) => s0.host);
    prefs.sources = { primary: prefs.hosts.includes(s?.primary) ? s.primary : '', items, hidden: removed };
    // Stable partition. Existing installations retain their exact order.
    prefs.hosts = ordered();
  }
  function ordered() {
    return [
      ...prefs.hosts.filter((h) => metadata(h).pinned),
      ...prefs.hosts.filter((h) => !metadata(h).pinned)
    ];
  }
  function primary() {
    return prefs.auto && !prefs.pinned && prefs.hosts.includes(prefs.sources?.primary) && !suppressed(prefs.sources.primary)
      ? prefs.sources.primary
      : '';
  }
  function pinMark() {
    return '<svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M6 4h12l-2 2v5l4 4H4l4-4V6zM12 15v6"/></svg>';
  }
  function list() {
    return prefs.hosts
      .map((h, i) => {
        if (suppressed(h)) return '';
        const name = alias(h),
          main = prefs.sources.primary === h;
        const detail = [name === h ? '' : h, main ? t('sourcesPrimary') : ''].filter(Boolean).join(' · ');
        return `<div class="row src-row">
        <button class="grow" data-do="site-${i}">${icon(h === prefs.host ? 'check' : 'globe', 19)}
          <span>${safe(name)}${detail ? `<small>${safe(detail)}</small>` : ''}</span>
          ${metadata(h).pinned ? `<i aria-label="${t('sourcesPinned')}" role="img">${pinMark()}</i>` : ''}</button>
        <button class="src-edit" data-do="src-edit-${i}" aria-label="${t('sourcesEdit')} · ${safe(name)}">${icon('menu', 18)}</button>
        <button class="src-remove" data-do="del-${i}" aria-label="${t('remove')} · ${safe(name)}">${icon('trash', 18)}</button>
      </div>`;
      })
      .join('');
  }
  function begin(h, remove) {
    if (!h || !prefs.hosts.includes(h)) return;
    editor = { host: h, remove, position: prefs.hosts.indexOf(h), initial: home(h) };
    probe = null;
    show('sourceEdit');
  }
  function group(pinned) {
    return prefs.hosts.filter((h) => h !== editor.host && !!metadata(h).pinned === pinned);
  }
  function locationText(position, total) {
    return t('sourcesPosition', { position: position + 1, total });
  }
  function render() {
    if (!editor || !prefs.hosts.includes(editor.host)) return button('src-cancel', t('cancel'));
    const h = editor.host,
      m = metadata(h);
    if (editor.remove) {
      return `<section class="src-editor"><h1>${t('sourcesRemoveSource')}</h1>
        <div class="card"><h2>${safe(alias(h))}</h2>${alias(h) !== h ? `<p>${safe(h)}</p>` : ''}</div>
        <p class="hint">${t('sourcesHistoryFavoritesAndWebsiteDataWillStay')}</p>
        ${button('src-confirm', t('remove'), 'secondary danger', 'trash')}
        ${button('src-cancel', t('cancel'))}</section>`;
    }
    const checkbox = (id, label, checked) => `<label class="row"><span>${label}</span>
      <input type="checkbox" id="src-${id}" ${checked ? 'checked' : ''}></label>`;
    const peers = group(!!m.pinned),
      at = (editor.position = prefs.hosts.filter((x) => !!metadata(x).pinned === !!m.pinned).indexOf(h));
    return `<section class="src-editor"><h1>${t('sourcesEditSource')}</h1>
      <div class="card source">
        <label>${t('sourcesName')}<input id="src-name" maxlength="72" autocomplete="off" value="${safe(m.name || '')}" placeholder="${safe(preset(h)?.name || h)}"></label>
        <label>${t('sourcesDomain')}<input id="src-host" type="url" value="${safe(h)}" autocapitalize="none" autocomplete="off" spellcheck="false" maxlength="160"></label>
        <label>${t('sourcesHomePage')}<input id="src-home" type="url" value="${safe(editor.initial)}" autocapitalize="none" autocomplete="off" spellcheck="false" maxlength="700"></label>
        <p>${t('sourcesUseAnHTTPSAddressOnThisDomain')}</p>
        ${button('src-probe', t('sourcesCheckDomain'), 'secondary', 'globe')}
        <p id="src-result" role="status">${t('sourcesOnlyTheSiteRootWithoutLoginData')}</p>
      </div>
      <div class="card list">
        ${checkbox('primary', t('sourcesPrimarySource'), prefs.sources.primary === h)}
        ${checkbox('private', t('sourcesTemporarySession'), m.privateMode === true)}
        ${checkbox('login', t('sourcesIOSPasswordHints'), m.loginHints === true)}
        ${checkbox('pin', t('sourcesPinToTop'), !!m.pinned)}
        <div class="row src-order"><span id="src-position" aria-live="polite">${locationText(at, peers.length + 1)}</span>
        ${button('src-up', icon('back', 18), 'src-arrow', '', ` aria-label="${t('sourcesMoveUp')}"${at ? '' : ' disabled'}`)}
        ${button('src-down', icon('next', 18), 'src-arrow', '', ` aria-label="${t('sourcesMoveDown')}"${at < peers.length ? '' : ' disabled'}`)}</div>
      </div>
      <p class="hint">${t('sourcesForLoginFormsOnThisDomainTap')}</p>
      <p class="hint">${t('sourcesATemporarySessionStartsSignedOutIts')}</p>
      <p class="hint">${t('sourcesAutoOpenUsesThePrimaryWebsiteS')}</p>
      <p id="src-error" class="danger" role="alert"></p>
      ${button('src-save', t('usageSave'), 'primary', 'check')}
      ${button('src-cancel', t('cancel'))}</section>`;
  }

  function move(step) {
    const peers = group($('src-pin').checked);
    const at = (editor.position =
      step === 0 ? 0 : Math.max(0, Math.min(peers.length, editor.position + step)));
    $('src-position').textContent = locationText(at, peers.length + 1);
    document.querySelector('[data-do="src-up"]').disabled = at === 0;
    document.querySelector('[data-do="src-down"]').disabled = at === peers.length;
  }
  function error(field, text) {
    $('src-error').textContent = text;
    const input = $('src-' + field);
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }
  function detach(h) {
    if (prefs.host === h) {
      if (!direct || direct.fromPage) {
        PlayerTools.stop();
        post('stop');
        opened = loading = false;
        direct = null;
        delete prefs.pinned;
        reset();
      }
      prefs.host = '';
      openURL = '';
      resumeRequest = null;
    }
    // Library entries still point to their own origins. Never move credentials,
    // page positions, or a previous resume request to the replacement domain.
    delete prefs.last[h];
  }
  function finish() {
    editor = probe = null;
    show('sites');
  }
  function commit() {
    const old = editor.host,
      s = prefs.sources;
    const h = editor.remove ? '' : Address.host($('src-host').value);
    const hosts = prefs.hosts.filter((x) => x !== old);
    const next = {
      primary: s.primary === old ? '' : s.primary,
      items: { ...s.items },
      hidden: [...s.hidden]
    };
    delete next.items[old];
    if (old !== h && preset(old) && !next.hidden.includes(old)) next.hidden.push(old);
    if (!editor.remove) {
      if (!h) return error('host', t('sourcesEnterADomainWithoutAPathSuch'));
      if (hosts.includes(h)) return error('host', t('sourcesThisDomainIsAlreadySaved'));
      const raw = $('src-home').value.trim();
      let value =
        raw === editor.initial ? (h === old ? metadata(old).path || '' : '') : Address.homePath(h, raw);
      if (value === null) return error('home', t('sourcesUseAPublicPageOnThisDomain'));
      const pinned = $('src-pin').checked;
      next.items[h] = { name: clean($('src-name').value), path: value, pinned };
      if ($('src-private').checked) next.items[h].privateMode = true;
      if (old === h && $('src-login').checked) next.items[h].loginHints = true;
      if ($('src-primary').checked) next.primary = h;
      const size = group(pinned).length;
      const offset = pinned ? 0 : hosts.length - size;
      hosts.splice(offset + Math.min(editor.position, size), 0, h);
      if (JSON.stringify({ ...prefs, hosts, sources: next }).length > 64000)
        return error('home', t('sourcesTooMuchDataShortenTheAddressOr'));
    }
    if (old !== h) detach(old);
    else if (
      prefs.host === h &&
      !direct &&
      opened &&
      ['privateMode', 'loginHints'].some((k) => !!metadata(h)[k] !== !!next.items[h][k])
    ) {
      post('stop');
      opened = loading = false;
      resumeRequest = null;
      reset();
    }
    prefs.hosts = hosts;
    prefs.sources = next;
    save();
    finish();
  }
  function check() {
    if (probe) return;
    const host = Address.host($('src-host').value);
    if (!host) return error('host', t('sourcesCheckTheDomain'));
    if (!net.allowed || net.kind === 'off' || net.kind === 'wait') {
      $('src-result').textContent = net.costly ? t('sourcesAllowMeteredDataFirst') : t('offline');
      return;
    }
    probe = { host, id: ++serial };
    document.querySelector('[data-do="src-probe"]').disabled = true;
    $('src-result').textContent = t('sourcesChecking') + host + '…';
    post('probe', { ...probe });
  }
  function receive(v) {
    if (!probe || probe.id !== v?.id || probe.host !== v.host) return;
    probe = null;
    if (!editor || editor.remove || mode !== 'sourceEdit' || !$('src-result')) return;
    document.querySelector('[data-do="src-probe"]').disabled = false;
    if (Address.host($('src-host').value) !== v.host) return;
    const n = v.status;
    const response =
      Number.isInteger(n) && n >= 100 && n < 600
        ? 'HTTP ' +
          n +
          ' · ' +
          (n < 300
            ? t('sourcesDomainResponded')
            : n < 400
              ? t('sourcesRedirectNotFollowed')
              : n === 405
                ? t('sourcesHEADUnsupported')
                : t('sourcesSiteReturnedAnError'))
        : t('sourcesNoResponse');
    $('src-result').textContent = v.host + ' · ' + response;
  }
  document.addEventListener('input', (e) => {
    if (!editor || editor.remove || mode !== 'sourceEdit' || !e.target.id?.startsWith('src-')) return;
    e.target.removeAttribute('aria-invalid');
    $('src-error').textContent = '';
    if (e.target.id === 'src-host') {
      $('src-login').disabled = Address.host(e.target.value) !== editor.host;
      $('src-result').textContent = '';
      if ($('src-home').value === editor.initial) $('src-home').value = '';
      if (Address.host(e.target.value) === editor.host && !$('src-home').value)
        $('src-home').value = editor.initial;
    }
  });
  document.addEventListener('change', (e) => {
    if (mode === 'sourceEdit' && editor && !editor.remove && e.target.id === 'src-pin') move(0);
  });
  function action(a) {
    const open = /^(del|src-edit)-(\d+)$/.exec(a);
    if (open && mode === 'sites') {
      begin(prefs.hosts[Number(open[2])], open[1] === 'del');
      return true;
    }
    if (!editor || !prefs.hosts.includes(editor.host) || mode !== 'sourceEdit') return false;
    if (a === 'src-cancel') finish();
    else if (a === 'src-confirm' && editor.remove) commit();
    else if (editor.remove) return false;
    else if (a === 'src-save') commit();
    else if (a === 'src-probe') check();
    else if (a === 'src-up' || a === 'src-down') move(a === 'src-up' ? -1 : 1);
    else return false;
    return true;
  }
  return { catalog, adapter, home, init, primary, list, render, action, receive, hidden, suppressed, restore };
})();
const catalog = Sources.catalog;
const home = () => Sources.home(prefs.host);

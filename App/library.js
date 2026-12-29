// Explicit collections remain available when automatic history is disabled.
const Library = (() => {
  const historyLimit = 120,
    favoriteLimit = 80,
    pageSize = 12;
  let history, favorites, queue, tab, limit, query, confirmation, message, view, sort, filter;
  let readOnly = false, toolsOpen = false;
  const blocked = new Set();
  const host = (e) => Address.https(e.url)?.hostname || '';
  const page = (e) => e.kind + '|' + e.url;
  const key = (e) => page(e) + '|' + (e.episode || '');
  function indexOf(list, e) {
    const target = key(e);
    return list.findIndex((item) => key(item) === target);
  }
  const pinned = (e) => e.kind === 'video' && prefs.pinned?.url === e.url;
  const clean = (s) =>
    typeof s === 'string'
      ? s
          .slice(0, 120)
          .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      : '';
  const privateTitle = (s) => /https?:\/\/|[?&]\S+=/i.test(s);
  const stamp = (n) => (Number.isSafeInteger(n) && n > 0 && n < 8640000000000000 ? n : 0);
  function normalize(raw) {
    if (!raw || !['video', 'site'].includes(raw.kind)) return;
    const u = Address.https(raw.url);
    if (!u || u.search) return;
    const kind = raw.kind,
      url = kind === 'video' ? Address.stableVideo(raw.url) : Address.bookmark(u);
    if (!url || url !== u.href) return;
    const title =
      typeof raw.title !== 'string' || privateTitle(raw.title) || raw.title === u.hostname
        ? ''
        : clean(raw.title);
    const episode = typeof raw.episode === 'string' ? episodeID(raw.episode) : '',
      duration = Math.floor(seconds(raw.duration)),
      pos = Math.floor(seconds(raw.pos));
    const type = episode
      ? 'series'
      : kind === 'video'
        ? 'video'
        : ['movie', 'series'].includes(raw.type)
          ? raw.type
          : '';
    const poster =
      typeof raw.poster === 'string' && raw.poster.length <= 512 ? Posters.clean(raw.poster, url) : '';
    return {
      kind,
      url,
      title,
      episode,
      duration,
      pos: raw.watched === true || (duration && pos >= duration) ? 0 : pos,
      type,
      poster,
      watched: raw.watched === true,
      lastViewed: stamp(raw.lastViewed),
      renamed: !!title && raw.renamed === true
    };
  }
  const lists = () => [history, favorites, queue];
  const current = () => (tab === 'history' ? history : tab === 'favorites' ? favorites : queue);
  const find = (e) =>
    history[indexOf(history, e)] || favorites[indexOf(favorites, e)] || queue[indexOf(queue, e)];
  function begin() {
    blocked.clear();
  }
  const suppressed = (e) => !!e && typeof e.url === 'string' && blocked.has(key(e));
  function reset() {
    readOnly = false;
    begin();
    history = [];
    favorites = [];
    queue = [];
    view = [];
    tab = 'history';
    toolsOpen = false;
    sort = 'recent';
    filter = 'all';
    query = message = '';
    limit = pageSize;
    confirmation = null;
  }
  function persist() {
    if (readOnly) return;
    post('library', { data: JSON.stringify({ v: 1, history, favorites, later: queue }) });
  }
  function entries(raw, max, state) {
    const list = [];
    const seen = new Set();
    if (Array.isArray(raw))
      for (const item of raw.slice(0, max)) {
        const e = normalize(item);
        if (!e) {
          if (state) state.incomplete = true;
          continue;
        }
        const id = key(e);
        if (seen.has(id)) continue;
        seen.add(id);
        list.push(e);
      }
    return list;
  }
  function decode(raw) {
    if (typeof raw !== 'string' || !raw.length || raw.length > 1000000) return null;
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
    // Never replace a newer schema with an older recovery copy.
    if (Number.isInteger(data?.v) && data.v > 1) return 'newer';
    if (data?.v !== 1) return null;
    const snapshot = { data: {}, incomplete: false };
    for (const [name, max] of [
      ['history', historyLimit],
      ['favorites', favoriteLimit],
      ['later', favoriteLimit]
    ]) {
      const list = name === 'later' && data.later === undefined ? [] : data[name];
      if (!Array.isArray(list) || list.length > max) return null;
      snapshot.data[name] = entries(list, max, snapshot);
    }
    // A previously accepted URL may now fail the address policy. Keep valid
    // entries visible without ever replacing the original file with a subset.
    return snapshot;
  }
  function init(raw, copy = '', unavailable = false) {
    reset();
    if (unavailable && !raw && !copy) {
      readOnly = true;
      return 'libraryDamaged';
    }
    if (!raw && !copy && prefs.remember) {
      const initial = Object.values(prefs.last)
        .reverse()
        .map((e) => ({ ...e, kind: 'site' }));
      if (prefs.pinned) initial.unshift({ kind: 'video', url: prefs.pinned.url, pos: prefs.pinned.time });
      history = entries(initial, historyLimit);
      if (history.length) persist();
      return;
    }
    if (!raw && !copy) return;
    const primary = decode(raw);
    const backup = raw === copy ? primary : decode(copy);
    const preferCopy = primary?.incomplete && backup?.data && !backup.incomplete;
    const snapshot = primary && primary !== 'newer' && !preferCopy ? primary : backup;
    if (!snapshot || snapshot === 'newer') {
      readOnly = true;
      return 'libraryDamaged';
    }
    const { data, incomplete } = snapshot;
    readOnly = unavailable || incomplete || primary?.incomplete || backup?.incomplete || primary === 'newer' || backup === 'newer' ||
      (!!raw && !primary) || (!!copy && !backup);
    favorites = data.favorites;
    queue = data.later;
    if (prefs.remember) history = data.history;
    else {
      favorites = favorites.map((e) => withoutPosition(e, e.watched));
      queue = queue.map((e) => withoutPosition(e, e.watched));
    }
    if (readOnly) return 'libraryDamaged';
    if (!primary || raw !== copy) post('library', { data: primary ? raw : copy });
    if (!primary) return 'libraryRecovered';
  }
  function withoutPosition(e, watched = false) {
    return { ...e, pos: 0, duration: 0, lastViewed: 0, watched };
  }
  function replace(e) {
    for (const list of lists()) {
      const i = indexOf(list, e);
      if (i >= 0) list[i] = e;
    }
  }
  function restorePosition(data, pos, watched) {
    if (readOnly || suppressed(data)) return false;
    const index = indexOf(history, data);
    if (index < 0) return true; // An existing bookmark can predate library tracking.
    const old = history[index];
    if (
      old.url !== data.url ||
      old.lastViewed > data.time ||
      (old.duration && Math.abs(old.duration - data.duration) > 4)
    )
      return false;
    const updated = {
      ...old,
      pos,
      watched,
      duration: Math.floor(data.duration),
      lastViewed: Math.floor(data.time)
    };
    replace(updated);
    history[index] = updated;
    persist();
    return true;
  }
  function record(raw) {
    if (readOnly) return;
    if (!prefs.remember) return;
    const e = normalize(raw);
    if (!e || suppressed(e)) return;
    const fav = indexOf(favorites, e);
    if (e.kind === 'video' && !pinned(e) && fav < 0) return;
    const i = indexOf(history, e),
      old = find(e);
    if (old) {
      if (!e.title || old.renamed) e.title = old.title;
      e.renamed = old.renamed;
      e.poster ||= old.poster;
      e.type ||= old.type;
      if (!e.duration) {
        e.duration = old.duration;
        if (!e.pos) e.pos = old.pos;
      }
      if (!e.pos && old.watched) e.watched = true;
      if (
        i === 0 &&
        old.url === e.url &&
        old.title === e.title &&
        old.duration === e.duration &&
        e.type === old.type &&
        e.watched === old.watched &&
        old.poster === e.poster &&
        (old.pos === e.pos || (old.pos && e.pos && Math.abs(old.pos - e.pos) < 5))
      )
        return;
    }
    e.lastViewed = Date.now();
    replace(e);
    if (i >= 0) history.splice(i, 1);
    history.unshift(e);
    if (history.length > historyLimit) history.pop();
    persist();
  }
  function clearHistory() {
    suppressHistory(null);
    for (const e of history) blocked.add(key(e));
    const current = normalize(currentLibraryEntry());
    if (current) blocked.add(key(current));
    // Turning off tracking must not erase explicit statuses in the saved lists.
    const clear = (e) => withoutPosition(e, !prefs.remember && e.watched);
    history = [];
    favorites = favorites.map(clear);
    queue = queue.map(clear);
    confirmation = null;
    query = '';
    if (Object.keys(prefs.last).length || prefs.pinned) {
      prefs.last = {};
      delete prefs.pinned;
      save();
    }
    persist();
  }
  function forget(matches) {
    history = history.filter((e) => {
      if (!matches(e)) return true;
      blocked.add(key(e));
      return false;
    });
    for (const list of [favorites, queue])
      list.forEach((e, i) => {
        if (matches(e)) list[i] = withoutPosition(e, e.watched);
      });
    confirmation = null;
    persist();
  }
  function unpin(url) {
    forget((e) => e.kind === 'video' && e.url === url);
  }
  function forgetHost(h) {
    forget((e) => e.kind === 'site' && host(e) === h);
  }
  function resetPosition(e, remove = false, watched = false) {
    blocked.add(key(e));
    suppressHistory(e);
    if (remove) history = history.filter((row) => key(row) !== key(e));
    const next = remove ? withoutPosition(e) : { ...e, pos: 0, watched };
    replace(next);
    const h = host(e),
      last = prefs.last[h];
    if (pinned(e)) {
      if (remove) delete prefs.pinned;
      else prefs.pinned.time = 0;
      save();
    } else if (e.kind === 'site' && last && key({ ...last, kind: 'site' }) === key(e)) {
      if (remove) delete prefs.last[h];
      else last.pos = 0;
      save();
    }
    persist();
  }
  function toggle(e, list = favorites) {
    const i = indexOf(list, e);
    if (i >= 0) list.splice(i, 1);
    else if (list.length >= favoriteLimit) {
      message = t('libraryThisListHas80EntriesRemoveOne');
      return false;
    } else list.unshift(prefs.remember ? e : withoutPosition(e, e.watched));
    persist();
    return true;
  }
  function hasLater(entry) {
    const e = normalize(entry);
    return !!e && indexOf(queue, e) >= 0;
  }
  function later(entry) {
    const e = normalize(entry);
    if (readOnly || !e || e.kind !== 'site') return false;
    return toggle(find(e) || e, queue);
  }
  function title(e) {
    if (e.title) return e.title;
    if (e.kind === 'video') return host(e);
    let slug = Address.https(e.url)?.pathname.split('/').filter(Boolean).pop() || '';
    try {
      slug = decodeURIComponent(slug);
    } catch {}
    slug = slug
      .replace(/\.[a-z\d]{1,5}$/i, '')
      .replace(/^\d+-/, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    if (!slug || /^[a-z0-9]{24,}$/i.test(slug) || /^(master|index|video|playlist)$/i.test(slug))
      return host(e);
    return slug.slice(0, 1).toUpperCase() + slug.slice(1, 80);
  }
  const heart = `<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 21 4.4 13.6C-2 7.1 5.8-.8 12 5.6c6.2-6.4 14 1.5 7.6 8Z"/></svg>`;
  const track = (e) =>
    e.pos && e.duration
      ? `<span class="lib-progress" aria-hidden="true"><i style="width:${(100 * e.pos) / e.duration}%"></i></span>`
      : '';
  function info(e) {
    const watched = e.watched
      ? t('libraryWatched')
      : e.duration > e.pos
        ? t('libraryLeft') + clock(e.duration - e.pos)
        : e.pos
          ? clock(e.pos)
          : '';
    const date = viewedDate(e);
    return [episodeLabel(e.episode), watched, date].filter(Boolean).join(' · ');
  }
  function viewedDate(e) {
    return e.lastViewed
      ? new Date(e.lastViewed).toLocaleDateString(t('localeCode'), {
          day: 'numeric',
          month: 'short',
          year: 'numeric'
        })
      : '';
  }
  function cover(e) {
    const label = title(e),
      initials = label
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => Array.from(s)[0] || '')
        .join('')
        .toUpperCase();
    let hue = 0;
    for (const c of label) hue = (hue * 31 + c.codePointAt(0)) % 360;
    return `<span class="lib-cover" aria-hidden="true" style="--cover-hue:${hue}">${safe(initials)}${Posters.image(e)}</span>`;
  }
  function favoriteButton(e, i) {
    if (readOnly) return '';
    const active = indexOf(favorites, e) >= 0;
    const label = active ? t('libraryRemoveFavorite') : t('libraryAddToFavorites');
    return button(
      'lib-fav-' + i,
      heart,
      'lib-heart',
      '',
      ` aria-label="${label} · ${safe(title(e))}" aria-pressed="${active}"`
    );
  }
  // Local illustration. No cover requests for an empty library.
  const auditorium = `<svg class="lib-sky auditorium" aria-hidden="true" focusable="false"
      viewBox="0 0 400 260" preserveAspectRatio="xMaxYMid slice">
    <defs>
      <linearGradient id="dusk" x2="0" y2="1">
        <stop stop-color="#173858"/><stop offset=".56" stop-color="#c66978"/><stop offset="1" stop-color="#ffd292"/>
      </linearGradient>
      <g id="seat"><rect width="41" height="46" rx="12" fill="#713a54"/><path d="M3 22V12Q3 3 13 3H28Q38 3 38 12V22" stroke="#d37b81" fill="none" stroke-width="2"/></g>
    </defs>
    <path fill="#12212d" d="M0 0H400V260H0Z"/>
    <path fill="#53354a" d="M352 0h48v222h-42l23-87Q351 71 352 0"/>
    <path fill="#90465a" d="M369 0h13l5 125Q370 58 369 0"/>
    <path fill="#ffca87" d="M376 123h24v6h-24Z"/>
    <rect x="152" y="34" width="202" height="128" rx="5" fill="url(#dusk)" stroke="#f9dbab" stroke-width="3"/>
    <circle cx="301" cy="88" r="26" fill="#ffe7a1"/>
    <path fill="#6f536f" d="M154 119l71-43 65 49 62-28v63H154Z"/>
    <path fill="#283c55" d="M154 121l51-23 56 33 65-22 26 9v42H154Z"/>
    <path fill="#172a3a" d="M155 140l63-13 51 14 83-16v35H155Z"/>
    <path fill="#fff5cf" d="M260 57l2 5 5 1-5 2-2 5-1-5-5-2 5-1ZM332 67l1 4 4 1-4 1-1 4-1-4-4-1 4-1Z"/>
    <path fill="#fff2bb" opacity=".12" d="M0 0L350 35v126L0 16Z"/>
    <g transform="translate(171 177)">
      <use href="#seat"/><use href="#seat" x="45"/><use href="#seat" x="90"/><use href="#seat" x="135"/><use href="#seat" x="180"/>
    </g>
    <g transform="translate(196 204) scale(1.24)">
      <use href="#seat"/><use href="#seat" x="45"/><use href="#seat" x="90"/><use href="#seat" x="135"/>
    </g>
  </svg>`;
  function hero(entry) {
    const i = entry ? view.push(entry) - 1 : -1;
    const resume = entry && entry.pos;
    const caption = entry
      ? resume
        ? t('libraryContinueWatching')
        : t('libraryRecentlyOpened')
      : t('libraryWelcome');
    const name = entry ? safe(title(entry)) : t('libraryWhatSOnTonight');
    const elapsed = entry?.pos ? clock(entry.pos) : '';
    const total = entry?.duration ? clock(entry.duration) : '';
    const timing = [elapsed, total].filter(Boolean).join(' / ');
    const meta = entry ? [episodeLabel(entry.episode), host(entry)].filter(Boolean).join(' · ') : '';
    return `<div class="lib-hero${entry ? ' lib-feature' : ''}"${query.trim() ? ' hidden' : ''}>
      ${entry ? coastline + cover(entry) : auditorium}
      <div class="lib-caption">${caption}</div><h2 dir="auto">${name}</h2>
      <p>${entry ? safe(meta) : t('libraryOpenAWebsiteOrPasteAVideo')}</p>
      ${entry ? `<div class="lib-timeline">${track(entry)}<span>${entry.watched ? t('libraryWatched') : timing}</span></div>` : ''}
      <div class="lib-actions">${
        entry
          ? button('lib-open-' + i, resume ? t('libraryResume') : t('libraryOpen'), 'lib-play', 'play') +
            favoriteButton(entry, i)
          : button('sites', t('pick'), 'lib-play', 'plus')
      }</div></div>`;
  }

  const more =
    '<svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
  function row(e) {
    const i = view.push(e) - 1;
    const state = e.watched ? t('libraryWatched') : e.pos ? t('libraryStarted') :
      tab === 'later' ? t('libraryLaterTab') : '';
    const label = `${cover(e)}<span class="lib-meta"><b dir="auto">${safe(title(e))}</b><small>${safe(host(e))}</small>
      <small>${state ? '<strong>'+state+'</strong>' : ''}${safe([episodeLabel(e.episode), e.pos ? clock(e.pos) : '',viewedDate(e)].filter(Boolean).join(' · '))}</small>${track(e)}</span>`;
    return `<div class="lib-item">${button('lib-open-' + i, label, 'lib-open')}${favoriteButton(e, i)}
      ${readOnly ? '' : button('lib-edit-' + i, more, 'muted', '', ` aria-label="${t('sourcesEdit')} · ${safe(title(e))}"`)}</div>`;
  }
  function dialog() {
    const { op, e, i } = confirmation;
    if (op === 'edit')
      return `<div class="lib-dialog"><h1>${t('libraryDetails')}</h1>
      <p class="break">${safe(host(e))} · ${safe(episodeLabel(e.episode))}</p>
      <label>${t('libraryTitle')}<input id="lib-title" maxlength="120" autocomplete="off" value="${safe(title(e))}"></label>
      <p role="alert" class="danger" id="lib-error"></p>
      ${button('lib-rename', t('librarySaveTitle'), 'primary', 'check')}
      ${e.kind === 'site' ? button('lib-toggle-later', hasLater(e) ? t('libraryRemoveFromWatchLater') : t('libraryWatchLater'), 'secondary', 'clock') : ''}
      ${button('lib-watched', e.watched ? t('libraryMarkUnwatched') : t('libraryMarkWatched'), 'secondary', 'check')}
      ${e.pos ? button('lib-reset', t('libraryResetPosition'), 'secondary', 'reload') : ''}
      ${tab === 'history' ? button('lib-remove-' + i, t('libraryRemoveFromHistory'), 'secondary danger', 'trash') : ''}
      ${button('lib-cancel', t('cancel'))}</div>`;
    const prompt =
      op === 'clear'
        ? t('libraryClearHistory')
        : op === 'remove'
          ? t('libraryRemovePrompt')
          : t('librarySaveVideoLink');
    const detail =
      op === 'save'
        ? t('libraryOnlySavePublicURLsOnThisIPhone')
        : t('libraryPlaybackPositionsAndWatchedStatesWillBe');
    return `<div class="lib-dialog"><h1>${prompt}</h1>${e ? `<h2 class="break">${safe(title(e))}</h2><p class="break">${safe(host(e))}</p>` : ''}
      <p>${detail}</p>${button('lib-confirm', op === 'save' ? t('libraryAddToFavorites') : t('libraryDelete'), op === 'save' ? 'primary' : 'secondary danger')}
      ${button('lib-cancel', t('cancel'))}</div>`;
  }
  function list() {
    return (query==='42'?'<p class="hint" id="answer42">'+t('answer42')+'</p>':'')+results();
  }
  function results() {
    const recent = tab === 'history',
      needle = query.trim().toLowerCase();
    const matching = current().filter(
      (e) =>
        (filter === 'all' || filter === e.type) &&
        (!needle || [title(e), host(e), e.episode, info(e)].join(' ').toLowerCase().includes(needle))
    );
    matching.sort((a, b) =>
      sort === 'title' ? title(a).localeCompare(title(b), language) : b.lastViewed - a.lastViewed
    );
    if (!matching.length) {
      const text =
        needle || filter !== 'all'
          ? t('libraryNoMatches')
          : recent
            ? prefs.remember
              ? t('libraryMoviesAndEpisodesYouOpenWillAppear')
              : t('libraryHistoryIsOffInSettings')
            : tab === 'later'
              ? t('libraryOpenSettingsOnAMoviePageAnd')
              : t('libraryTapTheHeartNextToATitle');
      return `<div class="lib-empty">${tab === 'favorites' ? heart : icon('clock', 25)}<p>${text}</p></div>`;
    }
    // Only an exact page identity and explicit season/episode permit grouping.
    const groups = new Map();
    for (const e of matching) {
      const id = e.kind === 'site' && e.episode ? page(e) : key(e);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(e);
    }
    let html = '',
      left = limit;
    for (const entries of groups.values()) {
      if (left <= 0) break;
      const cards = entries.slice(0, left).map(row).join('');
      left -= entries.length;
      html +=
        entries.length > 1
          ? `<section class="lib-series"><h2>${t('libraryEpisodes')} · ${entries.length}</h2>${cards}</section>`
          : cards;
    }
    return `<div class="lib-list">${html}</div>
      ${matching.length > limit ? button('lib-more', t('libraryShowMore')) : ''}
      ${!readOnly && recent && !needle && filter === 'all' ? button('lib-clear', t('libraryClearAction'), 'lib-clear', 'trash') : ''}`;
  }
  function select(id, label, options, value) {
    return `<select id="lib-${id}" aria-label="${label}">${options.map(([k, n]) => '<option value="' + k + '"' + (k === value ? ' selected' : '') + '>' + n + '</option>').join('')}</select>`;
  }
  const custom = () => filter !== 'all' || sort !== 'recent';
  const toolsLabel = () => t('libraryFilters') + (custom() ? ' · ' + t('libraryFiltered') : '');
  function render() {
    if (confirmation) return dialog();
    view = [];
    const live = normalize(currentLibraryEntry());
    const featured =
      live && !suppressed(live) ? find(live) || live : history.find((e) => e.pos && !e.watched) || history[0];
    const items = current(),
      search = t('librarySearchByTitleOrWebsite');
    const segment = (id, name) =>
      button('lib-' + id, name, id === tab ? 'active' : '', '', ` aria-pressed="${id === tab}"`);
    const types = [
      ['all', t('libraryAllTypes')],
      ['movie', t('libraryMovies')],
      ['series', t('librarySeries')],
      ['video', t('libraryVideos')]
    ].filter(([id]) => id === 'all' || items.some((e) => e.type === id));
    if (!types.some(([id]) => id === filter)) filter = 'all';
    return `<div class="lib-page">
      <div class="lib-top"><h1>${t('libraryHeading')}</h1>
        ${featured ? button('sites', '', 'circle', 'plus', ' aria-label="' + t('pick') + '"') : ''}
      </div>
      ${libraryNotice ? '<p class="warning" role="status">' + t(libraryNotice) + '</p>' : ''}
      ${hero(featured)}
      ${button('movie-list', t('movieTitle'), 'secondary', 'play')}
      ${message ? `<p class="warning" role="alert">${message}</p>` : ''}
      <div class="segmented">${segment('history', t('libraryHistory'))}${segment('favorites', t('libraryFavorites'))}${segment('later', t('libraryLaterTab'))}</div>
      ${
        items.length || query
          ? `<div class="lib-find"><input id="lib-search" type="search" maxlength="80" autocomplete="off" aria-label="${search}" placeholder="${t('librarySearchShort')}" value="${safe(query)}">
        <button data-do="lib-filters" id="lib-filters" class="${custom() ? 'lib-filter-on' : ''}" aria-controls="lib-options" aria-expanded="${toolsOpen}" aria-label="${toolsLabel()}">
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
            <path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>
          </svg>
        </button></div>
        <div class="lib-tools" id="lib-options"${toolsOpen ? '' : ' hidden'}>${select(
          'sort',
          t('librarySort'),
          [
            ['recent', t('libraryLastViewed')],
            ['title', t('librarySortByTitle')]
          ],
          sort
        )}
        ${types.length > 1 ? select('filter', t('libraryType'), types, filter) : ''}</div>`
          : ''
      }
      <div id="lib-list">${list()}</div></div>`;
  }
  let savedScroll = 0;
  function cancelDialog() {
    confirmation = null;
    message = '';
  }
  function redraw() {
    const active = document.activeElement?.dataset.do;
    const leaving = !!$('content').querySelector('.lib-dialog');
    if (confirmation && !leaving) savedScroll = $('sheet').scrollTop;
    $('content').innerHTML = Updates.banner() + render();
    decorateHeading();
    if (confirmation) $('sheet').scrollTop = 0;
    else if (leaving) $('sheet').scrollTop = savedScroll;
    if (active)
      $('content')
        .querySelectorAll('button')
        .forEach((b) => {
          if (b.dataset.do === active) b.focus({ preventScroll: true });
        });
  }
  function action(a) {
    if (!a.startsWith('lib-')) return false;
    if (mode !== 'library') return true;
    if (readOnly && /^lib-(fav-|edit-|clear$|confirm$)/.test(a)) return true;
    message = '';
    if (a === 'lib-filters' && $('lib-options')) {
      toolsOpen = !toolsOpen;
      $('lib-options').hidden = !toolsOpen;
      $('lib-filters').setAttribute('aria-expanded', String(toolsOpen));
      return true;
    }
    if (a === 'lib-cancel') confirmation = null;
    else if (confirmation?.op === 'edit') {
      const { e: selected, i } = confirmation;
      const e = find(selected);
      if (!e) {
        cancelDialog();
        redraw();
        return true;
      }
      if (a === 'lib-remove-' + i && tab === 'history') {
        confirmation = { op: 'remove', e };
        redraw();
        return true;
      }
      if (a === 'lib-rename') {
        const title = clean($('lib-title').value);
        if (!title || privateTitle(title)) {
          $('lib-error').textContent = t('libraryEnterATitleWithoutLinks');
          return true;
        }
        replace({ ...e, title, renamed: true });
        persist();
      } else if (a === 'lib-toggle-later') later(e);
      else if (a === 'lib-reset' || a === 'lib-watched')
        resetPosition(e, false, a === 'lib-watched' && !e.watched);
      else return true;
      confirmation = null;
    } else if (a === 'lib-confirm' && confirmation) {
      const { op, e } = confirmation;
      if (op === 'clear') clearHistory();
      if (op === 'remove') resetPosition(e, true);
      if (op === 'save') toggle(e);
      confirmation = null;
    } else if (confirmation) return true;
    else if (a === 'lib-clear') confirmation = { op: 'clear' };
    else if (a === 'lib-history' || a === 'lib-favorites' || a === 'lib-later') {
      toolsOpen = false;
      tab = a.slice(4);
      filter = 'all';
      limit = pageSize;
      query = '';
    } else if (a === 'lib-more') limit += pageSize;
    else {
      const match = /^lib-(open|fav|edit)-(\d+)$/.exec(a);
      const selected = match && view[+match[2]];
      if (!selected) return true;
      // Playback can update the order while the user is browsing. Resolve
      // against the snapshot they saw, then use the latest matching position.
      const e = history[indexOf(history, selected)] || selected;
      if (match[1] === 'open') {
        openLibraryEntry({ ...e });
        return true;
      }
      if (match[1] === 'edit') confirmation = { op: 'edit', e, i: +match[2] };
      else if (e.kind === 'video' && indexOf(favorites, e) < 0) confirmation = { op: 'save', e };
      else toggle(e);
    }
    redraw();
    const target = $('content').querySelector('[data-do="' + a + '"]');
    if (a.startsWith('lib-fav-') && target) target.classList.add('lib-pulse');
    if (a === 'lib-confirm') $('content').querySelector('#lib-list')?.classList.add('lib-updated');
    return true;
  }
  document.addEventListener('change', (event) => {
    if (mode !== 'library' || confirmation) return;
    if (event.target.id === 'lib-sort') sort = event.target.value;
    else if (event.target.id === 'lib-filter') filter = event.target.value;
    else return;
    $('lib-filters').classList.toggle('lib-filter-on', custom());
    $('lib-filters').setAttribute('aria-label', toolsLabel());
    updateList();
  });
  function updateList() {
    limit = pageSize;
    const hero = $('content').querySelector('.lib-hero');
    hero.hidden = !!query.trim();
    view.length = hero.querySelector('[data-do^="lib-open-"]') ? 1 : 0;
    $('lib-list').innerHTML = list();
  }
  document.addEventListener('input', (event) => {
    if (event.target.id !== 'lib-search' || mode !== 'library') return;
    query = event.target.value.slice(0, 80);
    updateList();
  });
  reset();
  return {
    init,
    render,
    action,
    record,
    restorePosition,
    reset,
    clearHistory,
    forgetHost,
    unpin,
    cancelDialog,
    later,
    hasLater,
    begin,
    suppressed
  };
})();

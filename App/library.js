// Explicit collections remain available when automatic history is disabled.
const Library = (() => {
  const historyLimit = 120,
    favoriteLimit = 80,
    pageSize = 12;
  let history, favorites, queue, tab, limit, query, confirmation, message, view, sort, filter;
  let readOnly = false;
  const blocked = new Set();
  const host = (e) => Address.https(e.url)?.hostname || '';
  const page = (e) => e.kind + '|' + e.url.split('#')[0];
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
    if (unavailable) {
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
    const snapshot = primary || decode(copy);
    if (!snapshot || snapshot === 'newer') {
      readOnly = true;
      return 'libraryDamaged';
    }
    const { data, incomplete } = snapshot;
    readOnly = incomplete;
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
  const landscape = `<svg class="lib-sky" aria-hidden="true" viewBox="0 0 380 255" preserveAspectRatio="xMaxYMin slice">
    <defs><linearGradient id="lib-dusk" x2="0" y2="1"><stop stop-color="#6dd6ca"/><stop offset="1" stop-color="#ffd590"/></linearGradient></defs>
    <circle cx="302" cy="69" r="36" fill="url(#lib-dusk)"/>
    <g fill="#b7fff1"><circle cx="207" cy="24" r="1"/><circle cx="234" cy="66" r="1.5"/><circle cx="258" cy="39" r="1"/><circle cx="362" cy="21" r="1.5"/><circle cx="347" cy="51" r="1"/><circle cx="329" cy="14" r="1"/></g>
    <path d="M80 90 150 60 233 102 278 78 292 85 339 52 380 72V255H0Z" fill="#387b7d"/>
    <path d="M0 80 115 55 256 125 334 95 380 84V255H0Z" fill="#285265"/>
    <path d="M0 110 165 86 305 147 380 118V255H0Z" fill="#1e3a50"/>
    <path d="M0 176 198 136 254 161 326 128 380 96V255H0Z" fill="#102638"/>
    <path d="m313 138 7-20 7 20m-19 8 12-20 12 20m3-22 8-27 8 27m-19 8 11-20 12 20m-3-18 9-32 9 32m-22 9 13-27 13 27" fill="#102638"/>
    <g class="winter-valley">
      <path fill="#b2d8f3" d="M203 117l75-39 14 7 47-33 41 20v13l-39-22-12 16-2-8-35 22-14-7z"/>
      <path fill="#bad8ea" d="M312 133l8-15 6 14-6-6zm22-15 9-21 7 20-7-10zm17-20 10-26 9 26-10-13z"/>
      <path fill="#86aaca" d="M193 216Q268 154 380 159V255H193Z"/>
      <path fill="#d4e9f6" d="M241 198q71-53 139-43v9q-77-7-139 34"/>
      <path fill="#203549" d="M278 166v-30l22-16 23 16v30z"/>
      <path fill="#81afcd" d="M273 137l27-22 29 22-7 2-22-16-22 17z"/>
      <path fill="#ffdc8e" d="M285 142h8v9h-8zm23 0h8v9h-8zm-12 12h8v12h-8z"/>
      <g fill="#fff"><circle cx="335" cy="39" r="2"/><circle cx="373" cy="108" r="2"/><circle cx="309" cy="102" r="1.5"/><circle cx="246" cy="54" r="2"/></g>
    </g>
  </svg>`;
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
    const date = e.lastViewed
      ? new Date(e.lastViewed).toLocaleDateString(t('localeCode'), {
          day: 'numeric',
          month: 'short',
          year: 'numeric'
        })
      : '';
    return [episodeLabel(e.episode), watched, date].filter(Boolean).join(' · ');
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
    return `<span class="lib-cover" aria-hidden="true" style="background:hsl(${hue},36%,25%)">${safe(initials)}${Posters.image(e)}</span>`;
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
  function hero(entry) {
    const i = entry ? view.push(entry) - 1 : -1;
    const resume = entry && entry.pos;
    const caption = entry
      ? resume
        ? t('libraryContinueWatching')
        : t('libraryRecentlyOpened')
      : t('libraryWelcome');
    const name = entry ? safe(title(entry)) : t('libraryWhatSOnTonight');
    return `<div class="lib-hero">${entry ? cover(entry) : landscape}
      <div class="lib-caption">${caption}</div><h2 dir="auto">${name}</h2>
      <p>${entry ? safe(host(entry)) : t('libraryOpenAWebsiteOrPasteAVideo')}</p>
      ${entry ? `<div class="lib-info">${safe(info(entry))}</div>${track(entry)}` : ''}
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
    const label = `${cover(e)}<span class="lib-meta"><b dir="auto">${safe(title(e))}</b><small>${safe(host(e))}</small>
      <small>${safe(info(e))}</small>${track(e)}</span>`;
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
      <div class="lib-top"><h1>${t('libraryHeading')}</h1></div>
      ${libraryNotice ? '<p class="warning" role="status">' + t(libraryNotice) + '</p>' : ''}
      ${hero(featured)}
      ${message ? `<p class="warning" role="alert">${message}</p>` : ''}
      <div class="segmented">${segment('history', t('libraryHistory'))}${segment('favorites', t('libraryFavorites'))}${segment('later', t('libraryLaterTab'))}</div>
      ${
        items.length || query
          ? `<input id="lib-search" type="search" maxlength="80" autocomplete="off" aria-label="${search}" placeholder="${search}" value="${safe(query)}">
        <div class="lib-tools">${select(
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
    limit = pageSize;
    redraw();
  });
  document.addEventListener('input', (event) => {
    if (event.target.id !== 'lib-search' || mode !== 'library') return;
    query = event.target.value.slice(0, 80);
    limit = pageSize;
    view.length = $('content').querySelector('.lib-hero [data-do^="lib-open-"]') ? 1 : 0;
    $('lib-list').innerHTML = list();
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

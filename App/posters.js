// Artwork is opt-in. Never give third-party URLs, credentials or browsing
// cookies to the image loader. Only inert inline image bytes reach the panel.
const Posters = (() => {
  const cache = new Map(),
    misses = new Set();
  let observer,
    active,
    serial = 0,
    scheduled = false,
    cleared = false;
  const enabled = () => prefs.covers === true;
  const allowed = () =>
    enabled() && net.allowed && !(net.costly && net.networkSession) && (prefs.coverData === true || (net.kind === 'wifi' && !net.costly));
  function clean(raw, page) {
    if (typeof raw !== 'string' || raw.length > 512 || raw.includes('?') || raw.includes('#')) return '';
    const u = Address.https(raw),
      origin = Address.https(page);
    if (!u || !origin || u.origin !== origin.origin || u.href !== raw || !Address.bookmark(origin)) return '';
    if (
      !/^\/[a-z0-9./_~-]+\.(?:jpg|jpeg|png|webp)$/i.test(u.pathname) ||
      /(?:^|\/)(?:account|auth|login|password|token|session|private|api|oauth|callback|users?|signed|signature|secret|bearer|key|access_token|credentials?)(?:\/|[._-])/i.test(
        u.pathname
      )
    )
      return '';
    if (/(?:^|\/)[a-z0-9_-]{32,}(?:\/|\.)/i.test(u.pathname) || u.pathname.includes('..')) return '';
    return u.href;
  }
  function image(entry) {
    if (!enabled() || entry.kind !== 'site') return '';
    const url = clean(entry.poster, entry.url);
    return url ? '<img data-poster="' + safe(url) + '" alt="" decoding="async" hidden>' : '';
  }
  function decode(data) {
    if (!data || typeof data !== 'string' || data.length > 349528) return '';
    let s;
    try {
      s = atob(data);
    } catch {
      return '';
    }
    if (!s.length || s.length > 262144) return '';
    const byte = (i) => s.charCodeAt(i),
      u16 = (i) => byte(i) * 256 + byte(i + 1);
    const fits = (w, h) => w >= 24 && h >= 24 && w <= 2048 && h <= 2048 && w * h <= 2000000;
    if (
      s.startsWith('\x89PNG\r\n\x1a\n') &&
      s.slice(12, 16) === 'IHDR' &&
      !s.includes('acTL') &&
      fits(u16(16) * 65536 + u16(18), u16(20) * 65536 + u16(22))
    )
      return 'data:image/png;base64,' + data;
    // Static WebP only. Validate the complete chunk envelope before WebKit decodes pixels.
    if (s.startsWith('RIFF')) {
      const le16 = i => byte(i) + 256 * byte(i+1);
      const le24 = i => le16(i) + 65536 * byte(i+2);
      const le32 = i => le16(i) + 65536 * le16(i+2);
      if (le32(4) !== s.length-8 || s.slice(8,12) !== 'WEBP') return '';
      let offset = 12, width = 0, height = 0;
      function chunk(tag) {
        if (s.slice(offset, offset+4) !== tag) return null;
        const size = le32(offset+4), at = offset+8;
        if (!size || at+size > s.length || (size%2 && byte(at+size)!==0)) return null;
        offset = at + size + size%2;
        return { at, size };
      }
      if (s.slice(12,16)==='VP8X') {
        const ext = chunk('VP8X');
        if (ext?.size!==10 || le32(ext.at)!==16) return '';
        width = 1+le24(ext.at+4);
        height = 1+le24(ext.at+7);
        if (!fits(width,height)) return '';
        const alpha = chunk('ALPH');
        if (!alpha || alpha.size<2) return '';
        const flags = byte(alpha.at);
        if (flags>=32 || (flags&3)>1 || (!(flags&1) && alpha.size!==1+width*height)) return '';
      }
      const lossy = chunk('VP8 '), frame = lossy || (!width && chunk('VP8L'));
      if (!frame || offset!==s.length) return '';
      const { at, size } = frame;
      let w, h;
      if (lossy) {
        const tag = le24(at), partition = tag >>> 5;
        if (size<=10 || (tag&25)!==16 || !partition || partition>=size-10 ||
            le24(at+3)!==0x2a019d) return '';
        w = le16(at+6);
        h = le16(at+8);
      } else {
        if (size<=5 || byte(at)!==47 || byte(at+4)>=32) return '';
        const bits = le32(at+1);
        w = 1+(bits&16383);
        h = 1+((bits>>>14)&16383);
      }
      return fits(w,h) && (!width || (width===w && height===h)) ? 'data:image/webp;base64,' + data : '';
    }
    if (u16(0) !== 65496) return '';
    for (let i = 2; i + 9 < s.length && byte(i) === 255; ) {
      const marker = byte(i + 1),
        n = u16(i + 2);
      if (n < 2 || i + 2 + n > s.length || marker === 218) break;
      if ([192, 193, 194].includes(marker))
        return n >= 8 && fits(u16(i + 7), u16(i + 5)) ? 'data:image/jpeg;base64,' + data : '';
      i += 2 + n;
    }
    return '';
  }
  function attach(el, src) {
    el.onload = () => {
      el.hidden = false;
    };
    el.onerror = () => {
      el.hidden = true;
      cache.delete(el.dataset.poster);
      misses.add(el.dataset.poster);
    };
    el.src = src;
  }
  const visible = new Set();
  function next() {
    if (mode !== 'library' || document.hidden || active || !allowed()) return;
    for (const el of visible) {
      const url = el.dataset.poster;
      const host = Address.https(url)?.hostname;
      if (
        !el.isConnected ||
        el.hasAttribute('src') ||
        !prefs.hosts.includes(host) ||
        cache.has(url) ||
        misses.has(url)
      )
        continue;
      active = { url, id: ++serial, pathEpoch: net.pathEpoch };
      post('poster', { url, id: serial, host, wifiOnly: !prefs.coverData });
      return;
    }
  }
  function receive(v) {
    if (!active || v?.id !== active.id || v.pathEpoch !== active.pathEpoch) return;
    const { url } = active;
    active = null;
    if (v.cancelled || v.pathEpoch !== net.pathEpoch) {
      // If cancellation arrived before path, onPath will schedule the retry.
      if (v.pathEpoch !== net.pathEpoch) schedule();
      return;
    }
    const src = allowed() ? decode(v.data) : '';
    if (src) {
      cache.set(url, src);
      if (cache.size > 12) cache.delete(cache.keys().next().value);
      for (const el of visible) if (el.isConnected && el.dataset.poster === url) attach(el, src);
    } else if (allowed()) misses.add(url);
    if (misses.size > 80) misses.delete(misses.values().next().value);
    next();
  }
  function cancel() {
    if (active) {
      const { id, pathEpoch } = active;
      active = null;
      post('cancelPoster', { id, pathEpoch });
    }
  }
  function observe() {
    scheduled = false;
    observer?.disconnect();
    visible.clear();
    if (mode !== 'library' || document.hidden || !allowed()) {
      cancel();
      return;
    }
    if (!observer)
      observer = new IntersectionObserver(
        (items) => {
          for (const { target, isIntersecting } of items) {
            // Observe the container because the image stays hidden until decoded.
            const el = target.querySelector('img[data-poster]');
            if (!el || !el.isConnected) continue;
            if (!isIntersecting) {
              visible.delete(el);
              continue;
            }
            visible.add(el);
            const src = cache.get(el.dataset.poster);
            if (src && !el.hasAttribute('src')) attach(el, src);
          }
          next();
        },
        { root: $('sheet'), rootMargin: '70px' }
      );
    document
      .querySelectorAll('#content img[data-poster]')
      .forEach((el) => observer.observe(el.parentElement));
  }
  function schedule() {
    if (!scheduled) {
      scheduled = true;
      queueMicrotask(observe);
    }
  }
  function reset() {
    cancel();
    cache.clear();
    misses.clear();
    visible.clear();
    observer?.disconnect();
    cleared = false;
  }
  function settings() {
    return (
      '<div class="card list">' +
      item(
        'cover-toggle',
        'globe',
        t('postersWebsiteArtwork'),
        t('postersImagesFromSavedSitesLoadWhenBrowsing'),
        enabled()
      ) +
      (enabled()
        ? item(
            'cover-data',
            'cell',
            t('postersMeteredArtwork'),
            t('postersAfterNetworkApproval'),
            !!prefs.coverData
          )
        : '') +
      item(
        'cover-clear',
        'trash',
        t('postersClearArtworkCache'),
        cleared ? t('postersCleared') : String(cache.size) + ' / 12'
      ) +
      '</div>'
    );
  }
  function action(a) {
    if (mode !== 'settings') return;
    reset();
    if (a === 'cover-clear') cleared = true;
    else if (a === 'cover-toggle') {
      prefs.covers = !enabled();
      if (!enabled()) prefs.coverData = false;
      save();
    } else if (a === 'cover-data' && enabled()) {
      prefs.coverData = !prefs.coverData;
      save();
    }
    render();
  }
  new MutationObserver(() => {
    if (visible.size || active || (mode === 'library' && enabled())) schedule();
  }).observe(document.getElementById('content'), { childList: true, subtree: true });
  document.addEventListener('visibilitychange', schedule);
  return { clean, image, decode, receive, reset, settings, action, schedule };
})();

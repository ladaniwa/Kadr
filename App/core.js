// Portable domain code. Address is the only module dependency. Inputs include locale and installed version.
const episodeID = (value) => {
  if (typeof value !== 'string') return '';
  const id = value.replace(/^Сезон (\d+) · Серия (\d+)$/, 'S$1E$2');
  return /^S\d{1,4}E\d{1,4}$/.test(id) ? id : '';
};
const seconds = (x) => (Number.isFinite(x) && x >= 0 && x < 31536000 ? x : 0);
const Shared = (() => {
  const themes = ['classicTheme','winter','holidayTheme','springTheme','summerTheme','autumnTheme','halloweenTheme','retroTheme'];
  function selectTheme(out, name) {
    if (!themes.includes(name)) return;
    out.theme = name;
    out.winter = name === 'winter';
    out.newYear = name === 'holidayTheme';
  }
  const defaults = (language) => ({
    host: '',
    hosts: [],
    block: true,
    last: {},
    remember: true,
    limit: 0,
    auto: true,
    language,
    wifi: 'fast',
    theme: 'winter',
    lensMatte: 'oled',
    winter: true,
    newYear: false,
    pipAuto: false,
    zoom: false
  });
  function parseSettings(raw) {
    if (typeof raw !== 'string' || raw.length > 64000) return {};
    let p;
    try {
      p = JSON.parse(raw);
    } catch {
      return {};
    }
    return Array.isArray(p?.hosts) && p.hosts.length <= 15 ? p : {};
  }
  function readPreferences(p,language) {
    const out = defaults(language);
    if (!p.hosts) return out;
    out.hosts = [...new Set(p.hosts.filter((h) => h && Address.host(h) === h))];
    if (out.hosts.includes(p.host)) out.host = p.host;
    for (const k of [
      'remember',
      'auto',
      'block',
      'pipAuto',
      'lens',
      'backup',
      'zoom',
      'covers',
      'coverData',
      'winter'
    ])
      if (typeof p[k] === 'boolean') out[k] = p[k];
    if (['oled','graphite','theme'].includes(p.lensMatte)) out.lensMatte = p.lensMatte;
    selectTheme(out, themes.includes(p.theme) ? p.theme :
      out.winter ? 'winter' : p.newYear === true ? 'holidayTheme' : 'classicTheme');
    // Legacy settings predate language and network profiles.
    if (p.language === undefined || ['ru', 'en'].includes(p.language)) out.language = p.language || 'ru';
    if (p.wifi === undefined || ['adsl', 'fast', 'normal', 'unstable', 'save'].includes(p.wifi))
      out.wifi = p.wifi || 'adsl';
    if ([1000000, 1500000, 2000000, 3000000].includes(p.limit)) out.limit = p.limit;
    if (out.remember) {
      for (const host of out.hosts) {
        const entry = p.last?.[host],
          u = Address.https(entry?.url);
        if (u?.hostname !== host || !Address.bookmark(u)) continue;
        out.last[host] = {
          url: Address.bookmark(u),
          episode: episodeID(entry.episode),
          pos: seconds(entry.pos),
          duration: seconds(entry.duration)
        };
      }
      const url = Address.stableVideo(p.pinned?.url);
      if (url) out.pinned = { url, time: seconds(p.pinned.time), fromPage: p.pinned.fromPage === true };
    }
    return out;
  }
  function cleanPoster(raw, page) {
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
  const historyLimit=120, favoriteLimit=80;
  const host = (e) => Address.https(e.url)?.hostname || '';
  const page = (e) => e.kind + '|' + e.url;
  const key = (e) => page(e) + '|' + (e.episode || '');
  function indexOf(list, e) {
    const target = key(e);
    return list.findIndex((item) => key(item) === target);
  }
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
      typeof raw.poster === 'string' && raw.poster.length <= 512 ? cleanPoster(raw.poster, url) : '';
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
  const root = 'https://github.com/ladaniwa/Kadr/releases/';
  function version(tag) {
    if (typeof tag !== 'string') return null;
    const m = /^v((?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){1,2})-build\.([1-9]\d{0,8})$/.exec(tag);
    return m ? { version: m[1], build: +m[2] } : null;
  }
  function compare(release,buildInfo) {
    const numbers = (x) => {
      const [major, minor, patch = 0] = x.version.split('.').map(Number);
      return [major, minor, patch, Number(x.build)];
    };
    const a = numbers(release),
      b = numbers(buildInfo);
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
    return 0;
  }
  function parse(raw,buildInfo,suffix) {
    if(typeof suffix!=='string'||!/^-[a-z0-9-]{1,24}\.[a-z0-9]{1,8}$/.test(suffix))return {status:'invalid'};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { status: 'invalid' };
    if (raw.draft === true || raw.prerelease === true) return { status: 'missing' };
    const tag = raw.tag_name,
      info = version(tag);
    if (
      !info ||
      raw.draft !== false ||
      raw.prerelease !== false ||
      raw.html_url !== root + 'tag/' + tag ||
      !Array.isArray(raw.assets) ||
      typeof raw.published_at !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(raw.published_at) ||
      !Number.isFinite(Date.parse(raw.published_at)) ||
      new Date(raw.published_at).toISOString().replace('.000Z', 'Z') !== raw.published_at ||
      !(raw.body == null || typeof raw.body === 'string')
    )
      return { status: 'invalid' };
    const order = compare(info,buildInfo);
    const name = 'Kadr-' + info.version + '-build' + info.build + suffix;
    const matching = raw.assets.filter((a) => a?.name === name);
    if (!matching.length) return { status: order > 0 ? 'missing' : 'current' };
    const asset = matching[0];
    if (
      matching.length !== 1 ||
      asset.state !== 'uploaded' ||
      !Number.isSafeInteger(asset.size) ||
      asset.size <= 0 ||
      asset.browser_download_url !== root + 'download/' + tag + '/' + name
    )
      return { status: order > 0 ? 'invalid' : 'current' };
    if (order <= 0) return { status: 'current', aside: order < 0 ? 'updateFuture' : null };
    const [major, minor] = info.version.split('.').map(Number);
    const [localMajor, localMinor] = buildInfo.version.split('.').map(Number);
    const notes = (raw.body || '')
      .slice(0, 6000)
      .replace(/\r\n?/g, '\n')
      .replace(/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '')
      .trim();
    // Retain only the fields needed to revalidate a cached release on the next launch.
    return {
      status: 'ready',
      aside: major > localMajor || (major === localMajor && minor >= localMinor + 2) ? 'updateMuseum' : null,
      release: {
        tag_name: tag,
        draft: false,
        prerelease: false,
        html_url: raw.html_url,
        published_at: raw.published_at,
        body: notes,
        assets: [
          { name, state: 'uploaded', size: asset.size, browser_download_url: asset.browser_download_url }
        ]
      }
    };
  }
  return Object.freeze({
    preferences:Object.freeze({themes,selectTheme,defaults,parse:parseSettings,read:readPreferences}),
    library:Object.freeze({historyLimit,favoriteLimit,host,page,key,indexOf,normalize,entries,decode,clean,privateTitle}),
    releases:Object.freeze({version,compare,parse}), cleanPoster
  });
})();

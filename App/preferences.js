// Parse a snapshot once. Feature modules validate their own section of that snapshot.
const Preferences = (() => {
  const themes = ['classicTheme','winter','holidayTheme','springTheme','summerTheme','autumnTheme','halloweenTheme','retroTheme'];
  function selectTheme(out, name) {
    if (!themes.includes(name)) return;
    out.theme = name;
    out.winter = name === 'winter';
    out.newYear = name === 'holidayTheme';
  }
  const defaults = () => ({
    host: '',
    hosts: [],
    block: true,
    last: {},
    remember: true,
    limit: 0,
    auto: true,
    language: systemLanguage(),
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
  function readPreferences(p) {
    const out = defaults();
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
  let backupSnapshot = '',
    backupTime = 0;
  function save(progressOnly = false) {
    post('save', { data: JSON.stringify(prefs) });
    if (!prefs.backup) {
      backupSnapshot = '';
      return;
    }
    const now = performance.now();
    if (progressOnly && backupSnapshot && now - backupTime < 60000) return;
    const copy = { ...prefs };
    delete copy.pinned;
    const data = JSON.stringify(copy);
    if (data === backupSnapshot) return;
    backupSnapshot = data;
    backupTime = now;
    post('backup', { enabled: true, data });
  }
  function resetBackup() {
    backupSnapshot = '';
    backupTime = 0;
  }
  return { themes, selectTheme, defaults, parse: parseSettings, read: readPreferences, save, resetBackup };
})();
const save = Preferences.save;

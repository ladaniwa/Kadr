// Parse a snapshot once. Feature modules validate their own section of that snapshot.
const Preferences = (() => {
  const {themes,selectTheme,parse:parseSettings} = Shared.preferences;
  const defaults = () => Shared.preferences.defaults(systemLanguage());
  const readPreferences = p => Shared.preferences.read(p,systemLanguage());
  let backupSnapshot = '',
    backupTime = 0;
  function save(progressOnly = false) {
    post('save', { data: JSON.stringify(prefs) });
    if (!prefs.backup || !supports('backup')) {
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

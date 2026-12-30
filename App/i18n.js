// Names in the picker stay in their own language.
const languageNames = { ru: 'Русский', en: 'English' };
const systemLanguage = () => (navigator.language?.toLowerCase().startsWith('ru') ? 'ru' : 'en');

function t(key, params = {}) {
  if (!Object.hasOwn(strings, key)) throw new Error('Unknown string: ' + key);
  const text = strings[key][language === 'ru' ? 0 : 1];
  if (!text.includes('{')) return text;
  return text.replace(/\{(\w+)\}/g, (_, name) => params[name] ?? '');
}

// Only UI labels use the local decimal separator. IDs and bridge values stay numeric.
function decimal(value, digits = 0) {
  return value.toFixed(digits).replace('.', t('decimalSeparator'));
}
function speedLabel(value) {
  return String(value).replace('.', t('decimalSeparator')) + '×';
}

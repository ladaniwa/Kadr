'use strict';
// Platform-independent bundle for the trusted local web view.
const fs = require('node:fs'),
  assert = require('node:assert/strict');

const modules = [
  'i18n',
  'components',
  'addresses',
  'preferences',
  'sources',
  'playback',
  'coastline',
  'intro',
  'library',
  'traffic',
  'updates',
  'navigation',
  'player',
  'usage',
  'posters',
  'diagnostics',
  'stream',
  'bridge',
  'panel'
];
const themes = ['theme', 'library', 'traffic', 'updates', 'player', 'usage', 'sources', 'cinema'];

function translations(raw, code) {
  const strings = JSON.parse(raw);
  assert(strings && typeof strings === 'object' && !Array.isArray(strings), 'Invalid translation table');
  const keys = Object.keys(strings);
  // This table contains only pairs of strings, with no nested objects.
  const declarations = raw.match(/"(?:[^"\\]|\\.)*"\s*:/g) || [];
  assert.equal(keys.length, declarations.length, 'Duplicate translation key');
  const placeholders = (s) => (s.match(/\{\w+\}/g) || []).sort();
  for (const [key, pair] of Object.entries(strings)) {
    assert(/^[a-zA-Z]\w*$/.test(key), 'Invalid translation key: ' + key);
    assert(
      Array.isArray(pair) && pair.length === 2 && pair.every((v) => typeof v === 'string' && v.trim()),
      'Incomplete translation: ' + key
    );
    assert(!/[а-яё]/i.test(pair[1]), 'Russian text in English translation: ' + key);
    assert.deepEqual(placeholders(pair[0]), placeholders(pair[1]), 'Mismatched placeholders: ' + key);
  }
  for (const [, key] of code.matchAll(/\bt\(\s*['"](\w+)['"]/g)) {
    assert(Object.hasOwn(strings, key), 'Missing translation: ' + key);
  }
  return strings;
}

function buildPanel(file) {
  const plist = file('Info.plist');
  const buildInfo = {
    version: plist.match(/<key>CFBundleShortVersionString<\/key>\s*<string>(\d+(?:\.\d+){1,2})<\/string>/)[1],
    build: Number(plist.match(/<key>CFBundleVersion<\/key>\s*<string>(\d+)<\/string>/)[1])
  };
  const commands = file('Bridge.def')
    .trim()
    .split(/\r?\n/)
    .map((row) => {
      const match = /^KADR_COMMAND\((\w+), (Always|Normal|Player|Browser|Active)\)$/.exec(row);
      assert(match, 'invalid bridge declaration');
      return match[1];
    });
  assert.equal(new Set(commands).size, commands.length, 'duplicate bridge command');

  const code = modules.map((name) => file(name + '.js')).join(';\n');
  const strings = translations(file('strings.json'), code);
  const script = [
    '"use strict";',
    'const bridgeCommands=' + JSON.stringify(commands) + ';',
    'const buildInfo=' + JSON.stringify(buildInfo) + ';',
    'const strings=' + JSON.stringify(strings).replaceAll('<', '\\u003c') + ';',
    code
  ].join('\n');
  assert(!/<\/script[\s/>]/i.test(script), 'Unexpected closing script tag in panel source');
  new (require('node:vm').Script)(script);
  const digest = require('node:crypto').createHash('sha256').update(script).digest('base64');
  return file('panel.html')
    .replace('/*THEME*/', () => themes.map((n) => file(n + '.css')).join('\n'))
    .replace('/*APP*/', () => script)
    .replace('SCRIPT_DIGEST', digest);
}
module.exports = buildPanel;
if (require.main === module) {
  const out = '.build/shared/';
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(
    out + 'Panel.html',
    buildPanel((name) => fs.readFileSync('App/' + name, 'utf8').replace(/\r\n/g, '\n'))
  );
  console.log('Built ' + out + 'Panel.html');
}

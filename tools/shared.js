'use strict';
// Platform-independent bundle for the trusted local web view.
const fs = require('node:fs'),
  assert = require('node:assert/strict');

const modules = [
  'i18n',
  'addresses',
  'core',
  'accounting',
  'components',
  'credits',
  'preferences',
  'sources',
  'adaptive',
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
  'tracks',
  'archive',
  'stream',
  'protocol',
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

function iosCommands(file,schema) {
  const generated=require('./contract')(schema);
  assert.equal(file('Bridge.def').replace(/\r\n/g,'\n'),generated['Bridge.def'],'invalid bridge declaration');
  assert.equal(file('BridgeSchema.h').replace(/\r\n/g,'\n'),generated['BridgeSchema.h'],'stale native bridge');
  const commands = file('Bridge.def')
    .trim()
    .split(/\r?\n/)
    .map((row) => {
      const match = /^KADR_COMMAND\((\w+), (Always|Normal|Player|Browser|Active)\)$/.exec(row);
      assert(match, 'invalid bridge declaration');
      return match[1];
    });
  assert.equal(new Set(commands).size, commands.length, 'duplicate bridge command');

  return commands;
}

function buildPanel(file, metadata) {
  const schema=JSON.parse(file('Bridge.json'));
  const android = metadata !== undefined;
  if (android) {
    assert.equal(metadata.platform,'android');
    assert(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(metadata.identifier));
    assert(/^\d+\.\d+\.\d+$/.test(metadata.version) && Number.isSafeInteger(metadata.build) && metadata.build>0);
  }
  const buildInfo = android ? metadata : require('./version.js')(file('Info.plist'));
  const commands = android ? Object.keys(schema.commands) : iosCommands(file,schema);
  const sources = android ? ['addresses','core','protocol','foundation'] : modules;
  const code = sources.map((name) => file(name + '.js')).join(';\n');
  const strings = android ? {} : translations(file('strings.json'), code);
  let presetsCode = '';
  if (!android) {
    const {rows,native} = require('./source-presets')(file);
    assert.equal(file('SourceHomes.def').replace(/\r\n/g,'\n'),native,'stale native source homes');
    for (const row of rows) {
      assert(row.nameKey ? Object.hasOwn(strings,row.nameKey) : typeof row.name === 'string' && row.name,
        'Missing preset label: ' + row.host);
    }
    presetsCode = 'const sourcePresets=' + JSON.stringify(rows).replaceAll('<', '\\u003c') + ';\n';
  }
  const script = [
    '"use strict";',
    'const bridgeSchema=' + JSON.stringify(schema).replaceAll('<', '\\u003c') + ';',
    'const bridgeCommands=' + JSON.stringify(commands) + ';',
    'const buildInfo=' + JSON.stringify(buildInfo) + ';',
    'const strings=' + JSON.stringify(strings).replaceAll('<', '\\u003c') + ';',
    presetsCode + code
  ].join('\n');
  assert(!/<\/script[\s/>]/i.test(script), 'Unexpected closing script tag in panel source');
  new (require('node:vm').Script)(script);
  const digest = require('node:crypto').createHash('sha256').update(script).digest('base64');
  return file('panel.html')
    .replace('/*THEME*/', () => android ? file('foundation.css') : themes.map((n) => file(n + '.css')).join('\n'))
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

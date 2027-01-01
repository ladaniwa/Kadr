'use strict';
// Exercise the same URL, preference and translation code that ships in the panel.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const buildPanel = require('../tools/shared.js');
const file = (name) => fs.readFileSync('App/' + name, 'utf8').replace(/\r\n/g, '\n');
const strings = JSON.parse(file('strings.json'));
const ctx = { URL, strings, language: 'ru', navigator: { language: 'ru' } };
const code = ['i18n', 'addresses', 'core', 'components', 'preferences'].map((n) => file(n + '.js')).join(';\n');
const {
  Address: A,
  Preferences: P,
  t,
  decimal,
  speedLabel
} = vm.runInNewContext(code + ';({Address, Preferences, t, decimal, speedLabel})', ctx);

const withUser = new URL('https://other.example.org/');
withUser.username = 'example.org';
assert.equal(A.host(' HTTPS://Example.ORG/ '), 'example.org');
assert.equal(A.https('https://example.org:443/a')?.href, 'https://example.org/a');
for (const raw of [
  null,
  42,
  {},
  'http://example.org',
  'https:///example.org',
  'https://example.org:444/',
  'https://example.org:/',
  'https://@example.org/',
  withUser.href,
  'https://exa%6dple.org/',
  'https://127.0.0.1/',
  'https://host.home.arpa/',
  'https://test.local/',
  'https://example.org/a\\b',
  'https://example.org/\nfilm',
  'https://example.org/' + 'a'.repeat(8192)
]) {
  assert.equal(A.https(raw), undefined, String(raw).slice(0, 80));
}
for (const path of [
  '/auth',
  '/account/session',
  '/movies/%6cogin',
  '/%2574oken/key',
  '//other.example.org/home',
  '/video%2Ftoken/temporary',
  '/password;id',
  '/bad%'
]) {
  assert.equal(A.homePath('example.org', path), null, path);
  assert.equal(A.bookmark(A.https('https://example.org' + path)), '', path);
}
assert.equal(A.homePath('example.org', 'https://other.example.org/films'), null);
assert.equal(A.homePath('example.org', '/films/'), '/films/');
const page = 'https://example.org/film.html';
assert.equal(A.bookmark(A.https(page + '?temp=1#t:2-s:4')), '');
assert.equal(A.bookmark(A.https(page + '#extra')), '');
assert.equal(A.bookmark(A.https(page + '#t:2-s:4')), page + '#t:2-s:4');
const clip = 'https://example.org/film.m3u8';
assert.equal(A.stableVideo(clip), clip);
for (const url of [clip + '?temp=1', clip + '#time', 'https://example.org/signature/temp/a.mp4']) {
  assert(A.https(url));
  assert.equal(A.stableVideo(url), '');
  const stored = P.read({ hosts: ['example.org'], pinned: { url } });
  assert(!stored.pinned);
}
const settings = P.read({
  hosts: ['example.org'],
  last: { 'example.org': { url: page, episode: { toString: null } } }
});
assert.equal(settings.last['example.org'].episode, '');
assert.equal(t('sourcesPosition', { position: 1, total: 3 }), 'Место 1 из 3');
assert.equal(decimal(5, 2), '5,00');
assert.equal(speedLabel(1.5), '1,5×');
ctx.language = 'en';
assert.equal(t('sourcesPosition', { position: 1, total: 3 }), 'Position 1 of 3');
assert.equal(decimal(5, 2), '5.00');
assert.equal(speedLabel(1.5), '1.5×');
assert.throws(() => t('toString'), /Unknown string/);
const invalid = (raw, reason) =>
  assert.throws(() => buildPanel((n) => (n === 'strings.json' ? raw : file(n))), reason);
invalid('{"a":["a","a"],"a":["b","b"]}', /Duplicate/);
invalid('{"a":["a"," "]}', /Incomplete/);
invalid('{"a":["{number}","{name}"]}', /placeholders/);
invalid('{"a":["а","Русский"]}', /Russian text/);
invalid('{}', /Missing translation/);
console.log(
  'PASS URL validation, private routes, temporary stream links, malformed settings and ' +
    Object.keys(strings).length +
    ' bilingual strings'
);

// The packaged panel must not diverge from the table compiled into the native
// saved-home check, even if only the catalogue is edited.
const buildWithPresets = rows => buildPanel(n => n === 'SourcePresets.json' ? JSON.stringify(rows) : file(n));
const fixture = {host:'example.org', name:'Example', path:'/new-home/'};
assert.throws(() => buildWithPresets([fixture]), /stale native source homes/);
for(const path of ['/account','/%6cogin/','/a/../b','/%2574oken','/safe%2F..%2Fcatalog','//other.org/','/bad%','/catalog?x']){
  assert.throws(() => buildWithPresets([{...fixture, path}]), /Invalid preset home/, path);
}
assert.throws(() => buildWithPresets([fixture,{...fixture,path:'/'}]), /Duplicate preset host/);
for(const host of ['127.0.0.1','example.arpa']) {
  assert.throws(() => buildWithPresets([{...fixture,host}]), /Invalid preset host/, host);
}
assert.throws(() => buildPanel(n => n === 'SourceHomes.def' ? 'old generated defaults' : file(n)),
  /stale native source homes/);

// Feed the packaged catalogue through actual settings restoration and Sources.home.
// A corrupted custom path is discarded by the panel. Native separately refuses
// to classify that raw snapshot as the saved home (simulator-archive.m).
const declaration = buildPanel(file).match(/^const sourcePresets=.*;$/m);
assert(declaration,'source catalogue missing from packaged panel');
ctx.document = {addEventListener() {}}; // No UI events in this settings test.
const sources = vm.runInNewContext(declaration[0] + '\n' + file('sources.js') + ';Sources',ctx);
for (const [host,path,expected] of [
  ['www.mosfilm.ru',undefined,'/cinema/'], ['act.hdrezka.inc','','/filmy/'],
  ['www.kmdb.or.kr','','/eng/main'], ['rezka.fi','','/'], ['kinogo.luxury',undefined,'/'],
  ['www.mosfilm.ru','/','/'], ['www.mosfilm.ru','/custom/','/custom/'],
  ['www.mosfilm.ru','/%6cogin/','/cinema/'], ['example.org',undefined,'/'],
  ['example.org','/local-choice/','/local-choice/']
]) {
  const raw = {hosts:[host], host};
  if (path !== undefined) raw.sources = {items:{[host]:{path}}};
  ctx.prefs = P.read(raw);
  sources.init(raw);
  assert.equal(sources.home(host),'https://' + host + expected);
}
const mosfilm = sources.catalog.find(s => s.host === 'www.mosfilm.ru');
ctx.language = 'ru';
assert.equal(mosfilm.name,strings.mosfilm[0]);
ctx.language = 'en';
assert.equal(mosfilm.name,strings.mosfilm[1]);
console.log('PASS source catalogue generation gate, native default parity, exact roots/overrides and legacy settings');

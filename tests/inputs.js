'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { chromium, webkit } = require('../.build/node_modules/playwright-core');

const html = readFileSync('.build/Payload/Kadr.app/Panel.html', 'utf8');
const url = 'https://example.org/film';
const title = 'Orion <em>Part two</em> & friends';
const film = { kind: 'site', url, title: 'Orion', pos: 30, duration: 600 };
const wifi = { kind: 'wifi', costly: false, allowed: true };
const frame = {
  id: 'video',
  video: true,
  pos: 30,
  duration: 600,
  stalls: 0,
  wait: 0,
  buffer: 15,
  paused: false,
  title
};

async function run() {
  const browser = process.argv.includes('--webkit')
    ? await webkit.launch()
    : await chromium.launch({
        executablePath:
          process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
      });
  try {
    const page = await browser.newPage({ locale: 'en-US', reducedMotion: 'reduce' });
    page.setDefaultTimeout(4000);
    const errors = [];
    const requests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route(/^https?:/, (route) => {
      requests.push(route.request().url());
      return route.abort();
    });
    await page.evaluate(() => {
      window.calls = [];
      window.KadrHost = { postMessage: (raw) => window.calls.push(JSON.parse(raw)) };
    });
    await page.setContent(html);
    const getCalls = () => page.evaluate(() => window.calls);
    const emit = (type, value) => page.evaluate((event) => window.receive(event), { type, value });
    const tap = (name) =>
      page
        .locator('[data-do="' + name + '"]:visible')
        .first()
        .click();
    assert.equal((await getCalls())[0].op, 'ready');

    await emit('stores', {
      library: '{"v":1,"history":null,"favorites":{},"later":true}',
      traffic: '{"v":1,"hours":null}',
      updates: '[]'
    });
    await emit('init', '{"hosts":{},"last":12}');
    await emit('path', wifi);
    await tap('sites');
    assert.equal(
      (await getCalls()).filter((call) => ['open', 'stream', 'command', 'poster', 'probe'].includes(call.op))
        .length,
      0
    );

    // A legacy entry rejected by the new URL policy must not hide another film
    // or replace the protected file with only the entries we can still read.
    const mixed = JSON.stringify({
      v: 1,
      history: [film, { ...film, url: 'https://example.org/watch/%74oken/id' }],
      favorites: [film]
    });
    const beforeMixed = (await getCalls()).length;
    await emit('stores', { library: mixed, mirrored: true });
    await emit('init', JSON.stringify({ hosts: [], language: 'en', auto: false }));
    assert.match(await page.locator('#content').innerText(), /Orion/);
    assert.equal(await page.locator('#content [data-do^="lib-fav-"]').count(), 0);
    await tap('lib-favorites');
    assert.match(await page.locator('#content').innerText(), /changes are paused/);
    assert(!(await getCalls()).slice(beforeMixed).some((c) => c.op === 'library'));

    await emit('stores', { library: JSON.stringify({ v: 1, history: [film], favorites: [] }) });
    await emit(
      'init',
      JSON.stringify({ hosts: ['example.org'], host: 'example.org', auto: false, language: 'en' })
    );
    await emit('path', wifi);
    await tap('lib-open-0');
    assert.deepEqual(
      (await getCalls()).filter((call) => call.op === 'open').map((call) => call.url),
      [url]
    );
    await emit('start', null);
    await emit('page', url);
    const before = (await getCalls()).length;
    const malformed = [
      { type: 'stores', value: null },
      { type: 'init', value: { hosts: [] } },
      {
        type: 'sample',
        value: {
          top: true,
          url: 'https://other.example.org/item',
          frame: { ...frame, direct: 'https://example.org/stale.mp4' }
        }
      },
      { type: 'path', value: null },
      { type: 'counters', value: null },
      { type: 'sample', value: null },
      { type: 'path', value: { kind: 'cell', allowed: 'false', costly: true } },
      { type: 'counters', value: { kind: 'wifi', stats: {} } },
      { type: 'variants', value: { sizes: [null] } },
      { type: 'error', value: null },
      { type: 'error', value: { code: 'text' } },
      { type: 'posterResult', value: null },
      { type: 'probeResult', value: null },
      { type: 'updateResult', value: null },
      { type: 'sample', value: { top: true, url, frame: { ...frame, pos: '30' } } }
    ];
    const rejectedWithError = await page.evaluate(
      (events) =>
        events.flatMap((event) => {
          try {
            window.receive(event);
            return [];
          } catch (error) {
            return [event.type + ' ' + error.message];
          }
        }),
      malformed
    );
    assert.deepEqual(rejectedWithError, [], 'Malformed messages should be ignored without an exception');
    assert.deepEqual(
      (await getCalls())
        .slice(before)
        .filter((call) => ['open', 'stream', 'command', 'poster', 'probe'].includes(call.op)),
      []
    );
    assert(await page.locator('#playButton').isHidden());

    await emit('sample', { top: true, url, frame });
    await tap('settings');
    const later = page.locator('[data-do="later"]:visible');
    assert((await later.innerText()).includes(title));
    assert.equal(await later.locator('em').count(), 0);
    await tap('later');
    const writes = (await getCalls()).filter((call) => call.op === 'library');
    assert.equal(JSON.parse(writes.at(-1).data).later[0].url, url);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log('PASS malformed local and host inputs, literal sensor title, valid watch-later persistence');
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

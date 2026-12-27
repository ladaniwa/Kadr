'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { webkit } = require('../.build/node_modules/playwright-core');
const html = process.argv.includes('--source')
  ? require('../tools/shared.js')((n) => fs.readFileSync('App/' + n, 'utf8').replace(/\r\n/g, '\n'))
  : fs.readFileSync('.build/Payload/Kadr.app/Panel.html', 'utf8');
(async () => {
  const b = await webkit.launch();
  try {
    for (const next of ['iframe-B-1', 'iframe-A-2']) {
      const page = await b.newPage({ reducedMotion: 'reduce' });
      await page.route('**/*', (r) => r.abort());
      await page.evaluate(() => {
        window.calls = [];
        window.KadrHost = { postMessage: (s) => calls.push(JSON.parse(s)) };
      });
      await page.setContent(html);
      const observations = await page.evaluate((next) => {
        const url = 'https://example.org/film',
          host = 'example.org';
        const send = (type, value) => receive({ type, value });
        const frame = {
          id: 'iframe-A-1',
          video: true,
          pos: 110,
          duration: 600,
          stalls: 0,
          wait: 0,
          buffer: 15,
          paused: false
        };
        const topSample = (episode) =>
          send('sample', { top: true, url, frame: { id: 'page', title: 'Example', episode, video: false } });
        const iframe = (fields) => send('sample', { top: false, url, frame: { ...frame, ...fields } });
        send('stores', {
          library: JSON.stringify({
            v: 1,
            history: [{ kind: 'site', url, title: 'Example', pos: 0, duration: 600 }],
            favorites: []
          })
        });
        send('init', JSON.stringify({ hosts: [host], host, auto: false, remember: true }));
        send('path', { kind: 'wifi', costly: false, allowed: true });
        document.querySelector('[data-do="lib-open-0"]').click();
        send('start', null);
        send('page', url);
        topSample('S1E1');
        iframe({});
        const before = { ...last() };
        resumeRequest = queueResume({ url, episode: 'S1E2', pos: 90, duration: 600 });
        topSample('S1E2');
        iframe({ pos: 111 });
        const protectedOld = last().episode === 'S1E1' && last().pos === 110 && !!resumeRequest && !media;
        iframe({ id: next, pos: 1 });
        const seek = calls.filter((x) => x.op === 'command' && x.action === 'seek');
        iframe({ id: next, pos: 120 });
        iframe({ pos: 112, duration: 900 });
        const after = { ...last() };
        const choices = [480, 720].map((height) => ({
          url: 'https://example.org/' + height + '.mp4' + (height === 720 ? '?token=TEMP' : ''),
          height
        }));
        iframe({ id: next, choices, pos: 120, direct: choices[0].url });
        NativeStream.open(choices[0].url, true);
        const original = direct.choices.length;
        const req = () => calls.filter((x) => x.op === 'stream').at(-1);
        const start = req().time;
        prefs.pinned = { url: choices[0].url, time: 120, fromPage: true };
        send('streamSample', { ...frame, id: req().id - 1, pos: 0 });
        const stale = direct.time;
        send('streamSample', { ...frame, paused: true, id: req().id, pos: 0 });
        const accepted = media.pos;
        NativeStream.start();
        const restart = req().time;
        const connected = NativeStream.reconnect(req());
        const restored = direct.choices.length;
        const privateOptions =
          direct.choices[1]?.url === choices[1].url &&
          !calls.some((m) => m.op !== 'stream' && JSON.stringify(m).includes('TEMP'));
        const savedZero = last().pos === 0;
        NativeStream.reconnect({
          ...req(),
          choices: [choices[0], { url: 'https://other.example.org/720.mp4', height: 720 }]
        });
        return {
          privateOptions,
          savedZero,
          before,
          protectedOld,
          after,
          seek,
          original,
          connected,
          restored,
          start,
          accepted,
          restart,
          stale,
          pinned: prefs.pinned.time,
          invalid: direct.choices.length
        };
      }, next);
      assert.equal(observations.protectedOld, true, JSON.stringify(observations));
      assert.deepEqual(
        observations.seek.map((s) => [s.id, s.time]),
        [[next, 90]]
      );
      assert.equal(observations.after.episode, 'S1E2');
      assert.equal(observations.after.pos, 120);
      assert.equal(observations.privateOptions, true);
      assert.equal(observations.savedZero, true);
      const { original, connected, restored, start, accepted, restart, stale, pinned, invalid } =
        observations;
      assert.deepEqual(
        [original, connected, restored, start, accepted, restart, stale, pinned, invalid],
        [2, true, 2, 120, 0, 0, 120, 0, 0]
      );
      await page.close();
    }
    console.log('PASS episode source changes, resume, rewind to zero and MP4 recovery');
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

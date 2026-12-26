'use strict';
// Run after packaging. Measures synchronous UI work through layout, not iOS startup or painting.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { webkit } = require('../.build/node_modules/playwright-core');
const html = readFileSync('.build/Payload/Kadr.app/Panel.html', 'utf8');
const rows = (group, count) => Array.from({ length: count }, (_, i) => ({
  kind: 'site', url: `https://example.org/${group}-${i}.html`,
  title: `Example ${group} ${i}`, pos: 120, duration: 1200
}));
const library = JSON.stringify({
  v: 1, history: rows('history', 120), favorites: rows('favorites', 80), later: rows('later', 80)
});

async function measure(page) {
  await page.evaluate(() => { window.KadrHost = { postMessage() {} }; });
  await page.setContent(html);
  return page.evaluate((library) => {
    const result = {};
    const sheet = document.getElementById('sheet');
    function time(name, fn) {
      const start = performance.now();
      fn();
      void sheet.offsetHeight;
      result[name] = performance.now() - start;
    }
    time('init', () => {
      receive({ type: 'stores', value: { library, traffic: '' } });
      receive({ type: 'init', value: '' });
    });
    if (sheet.dataset.mode !== 'library') throw Error('Expected initial library');
    for (const section of ['sites', 'traffic', 'settings', 'library']) {
      time(section, () => show(section));
      if (sheet.dataset.mode !== section) throw Error(section);
    }
    for (const group of ['history', 'favorites', 'later']) {
      document.querySelector('[data-do="lib-' + group + '"]').click();
      const input = document.getElementById('lib-search');
      const query = 'Example ' + group + (group === 'history' ? ' 119' : ' 79');
      time('search-' + group, () => {
        input.value = query;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const items = document.querySelectorAll('#lib-list .lib-item');
      if (items.length !== 1 || !items[0].textContent.includes(query)) throw Error(query);
    }
    return result;
  }, library);
}

(async () => {
  const browser = await webkit.launch();
  try {
    const errors = [], samples = [];
    for (let i = -3; i < 15; i++) {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 }, locale: 'ru-RU', reducedMotion: 'reduce'
      });
      try {
        page.on('pageerror', e => errors.push(e.message));
        await page.route('**/*', r => { errors.push(r.request().url()); return r.abort(); });
        const sample = await measure(page);
        if (i >= 0) samples.push(sample);
      } finally {
        await page.close();
      }
    }
    assert.deepEqual(errors, []);
    const medianMs = {};
    for (const key of Object.keys(samples[0])) {
      const values = samples.map(row => row[key]).sort((a, b) => a - b);
      medianMs[key] = Number(values[Math.floor(values.length / 2)].toFixed(2));
    }
    console.log(JSON.stringify({
      webkit: browser.version(), panelSHA256: createHash('sha256').update(html).digest('hex'),
      medianMs, samples
    }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

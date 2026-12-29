'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium, webkit } = require('../.build/node_modules/playwright-core');
const html = process.argv.includes('--source')
  ? require('../tools/shared.js')((n) => fs.readFileSync('App/' + n, 'utf8').replace(/\r\n/g, '\n'))
  : fs.readFileSync('.build/Payload/Kadr.app/Panel.html', 'utf8');
(async () => {
  const browser = process.argv.includes('--webkit')
    ? await webkit.launch()
    : await chromium.launch({
        executablePath:
          process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
      });
  const errors = [];
  try {
    for (const locale of ['ru-RU', 'en-US']) {
      const page = await browser.newPage({
        locale,
        reducedMotion: 'reduce',
        viewport: { width: 390, height: 790 }
      });
      page.setDefaultTimeout(4000);
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (r) => {
        errors.push(r.request().url());
        return r.abort();
      });
      const start = async (flags = {}, settings = '') => {
        await page.reload();
        await page.evaluate(() => {
          window.calls = [];
          window.KadrHost = { postMessage: (s) => calls.push(JSON.parse(s)) };
        });
        await page.setContent(html);
        await page.evaluate(
          ({ flags, settings }) => {
            const send = (type, value) => receive({ type, value });
            send('stores', { library: '', traffic: '' });
            send('init', settings);
            send('installation', { bundle: 'app.ladaniwa.kadr', existing: false, restored: false, ...flags });
            send('path', { kind: 'wifi', allowed: true });
          },
          { flags, settings }
        );
      };
      const mode = () => page.locator('#sheet').getAttribute('data-mode');
      const tap = (a) =>
        page
          .locator('[data-do="' + a + '"]:visible')
          .first()
          .click();
      const neutral = async () =>
        assert.deepEqual(
          await page.evaluate(() =>
            calls.filter((m) => ['open', 'stream', 'poster', 'probe'].includes(m.op))
          ),
          []
        );
      const screen = async (name) => {
        for (const [width, height] of [
          [320, 568],
          [568, 320],
          [430, 932],
          [390, 790]
        ]) {
          await page.setViewportSize({ width, height });
          assert(
            await page.evaluate(
              () =>
                document.getElementById('sheet').scrollWidth <= innerWidth &&
                [...document.querySelectorAll('#content button')].every((b) => b.offsetHeight >= 44)
            ),
            name
          );
        }
        if (process.argv.includes('--shots')) {
          await page.evaluate(() => (document.getElementById('sheet').scrollTop = 0));
          await page.screenshot({ path: '.build/' + locale + '-' + name + '.png' });
        }
      };
      await start({}, JSON.stringify({ hosts: [], auto: false }));
      assert.equal(await mode(), 'library');
      await start({existing:0,restored:0});
      assert.equal(await mode(), 'intro');
      await page.evaluate(() =>
        receive({ type: 'path', value: { kind: 'cell', costly: true, allowed: false } })
      );
      assert.equal(await mode(), 'intro');
      await screen('welcome');
      await tap('intro-next');
      await screen('profiles');
      await tap('intro-adsl');
      await tap('intro-next');
      await screen('choose');
      await tap('intro-back');
      assert.equal(await page.locator('[data-do="intro-adsl"]').getAttribute('aria-pressed'), 'true');
      await tap('intro-next');
      await tap('intro-video');
      assert.equal(await mode(), 'sites');
      assert.equal(await page.locator('[data-do="videoTab"]').getAttribute('aria-pressed'), 'true');
      await neutral();
      const settings = await page.evaluate(() => calls.filter((m) => m.op === 'save').at(-1).data);
      assert.equal(JSON.parse(settings).wifi, 'adsl');
      for (const flags of [{ existing: true }, { restored: true }, { existing: 1 }, { restored: 1 }]) {
        await start(flags);
        assert.equal(await mode(), 'library');
        await start(flags, settings);
        assert.equal(await mode(), 'library');
        await neutral();
      }
      await start();
      await tap(locale === 'ru-RU' ? 'intro-en' : 'intro-ru');
      assert.equal(await page.locator('html').getAttribute('lang'), locale === 'ru-RU' ? 'en' : 'ru');
      await tap('intro-skip');
      assert.equal(await mode(), 'library');
      await tap('settings');
      await tap('intro-open');
      await tap('intro-skip');
      assert.equal(await mode(), 'settings');
      for (const kind of ['site', 'list', 'done']) {
        await start();
        await tap('intro-next');
        await tap('intro-next');
        await tap('intro-' + kind);
        assert.equal(await mode(), kind === 'done' ? 'library' : 'sites');
        await neutral();
      }
      await screen('empty');
      await page.evaluate(() => {
        Library.record({
          kind: 'site',
          url: 'https://example.org/film.html',
          title: 'Night',
          pos: 60,
          duration: 600
        });
        show('library');
      });
      await page.locator('.lib-top button').click();
      assert.equal(await mode(), 'sites');
      await neutral();
      await start({existing:true},settings);
      await page.evaluate(() => show('settings'));
      await tap('themes');
      await tap('theme-holidayTheme');
      const persisted = await page.evaluate(() => calls.filter(m => m.op === 'save').at(-1).data);
      assert.equal(JSON.parse(persisted).newYear,true);
      await start({existing:true},persisted);
      await page.evaluate(() => show('themes'));
      const lights = () => page.evaluate(() => document.querySelector('.lights').getAnimations().length);
      assert.equal(await lights(),0);
      assert.equal(await page.locator('.festive').isVisible(),true);
      assert.equal(await page.locator('.winter-library').isVisible(),false);
      await page.emulateMedia({reducedMotion:'no-preference'});
      assert.equal(await lights(),1);
      if (process.argv.includes('--shots')) await page.screenshot({path:'.build/' + locale + '-holiday.png'});
      await page.emulateMedia({reducedMotion:'reduce'});
      assert.equal(await lights(),0);
      for(const name of ['springTheme','summerTheme','autumnTheme','halloweenTheme','retroTheme']){
        await tap('theme-'+name);
        assert(await page.locator('.art-'+name).isVisible());
        assert.equal(await page.locator('.season-art:visible').count(),1);
        assert.equal(await page.locator('.winter-scene:visible').count(),0);
      }
      await tap('theme-winter');
      assert.equal(await page.locator('.festive').isVisible(),false);
      await tap('theme-classicTheme');
      assert.equal(await page.locator('.solstice').isVisible(),false);
      for (const native of [false, true]) {
        await start({existing: true}, persisted);
        await page.evaluate((native) => {
          if (native) NativeStream.open('https://example.org/demo.mp4', false);
          else choose('example.org', 'https://example.org/');
          show('settings');
        }, native);
        await page.emulateMedia({reducedMotion:'no-preference'});
        assert.equal(await lights(),0);
        await page.emulateMedia({reducedMotion:'reduce'});
        const guide = page.locator('[data-do="intro-open"]');
        assert(await guide.isVisible());
        const version = await page.evaluate(() => buildInfo.version + '.' + buildInfo.build);
        assert((await page.locator('#content').innerText()).includes(version));
        assert(await page.evaluate(() => Updates.render().includes(buildInfo.display)));
        for (const [width,height] of [[320,568],[844,390],[390,790]]) {
          await page.setViewportSize({width,height});
          const bounds = await page.evaluate(async () => {
            const sheet = document.getElementById('sheet');
            const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            sheet.scrollTop = 0;
            await settle();
            sheet.scrollTop = 230;
            await settle();
            const header = sheet.querySelector('header');
            const hidden = header.getBoundingClientRect().bottom <= 0;
            sheet.scrollTop -= 44;
            await settle();
            const box = header.getBoundingClientRect();
            if (!hidden || box.height < 44) throw Error('Header did not hide and return');
            return [box.left, box.right - sheet.clientWidth, box.top, getComputedStyle(header).backgroundColor];
          });
          assert.deepEqual(bounds.slice(0,3), [0,0,0]);
          assert.match(bounds[3], /^rgba?\(/);
        }
        await page.evaluate(() => { document.getElementById('sheet').scrollTop = 0; calls.length = 0; });
        if (process.argv.includes('--shots') && native)
          await page.screenshot({path:'.build/' + locale + '-guide.png'});
        await guide.click();
        assert.equal(await mode(),'intro');
        await tap('intro-skip');
        assert.equal(await mode(),'settings');
        assert(await page.evaluate(() => opened && !calls.some(m => ['open','stream','stop'].includes(m.op))));
        await guide.click();
        await page.evaluate(() => receive({type:'path',value:{kind:'cell',costly:true,allowed:false}}));
        assert.equal(await mode(),'gate');
      }
      await page.close();
    }
    assert.deepEqual(errors, []);
    console.log('PASS RU/EN first launch, source selection, upgrade, restore, skip and replay');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

'use strict';
// Local HTML fixtures only. Run from the repository root with node tests/ads.js [--webkit].
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const {filters}=require('../tools/filters.js')(name=>readFileSync('App/'+name,'utf8'));
const rules=filters.filter(r=>r.action.type==='block'&&!r.trigger['if-domain'])
  .map(r=>new RegExp(r.trigger['url-filter'],'i'));
const blocked=path=>rules.some(r=>r.test('https://media.example.org/'+path));
for(const path of ['player/vast','v1/ads/vpaid','v1/ad?ad_type=preroll&n=2','clip?x=1&ad_type=preroll'])
  assert(blocked(path),path);
for(const path of ['movies/vast-land','clip?x=/v1/preroll','clip?ad_type=prerolling','clip?x=1&ad_type=prerolling'])
  assert(!blocked(path),path);
for(const rule of filters)if(rule.action.type==='css-display-none')
  assert(!rule.action.selector.includes('/branding/'));

(async()=>{
  const browser=process.argv.includes('--webkit')?await webkit.launch():
    await chromium.launch({executablePath:process.env.EDGE||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'});
  try{
    const page=await browser.newPage();
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>route.request().isNavigationRequest()?route.fulfill({
      contentType:'text/html',body:`<body style="background-image:url(/branding/wall.png)">
        <div id="player" style="background-image:url(/branding/header.png)">
          <video></video><div>Ad 1 of 2</div>
          <button form="account">Skip ad</button>
          <button aria-hidden="true">Skip ad</button>
          <div style="opacity:0"><button>Skip ad</button></div>
          <label><input type="checkbox"><span role="button">Skip ad</span></label>
          <a href="#bad"><span role="button">Skip ad</span></a>
          <div style="position:relative"><button id="safe">Skip</button>
            <div id="cover" style="position:absolute;inset:0"></div></div>
        </div>
        <div id="timer">00</div><ins id="late"></ins>
        <div role="toolbar" style="position:absolute;left:0;top:360px">
          <canvas id="tools" width="100" height="400"></canvas>
        </div>
        <div role="navigation" style="position:absolute;right:0;top:360px">
          <canvas id="links" width="100" height="400"></canvas>
        </div>
        <div id="tabs" role="toolbar" style="position:fixed;bottom:0;width:100%;height:18vh">
          <canvas></canvas><button>×</button>
        </div></body>`
    }):route.abort());
    await page.goto('https://rezka.fi/fixture');
    await page.evaluate(()=>{
      window.clicks=[];
      document.addEventListener('click',e=>{e.preventDefault();clicks.push(e.target.id)});
      Object.defineProperty(document.querySelector('video'),'duration',{value:15});
      const select=document.querySelectorAll.bind(document);
      window.railChecks=0;
      document.querySelectorAll=selector=>{
        if(selector.includes('img,iframe,canvas,object'))railChecks++;
        return select(selector);
      };
    });
    await page.addScriptTag({path:'App/ads.js'});
    assert(await page.locator('video').isVisible());
    assert(await page.locator('#tabs').isVisible());
    assert(await page.locator('#tools').isVisible());
    assert(await page.locator('#links').isVisible());
    assert.equal(await page.evaluate(()=>getComputedStyle(document.body).backgroundImage),'none');
    await page.evaluate(()=>document.querySelector('#late').setAttribute('data-cp-host','example.org'));
    await page.waitForFunction(()=>document.getElementById('late').hidden);
    assert.deepEqual(await page.evaluate(()=>clicks),[]);
    await page.evaluate(()=>document.querySelector('#cover').remove());
    await page.waitForFunction(()=>clicks.length>0);
    assert.deepEqual(await page.evaluate(()=>clicks),['safe']);
    await page.waitForTimeout(350);
    const before=await page.evaluate(()=>railChecks);
    assert(before>0);
    await page.evaluate(()=>{
      const timer=document.querySelector('#timer');
      for(let n=0;n<100;n++)timer.textContent=String(n);
    });
    await page.waitForTimeout(320);
    assert.equal(await page.evaluate(()=>railChecks),before);
    assert.deepEqual(await page.evaluate(()=>clicks),['safe']);
    // Inject at document start and keep load pending, like a slow image on ADSL.
    const early=await browser.newPage();
    early.setDefaultTimeout(4000);
    early.on('pageerror',error=>errors.push(error.message));
    await early.addInitScript({path:'App/ads.js'});
    await early.route('**/*',route=>{
      if(route.request().isNavigationRequest())return route.fulfill({
        contentType:'text/html',body:'<div class="ad-popup"></div><img src="/pending.png">'
      });
      if(route.request().resourceType()!=='image')return route.abort();
    });
    await early.goto('https://rezka.fi/early',{waitUntil:'domcontentloaded'});
    await early.waitForFunction(()=>document.querySelector('.ad-popup').hidden);
    assert.notEqual(await early.evaluate(()=>document.readyState),'complete');
    await early.close();
    assert.deepEqual(errors,[]);
    console.log('PASS network filter boundaries, background, late host, protected controls, countdown scan budget');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

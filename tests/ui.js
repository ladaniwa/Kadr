const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const filters=require('../.build/Payload/Kadr.app/rules.json');
const extra=require('../.build/Payload/Kadr.app/hosts.json');
assert(extra.length>5000);
const patterns=filters.concat(extra).filter(r=>r.action.type==='block').map(r=>new RegExp(r.trigger['url-filter'],'i'));
const blocked=url=>patterns.some(re=>re.test(url));
for(const ad of ['https://video.example.org/vast.xml?tag=1','https://cdn.example.org/player/vpaid/script.js',
 'https://rezka.fi/point/?method=video_link&xl=test','https://rezka.fi/preroll/test.mp4',
 'https://a.b.vastroll.ru/offer','https://cdn.example.org/v1/ad?x=1&ad_type=preroll',
 'https://analytics.163.com/event'])assert(blocked(ad),ad);
for(const content of ['https://cdn.example.org/movie/master.m3u8','https://rezka.fi/point/?method=video_link&id=123',
 'https://cdn.example.org/cinema/720/part001.ts','https://rezka.fi/films/123-vast.html',
 'https://cdn.example.org/film.mp4?source=/vast.xml'])assert(!blocked(content),content);
console.log('PASS release rule patterns and playback controls');
assert(blocked('https://ad.doubleclick.net/js'));
assert(blocked('https://doubleclick.net/'));
assert(blocked('https://res63.traffer.net/code/brload/263/load_brclass'));
assert(blocked('https://cdn.traffer.biz/branding/3/4/image.jpg'));
assert(blocked('https://z.cdn.adnetwork.bet/load?type=branding'));
assert(!blocked('https://act.hdrezka.inc/templates/rezka/assets/js/app.js'));
assert(!blocked('https://notdoubleclick.net/'));
assert(!blocked('https://rezka.fi/films/example.html'));
const wifi={kind:'wifi',allowed:1,costly:false}, cell={kind:'cell',allowed:0,costly:true};
const url='https://rezka.fi/series/test/111-demo.html';
(async()=>{
 const english=process.argv.includes('--en');
 const browser=process.argv.includes('--webkit')?await webkit.launch({headless:true}):await chromium.launch({executablePath:process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:760},hasTouch:true,isMobile:true,locale:english?'en-US':'ru-RU'});
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.addInitScript(()=>{
    window.calls=[];
    window.webkit={messageHandlers:{controls:{postMessage:msg=>calls.push(msg)}}};
  });
  await page.route(/^https?:/,route=>{errors.push(route.request().url());route.abort()});
  const emit=(type,value)=>page.evaluate(m=>receive(m),{type,value});
  const get=op=>page.evaluate(op=>calls.filter(x=>x.op===op),op);
  const tap=id=>page.locator('[data-do="'+id+'"]:visible').first().tap({timeout:4000});
  const controlAttr=(id,name)=>page.locator('[data-do="'+id+'"]:visible').first().getAttribute(name);
  const shot=async name=>{
   await page.waitForTimeout(320);
   await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
   assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth && document.getElementById('sheet').scrollWidth<=innerWidth));
   if(english)assert.doesNotMatch(await page.innerText('body'),/[а-яё]/i);
   await page.screenshot({path:'.build/'+(process.argv.includes('--webkit')?'wk-':'')+(english?'en-':'')+name+'.png'});
  };
  const init=async (path,data='')=>{
    await page.goto(pathToFileURL(resolve('.build/Payload/Kadr.app/Panel.html')).href);
    assert.equal((await get('ready')).length,1,errors.join(';'));
    await emit('init',data);await emit('path',path);
    if(await page.evaluate(()=>mode==='library'))await tap('sites');
  };
  await init(wifi);assert.equal((await get('open')).length,0);
  const fixture=await browser.newPage();
  const fake='https://rezka.fi/fixture';
  await fixture.route('**/*',route=>route.request().url()===fake?
    route.fulfill({contentType:'text/html',body:`<body class="active-brand">
    <div class="ad-branding">Ad</div><div id="bn_test">Banner</div>
    <div id="player"><video controls></video><a href="/help/aHR0c123">Overlay</a></div>
    <div class="b-content__main"><div id="test" style="height:250px;overflow:hidden">Ad</div></div>
    <button id="normal">Episodes</button></body>`}):route.abort());
  await fixture.goto(fake);
  assert(await fixture.locator('#bn_test').isVisible());
  await fixture.addScriptTag({path:'.build/Payload/Kadr.app/ads.js'});
  await fixture.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<div class="ad-popup">Popup</div>'));
  await fixture.waitForFunction(()=>window.kadrHiddenAds()===5,null,{timeout:3000});
  for(const selector of ['.ad-popup','#bn_test','.ad-branding','#player a','#test'])assert(await fixture.locator(selector).isHidden());
  for(const selector of ['#normal','video'])assert(await fixture.locator(selector).isVisible());
  await fixture.evaluate(()=>{
    document.body.insertAdjacentHTML('beforeend',`<div id="random" style="position:fixed;z-index:999;bottom:0;left:0;width:100%;height:22vh;display:block!important"><canvas></canvas><button>×</button></div>
    <div id="account" style="position:fixed;z-index:99;top:0;left:0;width:100%;height:60px"><form><input></form><button>×</button></div>`);
  });
  await fixture.waitForFunction(()=>document.getElementById('random').hidden,null,{timeout:3500});
  assert(await fixture.locator('#random').isHidden());
  assert(await fixture.locator('#account').isVisible());
  await fixture.evaluate(()=>{
    const p=document.getElementById('player'), v=p.querySelector('video');
    p.insertAdjacentHTML('beforeend','<div id="badge">Реклама 1/2</div><button disabled>Пропустить через 15</button>');
    Object.defineProperties(v,{paused:{value:false,writable:true},ended:{value:false,writable:true},readyState:{value:4},duration:{value:20,writable:true},
      currentTime:{value:0,writable:true},seekable:{value:{length:1,end:()=>9999}}});
    v.dispatchEvent(new Event('playing'));
  });
  assert.equal(await fixture.evaluate(()=>document.querySelector('video').currentTime),19.9);
  await fixture.evaluate(()=>{
    const v=document.querySelector('video'), b=document.querySelector('#player button');
    v.paused=true;v.ended=true;
    window.skipped=0;b.onclick=()=>window.skipped++;
    b.innerHTML='<span>Пропустить через</span> <span>0</span>';
  });
  await fixture.waitForTimeout(300);
  assert.equal(await fixture.evaluate(()=>window.skipped),0);
  await fixture.evaluate(()=>document.querySelector('#player button').disabled=false);
  await fixture.waitForFunction(()=>window.skipped===1,null,{timeout:2500});
  await fixture.evaluate(()=>{
    document.querySelector('#badge').textContent='Реклама 2/2';
    document.querySelector('#player button').innerText='Пропустить';
  });
  await fixture.waitForFunction(()=>window.skipped===2,null,{timeout:2500});
  await fixture.waitForTimeout(820);
  assert.equal(await fixture.evaluate(()=>window.skipped),2);
  await fixture.evaluate(()=>{
    document.querySelector('#badge').textContent='Реклама 3/3';
    document.querySelector('#player button').textContent='Пропустить через 1';
    document.querySelector('video').dispatchEvent(new Event('playing'));
    document.querySelector('#badge').textContent='';
    document.querySelector('#player button').textContent='Пропустить рекламу';
  });
  await fixture.waitForFunction(()=>window.skipped===3,null,{timeout:2500});
  assert.equal(await fixture.evaluate(()=>{
    const v=document.querySelector('video');v.paused=false;v.ended=false;v.currentTime=0;v.duration=2400;
    v.dispatchEvent(new Event('playing'));return v.currentTime;
  }),0);
  assert.equal(await fixture.evaluate(()=>{
    const v=document.querySelector('video'); v.duration=30; document.getElementById('badge').remove();
    v.dispatchEvent(new Event('playing'));return v.currentTime;
  }),0);
  await fixture.evaluate(()=>{
    document.body.insertAdjacentHTML('beforeend',`<div class="reklama"><ins data-cp-domain="example.org"></ins></div>
    <div id="rotating" style="position:fixed;inset:0;z-index:-1"><div style="background:url(https://cdn.traffer.biz/branding/test.jpg)"></div></div>
    <aside style="position:absolute;width:24vw;right:0;top:100px"><canvas id="rail" style="width:100%;height:125vw"></canvas>
    <img id="poster" style="width:100%;height:36vw"></aside>`);
  });
  await fixture.waitForFunction(()=>document.querySelector('#rail').hidden&&document.querySelector('#rotating').hidden,null,{timeout:3000});
  assert(await fixture.locator('#poster').isVisible());
  assert(await fixture.locator('.reklama').isHidden());
  assert(await fixture.locator('video').isVisible());
  console.log('PASS side rail, fixed branding, consecutive ended ads, disappearing label, zero countdown, disabled button');
  await fixture.reload();assert(await fixture.locator('#bn_test').isVisible());
  await fixture.close();
  console.log('PASS offline banner, late popup, player overlay and disabled filter');
  assert.equal((await get('stream')).length,0);await shot('sources');
  assert.equal(await page.getAttribute('html','lang'),english?'en':'ru');
  await tap('settings');await tap('wifi');await shot('wifi');
  await tap('set-adsl');assert.equal((await get('wifi')).at(-1).wifi,'adsl');
  await tap('language');await tap(english?'set-ru':'set-en');
  assert.equal(await page.getAttribute('html','lang'),english?'ru':'en');
  const localized=(await get('save')).at(-1).data;
  await init(wifi,localized);
  assert.equal(await page.getAttribute('html','lang'),english?'ru':'en');
  const expectedHeading=english?'Источники':'Sources';
  assert(await page.getByRole('heading',{name:expectedHeading,exact:true}).isVisible());
  assert.equal(await page.innerText('#content h1 .title-text'),expectedHeading);
  assert.equal(await page.locator('[data-do="pick-0"]').count(),0);
  await tap('extra-sites');await tap('extra-cancel');
  assert.equal(await page.locator('[data-do="pick-1"]').count(),0);
  await tap('extra-sites');await tap('extra-confirm');
  assert.equal((await get('open')).length,0);
  assert.equal(JSON.parse((await get('save')).at(-1).data).extraSites,true);
  await init(wifi,(await get('save')).at(-1).data);
  await tap('pick-0');assert.equal((await get('open')).at(-1).adapter,'episodes');await emit('start');await emit('page',url);
  await emit('sample',{top:true,url,frame:{id:'web',episode:'S2E3',resources:0,hiddenSizes:0,bytes:0,video:true,duration:600,pos:22,buffer:3,stalls:1,wait:2}});
  await tap('stats');await tap('fill');assert.equal((await get('command')).at(-1).target,25);
  await tap('settings');await tap('language');await tap(english?'set-en':'set-ru');
  assert.match(await page.innerText('#content'),english?/Season 2 · Episode 3/:/Сезон 2 · Серия 3/);
  await tap('stats');await shot('switched');
  assert.equal((await get('open')).length,1);
  await init(wifi,JSON.stringify({host:'rezka.fi',hosts:['rezka.fi'],last:{'rezka.fi':{url,episode:'Сезон 2 · Серия 3',pos:20,duration:600}}}));
  await tap('settings');assert.match(await page.innerText('#content'),/ADSL/);
  assert.equal(await page.getAttribute('html','lang'),'ru');
  await tap('language');await tap('set-en');assert.match(await page.innerText('#content'),/Season 2 · Episode 3/);
  console.log('PASS 1.1 migration, language switch, episode labels, Wi-Fi profile persistence, translated events');
  await init(wifi);
  await tap('extra-sites');await tap('extra-confirm');
  await tap('pick-1');assert.equal((await get('open')).at(-1).host,'kinogo.luxury');
  await tap('settings');await tap('sites');await tap('del-0');
  await tap('src-cancel');
  assert.equal(JSON.parse((await get('save')).at(-1).data).host,'kinogo.luxury');
  await tap('del-0');await tap('src-confirm');
  assert.equal(JSON.parse((await get('save')).at(-1).data).host,'');
  assert.equal(await page.locator('[data-do="pick-1"]').count(),0);
  await tap('pick-2');assert.equal((await get('open')).at(-1).url,'https://www.mosfilm.ru/cinema/');
  await init(cell);assert.equal((await get('open')).length,0);
  await tap('extra-sites');await tap('extra-confirm');
  await tap('pick-0');assert.equal((await get('open')).length,0);
  await shot('cell');
  await tap('stay');await emit('path',wifi);
  assert.equal((await get('open')).at(-1).url,'https://rezka.fi/');
  await emit('start');await emit('http',403);
  assert.match(await page.innerText('#content'),/403/);
  await tap('sites');await shot('sites');
  for(const bad of ['http://test.com','https://example.com/login','evil.org@rezka.fi','127.0.0.1','file:///etc','https://test.local','<script>']){
    await page.fill('#domain',bad);await tap('add');assert((await page.innerText('#invalid')).length>0);
  }
  await page.fill('#domain','HTTPS://Example.org/');await tap('add');
  assert.equal((await get('open')).at(-1).url,'https://example.org/');
  await tap('settings');await tap('sites');await tap('site-0');
  assert.equal((await get('open')).at(-1).url,'https://rezka.fi/');
  await tap('settings');await tap('resetZoom');
  assert.equal((await get('resetZoom')).length,1);
  assert(await page.locator('#sheet').isHidden());
  await emit('filter',1);await emit('start');await emit('http',200);await emit('page',url+'?token=PRIVATE');
  const frame={id:'a',episode:'Сезон 2 · Серия 3',video:true,bytes:2500,resources:5,hiddenSizes:2,duration:2400,pos:232,height:720,
   buffer:18,stalls:2,wait:4.2,stalled:false,paused:false,timing:[58,121,338,1520]};
  const send=(v,raw=url)=>emit('sample',{top:true,url:raw,frame:v});
  for(let i=0;i<60;i++)await send({...frame,buffer:Math.round(10+Math.sin(i*.29)*3+Math.floor(i/14)*2+i%7)});
  const data=(await get('save')).at(-1).data;
  assert(!data.includes('PRIVATE'));assert.equal(JSON.parse(data).last['rezka.fi'].pos,232);
  await tap('stats');await shot('stats');
  const counters={rx:4294967200,tx:123,in:170,out:77,errors:3,drops:0,found:1};
  await emit('counters',{kind:'wifi',stats:counters});
  await page.waitForTimeout(650);
  await emit('counters',{kind:'wifi',stats:{...counters,rx:904,in:205,out:92}});
  assert.match(await page.innerText('#content'),/35 \/ 15/);
  assert.match(await page.innerText('#content'),english?/1 KB \/ 0 B/:/1 КБ \/ 0 Б/);
  await tap('fill');assert.equal((await get('command')).at(-1).action,'fill');
  assert.equal((await get('command')).at(-1).target,10);
  await tap('close');await tap('settings');await shot('settings');await tap('close');
  await emit('path',cell);const n=(await get('open')).length;await tap('permit');
  assert.equal((await get('open')).length,n);
  await emit('path',{...cell,allowed:1});assert.equal((await get('open')).at(-1).url,url);
  await emit('start');await emit('page',url);
  await send({...frame,pos:1});await send({...frame,pos:2});
  assert.deepEqual((await get('command')).filter(c=>c.action==='seek').map(c=>c.time),[232]);
  await emit('path',wifi);assert.equal((await get('open')).length,n+1);
  await init(wifi,data);
  await emit('path',{kind:'off',allowed:0,costly:0,loaded:0});
  await emit('path',wifi);
  assert.deepEqual((await get('open')).map(x=>x.url),[url,url]);
  await emit('path',{kind:'off',allowed:0,costly:0,loaded:1});
  await emit('path',wifi);
  assert.equal((await get('open')).length,2);
  console.log('PASS reconnect during rule loading and preserve an existing page');
  await init(wifi,data);assert.equal((await get('open'))[0].url,url);
  await emit('start');await emit('page',url);await send({...frame,pos:1});
  await tap('stats');await tap('seek');assert.equal((await get('command')).at(-1).time,232);
  await emit('start');await emit('http',403);await emit('page','https://rezka.fi/films/bad.html');
  assert.equal((await get('save')).length,0);
  await init(wifi,data);await tap('settings');await tap('remember');
  assert.deepEqual(JSON.parse((await get('save')).at(-1).data).last,{});
  await tap('ad');assert.equal((await get('open')).at(-1).block,false);
  await tap('settings');await tap('auto');
  await init(wifi,(await get('save')).at(-1).data);assert.equal((await get('open')).length,0);
  await tap('site-0');assert.equal((await get('open')).length,1);
  await init(wifi);
  assert.equal(await controlAttr('webTab','aria-pressed'),'true');
  await tap('videoTab');await shot('video');
  assert.equal(await controlAttr('videoTab','aria-pressed'),'true');
  assert.equal(await controlAttr('webTab','aria-pressed'),'false');
  for(const bad of ['file:///private/demo.mp4','blob:https://test.org/blob','http://example.org/a.mp4',
    'https://name:pass@example.org/v','https://127.0.0.1/v.mp4','https://example.org/movie.html']){
    await page.fill('#domain',bad);await tap('add');assert((await page.innerText('#invalid')).length>0);
  }
  const stream='https://media.example.org/test/index.m3u8?token=PRIVATE';
  assert.equal(await page.getAttribute('#domain','aria-invalid'),'true');
  await page.fill('#domain',stream);
  assert.notEqual(await page.getAttribute('#domain','aria-invalid'),'true');
  assert.equal(await page.innerText('#invalid'),'');
  await tap('add');
  assert.equal(await page.locator('#domain').count(),0,'Dismissed panel retained the temporary input');
  assert.equal((await get('open')).length,0);assert.equal((await get('stream')).at(-1).url,stream);
  const native={id:1,pos:22,duration:600,height:720,buffer:25,rate:5000000,peak:2048000,bytes:5000000,stalls:0};
  await emit('streamSample',native);await tap('settings');
  assert.equal(await page.locator('[data-do="resetZoom"]').count(),0);
  await tap('speed-1.25');
  assert.deepEqual((await get('speed')).at(-1),{op:'speed',id:1,rate:1.25});
  await tap('pt-open');
  for(const key of ['brightness','volume','scrub','boost','pinch','autoHide','feedback']){
    const name='pt-toggle-'+key;
    const control=page.locator('[data-do="'+name+'"]');
    assert.equal(await control.getAttribute('aria-checked'),String(key!=='feedback'));
    await tap(name);
    assert.equal((await get('gestures')).at(-1)[key],key==='feedback');
    assert.equal(await control.getAttribute('aria-checked'),String(key==='feedback'));
    await tap(name);
  }
  await tap('pt-step-15');assert.equal((await get('gestures')).at(-1).step,15);
  await page.fill('#ptMinutes','1441');await tap('pt-custom');
  assert.equal(await page.getAttribute('#ptMinutes','aria-invalid'),'true');
  await page.fill('#ptMinutes','7');await tap('pt-custom');
  const deadline=(await get('sleep')).at(-1).until;
  assert(Math.abs(deadline-await page.evaluate(()=>Date.now())-420000)<5000);
  await tap('pt-extend');assert.equal((await get('sleep')).at(-1).until,deadline+600000);
  await tap('pt-cancel');assert.equal((await get('sleep')).at(-1).until,0);
  // AVPlayer keeps sending samples while the settings panel is open.
  await emit('streamSample',native);
  await tap('pt-end');assert.equal((await get('sleep')).at(-1).end,true);
  await tap('pt-cancel');await tap('close');
  await tap('zoom');assert.equal((await get('zoom')).at(-1).enabled,true);
  assert.equal(await page.locator('[data-do="session"]').count(),0);
  assert.equal(await page.locator('[data-do="pin"]').count(),0);
  await tap('limit');await shot('limit');
  await tap('cap-1500000');assert.equal((await get('limit')).at(-1).limit,1500000);
  await tap('close');await emit('path',cell);assert.equal((await get('stream')).length,1);
  // Late player callbacks must leave the metered network prompt intact.
  await emit('streamSample',{...native,pos:100});
  await emit('streamError',native.id);
  assert(await page.locator('[data-do="permit"]').isVisible());
  await tap('permit');await emit('path',{...cell,allowed:1});
  assert.deepEqual((await get('stream')).at(-1),{op:'stream',url:stream,host:'media.example.org',id:2,time:22,limit:1500000,wifi:'fast'});
  assert.deepEqual((await get('speed')).at(-1),{op:'speed',id:2,rate:1.25});
  assert.equal((await get('gestures')).at(-1).step,15);
  assert(!(await get('save')).some(s=>s.data.includes('PRIVATE')||s.data.includes('media.example.org')));
  await emit('streamError',1);assert(await page.locator('#sheet').isHidden());
  await tap('back');assert(await page.locator('#domain').isVisible());
  const permanent='https://media.example.org/video.mp4';
  await init(wifi);await page.fill('#domain',permanent);await tap('add');
  await emit('streamSample',native);await tap('settings');await tap('pin');
  await emit('streamSample',{...native,pos:69});
  const pinned=(await get('save')).at(-1).data;
  await init(wifi,pinned);assert.equal((await get('open')).length,0);
  assert.equal((await get('stream')).at(-1).url,permanent);
  assert.equal((await get('stream')).at(-1).time,69);
  await tap('settings');await tap('remember');
  assert.equal(JSON.parse((await get('save')).at(-1).data).pinned,undefined);
  await init(cell,pinned);assert.equal((await get('stream')).length,0);
  await tap('permit');await emit('path',{...cell,allowed:1});assert.equal((await get('stream')).length,1);
  await tap('back');assert.equal(JSON.parse((await get('save')).at(-1).data).pinned,undefined);
  console.log('PASS opt-in link retention, signed link exclusion, resume and deletion');
  await init(wifi,pinned);
  await emit('installation',{bundle:'app.ladaniwa.kadr',existing:1,restored:0});
  await tap('settings');
  assert.equal(await controlAttr('backup','role'),'switch');
  assert.equal(await controlAttr('backup','aria-checked'),'false');
  await tap('backup');
  assert.equal(await controlAttr('backup','aria-checked'),'true');
  const savedCopy=(await get('backup')).at(-1);
  assert(savedCopy.enabled);assert(!savedCopy.data.includes(permanent));
  assert(!Object.hasOwn(JSON.parse(savedCopy.data),'pinned'));
  await page.locator('[data-do="backup"]').evaluate(el=>el.scrollIntoView({block:'center'}));await shot('backup');
  await tap('backup');assert.deepEqual((await get('backup')).at(-1),{op:'backup',enabled:false});
  await init(wifi,savedCopy.data);await emit('installation',{bundle:'app.ladaniwa.kadr',existing:0,restored:1});
  await tap('settings');assert.match(await page.innerText('#content'),english?/Restored from Keychain/:/Восстановлено из Связки/);
  console.log('PASS ad countdown and content separation, fixed footer, opt-in preferences backup');
  await init(wifi,data);await emit('start');await emit('http',200);await emit('page',url);
  await send({...frame,direct:'blob:https://example.org/123'});
  assert(await page.locator('#playButton').isHidden());
  await send({...frame,direct:stream});await tap('player');await shot('transfer');
  assert(!(await page.innerText('#content')).includes('PRIVATE'));
  // A replaced video must be confirmed again before the native player opens.
  await send({...frame,id:'replacement',duration:2500,direct:permanent});
  await tap('startPlayer');assert.equal((await get('stream')).length,0);
  await send({...frame,id:'replacement',duration:2500,direct:stream});
  await tap('startPlayer');assert.equal((await get('stream')).length,0);
  await tap('startPlayer');assert.equal((await get('stream')).at(-1).time,232);
  for(let i=0;i<60;i++)await emit('streamSample',{...native,pos:237+i,buffer:Math.round(24+Math.sin(i*.26)*6+i%4),duration:2400});
  assert.equal(JSON.parse((await get('save')).at(-1).data).last['rezka.fi'].pos,292);
  assert(!(await get('save')).some(s=>s.data.includes('PRIVATE')));
  await tap('stats');assert.match(await page.innerText('#content'),english?/5\.00 MB/:/5,00 МБ/);await shot('native');
  assert.match(await page.innerText('#content'),english?/Automatic/:/Автоматически/);
  await tap('settings');await tap('wifi');await tap('set-adsl');await tap('stats');
  assert.match(await page.innerText('#content'),english?/45 s/:/45 с/);
  await emit('path',{...wifi,limited:true});
  assert.match(await page.innerText('#content'),english?/8 s/:/8 с/);
  assert.equal((await get('stream')).length,1);
  await emit('streamError',1);await tap('return');assert.equal((await get('open')).at(-1).url,url);
  await init(cell);await tap('videoTab');await page.fill('#domain',stream);await tap('add');
  assert.equal((await get('stream')).length,0);await tap('stay');await emit('path',wifi);
  assert.equal((await get('stream')).length,1);assert.equal((await get('open')).length,0);
  console.log('PASS first launch, presets, manual stream, direct handoff, traffic limit, stalled link, return to page');
  const variants={id:1,sizes:[{width:1920,height:1080},{width:1280,height:720},{width:640,height:360},{width:854,height:480},{width:1280,height:720}]};
  await init(wifi);await page.fill('#domain',permanent);await tap('add');
  const tail={...native,pos:599,buffer:1,rate:100000};
  for(const [change,amber] of [[{},false],[{duration:0},true],[{pos:200},true],[{stalled:true},true],[{mediaError:true},true]]){
    await emit('streamSample',{...tail,...change});
    assert.equal(await page.locator('#signal').evaluate(el=>el.classList.contains('amber')),amber);
  }
  console.log('PASS buffered tail, live, seek, stall and error signal');
  await emit('streamSample',native);await emit('variants',{id:1,sizes:[]});
  await tap('quality');assert.equal(await page.locator('[data-do^="height-"]').count(),0);
  await emit('variants',{...variants,id:0});assert.equal(await page.locator('[data-do^="height-"]').count(),0);
  await emit('variants',variants);
  assert.equal(await page.locator('[data-do^="height-"]').count(),5);
  await tap('height-720');
  assert.deepEqual((await get('quality')).at(-1),{op:'quality',height:720,id:1});
  assert.equal(await page.innerText('#qualityLabel'),'720p');
  await emit('streamSample',{...native,epoch:8,quality:720,rate:500000});
  assert.equal((await get('buffer')).at(-1).cap,0);
  assert.equal((await get('buffer')).at(-1).epoch,8);
  await emit('streamSample',{...tail,epoch:7,stalled:true});
  assert.equal(await page.locator('#signal').evaluate(el=>el.classList.contains('amber')),false);
  console.log('PASS manual height, stale sample after policy change');
  await tap('quality');await shot('quality');
  await tap('height-0');assert.equal((await get('quality')).at(-1).height,0);
  await tap('wide');assert.equal((await get('wide')).at(-1).ru,!english);
  await tap('settings');await tap('pip');
  assert.equal((await get('pip')).at(-1).auto,true);await shot('playback');
  const pipPrefs=(await get('save')).at(-1).data;
  await emit('restore',1);assert(await page.locator('#sheet').isHidden());
  await init(wifi,pipPrefs);await page.fill('#domain',permanent);await tap('add');
  assert.equal((await get('pip')).at(-1).auto,true);
  await tap('settings');await tap('erase');await shot('erase');
  await tap('settings');assert.equal((await get('clear')).length,0);
  await tap('erase');await tap('confirmErase');assert.equal((await get('clear')).length,1);
  const beforeClear=await page.evaluate(()=>JSON.stringify(prefs));
  await emit('clearUnavailable',null);
  assert.equal(await page.evaluate(()=>JSON.stringify(prefs)),beforeClear);
  await tap('erase');await tap('confirmErase');assert.equal((await get('clear')).length,2);
  await emit('cleared',1);await emit('path',wifi);await tap('sites');
  assert.equal((await get('open')).length,0);assert(await page.locator('#domain').isVisible());
  await init(wifi,data);await emit('start');await emit('page',url);
  const choices=[{height:720,url:permanent},{height:360,url:'https://media.example.org/360.mp4'},{height:480,url:'https://other.example.org/480.mp4'}];
  await send({...frame,direct:permanent,choices});await tap('player');await tap('startPlayer');
  await emit('variants',{id:1,sizes:[]});await emit('streamSample',{...native,pos:93});
  await tap('quality');assert.equal(await page.locator('[data-do^="source-"]').count(),2);
  await tap('source-1');assert.equal((await get('stream')).at(-1).url,choices[1].url);
  assert.equal((await get('stream')).at(-1).time,93);
  await emit('path',cell);assert.equal((await get('stream')).length,2);
  await init(wifi,JSON.stringify({host:'example.org',hosts:['example.org'],last:{'example.org':{url:'https://other.example.org/demo.html',pos:-30}},pinned:{url:stream}}));
  assert.equal((await get('stream')).length,0);assert.equal((await get('open'))[0].url,'https://example.org/');
  await init(wifi,'invalid');assert.equal((await get('open')).length,0);
  await emit('storageError');await tap('settings');assert(await page.locator('.warning').isVisible());
  console.log('PASS PiP preferences, restore, rotation request, adaptive and file quality, invalid data, clear confirmation');
  await init(wifi,data);await emit('start');await emit('page',url);
  const paused={...frame,pos:157,paused:true,title:'Northern Lights'};
  await send(paused);await tap('settings');await tap('library');await shot('library');
  await tap('lib-clear');await tap('lib-confirm');await send(paused);
  assert.equal(JSON.parse((await get('library')).at(-1).data).history.length,0);
  assert.deepEqual(JSON.parse((await get('save')).at(-1).data).last,{});
  await tap('traffic');await shot('traffic');await tap('traffic-30');
  console.log('PASS no resurrection after history deletion, usage navigation and player settings');
  await init(wifi,JSON.stringify({...JSON.parse(data),backup:true}));
  await emit('start');await emit('page',url);
  const finished={...frame,pos:2399,paused:true};
  await send(finished);
  assert.equal(JSON.parse((await get('save')).at(-1).data).last['rezka.fi'].pos,0);
  const writes=await get('save'), backups=await get('backup');
  for(let i=0;i<5;i++)await send(finished);
  assert.equal((await get('save')).length,writes.length);
  assert.equal((await get('backup')).length,backups.length);
  console.log('PASS end-of-video bookmarks do not repeatedly write settings or Keychain');
  await init(wifi,data);await emit('filter',{core:1,hosts:1});await emit('start');await emit('page',url);
  await send({...frame,frame:'aa',ads:5});await send({...frame,frame:'aa',ads:5});await emit('popup');
  await tap('stats');
  assert.equal(await page.getByText(english?'Elements hidden':'Скрыто элементов',{exact:true}).locator('..').locator('b').innerText(),'5');
  assert.equal(await page.getByText(english?'New windows declined':'Новые окна отклонены',{exact:true}).locator('..').locator('b').innerText(),'1');
  await page.getByText(english?'Network rules':'Сетевые правила',{exact:true}).evaluate(el=>el.scrollIntoView({block:'center'}));
  await shot('adblock');
  await emit('filter',{core:0,hosts:1});assert.match(await page.innerText('#content'),english?/One rule list/:/Один из списков/);
  await emit('start');assert.equal(await page.getByText(english?'Elements hidden':'Скрыто элементов',{exact:true}).locator('..').locator('b').innerText(),'0');
  await init({kind:'off',allowed:false,costly:false});assert.equal((await get('open')).length,0);
  await emit('path',cell);await page.setViewportSize({width:320,height:540});await shot('narrow');
  await page.setViewportSize({width:740,height:310});await shot('landscape');
  assert.deepEqual(errors,[]);
  console.log('PASS controls, privacy, domains, filtering, HTTP errors, mobile gate, resume, stats and commands');
  const sensor=await browser.newPage();
  await sensor.setContent('<video preload="none"><source label="720p" src="https://cdn.example.org/test.m3u8?key=temp" type="application/x-test"><source size="480" src="https://cdn.example.org/480.mp4" type="application/x-test"></video>');
  await sensor.evaluate(()=>{
    window.samples=[];
    window.webkit={messageHandlers:{sensor:{postMessage:v=>{
      samples.push(v);
      if(samples.length===1)return {id:v.id,action:'fill',target:10};
      if(samples.length===2)return {id:v.id,action:'fill',target:25};
      return {id:v.id,action:'seek',time:112};
    }}}};
    const v=document.querySelector('video');
    Object.defineProperties(v,{currentSrc:{value:'https://cdn.example.org/test.m3u8?key=temp',writable:true},readyState:{value:3},
     currentTime:{writable:true,value:15},duration:{value:600},buffered:{value:{length:2,start:i=>i?60:0,end:i=>i?80:27}},
     paused:{writable:true,value:false},pause:{value:()=>{v.paused=true;v.dispatchEvent(new Event('pause'))}}});
  });
  await sensor.addScriptTag({path:'.build/Payload/Kadr.app/sensor.js'});
  await sensor.evaluate(()=>{
    const v=document.querySelector('video');
    for(const evt of ['playing','waiting','waiting'])v.dispatchEvent(new Event(evt));
  });
  await sensor.waitForFunction(()=>samples.length>=3,null,{timeout:8000});
  const result=await sensor.evaluate(()=>({samples,pos:document.querySelector('video').currentTime}));
  assert.equal(result.samples[0].buffer,12);assert.equal(result.samples[0].stalls,1);
  assert.equal(result.samples[1].paused,false);
  assert.equal(result.samples[1].note,'enough');
  assert.equal(result.samples[2].target,25);
  assert.equal(result.samples[2].paused,true);assert.equal(result.pos,112);
  assert.equal(result.samples[0].direct,'https://cdn.example.org/test.m3u8?key=temp');
  assert.deepEqual(result.samples[0].choices.map(o=>o.height),[720,480]);
  await sensor.evaluate(()=>{document.querySelector('video').currentSrc='blob:https://example.org/123'});
  await sensor.waitForFunction(()=>samples.at(-1).direct==='',null,{timeout:4000});
  console.log('PASS disjoint buffered ranges, deduplication of stalls, pause, seek');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

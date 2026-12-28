'use strict';
// Real packaged UI, offline bridge. Only synthetic hosts and in-memory responses.
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const wk=process.argv.includes('--webkit'),base=process.argv.includes('--base');
const wifi={kind:'wifi',allowed:true,costly:false},off={kind:'off',allowed:false,costly:false},
  cell={kind:'cell',allowed:false,costly:true};
(async()=>{
  const browser=wk?await webkit.launch():await chromium.launch(require('./browser-options')());
  try {
    for(const language of ['ru','en']){
      const ru=language==='ru',host='example.org',second='studio.example.org';
      const data={host,hosts:[host,second],auto:false,language,sources:{primary:host,items:{
        [host]:{name:ru?'Вечернее кино':'Evening cinema',privateMode:true,path:'/films/'},
        [second]:{name:ru?'Короткий метр':'Short films',pinned:true}}}};
      const p=await browser.newPage({viewport:{width:390,height:844},locale:language,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
      p.setDefaultTimeout(6000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.route(/^https?:/,r=>{errors.push('network');return r.abort()});
      await p.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}}});
      const send=(type,value)=>p.evaluate(m=>receive(m),{type,value});
      const tap=a=>p.locator('[data-do="'+a+'"]:visible').first().tap();
      const get=op=>p.evaluate(op=>calls.filter(m=>m.op===op),op);
      const shot=async name=>{
        if(process.argv.includes('--shots')) await p.screenshot({path:'.build/views/'+(base?'253':'254')+'-'+language+'-'+name+'.png'});
      };
      const start=async(raw=data)=>{
        await p.goto(pathToFileURL(base?'../baseline4.html':'.build/Payload/Kadr.app/Panel.html').href);
        await send('stores',{updates:'{"v":1,"auto":false}',library:'',traffic:''});
        await send('init',JSON.stringify(raw));
        await send('path',wifi);
        assert.equal((await get('open')).length,0);
        await tap('sites');
        for(const op of ['open','probe']) assert.equal((await get(op)).length,0);
      };
      await start();await shot('home');
      if(base){await tap('videoTab');await shot('video');await p.close();continue}
      const aligned=async()=>assert(await p.locator('.src-primary strong').evaluate(el=>{
        const a=el.querySelector('svg').getBoundingClientRect(),b=el.querySelector('span').getBoundingClientRect();
        return a.right<=b.left && Math.abs(a.top+a.height/2-b.top-b.height/2)<2;
      }),'current checkmark belongs beside the name');
      await aligned();
      const state=()=>p.innerText('.src-primary [data-source-state]');
      const fresh=ru?'Ещё не проверялся':'Not checked yet';
      assert.equal(await state(),fresh);
      assert.match(await p.innerText('.src-primary'),/Временный сеанс|Temporary session/);
      assert.match(await p.innerText('.src-pinned'),/Обычный сеанс|Standard session/);
      await tap('site-1');
      const opened=await get('open');
      assert.equal(opened.length,1);assert.equal(opened[0].url,'https://example.org/films/');
      assert.equal(opened[0].privateMode,true);assert.equal(JSON.parse((await get('save')).at(-1).data).auto,false);
      assert(await p.evaluate(()=>document.body.classList.contains('loading')));
      await send('http',503);
      assert(!await p.evaluate(()=>document.body.classList.contains('loading')));
      await p.locator('#content [data-do="reload"]').tap();
      assert.equal((await get('open')).length,2);
      assert.equal((await get('open'))[1].privateMode,true);
      assert.equal((await get('open'))[1].url,opened[0].url);
      await start();
      await tap('settings');await tap('sites');
      for(const [path,label] of [[off,ru?'Нет сети':'Offline'],[cell,ru?'Платная сеть запрещена':'Metered access blocked'],[wifi,fresh]]){
        await send('path',path);assert.equal(await state(),label);
      }
      await tap('src-edit-1');await shot('editor');
      await p.fill('#src-name','Draft');
      await send('path',cell);await tap('src-probe');
      assert.equal(await p.inputValue('#src-name'),'Draft');
      assert.equal((await get('probe')).length,0);
      await send('path',wifi);
      const probe=async()=>{await tap('src-probe');return (await get('probe')).at(-1)};
      const reply=(r,status)=>send('probeResult',{host:r.host,id:r.id,status});
      let old=await probe();
      await send('path',off);await send('path',wifi);await reply(old,0);
      assert.equal(await p.innerText('#src-result'),fresh);
      old=await probe();await p.fill('#src-host','other.example.org');await reply(old,503);
      assert.equal(await p.innerText('#src-result'),'');
      await tap('src-cancel');await tap('src-edit-0');old=await probe();
      await tap('src-cancel');await tap('src-edit-1');
      for(const [status,re] of [[0,/Нет ответа|No response/],[405,/HEAD/],[302,/Перенаправление|Redirect/],[503,/Временно недоступен|Temporarily unavailable/]]){
        const r=await probe();await reply(old,200);await reply(r,status);
        assert.match(await p.innerText('#src-result'),re);
      }
      await tap('src-cancel');assert.match(await state(),/503/);
      await send('path',cell);await send('path',wifi);assert.match(await state(),/503/);
      assert.equal((await get('probe')).length,7);
      // Native reportNetwork cancels an active HEAD before publishing path.
      for(const [code,path] of [[503,cell],[200,off]]){
        await tap('src-edit-1');
        if(code===200) await reply(await probe(),200);
        const active=await probe(),count=(await get('probe')).length;
        await send('probeResult',{id:active.id,host:active.host,status:0,reason:'network'});
        await send('path',path);
        await send('path',wifi);
        await reply(active,404);
        assert((await p.innerText('#src-result')).includes('HTTP '+code),'cancel before path lost HTTP '+code);
        assert(await p.locator('[data-do="src-probe"]').isEnabled());
        await tap('src-cancel');
        assert((await state()).includes('HTTP '+code));
        assert.equal((await get('probe')).length,count);
      }
      console.log('PASS',language,'native cancellation before path preserves 503 and 200');
      await start();await tap('del-1');await tap('src-confirm');
      assert.equal(await p.locator('.src-primary').count(),0);
      await start({...data,host:'rezka.fi',hosts:['rezka.fi'],sources:{primary:'rezka.fi'}});
      assert.equal(await p.locator('.src-primary,.src-open').count(),0);
      await start();
      await tap('videoTab');await shot('video');
      const saves=(await get('save')).length;
      await p.fill('#domain','https://example.org/page.html?token=SECRET');await tap('add');
      assert(!((await p.innerText('#sheet')).includes('SECRET')));
      assert.equal((await get('stream')).length,0);
      await p.fill('#domain','https://media.example.org/film.m3u8?token=SECRET');await tap('add');
      assert.equal((await get('stream')).length,1);
      for(const op of ['open','probe'])assert.equal((await get(op)).length,0);
      assert.equal((await get('save')).length,saves);
      assert(!await p.evaluate(()=>JSON.stringify(calls.filter(m=>m.op!=='stream')).includes('SECRET')));
      await start();
      await p.addStyleTag({content:'.src-row span,.src-row strong,.src-row small,.src-modes button,.src-entry label{font-size:24px!important}'});
      for(const [width,height] of [[320,568],[844,390]]){
        await p.setViewportSize({width,height});
        assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('#sheet,.src-row,.src-open,.src-modes button,.src-actions button')].filter(el=>el.scrollWidth>el.clientWidth+1||el.offsetWidth<44||el.offsetHeight<44).map(el=>el.className)),[]);
        await aligned();await shot('large-'+width);
      }
      await tap('site-1');assert.equal((await get('open')).length,1);
      assert.deepEqual(errors,[]);await p.close();
      console.log('PASS',language,'primary, modes, session, manual HEAD, stale results, network, privacy, 320 and landscape');
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

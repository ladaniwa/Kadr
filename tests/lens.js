'use strict';
// Exercise the actual packaged panel. The native side is a recording bridge.
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
(async()=>{
  const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch(require('./browser-options')());
  try{
    for(const language of ['ru','en']){
      const page=await browser.newPage({locale:language,viewport:{width:320,height:568},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
      page.setDefaultTimeout(6500);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.route(/^https?:/,r=>{errors.push('network');return r.abort();});
      await page.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}};});
      const send=(type,value)=>page.evaluate(m=>receive(m),{type,value});
      const tap=a=>page.locator('[data-do="'+a+'"]:visible').first().tap();
      const last=op=>page.evaluate(op=>calls.filter(m=>m.op===op).at(-1),op);
      const open=()=>page.evaluate(()=>NativeStream.open('https://example.org/fixture.mp4',false));
      await page.goto(pathToFileURL('.build/Payload/Kadr.app/Panel.html').href);
      await send('stores',{library:'',traffic:'',updates:'{"v":1,"auto":false}'});
      await send('init',JSON.stringify({hosts:[],auto:false,language,usage:{wifi:{action:'notify',limits:[1,0,0]}}}));
      await send('path',{kind:'wifi',allowed:true,costly:false});
      await open();
      assert.equal((await last('stream')).lens,undefined);
      assert(await page.locator('#nav').isVisible());
      await tap('settings');await tap('lens');
      assert.equal(JSON.parse((await last('save')).data).lens,true);
      await tap('return');await open();
      const {id,lens,ru}=await last('stream');
      assert.equal(lens,true);assert.equal(ru,language==='ru');
      assert.equal(await page.locator('#nav').isVisible(),false);
      await send('lensExit',id-1);await send('lensSettings',id-1);
      assert.equal(await page.evaluate(()=>mode),'watch');
      await send('lensTracks',id);
      assert.equal(await page.evaluate(()=>mode),'tracks');
      await send('mediaTracks',{id,epoch:1,revision:1,audio:{names:[],error:true,off:false,selected:-3},subtitle:{loading:true}});
      assert.match(await page.locator('#media-tracks').innerText(),/Не удалось|Could not/);
      await page.locator('#close').tap();
      await send('lensSettings',id);
      assert.equal((await last('panel')).full,true);
      for(const op of ['quality','speed-1.25','stats','lens'])
        assert(await page.locator('[data-do="'+op+'"]:visible').count(),op);
      await tap('speed-1.25');
      assert.equal((await last('speed')).rate,1.25);
      await send('restore',id);
      assert.equal((await last('panel')).full,false);
      assert.equal(await page.locator('#nav').isVisible(),false);
      await send('streamSample',{id,epoch:1,quality:0,pos:32,duration:600,height:480,buffer:15,stalls:0,bytes:600000,paused:false,speed:1});
      await page.waitForSelector('#usage-alert');
      for(const [width,height] of [[320,568],[844,390]]){
        await page.setViewportSize({width,height});
        await page.waitForFunction(()=>Math.abs(innerHeight-document.querySelector('#usage-alert').getBoundingClientRect().bottom)<1);
      }
      await tap('usage-dismiss');
      assert.equal((await last('alertArea')).height,0);
      // Use the same threshold logic as the stream sampler. No synthetic DOM nodes.
      const charge=kind=>page.evaluate(kind=>{
        prefs.usage.wifi.action=kind;
        Usage.start();
        Usage.bytes(600000,true);
      },kind);
      const resumes=()=>page.evaluate(()=>calls.filter(m=>m.op==='resumeUsage').length);
      await charge('ask');
      const ask=await last('pauseUsage');
      assert.equal(ask.id,id);assert.equal(ask.ask,true);
      for(const [width,height] of [[320,568],[844,390]]){
        await page.setViewportSize({width,height});
        await page.waitForFunction(()=>{
          const box=document.querySelector('#usage-alert').getBoundingClientRect();
          const area=calls.filter(m=>m.op==='alertArea').at(-1).height;
          return box.bottom===innerHeight && area===Math.ceil(innerHeight-box.top) && area<=230 &&
            ['usage-resume','usage-dismiss'].every(key=>{
              const b=document.querySelector('#usage-alert [data-do="'+key+'"]'),r=b.getBoundingClientRect();
              return r.width>=44 && r.height>=44 && r.top>=innerHeight-area &&
                b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
            });
        });
      }
      await tap('usage-dismiss');assert.equal(await resumes(),0);
      await send('lensUsage',{...ask,id:id-1});assert.equal(await page.locator('#usage-alert').count(),0);
      await send('lensUsage',ask);await tap('usage-resume');
      assert.deepEqual(await last('resumeUsage'),{op:'resumeUsage',id,ticket:ask.ticket,manual:false});
      await charge('pause');
      const pause=await last('pauseUsage');
      assert(pause.ticket>ask.ticket && !pause.ask);
      assert.equal(await page.locator('#usage-alert [data-do="usage-resume"]').count(),0);
      await tap('usage-dismiss');
      assert.deepEqual(await last('resumeUsage'),{op:'resumeUsage',id,ticket:pause.ticket,manual:true});
      await charge('ask');
      const stale=await last('pauseUsage');
      await send('lensExit',id);await open();
      const fresh=(await last('stream')).id;
      await send('lensUsage',stale);
      assert.equal(await page.locator('#usage-alert').count(),0);
      assert.equal(await resumes(),2);
      console.log('PASS',language,'Ask, Pause, ticket, overlay hit regions, stale after restart');
      await send('lensSettings',fresh);await tap('lens');await tap('close');
      assert.equal(await page.locator('#nav').isVisible(),false);
      await send('lensExit',fresh);
      assert.equal(await page.evaluate(()=>direct),null);
      await open();assert.equal((await last('stream')).lens,undefined);
      assert(await page.locator('#nav').isVisible());
      await send('path',{kind:'cell',costly:true,allowed:false,loaded:false});
      const count=await page.evaluate(()=>calls.filter(x=>x.op==='stream').length);
      await open();
      assert.equal(await page.evaluate(()=>calls.filter(x=>x.op==='stream').length),count);
      assert.deepEqual(errors,[]);
      await page.close();
      console.log('PASS',language,'AVKit default, Lens opt-in, settings, stale events, restore, alert, exit, metered denial');
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

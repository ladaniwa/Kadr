'use strict';
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
 const wk=process.argv.includes('--webkit'),base=process.argv.includes('--base');
 const browser=wk?await webkit.launch():await chromium.launch({executablePath:process.env.EDGE});
 try{
 for(const locale of ['ru-RU','en-US']){
  const page=await browser.newPage({viewport:{width:375,height:760},locale,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const issues=[];
  page.setDefaultTimeout(4500);
  page.on('pageerror',e=>issues.push(String(e)));
  await page.route(/^https?:/,r=>{issues.push('external request');return r.abort()});
  await page.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}}});
  const send=(type,value)=>page.evaluate(m=>receive(m),{type,value});
  const tap=a=>page.locator('[data-do="'+a+'"]:visible').first().tap();
  const frames=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const shot=async name=>{
   if(!process.argv.includes('--shots'))return;
   await frames();
   await page.screenshot({path:'.build/compact/'+(base?'251':'252')+'-'+locale+'-'+name+'.png'});
  };
  await page.goto(pathToFileURL(base?'.build/base251.html':'.build/Payload/Kadr.app/Panel.html').href);
  await send('stores',{library:'',traffic:''});
  await send('init','');
  await send('installation',{bundle:'app.ladaniwa.kadr',existing:false,restored:false});
  await send('path',{kind:'wifi',allowed:1,costly:false});
  await shot('start');
  await tap('intro-next');await shot('profile');
  await tap('intro-next');await shot('choice');
  await tap('intro-done');
  await tap('settings');await tap('themes');await tap('theme-holidayTheme');
  await shot('themes');
  if(!base)assert.equal(await page.locator('#ny-settings').isVisible(),true);
  await page.locator('#close').tap();
  await tap('sites');
  await page.fill('#domain','https://media.example.org/orion.mp4');
  await tap('add');
  assert.equal(await page.evaluate(()=>calls.filter(c=>c.op==='stream').length),1);
  await send('streamSample',{id:1,video:true,height:720,bytes:2048,peak:2000000,rate:5000000,duration:2550,pos:1,paused:false,stalls:0,wait:0,buffer:15});
  await tap('settings');
  assert(await page.evaluate(()=>!!opened&&!!direct&&currentTheme()==='holidayTheme'));
  const close=page.locator('#close.resume');
  const metrics=()=>page.evaluate(()=>{
   const s=document.querySelector('#sheet');
   return {mode:s.dataset.mode,maxScroll:s.scrollHeight-s.clientHeight,scrollTop:s.scrollTop,
    clientHeight:s.clientHeight,scrollHeight:s.scrollHeight,away:s.classList.contains('header-away'),focus:document.activeElement.id};
  });
  async function move(top,hidden){
   try{
    await page.evaluate(y=>document.querySelector('#sheet').scrollTop=y,top);
    await frames();
    await page.waitForFunction(([y,h])=>{
     const s=document.querySelector('#sheet');
     return Math.abs(s.scrollTop-y)<1&&s.classList.contains('header-away')===h;
    },[top,hidden],{timeout:2000});
   }catch(e){console.error({top,hidden},await metrics());throw e}
  }
  for(const [width,height] of [[320,568],[568,320],[390,844],[740,275],[320,568]]){
   await page.setViewportSize({width,height});await frames();
   for(const tab of ['library','sites','traffic','settings']){
    await page.locator('#tabs [data-do='+tab+']').tap();await frames();
    await move(0,false);
    assert(await close.isVisible());
    assert(await close.evaluate(b=>{
     const r=b.getBoundingClientRect(),art=document.querySelector('header .solstice').getBoundingClientRect();
     return r.height>=44&&r.right<=innerWidth&&r.left>=art.right-1&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }));
    if(width===320)await shot(tab);
    if(height===275){
     assert((await metrics()).maxScroll>=100);
     await move(100,true);
     await move(0,false);
     await move(100,true);
     await page.locator('#settingsButton').focus({preventScroll:true});
     await page.keyboard.press('Tab');
     assert.equal((await metrics()).focus,'close');
     assert.equal((await metrics()).away,false);
     await page.keyboard.press('Tab');await page.keyboard.press('Shift+Tab');
     assert.equal((await metrics()).focus,'close');
     console.log(tab,await metrics());
    }
   }
  }
  await close.tap();
  assert(await page.evaluate(()=>mode==='watch'&&opened));
  if(!base){
   const sample=(epoch,buffer,extra={})=>send('streamSample',{id:1,epoch,buffer,duration:2550,pos:4,paused:false,bytes:2048,...extra});
   const chart=()=>page.evaluate(()=>nativeChart.slice());
   await sample(2,14);await sample(3,15,{paused:true});await sample(4,16);
   assert.deepEqual((await chart()).slice(-3),[14,15,16]);
   assert.deepEqual(await page.evaluate(()=>samples.slice()),[16]);
   await tap('stats');
   assert(await page.locator('svg.chart').isVisible());
   const before=await chart(),count=await page.evaluate(()=>calls.filter(m=>m.op==='buffer').length);
   await sample(3,99);await sample(5,77,{id:2});
   assert.deepEqual(await chart(),before);
   assert.equal(await page.evaluate(()=>calls.filter(m=>m.op==='buffer').length),count);
   await send('path',{kind:'wifi',allowed:1,limited:true});
   await sample(5,7,{pos:900});
   assert.deepEqual((await chart()).slice(-4),[14,15,16,7]);
   assert.equal(await page.evaluate(()=>calls.filter(m=>m.op==='buffer').at(-1).epoch),5);
   await page.locator('#close').tap();await tap('settings');await tap('return');
   assert.deepEqual(await chart(),[]);
   await page.fill('#domain','https://media.example.org/next.mp4');await tap('add');
   await sample(9,88);await sample(1,8,{id:2});
   assert.deepEqual(await chart(),[8]);
   console.log('PASS session chart, pause/resume, stale epoch and ID, network, seek and replacement');
  }
  assert.deepEqual(issues,[]);
  console.log('PASS',locale,'continuous resize, active video, keyboard, resume');
  await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

'use strict';
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
(async()=>{
 const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
  const p=await browser.newPage({viewport:{width:390,height:760},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  p.setDefaultTimeout(4500);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route(/^https?:/,r=>{errors.push('network');return r.abort()});
  await p.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}}});
  const send=(type,value)=>p.evaluate(m=>receive(m),{type,value});
  const all=op=>p.evaluate(op=>calls.filter(m=>m.op===op),op);
  const tap=a=>p.locator('[data-do="'+a+'"]:visible').first().tap();
  const policy=(mode,revision,viewing=false)=>({mode,revision,remaining:mode===1?3600:mode===2?86400:0,viewing});
  const path=(kind,pathEpoch,allowed,mode,revision,viewing=false,loaded=false)=>send('path',{kind,pathEpoch,allowed,costly:kind==='cell',networkSession:viewing,loaded,meter:policy(mode,revision,viewing)});
  async function init(language,autostart=false){
   await p.goto(pathToFileURL('.build/Payload/Kadr.app/Panel.html').href);
   await send('stores',{library:'',traffic:'',updates:'{"v":1,"auto":false}'});
   await send('init',JSON.stringify({host:'example.org',hosts:['example.org','example.net'],auto:autostart,remember:false,lens:true,language}));
  }
  for(const lang of ['en','ru']){
   await init(lang,true);
   await path('cell',1,false,3,1); // restored durable policy is not a path permit/auto-launch
   assert.equal((await all('policyOpen')).length,0);assert.equal((await all('open')).length,0);
   await p.evaluate(()=>show('settings'));
   assert.equal(await p.locator('[data-do="meter-3"]').getAttribute('aria-pressed'),'true');
   await tap('meter-1');assert.deepEqual((await all('meterPolicy')).at(-1),{op:'meterPolicy',revision:1,mode:1});
   assert.equal(await p.locator('[data-do="meter-3"]').getAttribute('aria-pressed'),'true'); // no optimistic authority
   await path('cell',2,false,1,2);
   await p.evaluate(()=>show('sites'));await tap('site-0');
   const first=(await all('policyOpen')).at(-1);
   assert.equal(first.host,'example.org');assert.equal(first.pathEpoch,2);assert.equal(first.revision,2);
   await path('cell',3,true,1,2,true,true);await send('page','https://example.org/');
   // derived playback does not trigger background resource ops on paid path.
   await p.evaluate(()=>{for(const op of ['poster','probe','checkUpdates'])post(op,{id:9});});
   for(const op of ['poster','probe','checkUpdates'])assert(!(await all(op)).some(m=>m.id===9));
   await path('wifi',4,true,1,2,true,true);
   await path('cell',5,true,1,2,true,true);
   assert.equal((await all('policyOpen')).length,1);assert.equal((await all('open')).length,0);
   await p.evaluate(()=>show('sites'));await tap('site-1');
   assert.equal((await all('policyOpen')).at(-1).host,'example.net');
   await path('cell',6,true,1,2,true,true);await send('page','https://example.net/');
   await p.evaluate(()=>show('settings'));await tap('meter-0');
   assert.equal((await all('meterPolicy')).at(-1).mode,0);
   await path('cell',7,false,0,3);
   await p.evaluate(()=>show('sites'));await tap('site-0');
   assert.equal((await all('policyOpen')).length,2); // revoke blocks new launches
   // Native revoke failed to persist and delete: warning must survive UI redraw;
   // Ask is clickable so the user can retry without granting anything.
   await p.evaluate(()=>show('settings'));
   await send('path',{kind:'cell',pathEpoch:8,allowed:false,costly:true,networkSession:false,loaded:false,
     meter:{...policy(0,4),revokePending:true}});
   assert.equal(await p.locator('[data-do="meter-0"]').isDisabled(),false);
   assert.match(await p.locator('[role="alert"]').allTextContents().then(x=>x.join(' ')),lang==='en'?/may return after restart/:/После перезапуска/);
   await tap('meter-0');assert.equal((await all('meterPolicy')).at(-1).revision,4);
   await send('path',{kind:'cell',pathEpoch:9,allowed:false,costly:true,networkSession:false,loaded:false,
     meter:{...policy(0,5),revokePending:false}});
   assert.equal(await p.locator('[data-do="meter-0"]').isDisabled(),true);
   assert(!((await p.locator('[role="alert"]').allTextContents()).join(' ').includes(lang==='en'?'may return after restart':'После перезапуска')));
   assert.deepEqual(errors,[]);
   console.log('PASS',lang,'manual persisted policy, restored startup deny, native ACK, saved host A/B, route flaps, side request deny, revoke');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

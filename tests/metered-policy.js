'use strict';
const {chromium,webkit}=require('./domain-browser');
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
   await p.setViewportSize({width:lang==='ru'?320:390,height:lang==='ru'?568:760});
   await init(lang,true);
   await path('cell',1,false,3,1); // restored durable policy is not a path permit/auto-launch
   assert.equal((await all('policyOpen')).length,0);assert.equal((await all('open')).length,0);
   await p.evaluate(()=>show('settings'));
   assert.equal(await p.locator('[data-do="lte"] small').textContent(),
     lang==='en'?'Saved sites · Until revoked':'Сохранённые сайты · До отзыва');
   await tap('lte');
   assert.equal(await p.locator('[data-do="meter-3"]').getAttribute('aria-pressed'),'true');
   assert(await p.evaluate(()=>mode==='lte' && document.querySelector('#sheet').scrollWidth<=innerWidth));
   assert.equal(await p.locator('[data-do="meter-3"]').evaluate(n=>getComputedStyle(n).opacity),'1');
   await tap('meter-1');assert.deepEqual((await all('meterPolicy')).at(-1),{op:'meterPolicy',revision:1,mode:1});
   assert.equal(await p.locator('[data-do="meter-3"]').getAttribute('aria-pressed'),'true'); // no optimistic authority
   await path('cell',2,false,1,2);
   await p.evaluate(()=>show('settings'));
   assert.equal(await p.locator('[data-do="lte"] small').textContent(),
     lang==='en'?'Saved sites · 1 hour':'Сохранённые сайты · 1 час');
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
   await p.evaluate(()=>show('settings'));await tap('lte');await tap('meter-0');
   assert.equal((await all('meterPolicy')).at(-1).mode,0);
   await path('cell',7,false,0,3);
   await p.evaluate(()=>show('settings'));
   assert.equal(await p.locator('[data-do="lte"] small').textContent(),
     lang==='en'?'Saved sites · Ask each time':'Сохранённые сайты · Спрашивать каждый раз');
   await p.evaluate(()=>show('sites'));await tap('site-0');
   assert.equal((await all('policyOpen')).length,2); // revoke blocks new launches
   // Native revoke failed to persist and delete: warning must survive UI redraw;
   // Ask is clickable so the user can retry without granting anything.
   await p.evaluate(()=>show('settings'));await tap('lte');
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
 // A real foreground signal and a configured startup site are both required.
 const foreground=(epoch,mode=3,changes={},kind='cell')=>send('path',{
   kind,pathEpoch:epoch,allowed:kind==='wifi',costly:kind==='cell',networkSession:false,loaded:false,
   meter:{...policy(mode,21),canRequest:true,...changes}
 });
 for(const mode of [1,2,3]){
   await init('ru',true);
   await foreground(1,mode);
   const first=(await all('policyOpen'))[0];
   assert.equal(first?.url,'https://example.org/');
   assert.equal(first.requireGesture,true);
   assert.equal(await p.evaluate(()=>window.document.querySelector('#sheet').dataset.mode),'watch');
   await foreground(1,mode);
   assert.equal((await all('policyOpen')).length,1);
   assert.equal((await all('permit')).length+(await all('stream')).length+(await all('open')).length,0);
   await path('cell',2,true,mode,21,true,true);
   await send('page',first.url);
   await p.evaluate(()=>show('sites'));await tap('site-1');
   assert.equal((await all('policyOpen')).at(-1).url,'https://example.net/');
 }
 for(const [mode,changes] of [[0,{}],[1,{remaining:0}],[3,{revokePending:true}],[3,{canRequest:false}]]){
   await init('en',true);await foreground(1,mode,changes);
   assert.equal((await all('policyOpen')).length,0);
   assert.equal((await all('open')).length,0);
 }
 await init('en',false);await foreground(1);
 assert.equal((await all('policyOpen')).length,0);
 await init('en',true);await foreground(1,3,{},'off');
 assert.equal((await all('policyOpen')).length,0);
 await foreground(2);
 assert.equal((await all('policyOpen')).length,1);
 await send('openRejected',1);await foreground(2);
 assert.equal((await all('policyOpen')).length,1);
 await init('ru',true);await foreground(1,0);await tap('stay');await foreground(2);
 assert.equal(await p.evaluate(()=>mode),'stay');
 assert.equal((await all('policyOpen')).length+(await all('open')).length,0);
 await foreground(3,3,{},'wifi');assert.equal((await all('open')).length,1);
 await init('ru',true);await foreground(1,3,{},'off');
 await p.evaluate(()=>{prefs.host='example.net'});await foreground(2);
 assert.equal((await all('policyOpen')).length,0);
 await init('en',true);await foreground(1,3,{},'wifi');
 assert.equal((await all('policyOpen')).length,1);
 console.log('PASS foreground startup, offline return, source switch, no implicit permit, denial, stay and wrong host');
 for(const route of ['wifi','cell'])for(const mismatch of [false,true]){
   await init('ru',true);await foreground(1,3,{},route);
   const initial=(await all('policyOpen'))[0];
   await path(route,2,true,3,21,true,true);await send('page',initial.url);
   await send('path',{kind:'cell',costly:true,allowed:false,loaded:false,networkSession:false,
      foregroundSession:initial.webSession+Number(mismatch),pathEpoch:4,meter:{...policy(3,21),canRequest:true}});
   const launches=await all('policyOpen');
   assert.equal(launches.length,mismatch?1:2);
   if(!mismatch)assert(launches[1].requireGesture && launches[1].url===initial.url);
 }
 // Recreate the production foreground handshake. No page receives a
 // permit from an idle saved preference or a background path notification.
 const url='https://example.org/show.html';
 for(const variant of ['sameLTE','paused','playing','delayed','episode','expired','frame','signed','revoke','late','offline','flap']){
   await init('en');
   const route=variant==='sameLTE'?'cell':'wifi';
   await path(route,1,true,3,10);
   const doc=variant==='signed'?url+'?token=private':url;
   await p.evaluate(u=>openPage(u,null,false,0,true),doc);
   const opened=(await all('policyOpen')).at(-1);
   await path(route,2,true,3,10,true,true);
   await send('start');await send('page',doc);
   const frame={id:'a-1',frame:'a',video:true,single:true,episode:'S1E2',duration:560,pos:97.5,
     buffer:11,stalls:0,wait:0,paused:!['playing','delayed'].includes(variant),playbackRate:1.25};
   await send('sample',{top:true,webSession:opened.webSession,pathEpoch:2,url:doc,frame});
   if(variant==='expired')await p.evaluate(()=>{webPoint.capturedAt-=120001});
   const back={kind:'cell',pathEpoch:5,allowed:false,costly:true,loaded:false,networkSession:true,
     meter:policy(3,10),returnSession:opened.webSession,returnToken:42,returnFrame:variant==='frame'?'other':'a-1'};
   if(variant==='revoke'){
     await path('cell',6,false,0,11);
     await send('path',back);
     assert.equal((await all('policyOpen')).length,1);continue;
   }
   if(variant==='offline'){
     await send('path',{kind:'off',pathEpoch:4,allowed:false,costly:false,loaded:false,networkSession:true,
       holding:true,meter:policy(3,10)});
     assert.equal((await all('policyOpen')).length,1);
   }
   await send('path',back);await send('path',back);
   assert.equal((await all('permit')).length,0);
   if(['expired','frame','signed'].includes(variant)){
     assert.equal((await all('policyOpen')).length,1);
     assert.equal((await all('command')).length,0);continue;
   }
   const next=(await all('policyOpen')).at(-1);
   assert.equal((await all('policyOpen')).length,2);
   assert.equal(next.webSession,opened.webSession+1);assert.equal(next.returnToken,42);
   assert.equal(next.url,url);assert.equal(next.episode,'S1E2');assert.equal(next.requireGesture,true);
   assert.equal(await p.evaluate(()=>mode),'watch');
   await path('cell',6,true,3,10,true,true);
   await send('start');await send('page',url);
   // A verified identity can outlive the former 10 s autoplay window.
   if(variant==='delayed')await p.evaluate(()=>{resumeRequest.capturedAt-=11000;resumeRequest.observedAt-=11000;});
   const sample={top:true,webSession:next.webSession,pathEpoch:6,url,frame:{...frame,id:'b-1',frame:'b',pos:0,
     episode:variant==='episode'?'S1E3':'S1E2',paused:true}};
   if(variant==='flap'){
     await path('wifi',7,true,3,10,true,true);sample.pathEpoch=7;
   }
   if(variant==='late'){
     await path('cell',7,false,0,11);
     await path('wifi',8,true,0,11);
   }
   await send('sample',{...sample,webSession:opened.webSession});
   await send('sample',sample);await send('sample',sample);
   const ops=await all('command');
   if(['episode','late','flap'].includes(variant)){assert.equal(ops.length,0);continue;}
   assert.equal(ops.length,1);assert.equal(ops[0].time,97.5);
   assert.equal(ops[0].paused,true);assert(!('continuePlaying' in ops[0]));
   assert.equal((await all('permit')).length,0);
   assert.equal(ops[0].rate,1.25);assert.equal((await all('stream')).length,0);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS foreground Wi-Fi to LTE paused/playing, wrong episode/frame, signed URL, expiry, revoked and stale paths');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

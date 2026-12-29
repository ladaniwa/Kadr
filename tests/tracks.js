'use strict';
// Real packaged UI with a recording bridge. No media, network or account.
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
  for(const [language,lens] of [['en',false],['ru',true]]){
   const p=await browser.newPage({locale:language,viewport:{width:320,height:568},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
   const issues=[];
   p.on('pageerror',e=>issues.push(e.message));
   p.setDefaultTimeout(8000);
   await p.route(/^https?:/,r=>{issues.push('network');return r.abort()});
   await p.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}};});
   await p.goto(pathToFileURL('.build/Payload/Kadr.app/Panel.html').href);
   const send=(type,value)=>p.evaluate(m=>receive(m),{type,value});
   const get=op=>p.evaluate(op=>calls.filter(m=>m.op===op),op);
   await send('stores',{library:'',traffic:'',updates:'{"v":1,"auto":false}'});
   await send('init',JSON.stringify({hosts:[],language,lens,auto:false}));
   await send('path',{kind:'wifi',allowed:true,costly:false});
   await p.evaluate(()=>NativeStream.open('https://example.org/test.m3u8',false));
   const id=(await get('stream'))[0].id;
   if(lens)await send('lensTracks',id);
   else await p.locator('#nav [data-do="settings"]').tap();
   const root=p.locator('#media-tracks'),a=p.locator('#track-audio'),s=p.locator('#track-subtitle');
   assert.match(await root.innerText(),/Ищем|Looking/);
   const empty={names:[],selected:-3,off:false};
   const packet={id,epoch:7,revision:1,audio:empty,subtitle:empty};
   const update=v=>send('mediaTracks',{...packet,...v});
   await p.evaluate(()=>{clearing=true});
   await update({});
   assert.match(await root.innerText(),/Ищем|Looking/);
   await p.evaluate(()=>{clearing=false});
   await update({});assert.match(await root.innerText(),/Нет доступных|No tracks/);
   const audio={names:['Русский','Русский','<img onerror=alert(1)>','https://example.org/secret'],roles:[0,1,0,0],off:false,selected:0};
   const subtitle={names:['English'],off:true,selected:-2};
   await update({revision:2,audio,subtitle});
   assert.match(await a.locator('option[value="1"]').innerText(),/2 · Русский · (Audio description|Тифлокомментарий)/);
   assert.equal(await root.locator('img').count(),0);
   assert.doesNotMatch(await root.textContent(),/secret|onerror|https:/);
   assert.equal(await a.inputValue(),'0');assert.equal(await s.inputValue(),'-2');
   assert.equal(await a.locator('option[value="-2"]').count(),0);
   for(const [width,height] of [[320,568],[844,390]]){
    await p.setViewportSize({width,height});
    for(const picker of [a,s]){
     const box=await picker.boundingBox();
     assert(box.height>=44 && box.x>=0 && box.x+box.width<=width);
     assert(await picker.getAttribute('aria-label'));
    }
   }
   await a.selectOption('1');assert.equal(await a.inputValue(),'0');
   assert.deepEqual((await get('selectTrack')).at(-1),{op:'selectTrack',kind:'audio',index:1,id,epoch:7,revision:2});
   await update({revision:3,audio:{...audio,selected:1},subtitle});
   for(const bad of [{id:id-1},{epoch:8},{revision:2},{revision:4.5},{audio:{...audio,names:Array(65).fill('A')}},
       {audio:{...audio,selected:1.5}},{audio:{...audio,selected:4}},{audio:{...audio,off:true}},
       {subtitle:{...subtitle,off:false}},{audio:{...audio,names:['x'.repeat(49)]}}])
     await update({revision:4,audio,subtitle,...bad});
   assert.equal(await a.inputValue(),'1');
   await a.selectOption('-1');assert.equal(await a.inputValue(),'1');
   await s.selectOption('0');assert.equal(await s.inputValue(),'-2');
   await update({revision:5,audio,subtitle:{...subtitle,selected:0}});
   assert.equal(await s.inputValue(),'0');
   await s.selectOption('-2');await s.selectOption('-1');
   assert.deepEqual((await get('selectTrack')).map(m=>m.index),[1,-1,0,-2,-1]);
   await update({revision:6,audio,subtitle:{...subtitle,selected:0,off:false}});
   assert.equal(await s.locator('option[value="-2"]').count(),0);
   await p.evaluate(()=>{net.allowed=false;});
   await a.selectOption('1');assert.equal((await get('selectTrack')).length,5);
   await p.evaluate(()=>{net.allowed=true;save();});
   for(const op of ['save','backup','library','traffic'])assert.doesNotMatch(JSON.stringify(await get(op)),/Русский|English|secret|tracks|subtitle/);
   assert.equal((await get('stream')).length,1);
   assert.equal((await get('stop')).length,0);assert.deepEqual(issues,[]);
   console.log('PASS',language,lens?'Lens':'AVKit','names, groups, current selection, auto/off, stale, malformed, consent, persistence, geometry');
   await p.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

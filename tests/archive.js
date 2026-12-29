'use strict';
// Packaged UI, explicit fake native replies, no browser file access.
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
(async()=>{
 const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
  for(const language of ['ru','en']){
   const p=await browser.newPage({locale:language,viewport:{width:320,height:568},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   await p.route(/^https?:/,r=>{errors.push('network');return r.abort()});
   p.setDefaultTimeout(4500);
   await p.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}}});
   const send=(type,value)=>p.evaluate(m=>receive(m),{type,value});
   const tap=a=>p.locator('[data-do="'+a+'"]:visible').first().tap();
   const list=op=>p.evaluate(op=>calls.filter(m=>m.op===op),op);
   const key='01234567-89AB-CDEF-0123-456789ABCDEF';
   const rows=[{key,pos:42,ext:'mp4',size:12345678}];
   const archive=(status='',busy=false,data=rows)=>send('archive',{rows:data,status,busy,writable:true});
   const path=(kind,n,allowed)=>send('path',{kind,pathEpoch:n,allowed,costly:kind==='cell',loaded:true});
   async function boot(live){
    await p.goto(pathToFileURL('.build/Payload/Kadr.app/Panel.html').href);
    await send('stores',{library:'',traffic:'',updates:'{"v":1,"auto":false}'});
    if(live)await send('streamRecovered',live);
    await archive();
    await send('init',JSON.stringify({hosts:[],auto:false,language,lens:true}));
    await path('off',1,false);
   }
   await boot();await tap('movie-list');await archive();
   assert.equal(await p.evaluate(()=>mode),'archive');
   await tap('movie-import');assert.equal((await list('archive')).at(-1).action,'import');
   await archive('importing',true);await tap('movie-cancel');
   assert.equal((await list('archive')).at(-1).action,'cancel');
   for(const s of ['cancel','read','format','size','limit','disk','added']){
    await archive(s);assert((await p.locator('#content [role=status]').innerText()).length>4);
   }
   await archive('',false,[{...rows[0],key:'../not-a-key'}]);
   assert(!/not-a-key/.test(await p.locator('#content').innerText()));
   assert(await p.evaluate(()=>document.querySelector('#sheet').scrollWidth<=innerWidth));
   await tap('movie-play-'+key);
   const req=(await list('playLocal')).at(-1);
   assert.deepEqual(req,{op:'playLocal',key,id:1,lens:true,ru:language==='ru',restart:false});
   const sample={id:req.id,epoch:1,pos:43,duration:500,paused:true,buffer:0,bytes:500000,stalls:0};
   await send('streamSample',sample);
   for(const [kind,n,allowed] of [['wifi',2,true],['cell',3,false],['off',4,false]]){
    await path(kind,n,allowed);
    assert.deepEqual(await p.evaluate(()=>[mode,opened,media?.pos,media?.paused,net.allowed]),['watch',true,43,true,allowed]);
   }
   await send('lensTracks',1);
   await send('mediaTracks',{id:1,epoch:1,revision:1,audio:{names:['English'],off:false,selected:0},subtitle:{names:[],off:false,selected:-3}});
   await p.selectOption('#track-audio','-1');
   assert.equal((await list('selectTrack')).length,1);
   await p.locator('#close').tap();await send('lensSettings',1);await tap('speed-1.25');
   assert.equal((await list('speed')).at(-1).rate,1.25);
   assert.equal((await list('playLocal')).length,1);
   for(const op of ['stream','open','permit','networkSession','traffic','counters','buffer','stop','checkpointOn'])
    assert.equal((await list(op)).length,0,op);
   assert(!JSON.stringify(await list('save')).includes(key));
   await tap('return');assert.equal(await p.evaluate(()=>mode),'archive');
   await archive();await tap('movie-ask-'+key);await tap('movie-keep');
   assert.equal((await list('archive')).at(-1).action,'list');
   await tap('movie-ask-'+key);await tap('movie-delete-'+key);
   assert.deepEqual((await list('archive')).at(-1),{op:'archive',action:'delete',key});
   await boot({id:9,localID:key,time:44,lens:true});await send('streamSample',{...sample,id:9,pos:44});
   assert.deepEqual(await p.evaluate(()=>[direct.localID,media.pos,mode]),[key,44,'watch']);
   assert.equal((await list('playLocal')).length,0);
   await send('streamError',9);assert.equal(await p.evaluate(()=>mode),'archive');
   assert.deepEqual(errors,[]);
   console.log('PASS',language,'offline archive UI, errors, cancel, resume, path isolation, rate, tracks, close, delete, panel recovery');
   await p.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

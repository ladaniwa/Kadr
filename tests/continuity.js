'use strict';
// Exercise the packaged controls. Simulated host path events, no external traffic.
const {chromium,webkit}=require('./domain-browser');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
(async()=>{
 const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
  const p=await browser.newPage({viewport:{width:390,height:760},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  p.setDefaultTimeout(4500);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route(/^https?:/,r=>{errors.push('network');return r.abort()});
  await p.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}}});
  const send=(type,value)=>p.evaluate(m=>receive(m),{type,value});
  const list=op=>p.evaluate(op=>calls.filter(m=>m.op===op),op);
  const last=async op=>(await list(op)).at(-1);
  const tap=a=>p.locator('[data-do="'+a+'"]:visible').first().tap();
  const path=(kind,pathEpoch,allowed,extra={})=>send('path',{kind,pathEpoch,allowed,costly:kind==='cell',loaded:false,...extra});
  const decision=(m,accepted=true,extra={})=>send('resumeDecision',{id:m.id,previousID:m.previousID,
    pathEpoch:m.pathEpoch,resumeToken:m.resumeToken,accepted,...extra});
  const count=()=>p.evaluate(()=>calls.filter(m=>['stream','open','poster','probe','command','checkUpdates'].includes(m.op)).length);
  const url='https://example.org/show.html';
  const init=async()=>{
   await p.goto(pathToFileURL('.build/Payload/Kadr.app/Panel.html').href);
   await send('stores',{library:'',traffic:'',updates:'{"v":1,"auto":false}'});
   await send('init',JSON.stringify({host:'example.org',hosts:['example.org'],auto:false,remember:false,lens:true,language:'en'}));
   await path('wifi',1,true);
  };
  await init();
  await p.evaluate(u=>{openPage(u);show('settings')},url);await send('page',url);
  const summary=p.locator('details:has([data-do="allow-network"]) summary');
  assert.equal(await summary.locator('small').textContent(),'Current viewing only · Off');
  assert(await summary.evaluate(n=>n.getBoundingClientRect().height>=44));
  assert.equal(await p.locator('[data-do="allow-network"]').isVisible(),false);
  await summary.tap();
  assert.equal((await list('networkSession')).length,0); // disclosure itself never grants access
  await tap('allow-network');
  assert.deepEqual(await last('networkSession'),{op:'networkSession',pathEpoch:1,kind:'wifi',webSession:1,pageURL:url,episode:''});
  await path('wifi',2,true,{networkSession:true});
  const beforeView=await p.evaluate(()=>webSession);
  for(const [kind,n] of [['cell',3],['off',4],['wifi',5],['cell',6],['wifi',7]]){
   await path(kind,n,kind!=='off',{loaded:true,networkSession:true});
   assert(await p.evaluate(s=>opened && webSession===s,beforeView));
  }
  assert.equal((await list('open')).length,1);
  await p.evaluate(()=>{media={pos:0,id:'a'};NativeStream.open('https://example.org/video.mp4',true)});
  const one=await last('stream');
  await send('streamSample',{id:one.id,epoch:1,pos:1.5,duration:8,paused:false,buffer:3,stalls:0});
  for(const [kind,n] of [['cell',8],['off',9],['wifi',10]]){
   await path(kind,n,kind!=='off',{loaded:true,networkSession:true});
   assert(await p.evaluate(id=>opened && streamID===id && media.pos===1.5,one.id));
  }
  assert.equal((await list('stream')).length,1);
  await p.evaluate(()=>show('settings'));await tap('end-network');
  assert.equal((await list('revoke')).length,1);
  console.log('PASS explicit session, both directions, offline gap, no page or stream replacement, revoke');
  await init();
  await p.evaluate(()=>NativeStream.open('https://example.org/clip.mp4?sig=PRIVATE',false));
  const first=await last('stream');
  assert(first.lens);
  await send('streamSample',{id:first.id,epoch:1,pos:2.75,duration:20,paused:true,buffer:4,stalls:0});
  const before=await count();
  const ticket={resumeID:first.id,resumeToken:9};
  await path('cell',2,false,ticket);
  await tap('stay');
  await path('off',3,false,ticket);
  await path('cell',4,false,ticket);
  await path('cell',2,true,ticket);
  assert.equal(await count(),before);
  await tap('permit');assert.equal((await last('permit')).pathEpoch,4);
  assert.equal(await count(),before);
  await path('cell',4,true,ticket);
  const second=await last('stream');
  assert.equal(second.id,first.id+1);assert.equal(second.time,2.75);
  assert.equal(second.previousID,first.id);assert.equal(second.resumeToken,9);
  assert(!second.preload && second.lens && second.url===first.url);
  assert.equal((await last('speed')).id,first.id);
  assert.equal(await p.evaluate(()=>streamID),first.id);
  for(const mismatch of [{id:77},{previousID:98},{pathEpoch:2},{resumeToken:8},{accepted:1}]){
    await decision(second,true,mismatch);
    assert.equal(await p.evaluate(()=>streamID),first.id);
  }
  await decision(second);
  assert.equal(await p.evaluate(()=>streamID),second.id);
  await send('streamError',first.id);
  await path('wifi',5,true,{resumeID:second.id,resumeToken:11});
  const third=await last('stream');assert.equal(third.previousID,second.id);
  await decision(third);
  await path('wifi',5,true,{loaded:true});assert.equal((await list('stream')).length,3);
  await path('off',6,false,{resumeID:third.id,resumeToken:14});
  await tap('cancel-recovery');assert(await last('stop'));
  await path('wifi',7,true);assert.equal((await list('stream')).length,3);
  assert(!(await list('save')).some(m=>m.data.includes('PRIVATE')));
  console.log('PASS native gate, stale consent path, wait, accept, costly to Wi-Fi, late error, cancel, no persisted URL');
  await init();
  await p.evaluate(()=>NativeStream.open('https://example.org/test.mp4',false));
  const id=(await last('stream')).id;
  await path('off',2,false,{resumeID:id,resumeToken:3});
  await path('wifi',3,true,{resumeID:id,resumeToken:3});
  await decision(await last('stream'));
  await send('resumeFailed',id+1);
  assert.equal(await p.evaluate(()=>mode),'error');
  await path('wifi',3,true);assert.equal((await list('stream')).length,2);
  console.log('PASS offline recovery failure stops retries');
  await init();
  await p.evaluate(()=>NativeStream.open('https://example.org/expired.mp4',false));
  const oldID=(await last('stream')).id;
  await path('cell',2,false,{resumeID:oldID,resumeToken:5});
  await tap('stay');
  await path('wifi',3,true,{resumeID:oldID,resumeToken:5});
  assert.equal((await last('stream')).resumeToken,5);
  await decision(await last('stream'));
  await send('streamError',oldID+1);
  assert.equal(await p.evaluate(()=>mode),'error');
  await path('wifi',3,true);assert.equal((await list('stream')).length,2);
  console.log('PASS waiting for Wi-Fi preserves ticket, expired-link error does not loop');
  for(const cancel of [false,true]){
   await init();
   await p.evaluate(()=>NativeStream.open('https://example.org/flap.mp4',false));
   const original=(await last('stream')).id;
   await path('off',2,false,{loaded:true});
   await path('wifi',3,true,{loaded:true});
   assert.equal((await list('stream')).length,1);
   await path('cell',4,false,{resumeID:original,resumeToken:30});
   await tap('permit');await path('cell',4,true,{resumeID:original,resumeToken:30});
   const attempt=await last('stream');
   await path('off',5,false,{resumeID:original,resumeToken:30});
   if(cancel)await tap('cancel-recovery');
   await path('wifi',6,true,{resumeID:original,resumeToken:30});
   await decision(attempt,false);await decision(attempt);
   assert.equal(await p.evaluate(()=>streamID),original);
   assert.equal(await p.evaluate(()=>mode),cancel?'library':'error');
   await path('wifi',6,true);assert.equal((await list('stream')).length,2);
   console.log('PASS restrictive offline survives, rapid flap, delayed reply, cancel',cancel);
  }
  for(const variant of ['ttl','repeat','preserve','rate','paused','playing','episode','multiple','frame','page','duration','unknown','live','offline','cancel']){
   await init();
   await p.evaluate(url=>openPage(url),url);
   const old=(await last('open')).webSession;
   const frame={id:'a-1',frame:'a',video:true,single:true,episode:'S1E2',playbackRate:variant==='rate'?80:1.25,duration:35,pos:3.4,buffer:4,stalls:0,wait:0,paused:variant!=='playing'};
   if(variant==='live')frame.duration=0;
   if(variant==='unknown')frame.episode='';
   if(variant==='multiple')frame.single=false;
   const sample=async(session,f,page=url)=>send('sample',{pathEpoch:await p.evaluate(()=>net.pathEpoch),webSession:session,top:variant!=='frame',url:page,frame:f});
   await send('start');await send('page',url);await sample(old,frame);
   assert.equal(await p.evaluate(()=>prefs.remember),false);
   const baseline=await count();
   if(variant==='preserve'){
    await path('off',2,false,{loaded:true});
    await sample(old,{...frame,pos:8});
    assert.equal(await p.evaluate(()=>media.pos),3.4);
    await path('wifi',3,true,{loaded:true});
    assert.equal(await count(),baseline);console.log('PASS safe website survives Wi-Fi gap');continue;
   }
   if(variant==='offline'){
    await path('off',2,false);assert.equal(await count(),baseline);await path('wifi',3,true);
   }else{
    await path('cell',2,false);
    if(variant==='cancel'){
     await tap('cancel-recovery');await path('wifi',3,true);assert.equal(await count(),baseline);
     console.log('PASS web cancel, no reopen');continue;
    }
    if(variant==='ttl')await p.evaluate(()=>{resumeRequest.capturedAt-=120001});
    await tap('permit');assert.equal(await count(),baseline);
    await path('cell',2,true);
   }
   if(variant==='repeat'){
    await path('off',3,false);
    await path('wifi',4,true);
   }
   const next=await last('open');assert.equal(next.webSession,old+(variant==='repeat'?2:1));
   if(variant==='paused')assert(next.requireGesture);
   const page=variant==='page'?url+'#t:3':url;
   await send('start');await send('page',page);
   const fresh={...frame,id:'b-1',frame:'b',pos:0};
   if(variant==='duration')fresh.duration=39;
   if(variant==='episode')fresh.episode='S1E3';
   await sample(old,fresh,page);assert.equal((await list('command')).length,0);
   await sample(next.webSession,fresh,page);await sample(next.webSession,fresh,page);
   const commands=await list('command');
   if(['paused','playing','offline','rate'].includes(variant)){
    assert.equal(commands.length,1);assert.equal(commands[0].time,3.4);
    assert.equal(commands[0].rate,variant==='rate'?undefined:1.25);
    assert.equal(commands[0].action,'restore');assert.equal(commands[0].paused,frame.paused);
   }else assert.equal(commands.length,0,variant);
   await path('wifi',5,true,{loaded:true});assert.equal((await list('open')).length,variant==='repeat'?3:2);
   console.log('PASS site history off short clip',variant);
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

'use strict';
// A deterministic clock exercises delayed WebKit replies without a live site.
const vm=require('node:vm');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const source=fs.readFileSync('App/sensor.js','utf8');
// Synthetic form controls: credential values must never be read.
function login(host,action,frame=false,autocomplete=''){
  const user={tagName:'INPUT',type:'text',autocomplete:''},pass={tagName:'INPUT',type:'password',autocomplete};
  for(const field of [user,pass])Object.defineProperty(field,'value',{get(){throw Error('credential read')}});
  class HTMLFormElement {}
  class HTMLFormControlsCollection extends Array {}
  for(const el of [user,pass])Object.assign(el,{matches:()=>false,getClientRects:()=>[{}],
    getBoundingClientRect:()=>({width:120,height:44}),getAttribute:k=>el[k],hasAttribute:k=>!!el[k]});
  user.form=Object.assign(new HTMLFormElement(),{method:'post',autocomplete:'on',action,
    elements:new HTMLFormControlsCollection(user,pass)});
  const win={webkit:{messageHandlers:{sensor:{}}}};win.top=frame?{}:win;
  let focus;
  vm.runInNewContext(source,{window:win,URL,HTMLFormElement,HTMLFormControlsCollection,
    getComputedStyle:()=>({visibility:'visible',opacity:'1'}),location:new URL('https://example.org/login'),kadrLoginHost:host,
    document:{readyState:'loading',getElementsByTagName:()=>[],addEventListener:(type,fn)=>{if(type==='focusin')focus=fn}},setInterval(){}});
  focus?.({target:user});return [user.autocomplete,pass.autocomplete];
}
assert.deepEqual(login('example.org','/login'),['username','current-password']);
assert.deepEqual(login('other.org','/login'),['','']);
assert.deepEqual(login('example.org','https://other.org'),['','']);
assert.deepEqual(login('example.org','/login',true),['','']);
assert.deepEqual(login('example.org','/login',false,'new-password'),['','new-password']);
let tick,now=1000,reply,ads=1;
const messages=[],videos=[];
const document={hidden:false,getElementsByTagName:()=>videos,addEventListener(){}};
const sensor={postMessage(message){
  messages.push(message);
  return new Promise(done=>{reply=action=>done({id:message.id,...action})});
}};
vm.runInNewContext(source,{
  document,window:{top:{},webkit:{messageHandlers:{sensor}}},
  Date:{now:()=>now},setInterval:fn=>{tick=()=>{now+=1000;return fn()}},
  kadrHiddenAds:()=>ads
});
(async()=>{
  let first=tick();
  await tick();
  assert.equal(messages.length,1);
  reply({});await first;
  await tick();
  assert.equal(messages.length,1,'unchanged empty frame');
  ads++;
  const update=tick();
  assert.equal(messages.length,2);
  reply({});await update;
  const v={buffered:{length:0},currentTime:3,currentSrc:'first',duration:500,isConnected:true};
  videos.push(v);
  for(const change of [()=>v.currentSrc='second',()=>document.hidden=true,()=>v.isConnected=false]){
    const pending=tick();
    change();
    reply({action:'seek',time:240});await pending;
    assert.equal(v.currentTime,3);
    document.hidden=false;
  }
  assert.notEqual(messages[2].id,messages[3].id,'new source gets a new command ID');
  v.isConnected=true;
  const current=tick();
  reply({action:'seek',time:240});await current;
  assert.equal(v.currentTime,240);
  const actions=[];
  v.pause=()=>{actions.push(v.currentTime);v.paused=true};
  const batch=tick(),id=messages.at(-1).id;
  reply({commands:[{id,action:'seek',time:35},{id,action:'fill',target:10},{id,action:'seek',time:96},
    {id:'other',action:'seek',time:40}]});
  await batch;
  assert.deepEqual(actions,[35]);
  assert.equal(v.currentTime,96);
  console.log('PASS ordered seek and fill batch, player ID isolation');
  console.log('PASS single outstanding sensor request, idle frames and delayed seek commands');
})().catch(error=>{console.error(error);process.exitCode=1});

// One synthetic top-level episode, delayed response after a DOM change.
(async()=>{
  const location=new URL('https://example.org/show.html');
  let sample, resolve, time=0, part='2', pauses=0, plays=0, run=false;
  const v={buffered:{length:0},isConnected:true,currentTime:0,currentSrc:'blob:fixture',duration:35,
    pause(){pauses++;this.paused=true},play(){plays++;return Promise.resolve()},seekable:{length:1,start:()=>0,end:()=>35}};
  const win={webkit:{messageHandlers:{sensor:{postMessage(m){
    assert.equal(m.single,true);
    return new Promise(done=>{resolve=()=>done({id:m.id,action:'restore',page:location.href,
      duration:35,rate:1.5,episode:'S1E2',time:3.4,paused:!run,continuePlaying:run})});
  }}}}};win.top=win;
  const doc={hidden:false,addEventListener(){},getElementsByTagName:()=>[v],
    querySelector:s=>s.startsWith('[data-season]')?{dataset:{season:'1',episode:part}}:null};
  vm.runInNewContext(source,{window:win,document:doc,location,URL,performance:{getEntriesByType:()=>[]},
    Date:{now:()=>time},setInterval:f=>{sample=()=>{time+=1000;return f()}}});
  let pending=sample();part='3';resolve();await pending;
  assert.equal(v.currentTime,0);assert.equal(pauses,0);
  part='2';pending=sample();v.seekable.length=0;resolve();await pending;
  assert.equal(v.currentTime,0);
  v.seekable.length=1;pending=sample();resolve();await pending;
  assert.equal(v.currentTime,3.4);assert.equal(pauses,2);assert.equal(v.playbackRate,1.5);
  assert.equal(plays,0);
  run=true;v.currentTime=0;pending=sample();doc.hidden=true;resolve();await pending;
  assert.equal(plays,0);doc.hidden=false;
  pending=sample();resolve();await pending;
  assert.equal(plays,0);assert.equal(v.paused,true);assert.equal(v.currentTime,3.4);
  console.log('PASS isolated restore, late episode, unavailable range, paused short clip');
})().catch(error=>{console.error(error);process.exitCode=1});
// Pause arrives while the playing sample is awaiting the native reply.
// Once hidden, the old WebView need never get another chance to send.
(async()=>{
  class HTMLVideoElement {}
  const listeners={}, published=[];
  let tick,release,plays=0;
  const v=Object.assign(new HTMLVideoElement(),{buffered:{length:0},isConnected:true,currentTime:97.5,
    currentSrc:'blob:vod',duration:560,paused:false,play(){plays++;return Promise.resolve()},
    pause(){this.paused=true},seekable:{length:1,start:()=>0,end:()=>560}});
  const location=new URL('https://example.org/show.html');
  const doc={hidden:false,addEventListener:(k,f)=>listeners[k]=f,getElementsByTagName:()=>[v],
    querySelector:s=>s.startsWith('[data-season]')?{dataset:{season:'1',episode:'2'}}:null};
  const win={webkit:{messageHandlers:{sensor:{postMessage(m){
    published.push(m.paused);return new Promise(done=>{release=()=>done({id:m.id})});
  }}}}};win.top=win;
  vm.runInNewContext(source,{window:win,HTMLVideoElement,document:doc,location,URL,performance:{getEntriesByType:()=>[]},
    setInterval:f=>tick=f,clearInterval:id=>{assert.equal(id,tick);tick=null}});
  const pending=tick();v.pause();listeners.pause({target:v});doc.hidden=true;listeners.visibilitychange();
  assert.equal(tick,null,"no hidden polling");
  release();await pending;await Promise.resolve();
  assert.equal(v.paused,true);assert.deepEqual(published,[false]);assert.equal(plays,0);
  doc.hidden=false;listeners.visibilitychange();
  const restarted=tick;listeners.visibilitychange();
  assert.equal(typeof restarted,'function');assert.equal(tick,restarted);
  console.log('PASS pause then Home during in-flight sample leaves only stale playing observation');
})().catch(error=>{console.error(error);process.exitCode=1});

// A signed media resource must not suppress the rest of a real sensor frame.
(async()=>{
  const codec=require('../App/protocol')(require('../App/Bridge.json'));
  const location=new URL('https://example.org/show.html');
  let tick,time=0,last,pauses=0;
  const urls=['https://example.org/v.mp4?token=PRIVATE','https://example.org/a.mp4','https://example.org/b.mp4'];
  const v={buffered:{length:0},paused:false,readyState:3,videoHeight:720,isConnected:true,
    currentTime:3,currentSrc:urls[0],duration:35,pause(){pauses++;this.paused=true},
    seekable:{length:1,start:()=>0,end:()=>35},
    getElementsByTagName:()=>urls.map((src,i)=>({src,hasAttribute:()=>true,getAttribute:()=>[480,720,1080][i]+''}))};
  const win={webkit:{messageHandlers:{sensor:{postMessage(m){
    last=JSON.parse(JSON.stringify(m));
    return {id:m.id,action:'restore',page:location.href,duration:35,episode:'S1E2',time:15,paused:true};
  }}}}};win.top=win;
  const doc={hidden:false,addEventListener(){},getElementsByTagName:()=>[v],
    querySelector:s=>s.startsWith('[data-season]')?{dataset:{season:'1',episode:'2'}}:
      s.includes('og:image')?{content:'https://example.org/p.jpg?token=PRIVATE'}:null};
  vm.runInNewContext(source,{window:win,document:doc,location,URL,performance:{getEntriesByType:()=>[]},
    Date:{now:()=>time},setInterval:f=>{tick=()=>{time+=1000;return f()}}});
  for(const currentSrc of urls.slice(0,2)){
    v.currentSrc=currentSrc;
    await tick();
    assert(!JSON.stringify(last).includes('PRIVATE'),'credential in sensor frame');
    assert(codec.valid('events','sample',{frame:last,top:true,url:location.href,pathEpoch:1,webSession:1}));
    assert.equal(last.episode,'S1E2');assert(!last.poster);
    if(currentSrc===urls[0]){
      assert.equal(last.direct,'');assert.deepEqual(last.choices,[]);
      assert.equal(last.pos,3);assert.equal(v.currentTime,15);assert.equal(pauses,1);
    }else{
      assert.equal(last.direct,currentSrc);assert.deepEqual(last.choices.map(c=>c.url),urls.slice(1));
    }
  }
  for(const key of ['sig','SIG','X-Amz-Signature','%73ig','AcCeSs_ToKeN']){
    location.href='https://example.org/v.mp4?'+key+'=PRIVATE';
    urls[0]=location.href;
    v.currentSrc=location.href;v.currentTime=3;v.paused=false;
    await tick();
    assert.equal(last.direct,'','signed page and media must not reveal address');
    assert.deepEqual(last.choices,[]);
    assert(!JSON.stringify(last).includes('PRIVATE'),'credential in hidden page sensor frame');
    assert(codec.valid('events','sample',{frame:last,top:true,url:{resumable:false},pathEpoch:1,webSession:1}));
    assert.equal(last.pos,3);assert.equal(last.episode,'S1E2');
    v.currentSrc=urls[1];
    await tick();
    assert.equal(last.direct,urls[1],'public media usable on hidden document');
    assert.deepEqual(last.choices.map(c=>c.url),urls.slice(1));
    assert(!JSON.stringify(last).includes('PRIVATE'));
  }
  console.log('PASS signed source omitted, safe telemetry, restore and alternatives');
})().catch(error=>{console.error(error);process.exitCode=1});

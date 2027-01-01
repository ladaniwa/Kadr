'use strict';
// Exercise the staged protocol, never a real account or network.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const html=fs.readFileSync(process.env.KADR_BENCH_PANEL || '.build/Payload/Kadr.app/Panel.html','utf8');
(async()=>{
 const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
  const page=await browser.newPage();
  await page.route(/^https?:/,r=>r.abort());
  async function init(auto,temporary,host='example.org',path=''){
   await page.goto('about:blank');
   await page.evaluate(()=>{window.log=[]});
   await page.setContent(html);
   await page.evaluate(require('./mock-host'),{android:false});
   return page.evaluate(({auto,temporary,host,path})=>{
    window.eventIn=(type,value)=>{const err=receive({type,value});if(err)throw Error(type+': '+err)};
    window.pathIn=(kind,pathEpoch,viewing)=>eventIn('path',{kind,pathEpoch,costly:kind==='cell',
      allowed:viewing||kind==='wifi',loaded:viewing,networkSession:viewing,
      meter:{mode:3,revision:12,remaining:0,viewing,canRequest:true,revokePending:false}});
    eventIn('stores',{});
    eventIn('init',JSON.stringify({language:'en',extraSites:true,hosts:[host],host,auto,remember:false,
      sources:{items:{[host]:{privateMode:temporary,path}}}}));
    pathIn('cell',1,false);
    if(!auto)choose(host);
    const req=packets.find(p=>p.op==='policyOpen');
    if(!req)throw Error('missing foreground request');
    eventIn('ownership',{requestSeq:req.seq,owner:{webSession:req.value.webSession,documentID:0}});
    pathIn('cell',2,true);
    eventIn('start','');eventIn('page',req.value.url);eventIn('finish',req.value.url);
    return req.value.privateMode;
   },{auto,temporary,host,path});
  }
  assert.equal(await init(true,false),false);
  const metrics=await page.evaluate(()=>{
    samples=Array.from({length:60},(_,i)=>i+1);
    show('stats');
    const path=()=>document.querySelectorAll('svg.chart path')[2].getAttribute('d');
    const before=path(), original=Number.prototype.toFixed;
    for(let i=0;i<25;i++)Diagnostics.render(true);
    let calls=0;
    Number.prototype.toFixed=function(n){if(n===1)calls++;return original.call(this,n)};
    const times=Array.from({length:5},()=>{
      const start=performance.now();
      for(let i=0;i<100;i++)Diagnostics.render(true);
      return +(performance.now()-start).toFixed(3);
    });
    calls/=times.length;
    const elapsed=times.slice().sort((a,b)=>a-b)[2];
    Number.prototype.toFixed=original;
    samples[21]=7;Diagnostics.render(true);
    const changed=path()!==before;
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    samples[21]=22;Diagnostics.render(true);
    const deferred=path()!==before;
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
    return {calls,times,elapsed,changed,deferred,caughtUp:path()===before};
  });
  console.log('100 unchanged stats ticks',metrics);
  const reopen=await page.evaluate(()=>{
   show('settings');action('ad');
   return packets.filter(m=>['open','policyOpen','permit'].includes(m.op)).map(m=>m.op);
  });
  console.log('LTE explicit settings reload',reopen);
  if(process.env.KADR_BENCH_PANEL)return;
  assert.deepEqual(reopen,['policyOpen','policyOpen']);
  assert(metrics.calls<1000 && metrics.changed && metrics.deferred && metrics.caughtUp);
  for(const auto of [false,true])for(const temporary of [false,true]){
   assert.equal(await init(auto,temporary),temporary);
   const result=await page.evaluate(()=>{
    pathIn('wifi',3,true);pathIn('cell',4,true);pathIn('cell',4,true);
    return packets.filter(m=>['open','policyOpen','permit','reloadPage','stop'].includes(m.op)).map(m=>m.op);
   });
   assert.deepEqual(result,['policyOpen']);
  }
  for(const settings of [true,false]){
    await init(true,false);
    const result=await page.evaluate(settings=>{
      if(settings)show('settings');
      const initial=packets.find(p=>p.op==='policyOpen').value;
      const kind=settings?'wifi':'cell';
      const back={kind,pathEpoch:4,costly:!settings,allowed:settings,loaded:false,networkSession:false,
        foregroundSession:initial.webSession,
        meter:{mode:3,revision:12,remaining:0,viewing:false,canRequest:true,revokePending:false}};
      eventIn('path',back);
      eventIn('path',back);
      const calls=packets.filter(m=>['open','policyOpen','permit'].includes(m.op));
      return {opened,mode,ops:calls.map(m=>m.op),gesture:calls.at(-1).value.requireGesture};
    },settings);
    assert.deepEqual(result,settings ?
      {opened:false,mode:'settings',ops:['policyOpen'],gesture:true} :
      {opened:true,mode:'watch',ops:['policyOpen','policyOpen'],gesture:true});
  }
  const homes=[['www.mosfilm.ru','','/cinema/'],['act.hdrezka.inc','','/filmy/'],
    ['www.kmdb.or.kr','','/eng/main'],['www.mosfilm.ru','/custom/','/custom/'],
    ['www.mosfilm.ru','/','/'],['rezka.fi','','/'],['example.org','','/'],
    ['example.org','/my/home','/my/home']];
  for(const [host,path,expected] of homes){
    await init(true,false,host,path);
    const urls=await page.evaluate(()=>{
      const first=packets.find(m=>m.op==='policyOpen').value;
      eventIn('path',{kind:'cell',costly:true,allowed:false,pathEpoch:4,foregroundSession:first.webSession,
        meter:{mode:3,revision:12,remaining:0,viewing:false,canRequest:true,revokePending:false}});
      return packets.filter(m=>['policyOpen','open','permit'].includes(m.op)).map(m=>[m.op,m.value.url,m.value.requireGesture]);
    });
    assert.deepEqual(urls,Array(2).fill(['policyOpen','https://'+host+expected,true]));
  }
  for(const reason of ['expired','revoked','stale','nonhome','session']){
    await init(true,false,'example.org','/my/home');
    const count=await page.evaluate(reason=>{
      const first=packets.find(m=>m.op==='policyOpen').value;
      if(reason==='nonhome'){
        eventIn('start','');eventIn('page',first.url+'/other');eventIn('finish',first.url+'/other');
      }
      const denied=reason==='revoked'||reason==='expired';
      const error=receive({type:'path',value:{kind:'cell',costly:true,allowed:false,pathEpoch:reason==='stale'?1:4,
        foregroundSession:first.webSession+Number(reason==='session'),
        meter:{mode:reason==='expired'?1:3,revision:12,remaining:0,viewing:false,
          canRequest:!denied,revokePending:reason==='revoked'}}});
      if(error!==(reason==='stale'?'stale':''))throw Error(reason+': '+error);
      return packets.filter(m=>['policyOpen','open','permit'].includes(m.op)).length;
    },reason);
    assert.equal(count,1,reason);
  }
  console.log('PASS exact preset/custom home, override, expiry, revocation, stale path, nonhome and session');
  console.log('PASS foreground same-LTE home and closing a covered site without implicit reload');
  console.log('PASS cold manual/auto standard and temporary choices, permitted LTE/Wi-Fi route continuity');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

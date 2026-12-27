'use strict';
// Deterministic segmented queue. No network, device counters, transport retries or cache.
// Run from the candidate tree. Archived builds have their own policy harness.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = ['adaptive','playback'].map(name => fs.readFileSync('App/'+name+'.js','utf8')).join('\n') + ';Adaptive';
const code = new vm.Script(source);
const step = 0.25, duration = 600, segment = 2;
const stable = () => 6;
const traces = {
  stable, adsl: () => 1.6,
  evening: t => t % 90 < 40 ? 0.45 : 4,
  unstable: t => [4,0.5,1,3,0,0.7,1.8,5][Math.floor(t/7)%8],
  recovery: t => t < 24 ? 2.8 : Math.min(4, Math.max(0,(t-44)/15)),
  ...Object.fromEntries([5,15,30].map(n => ['outage'+n,t => t >= 18 && t < 18+n ? 0 : 2.6])),
  switch: stable, limited: stable, missing: stable, controls: stable
};
function run(name, path, multi) {
  const policy = code.runInNewContext({direct:null,prefs:{comfort:{adapt:true}}});
  const queue = [];
  let pos=0, played=0, buffer=0, target=45, request=null, bytes=0;
  let first=null, wait=0, stops=0, stalled=false, recovering=false;
  let resumeDelay=0, switches=0, lastPeak=0, riskTicks=0, atEnd=0, bytesAtBlock=0;
  let priorPath='', bitrateSeconds=0, longest=0, current=0, gate=0;
  for(let tick=0;pos<duration;tick++){
    const t=tick*step;
    assert(t<3600,'unfinished '+name);
    const cell=name==='switch' && t>=20 && t<60;
    const limited=name==='limited' && t>=20 && t<90;
    const allowed=!cell || t>=30;
    const net={kind:cell?'cell':'wifi',costly:cell,limited,allowed};
    const state=JSON.stringify(net);
    if(state!==priorPath){policy.reset();priorPath=state}
    if(!allowed){
      if(!gate)bytesAtBlock=bytes;
      gate+=step;
      continue;
    }
    if(gate && t===30)assert.equal(bytes,bytesAtBlock);
    const speed=name==='controls' && t>=80 && t<120 ? 2 : 1;
    const paused=name==='controls' && t>=12 && t<20;
    if(name==='controls' && t===40){
      pos=120;buffer=0;queue.length=0;request=null;recovering=true;
    }
    const rate=path(t);
    if(tick%4===0){
      const missing=name==='missing' && t%20<10;
      const sample={pos,buffer,duration,paused,stalls:stops,stalled,speed,
        rate:missing?0:rate*1e6,peak:missing?0:(queue[0]?.peak||lastPeak)*1e6};
      const goal=policy.update(sample,net,'adsl',t*1000);
      target=cell||limited?8:goal;
      if(cell||limited)assert.equal(policy.cap(),0);
      if(policy.risk()){riskTicks++;if(pos+buffer>=duration)atEnd++}
    }
    // Changes apply only to the next request. Each request has one tick of latency.
    if(!request && buffer<target && pos+buffer<duration){
      const cap=cell?1.5:policy.cap()/1e6;
      const peak=multi && cap && cap<2 ? (cap>=1.2?1.2:0.6) : 2;
      request={peak,left:peak*segment,ready:t+step};
    }
    if(request && t>=request.ready){
      const bits=Math.min(request.left,rate*step);
      request.left-=bits;
      bytes+=bits*125000;
      if(request.left<1e-8){
        queue.push({peak:request.peak,seconds:segment});
        buffer+=segment;request=null;
      }
    }
    if(paused)continue;
    if(!buffer){
      if(first===null)continue;
      if(recovering){resumeDelay+=step;continue}
      if(!stalled)stops++;
      stalled=true;wait+=step;current+=step;longest=Math.max(longest,current);
      continue;
    }
    first??=t;
    stalled=recovering=false;current=0;
    let remaining=Math.min(buffer,step*speed);
    while(remaining>0){
      const item=queue[0], delta=Math.min(remaining,item.seconds);
      if(lastPeak && lastPeak!==item.peak)switches++;
      lastPeak=item.peak;
      bitrateSeconds+=delta*lastPeak;
      remaining-=delta;buffer-=delta;pos+=delta;played+=delta;item.seconds-=delta;
      if(!item.seconds)queue.shift();
    }
  }
  assert.equal(atEnd,0,'No buffer warnings with the entire remainder loaded');
  if(name==='switch')assert.equal(gate,10);
  if(['stable','controls','missing'].includes(name))assert.equal(wait,0);
  if(!multi && name!=='controls')assert.equal(Math.round(bytes),150000000);
  return {first,played,stops,wait,waitPerHour:+(wait*3600/played).toFixed(2),longest,
    avgMbps:+(bitrateSeconds/played).toFixed(3),switches,bytes:Math.round(bytes),
    gate,seekWait:resumeDelay,riskTicks,endRiskTicks:atEnd};
}
const results={};
for(const [name,path] of Object.entries(traces)){
  results[name]={fixed:run(name,path,false),variants:run(name,path,true)};
}
assert(results.adsl.fixed.wait>0 && results.outage30.fixed.stops>0);
assert(results.controls.fixed.seekWait>0);
console.log(JSON.stringify({model:'segmented-v1',step,duration,segment,profile:'adsl',results},null,2));

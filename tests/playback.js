'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const source = ['adaptive','playback'].map(name => fs.readFileSync('App/'+name+'.js','utf8')).join('\n') + ';Adaptive';
const adaptive=vm.runInNewContext(source,{prefs:{},direct:null});
const net={kind:'wifi',allowed:true};
const sample={rate:5e6,peak:2e6,pos:25,buffer:18};
assert.equal(adaptive.update(sample,net,'fast',0),0);
assert.equal(adaptive.update({...sample,rate:1e6},net,'fast',1000),32);
for(let i=2;i<21;i++)assert.equal(adaptive.update(sample,net,'fast',i*1000),32);
assert.equal(adaptive.update(sample,net,'fast',21000),0);
assert.equal(adaptive.update(sample,net,'adsl',22000),45);
assert.equal(adaptive.update({...sample,stalled:true},net,'adsl',23000),90);
for(const limits of [{limited:true},{costly:true},{kind:'cell'},{allowed:false}])
  assert.equal(adaptive.update(sample,{...net,...limits},'adsl',24000),0);
const managed=vm.runInNewContext(source,{direct:null,prefs:{comfort:{adapt:true}}});
for(let i=0;i<5;i++)managed.update({...sample,pos:25+i,buffer:14-i},net,'unstable',1000*i);
assert.equal(managed.risk(),10);
assert.equal(managed.cap(),1600000);
assert.equal(managed.limitReason(),'falling');
for(let i=5;i<32;i++)managed.update({...sample,pos:25+i},net,'unstable',1000*i);
assert(managed.cap()>1600000||managed.cap()===0);
managed.update(sample,{...net,costly:true},'unstable',33000);
assert.equal(managed.cap(),0);
assert.equal(managed.limitReason(),null);
assert.equal(managed.update(sample,net,'save',34000),5);
console.log('PASS adaptive Wi-Fi buffer, recovery, low-data and metered paths');

// The core runs with no browser, preferences, global player or clock.
const create = vm.runInNewContext(fs.readFileSync('App/adaptive.js','utf8')+';createAdaptive');
const a = create(), b = create();
const preferences = { profile:'adsl', adapt:true };
const frame = { duration:100, rate:1e6, peak:2e6, pos:84, buffer:14, stalls:0 };
let decision;
for(let i=0;i<=3;i++)decision=a.update({...frame,pos:84+i,buffer:14-i},net,preferences,1000*i);
assert.equal(decision.confidence,'corroborated');
assert.equal(decision.risk,11);
assert(decision.cap>0);
assert.equal(b.update({...frame,rate:6e6,buffer:20,duration:0},net,preferences,3000).cap,0);
for(let pos=88;pos<=100;pos++){
  const end=a.update({...frame,pos,buffer:100-pos},net,preferences,pos*1000);
  assert.deepEqual({...end},{goal:45,cap:0,risk:0,reason:'complete',confidence:'none'});
}
assert.equal(a.update({...frame,buffer:16},net,{...preferences,buffer:70},110000).goal,70);
for(const duration of [undefined,0,Infinity,100]){
  const partial=a.update({...frame,duration,buffer:15.8},net,preferences,111000);
  assert.equal(partial.goal,90);
  assert(partial.cap>0);
  a.reset();
}
const trace=Array.from({length:6},(_,i)=>({...frame,pos:84+i,buffer:14-i,rate:0}));
const replay=()=>{const p=create();return trace.map((v,i)=>p.update(v,net,preferences,1000*i))};
assert.deepEqual(replay(),replay());
assert.equal(replay().at(-1).confidence,'trend');
console.log('PASS isolated decisions, completed range, partial range, live video and repeatable replay');
const sent=[];
const history=vm.runInNewContext(source+';WifiHistory',{post:(op,msg)=>sent.push(msg.scores)});
history.load('[1,99,0,300,-1,"x"]');
assert.equal(history.score('fast'),99);
assert.equal(history.score('adsl'),0);
function learn(t,rate,changes={}) {
  history.observe({...sample,id:1,duration:500,bytes:100*t,pos:t,rate,...changes},net,'fast',t*1000);
}
for(let t=0;t<20;t++)learn(t,5e6);
assert.equal(sent.length,1);
assert.deepEqual([...sent.at(-1)],[75,0,0,0,0]);
for(let i=20;i<=39;i++)learn(i,5e6,{bytes:1900});
assert.equal(sent.length,1);
learn(40,5e6);
assert.equal(sent.length,2);
for(let i=41;i<=65;i++)learn(i,1e6,{speed:2});
assert.equal(sent.length,2);
history.clear(true);
for(let t=0;t<=60;t++)learn(t,1e6,{speed:1,bytes:Math.floor(t/5)*500});
assert.equal(sent.length,7);
assert(history.score('fast')>60);
const trained=history.score('fast');
const warm=create().update(sample,net,{profile:'fast',history:trained},1);
assert.equal(warm.goal,8);
history.load(JSON.stringify([1,...sent.at(-1)]));
assert.equal(history.score('fast'),trained);
history.clear(true);
assert.equal(history.score('fast'),0);
history.clear(false);
for(let i=21;i<55;i++)learn(i,i*1e5);
assert.equal(sent.at(-1).length,0);
history.load('[2,1,1,1,1,1]');
assert(!history.enabled());
console.log('PASS decay, repeated samples, schema, clear and opt-out');
const forecast=create();
function predict(i,buffer,extra={}) {
  return forecast.update({...frame,duration:800,pos:30+i,buffer,rate:0,peak:0,...extra},net,preferences,i*1000);
}
[16,15,14.5].forEach((n,i)=>assert.equal(predict(i,n).risk,0));
assert.equal(predict(3,13.5).risk,16);
assert.equal(predict(4,18).risk,0);
assert.equal(predict(5,15,{pos:600}).risk,0);
assert.equal(predict(6,14,{speed:2}).risk,0);
forecast.reset();
assert.equal(predict(0,24,{rate:2e6,peak:2e6}).goal,68);
for(const profile of ['adsl','normal','unstable','fast','save']){
  const policy=create();
  for(const [i,buffer] of [25,23,21,19].entries()){
    const output=policy.update({...frame,buffer,pos:10+i,speed:2,rate:0},net,{profile,buffer:70},i*1000);
    assert.equal(output.goal,70);
    if(i===3)assert.equal(output.risk,10);
  }
}
console.log('PASS smoothed forecast, refill, seek, speed and manual target');
const h=create();
const observe=(t,override={},options={})=>h.update({...sample,bytes:t*100,pos:100+t,epoch:1,id:1,
  ...override},net,{...preferences,...options},1000*t);
for(let i=0;i<6;i++)assert.equal(observe(i,{rate:1.9e6,bytes:1}).cap,0);
assert.equal(observe(6,{rate:1.9e6}).cap,1520000);
for(let i=7;i<38;i++)assert.equal(observe(i,{bytes:600}).cap,1520000);
assert.equal(observe(38,{paused:true}).cap,0);
for(const change of [{id:2},{speed:2},{epoch:2},{pos:300},{quality:720},{mediaError:true}]){
  h.reset();
  assert(observe(0,{rate:1e6}).cap>0);
  assert.equal(observe(1,change).cap,0);
}
h.reset();
assert(observe(0,{rate:1e6}).cap>0);
assert.equal(observe(9).cap,0);
assert.equal(observe(10,{rate:1e6},{adapt:false}).cap,0);
assert.equal(observe(11,{rate:0,stalled:true}).cap,0);
assert.equal(observe(12,{peak:0,stalled:true}).cap,0);
assert.equal(observe(13,{peak:1e10,rate:1e9}).cap,100000000);
h.reset();
assert.equal(observe(0,{rate:1000}).cap,250000);
for(let t=1;t<=100;t++){
  const out=observe(t,{buffer:20+t%2});
  if(t===24)assert.equal(out.cap,250000);
  if(t===25)assert.equal(out.cap,312500);
  if(t===100)assert.equal(out.cap,0);
}
console.log('PASS cached transfers, asymmetric thresholds, bounded release and session guards');
// Headroom against the current low rendition alone cannot justify full release.
h.reset();
observe(0,{rate:700000});
for(let i=1;i<=120;i++) {
  const x=observe(i,{rate:1.6e6,peak:600000,bytes:Math.floor(i/5)*500});
  assert(x.cap>0 && x.cap<=1040000);
}
for(let i=121;i<=145;i++)observe(i,{rate:4e6,peak:600000,bytes:Math.floor(i/5)*500});
assert.equal(observe(146,{rate:4e6,peak:600000}).cap,0);
console.log('PASS no full recovery on inadequate headroom for the previous rendition');
// Three simulated hours with five-second log snapshots, profile and path changes.
const longRun=create();
let received=0;
for(let t=0;t<10800;t++){
  const idx=Math.floor(t/600)%5;
  const profile=['fast','normal','adsl','unstable','save'][idx];
  const path={...net,limited:t%180<10,costly:t%240<15,allowed:t%240>=5};
  const buffer=t%1000<100?70:0;
  const speed=t%500<50?2:1;
  const paused=t%200<8;
  const quality=t%300<40?720:0;
  if(t%5===0 && path.allowed)received+=500000;
  const output=longRun.update({id:2,epoch:Math.floor(t/200),speed,quality,paused,pos:t,
    duration:0,bytes:received,rate:t%90<30?900000:5e6,peak:2e6,buffer:12+t%20,stalls:0},
    path,{profile,buffer,adapt:true},t*1000);
  if(!path.allowed || path.limited || path.costly)assert.equal(output.goal+output.cap,0);
  else if(buffer)assert.equal(output.goal,buffer);
  else assert(output.goal>=[0,20,45,60,5][idx] && output.goal<=[32,40,90,120,15][idx]);
  if(quality || paused)assert.equal(output.cap,0);
  assert(!output.cap || (output.cap>=250000 && output.cap<=100000000));
}
console.log('PASS three simulated hours, five profiles, live duration, manual and network bounds');

const resumedLog=create(), noStall={id:1,epoch:1,duration:180,pos:40,buffer:30,speed:1};
resumedLog.update({...noStall,stalls:null},net,preferences,1000);
assert.notEqual(resumedLog.update({...noStall,pos:41,stalls:2},net,preferences,2000).reason,'stall');
assert.equal(resumedLog.update({...noStall,pos:42,stalls:3},net,preferences,3000).reason,'stall');
console.log('PASS unknown stall baseline does not create a stall');

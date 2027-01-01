'use strict';
// Local, deterministic player and calendar samples. No media or remote requests.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
let now=+new Date(2026,0,1,1),box;
class Clock extends Date{
  constructor(...args){super(...(args.length?args:[now]))}
  static now(){return now}
}
const messages=[];
const c={hostState:()=>({owner:{webSession:5,documentID:2}}),Date:Clock,performance:{now:()=>now},language:'en',mode:'watch',streamID:20,
  net:{kind:'wifi',allowed:true},prefs:{},direct:{speed:1},opened:true,
  row:(key,val)=>key+' '+val,clock:String,size:String,safe:String,networkName:String,icon:String,button:String,
  setTimeout:()=>1,clearTimeout:()=>{},innerHeight:600,
  document:{getElementById:()=>box,body:{append:b=>box=b},addEventListener:()=>{},
    createElement:()=>({setAttribute(){},getBoundingClientRect:()=>({top:488}),remove(){box=null}})},
  window:{addEventListener(){}},post:(op,v)=>messages.push({op,...v})};
c.strings=require('../App/strings.json');
vm.runInNewContext(fs.readFileSync('App/i18n.js','utf8'),c);
const context=vm.createContext(c);
const [u,t,a]=vm.runInContext(['accounting','traffic','adaptive','playback','usage'].map(f=>fs.readFileSync('App/'+f+'.js','utf8')).join('\n')+';[Usage,Traffic,Adaptive]',context);
u.init({});
assert.equal(u.diagnosticSnapshot().nativeBytes,null,'no observation');
u.bytes(0,true);assert.equal(u.diagnosticSnapshot().nativeBytes,0,'observed zero delta');
u.start();assert.equal(u.diagnosticSnapshot().nativeBytes,null,'new viewing');
const get=op=>messages.filter(x=>x.op===op);
const charge=n=>{t.player(n);u.bytes(n,true)};
t.init('');u.init({usage:{wifi:{action:'unknown',limits:[-1,1.2,'99']}}});
assert.equal(c.prefs.usage.wifi.action,'notify');
assert.equal(c.prefs.usage.wifi.limits.join(),'0,0,0');
u.init({usage:{wifi:{action:'ask',limits:[1,2,4]},cell:{action:'pause',limits:[0,1,0]}}});
for(const invalid of [0,-100,NaN,Infinity,Number.MAX_SAFE_INTEGER])charge(invalid);
charge(499999);assert(!box);
charge(1);assert.match(box.innerHTML,/50%/);
assert.equal(get('alertArea').at(-1).height,112);
u.action('usage-resume');assert.equal(get('resumeUsage').length,1);
charge(200000);assert(!box);
charge(100000);assert.match(box.innerHTML,/80%/);
c.streamID++;u.action('usage-resume');assert.equal(get('resumeUsage').length,1);
charge(200000);assert.match(box.innerHTML,/Session 100%.*Day 50%/);
assert.equal(get('pauseUsage').length,3);
const raw=get('traffic').at(-1).data;
t.init(raw);u.start();charge(1);
assert.equal(t.charge('wifi').join(),'1000001,1000001');
assert(!box);
c.net.kind='cell';u.bytes(600000,true,true);assert.equal(t.charge('cell').join(),'0,0');charge(500000);assert.match(box.innerHTML,/Day 50%/);
u.action('usage-resume');assert.equal(get('resumeUsage').length,1);
now=+new Date(2026,0,31,23,59);
assert.equal(t.charge('wifi').join(),'0,1000001');
assert.equal(t.charge('cell').join(),'0,500000');
charge(500000);assert.match(box.innerHTML,/Day 50%/);
now+=120000;
assert.equal(t.charge('cell').join(),'0,0');
assert.equal(t.charge('wifi').join(),'0,0');
c.net.kind='wifi';u.start();
const frame={id:1,pos:15,rate:1e6,peak:2e6,speed:2,duration:100,buffer:10};
function sample(p){now+=1000;c.media={...frame,...p};u.sample(c.media,true)}
sample({});sample({pos:17});sample({pos:80});sample({pos:82,paused:true});sample({pos:82});
assert.match(u.stats(),/Time watched 2/);
assert.match(u.stats(),/Estimated per hour 1800000000/);
assert.match(u.stats(),/Until the end 4500000/);
assert.match(u.diagnosis(),/below/);
sample({pos:99,buffer:1});
assert.equal(u.diagnosis(),'');
for(const change of [{duration:0},{pos:50},{buffer:.7},{buffer:Infinity}]){
  sample({pos:99,buffer:1,...change});
  assert.match(u.diagnosis(),/below/);
}
sample({pos:99,buffer:1});
c.net={kind:'cell',costly:true,allowed:false};assert.match(u.diagnosis(),/permission/);
c.net={kind:'wifi',allowed:true};
for(let i=0;i<4;i++)a.update({...frame,rate:0,pos:20+i,buffer:16-i},c.net,'fast',1000*i);
assert.equal(a.update({...frame,rate:0,pos:24,buffer:12},c.net,'fast',4000),32);
u.init({usage:{buffer:70}});
assert.equal(a.update(frame,c.net,'fast',5000),70);
assert.equal(a.update(frame,{...c.net,limited:true},'fast',6000),0);
u.reset();assert.equal(c.prefs.usage.buffer,0);assert(!box);
console.log('PASS alert thresholds, duplicate protection, month boundaries, metered changes, playback scope, seeks, estimates and buffer policy');


// AVPlayer/web estimates are distinct safe-number totals, never device-level
// uint32 counters. A cross-route reading is observed but isn't billed to Wi-Fi.
t.reset();u.init({});c.net={kind:'wifi',allowed:true};
for(const n of [2**32-1,1,17])u.bytes(n,true);
u.bytes(30,true,true);u.bytes(0,false);
assert.equal(u.diagnosticSnapshot().nativeBytes,2**32+47);
assert.equal(u.diagnosticSnapshot().visibleWebBytes,0);
assert.deepEqual(Array.from(t.charge('wifi')),[2**32+17,2**32+17]);
console.log('PASS usage estimates cross 4 GiB without wrapping or charging ambiguous bytes');

'use strict';
const assert=require('node:assert/strict');
const schema=require('../App/Bridge.json');
const codec=require('../App/protocol')(schema);
const valid=data=>codec.valid('commands','diagnosticExport',data);
const nulls=keys=>Object.fromEntries(keys.split(' ').map(k=>[k,null]));
const empty={route:'wait',profile:'normal',costly:false,limited:false,allowed:false,source:'none',status:'dxIdle',
  targetSeconds:null,media:null,interface:null,usage:{watchSeconds:null,nativeBytes:null,visibleWebBytes:null},events:[]};
const playback={...empty,source:'native',status:'dxGood',media:{
  ...nulls('bufferSeconds height stalls waitSeconds bytes peakBitsPerSecond downloadBitsPerSecond'),timing:null},
  events:[{code:'playerOpened',secondsAgo:0}]};
assert(valid(empty));assert(valid(playback));
for(const invalid of [{...empty,url:'https://example.com/?token=secret'}, {...empty,events:[{code:'secret',secondsAgo:0}]},
 {...empty,events:[{code:'network',secondsAgo:0,detail:'secret'}]}, {...empty,events:Array(13).fill({code:'network',secondsAgo:0})},
 {...playback,media:{...playback.media,bytes:'password'}},{...playback,media:{...playback.media,bytes:-1}},
 {...empty,profile:'secret'}, {...empty,source:'file.mp4'}])assert(!valid(invalid));
assert(!codec.inspect('commands',{v:2,panel:'12345678-ABCD-ABCD-ABCD-123456789ABC',seq:2,fence:0,op:'diagnosticExport',value:empty},schema.capabilities));
assert.equal(codec.inspect('commands',{v:2,panel:'12345678-ABCD-ABCD-ABCD-123456789ABC',seq:2,fence:0,op:'diagnosticExport',value:empty},['core']),'unsupported');
console.log('PASS diagnostic report allowlist, null measurements and capability');

// Exercise the actual export controller, not just a manufactured wire packet.
const fs=require('node:fs'),vm=require('node:vm');
let payload;const context=vm.createContext({
  document:{addEventListener:()=>{}},performance:{now:()=>10000},sampleAge:()=>0,mode:'stats',
  media:null,direct:null,net:{kind:'wifi',costly:false,limited:false,allowed:true},
  prefs:{wifi:'adsl'},loading:false,opened:false,failure:null,bufferGoal:0,
  Usage:{diagnosticSnapshot:()=>({watchSeconds:null,nativeBytes:null,visibleWebBytes:null}),diagnosis:()=>''},
  supports:c=>c==='diagnosticExport',post:(op,value)=>{assert.equal(op,'diagnosticExport');payload=JSON.parse(JSON.stringify(value));assert(valid(payload));return ''},
  t:k=>k,$:()=>null
});
vm.runInContext(fs.readFileSync('App/diagnostics.js','utf8'),context);
const run=s=>vm.runInContext(s,context);
run('Diagnostics.exportReport()');assert.equal(payload.source,'none');assert.equal(payload.media,null);
Object.assign(context,{direct:{host:'SECRET',url:'SECRET'},opened:true,bufferGoal:45,
 media:{id:'SECRET',title:'SECRET',paused:true,buffer:35,targetSeconds:90,height:480,bytes:1000,peak:100,rate:200,stalls:0,wait:0}});
run("Diagnostics.record(()=> 'SECRET'); Diagnostics.record(()=> 'SECRET','waiting'); Diagnostics.exportReport()");
assert.equal(payload.targetSeconds,90,'applied preload beats requested goal');assert.equal(payload.media.bufferSeconds,35);assert.equal(payload.media.stalls,0);
assert.deepEqual(payload.events,[{code:'waiting',secondsAgo:0}]);assert(!JSON.stringify(payload).includes('SECRET'));
console.log('PASS diagnostic controller exports empty and playing session without private data');

for(const [wire,expected] of [[null,null],[0,0],[128,128]]){
  Object.assign(context.media,{bytes:wire,peak:wire,rate:wire,stalls:wire});
  run('Diagnostics.exportReport()');
  for(const field of ['bytes','peakBitsPerSecond','downloadBitsPerSecond','stalls'])
    assert.equal(payload.media[field],expected,field);
}
for(const [age,fresh] of [[4200,true],[4201,false],[Infinity,false]]){
  context.sampleAge=()=>age;
  run('Diagnostics.exportReport()');
  assert.equal(payload.status,fresh?'dxPaused':'dxLoading');
  assert.equal(payload.targetSeconds,fresh?90:null);
  assert.equal(!!payload.media,fresh);
}
context.sampleAge=()=>0;
context.media.targetSeconds=0;run('Diagnostics.exportReport()');assert.equal(payload.targetSeconds,0);
delete context.media.targetSeconds;run('Diagnostics.exportReport()');assert.equal(payload.targetSeconds,null);
context.media.targetSeconds=90;context.direct.localID='LOCAL';run('Diagnostics.exportReport()');
assert.equal(payload.targetSeconds,null);assert.equal(payload.media.bytes,null);assert.equal(payload.media.downloadBitsPerSecond,null);
console.log('PASS known zero, missing, numeric, system-managed and local metrics');

assert.equal(run('accumulatedInterfaceCount(Number.MAX_SAFE_INTEGER-1, 1)'),Number.MAX_SAFE_INTEGER);
assert.equal(run('accumulatedInterfaceCount(Number.MAX_SAFE_INTEGER, 1)'),null);
assert.equal(run('accumulatedInterfaceCount(null, 5)'),null);

// Drive the packed uint32 snapshots through the real accumulator and history writer.
{
  let clock=10000;
  context.performance.now=()=>clock;
  context.direct=context.media=null;
  context.net={kind:'wifi',allowed:true,pathEpoch:1};
  const ledger=vm.runInContext(fs.readFileSync('App/accounting.js','utf8')+';createLedger(()=>new Date(2026,0,1,12))',context);
  ledger.init('');
  context.Traffic={add:ledger.add};
  const base={rx:0,tx:0,in:0,out:0,found:1};
  const feed=(stats,kind=context.net.kind)=>{
    assert(codec.valid('events','counters',{kind,stats}));
    clock+=1000;
    context.reading={kind,stats};
    run('Diagnostics.counters(reading); Diagnostics.exportReport()');
    return payload.interface;
  };
  const amount=(kind='wifi')=>JSON.parse(ledger.encode()).hours['2026-01-01T12/'+kind]?.[0]??0;
  const span=2**32;
  assert(!codec.valid('events','counters',{kind:'wifi',stats:{...base,rx:span}}),'wire must remain uint32');
  assert.equal(feed({...base,rx:span-1}),null,'no initial device lifetime charge');
  assert.equal(feed(base).rx,1,'max to zero is one byte');
  assert.equal(feed(base).receiveMbps,0,'unchanged measured pair');
  // Several individually credible, modulo-32 samples total more than one whole word.
  for(let i=1;i<=5;i++) feed({...base,rx:(i*1e9)%span});
  assert.equal(payload.interface.rx,5000000001);
  assert.equal(payload.interface.errors,null,'omitted is not zero');
  assert.equal(amount(),5000000001,'history must not wrap at 4 GiB');
  // A low counter falling by ten cannot be a plausible forward delta. Its next
  // stable pair is counted from the new reading, never from either lifetime total.
  const low=5e9%span;
  assert.equal(feed({...base,rx:low-10}).receiveMbps,null);
  assert.equal(feed({...base,rx:low-3}).rx,5000000008);
  assert.equal(amount(),5000000008);
  // A new route epoch can retain the same kind and number of devices.
  context.net.pathEpoch=2;
  run('Diagnostics.exportReport()');
  assert.equal(payload.interface,null,'do not export a previous route as current');
  assert.equal(feed({...base,rx:low+5000}),null,'first sample of a new route is only a baseline');
  assert.equal(feed({...base,rx:low+5011}).rx,11);
  assert.equal(amount(),5000000019);
  context.net={kind:'cell',allowed:true,pathEpoch:3};
  assert.equal(feed({...base,rx:40240}),null,'never mix cellular and Wi-Fi');
  assert.equal(feed({...base,rx:999},'wifi'),null,'ignore late Wi-Fi sample');
  assert.equal(feed({...base,rx:40260}).rx,20);
  assert.equal(amount('cell'),20);
  const noData={...base,found:0};
  assert.equal(feed(noData),null,'unavailable sample is not measured zero');
  feed({...base,rx:55550});feed({...base,rx:55555});
  assert.equal(amount('cell'),25,'missing poll fences the next baseline');
  feed({...base,found:2,rx:85000});feed({...base,found:2,rx:85003});
  assert.equal(amount('cell'),28,'no charge across membership count changes');
}
console.log('PASS interface uint32 wrap, cumulative bytes above 4 GiB, zero, absent, resets, route changes and history');

'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const schema=require('../App/Bridge.json');
const codec=require('../App/protocol')(schema);
const yes=(op,value)=>assert(codec.valid('commands',op,value),op);
const no=(op,value)=>assert(!codec.valid('commands',op,value),op);
yes('ready',{capabilities:['core']});no('ready',{});no('ready',{other:0});no('__proto__',{});no('clear',null);
for(const [name,rule] of Object.entries(schema.commands)){
  if(rule.scope!=='Player')continue;
  for(const variant of rule.value[0]==='one'?rule.value.slice(1):[rule.value])
    assert.equal(variant.id,'positive',name+' needs player identity');
}
yes('learning',{scores:[]});yes('learning',{scores:[0,1,2,3,101]});
for(const bad of [null,{},[1],[0,1,2,3,102],[true,1,2,3,4]])no('learning',{scores:bad});
for(const bad of [null,true,'1',NaN,Infinity,1.5,-1,2**53])no('speed',{id:bad,rate:1});
no('save',{data:'x'.repeat(64001)});no('backup',{enabled:1});no('backup',{enabled:true});
yes('backup',{enabled:false});no('archive',{action:'list',key:'x'});
no('archive',{action:'thumbnail',key:'file:///private/a'});no('archive',{action:'rename',key:'12345678-ABCD-ABCD-ABCD-123456789ABC',title:'/tmp/private'});
for(const url of ['file:///abc','http://example.org','https://a:b'+'@example.org/','https://example.org:444/','https://other.org/'])
 no('poster',{url,host:'example.org',pathEpoch:1,id:1,wifiOnly:true});
assert(!codec.valid('events','init',null));assert(codec.valid('events','init',''));
assert(!codec.valid('events','unknown',{}));
const panel='12345678-ABCD-ABCD-ABCD-123456789ABC';
const host='example.org',url='https://example.org/clip.mp4';
const stores={library:'',libraryCopy:'',traffic:'',playbackPosition:'',mirrored:false,libraryUnavailable:false,
 learning:'',learningUnavailable:false,updates:''};
const path={kind:'wifi',limited:false,costly:false,allowed:true,loaded:false,pathEpoch:7,networkSession:false,
 meter:{mode:0,revision:2,remaining:0,viewing:false,revokePending:false,canRequest:false}};
const media={id:3,epoch:21,revision:4,audio:{loading:true},subtitle:{loading:true}};
const stream={id:3,url,host,wifi:'fast',limit:0,time:0,pathEpoch:7};
const rows=[{key:panel,ext:'mp4',size:4294967296,pos:1,title:'Film',duration:60,filename:'Film.mp4',metadata:''}];
const archive={rows,busy:false,writable:true,status:'',reason:''};
const frame={id:'a',frame:'f',bytes:0,hiddenSizes:0,resources:0,ads:0,adAttempts:0,timing:null};
const iosCaps=require('./lifecycle.json')[0].packet.value.capabilities;
const samples=[
 ['commands','ready',{capabilities:iosCaps},true],
 ['commands','clear',{},true],['commands','clear',{id:1},false],
 ['commands','speed',{id:1,rate:1.25},true],['commands','speed',{id:true,rate:1},false],
 ['commands','speed',{id:1.25,rate:1},false],['commands','speed',{id:1,rate:'1'},false],
 ['commands','speed',{id:1,rate:true},false],['commands','backup',{enabled:1},false],
 ['commands','save',{data:''},true],['commands','learning',{scores:[0,1,2,3,101]},true],
 ['commands','learning',{scores:[0,1,2,3,102]},false],
 ['commands','stream',stream,true],['commands','stream',{...stream,url:'https://other.org/movie'},false],
 ['commands','stream',{...stream,url:'https://example.org/?token=secret'},false],
 ['commands','stream',{...stream,url:'https://user'+'@example.org/'},false],
 ['commands','stream',{...stream,cookies:[]},false],
 ['commands','playLocal',{id:3,key:panel,customControls:true,lang:'ru',restart:false},true],
 ['commands','archive',{action:'rename',title:'Film',key:panel},true],
 ['commands','archive',{action:'thumbnail',key:panel.toLowerCase()},false],
 ['commands','archive',{action:'rename',key:panel,title:'/private/file'},false],
 ['commands','command',{action:'fill',id:'v',pathEpoch:3,webSession:5,documentID:1,target:20},false],
 ['commands','releaseLink',{download:false,tag:'v2.9-build.3'},true],
 ['commands','releaseLink',{download:true,tag:url},false],
 ['commands','probe',{host:'127.0.0.1',id:2,pathEpoch:1},false],
 ['events','archive',archive,true],['events','archive',{...archive,rows:rows.concat(rows)},false],
 ['events','archive',{...archive,rows:[{...rows[0],size:4294967297}]},false],
 ['events','stores',stores,true],['events','stores',{...stores,mirrored:0},false],
 ['events','init','',true],['events','init',null,false],['events','mediaTracks',media,true],
 ['events','path',path,true],['events','path',{...path,allowed:1},false],
 ['events','sample',{frame,top:true,pathEpoch:2,webSession:1,url},true],
 ['events','sample',{frame:{...frame,password:'x'},top:true,pathEpoch:2,webSession:1,url},false],
 ['events','sample',{frame:{...frame,direct:url+'?token=PRIVATE'},top:true,pathEpoch:2,webSession:1,url},false],
 ['events','installation',{bundle:'legacy',existing:true,restored:false,settingsIssue:0},false],
 ['events','installation',{officialInstall:1,existing:true,restored:false,settingsIssue:0},false],
 ['events','probeResult',{host,id:1,status:200,reason:''},false],
 ['events','page',{resumable:false},true],['events','finish',{resumable:false},true],
 ['events','page',{resumable:true},false],['events','page',{resumable:false,url},false],
 ['events','page',url+'?token=PRIVATE',false],['events','finish',url+'?token=PRIVATE',false],
 ['events','sample',{frame,top:true,pathEpoch:2,webSession:1,url:{resumable:false}},true],
 ['events','sample',{frame,top:true,pathEpoch:2,webSession:1,url:url+'?token=PRIVATE'},false],
 ['commands','stop',{},false],['commands','pauseUsage',{},false],
 ['commands','lock',{id:1,ru:true},false],['commands','lock',{id:1,lang:'ru'},true],
 ['events','error',{code:-1009},false],['events','error',{reason:'offline'},true],
 ['events','counters',{kind:'wifi',stats:{rx:0,tx:0,in:0,out:0,found:1}},true],
 ['events','counters',{kind:'wifi',stats:{rx:0,tx:0,in:0,out:0,found:1,drops:null}},false],
 ['events','storageError','',true],['events','unknown','',false]
];
// Sensitive query keys are rejected for every document/media URL, even when the page identity is hidden.
for(const key of ['sig','SIG','X-Amz-Signature','%73ig','AcCeSs_ToKeN']){
 const signed=url+'?'+key+'=PRIVATE';
 samples.push(['events','page',signed,false],['events','finish',signed,false],
  ['commands','stream',{...stream,url:signed},false],
  ['events','sample',{frame:{...frame,direct:signed},top:true,pathEpoch:2,webSession:1,url:{resumable:false}},false]);
}
for(const query of ['ep=2','name=sample%20value','signatureCount=2'])
 samples.push(['events','page',url+'?'+query,true],['commands','stream',{...stream,url:url+'?'+query},true]);
// Exercise every registered command/event on both endpoints. Include each
// action variant and remove one required field at a time.
function example(t){
  if(typeof t==='string'){
    const known={uuid:panel,host,https:url,bool:true,null:null,caps:iosCaps};
    return Object.hasOwn(known,t)?known[t]:example(schema.types[t]);
  }
  if(!Array.isArray(t))return Object.fromEntries(Object.entries(t).filter(([k])=>!k.startsWith('?')).map(([k,v])=>[k,example(v)]));
  const [kind,a,b,item]=t;
  switch(kind){
    case 'one':return example(a);
    case 'enum':case 'num':case 'int':return a;
    case 'str':return 'x'.repeat(a);
    case 'list':return Array.from({length:a},()=>example(item));
    case 'match':return b.startsWith('https:')?url:b.startsWith('v(')?'v2.9-build.3':'';
    default:throw Error(kind);
  }
}
for(const d of ['commands','events'])for(const [k,rule] of Object.entries(schema[d])){
  const t=rule.value;
  for(const variant of Array.isArray(t)&&t[0]==='one'?t.slice(1):[t]){
    const v=example(variant);
    if(k==='hello')Object.assign(v,{formats:['mp4'],releaseSuffix:'-sample.bin'});
    if(v?.action==='restore')v.duration=60;
    samples.push([d,k,v,true]);
    if(typeof v==='object' && v!==null){
      samples.push([d,k,{...v,unknown:0},false]);
      for(const field of Object.keys(v)){
        const minus={...v};delete minus[field];
        samples.push([d,k,minus,false]);
        // Nullable schema fields deliberately accept an unavailable metric.
        const fieldRule=variant[field];
        const nullable=Array.isArray(fieldRule)&&fieldRule[0]==='one'&&fieldRule.includes('null');
        samples.push([d,k,{...v,[field]:null},nullable]);
      }
    }
  }
}
samples.push(
 ['events','hello',{capabilities:iosCaps},false],
 ['events','hello',{capabilities:iosCaps,formats:['mov','mov'],releaseSuffix:'-x.bin'},false],
 ['commands','archive',{action:'rename',key:panel,title:'🎬'.repeat(30)},true],
 ['commands','archive',{action:'rename',key:panel,title:'🎬'.repeat(31)},false],
 ['commands','stop',{id:Number.MAX_SAFE_INTEGER},true],
 ['commands','stop',{id:2**53},false]
);
// New samples carry the applied AVPlayer setting; older v2 hosts omit it.
const tick=example(schema.events.streamSample.value);
for(const [key,value,ok] of [
 ['bytes',null,true],['rate',null,true],['peak',null,true],['stalls',null,true],
 ['bytes',0,true],['stalls',0,true],['rate',-1,false],['peak',false,false],['bytes','0',false],
 ['targetSeconds',0,true],['targetSeconds',90,true],['targetSeconds',121,false],['targetSeconds','90',false]
])samples.push(['events','streamSample',{...tick,[key]:value},ok]);
for(const [selectedHeight,ok] of [[0,true],[720,true],[143,false],[4321,false],[true,false],[null,false]])
  samples.push(['events','variants',{id:1,sizes:[{height:720,width:1280}],selectedHeight},ok]);
// UID-wide cumulative totals are never interface snapshots. Check both
// 32-bit words on the wire instead of rounding a JSON number above 2^53.
const u64=n=>({hi:Number(n>>32n),lo:Number(n&0xffffffffn)});
const available=(rx,tx)=>({status:'available',epoch:1,rxBytes:u64(rx),txBytes:u64(tx)});
const appSample=available(2n**53n+1n,2n**64n-1n);
for(const n of [0n,2n**32n-1n,2n**32n,2n**53n-1n,2n**53n,2n**53n+1n,2n**63n,2n**64n-1n]){
  samples.push(['events','appTraffic',available(n,n),true]);
}
for(const status of ['unsupported','unavailable']){
  samples.push(['events','appTraffic',{status},true],['events','appTraffic',{status,rxBytes:u64(0n)},false],
    ['events','appTraffic',{status,epoch:1},false],['events','appTraffic',{...appSample,status},false]);
}
for(const bad of [null,false,'0',0,4294967296,{hi:0},{lo:0},{hi:0,lo:1,extra:0},
  {hi:-1,lo:0},{hi:0,lo:4294967296},{hi:0.5,lo:0},{hi:0,lo:true},{hi:'0',lo:0}]){
  for(const key of ['txBytes','rxBytes'])samples.push(['events','appTraffic',{...appSample,[key]:bad},false]);
}
for(const bad of [{...appSample,epoch:0},{...appSample,kind:'wifi'},{...appSample,uid:10000},
  {status:'unknown'}, {kind:'wifi',stats:{rx:0,tx:0,in:0,out:0,found:1}}])
  samples.push(['events','appTraffic',bad,false]);
samples.push(['events','counters',appSample,false],
  ['events','counters',{kind:'wifi',stats:{rx:4294967295,tx:0,in:0,out:0,found:1}},true],
  ['events','counters',{kind:'wifi',stats:{rx:4294967296,tx:0,in:0,out:0,found:1}},false]);
for(const [d,k,v,expected] of samples)assert.equal(codec.valid(d,k,v),expected,d+' '+k+' '+JSON.stringify(v));
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(samples));
const sent=[],events=[];
const channel=require('../App/protocol').channel(schema,m=>sent.push(m),m=>events.push(m));
const packet=(type,value,seq,extra={})=>({v:schema.version,panel,seq,fence:0,type,value,...extra});
const take=(...args)=>channel.receive(packet(...args));
for(const offerCaps of [iosCaps,['core','playback'],['core','appTrafficV1']]){
  const sent=[],dispatched=[];
  const c=require('../App/protocol').channel(schema,m=>sent.push(m),m=>dispatched.push(m));
  const intro={capabilities:offerCaps,...(offerCaps.includes('localMedia')?{formats:['mp4']}:{}),
    ...(offerCaps.includes('updates')?{releaseSuffix:'-x.bin'}:{})};
  assert.equal(c.receive(packet('hello',intro,1)),'');
  assert.deepEqual(sent[0].value.capabilities,offerCaps);
  assert.equal(c.receive(packet('stores',stores,2)),'');
  assert.equal(c.receive(packet('init','',3)),'');
  const enabled=offerCaps.includes('appTrafficV1');
  assert.equal(c.receive(packet('appTraffic',appSample,4)),enabled?'':'unsupported');
  assert.deepEqual(dispatched.filter(m=>m.type==='appTraffic').map(m=>m.value),enabled?[appSample]:[]);
  assert.equal(c.receive(packet('appTraffic',{status:'unavailable'},5,{fence:1})),enabled?'stale':'unsupported');
}

const offer={capabilities:['core','playback','tracks','updates','web'],releaseSuffix:'-sample.bin'};
assert.equal(channel.send('clear',{}),'state');
assert.equal(take('hello',offer,1,{v:1}),'version');
assert.equal(take('hello',{capabilities:['core','core']},1),'schema');
assert.equal(take('hello',{capabilities:['tracks']},1),'schema');
assert.equal(take('hello',offer,1),'');
assert(channel.hasCapability('web') && !channel.hasCapability('pip'));
assert.throws(()=>channel.state().capabilities.push('pip'));
assert.throws(()=>channel.state().stage='active');
assert(!channel.hasCapability('pip'));
assert.equal(take('hello',offer,1),'sequence');
for(const op of ['clear','save','ready'])assert.equal(channel.send(op,op==='save'?{data:'{}'}:{}),'state');
assert.equal(sent.length,1);
assert.equal(take('init','',2),'state');
assert.equal(take('stores',stores,2),'');
assert.equal(channel.send('save',{data:'{}'}),'state');
assert.equal(channel.send('clear',{}),'state');
assert.equal(take('init',null,3),'schema');
assert.equal(take('init','',3,{panel:panel.replace('1','2')}),'session');
assert.equal(take('init','',3),'');
assert.equal(take('path',path,4),'');
assert.equal(take('path',{...path,pathEpoch:6},5),'stale');
assert.equal(channel.send('pip',{auto:true}),'unsupported');
assert.equal(channel.send('ready',offer),'state');
assert.equal(channel.send('stream',stream),'');
assert.equal(take('mediaTracks',media,5),'');
assert.equal(take('mediaTracks',media,6),'stale');
assert.equal(take('mediaTracks',{...media,epoch:20,revision:8},6),'stale');
assert.equal(take('mediaTracks',{...media,id:4},6),'stale');
assert.equal(channel.send('checkUpdates',{id:2,wifiOnly:true,pathEpoch:7}),'');
const result={id:2,pathEpoch:7,status:0};
assert.equal(take('updateResult',{...result,id:1},6),'stale');
assert.equal(take('updateResult',{...result,pathEpoch:6},6),'stale');
assert.equal(take('updateResult',result,6),'');
assert.equal(take('updateResult',result,7),'stale');
assert.equal(channel.send('clear',{}),'');
assert.equal(take('cleared',true,7,{fence:1}),'');
assert.equal(take('storageError','',8),'stale');
assert.deepEqual(sent.map(m=>m.op),['ready','stream','checkUpdates','clear']);
assert.deepEqual(events.map(m=>m.type),['stores','init','path','mediaTracks','updateResult','cleared']);
assert.equal(channel.send('open',{host,url,block:true,privateMode:false,pathEpoch:7,webSession:4}),'');
assert.equal(take('page',url,8,{fence:1}),'schema');
assert.equal(take('page',url,8,{fence:1,webSession:3,documentID:1}),'stale');
assert.equal(take('page',url,8,{fence:1,webSession:4,documentID:1}),'');
const local={id:3,localID:panel,time:0,customControls:true,lang:'en',bytes:0,quality:0};
for(const caps of [['core'],['core','localMedia'],['core','playback'],schema.capabilities]){
  const out=[];
  const c=require('../App/protocol').channel(schema,m=>out.push(m),m=>{
    if(m.type==='init')assert.equal(c.send('save',{data:'{}'}),'');
  });
  const receive=(...args)=>c.receive(packet(...args));
  assert.equal(receive('hello',{capabilities:caps,...(caps.includes('localMedia')?{formats:['mp4']}:{}),...(caps.includes('updates')?{releaseSuffix:'-sample.bin'}:{})},1),'');
  assert.equal(receive('stores',stores,2),'');
  const full=caps===schema.capabilities;
  assert.equal(receive('streamRecovered',local,3),full?'':'unsupported');
  if(!full)assert.equal(receive('streamRecovered',{request:stream,bytes:0,quality:0},3),caps.includes('playback')?'':'unsupported');
  assert.equal(receive('init','',4),'');
  assert.deepEqual(out.map(m=>m.op),['ready','save']);
  if(!full)continue;
  assert.equal(receive('path',path,5),'');
  assert.equal(receive('path',{...path,meter:{...path.meter,revision:1}},6),'stale');
  const query={host,id:1,pathEpoch:7},ok={...query,status:200,reason:''};
  assert.equal(c.send('probe',query),'');
  assert.equal(receive('probeResult',{...ok,host:'other.org'},6),'stale');
  assert.equal(receive('probeResult',{...ok,pathEpoch:8},6),'stale');
  assert.equal(receive('probeResult',{...query,status:0,reason:'network'},6),'');
  assert.equal(c.send('probe',{...query,id:2}),'');
  assert.equal(receive('path',{...path,pathEpoch:8},7),'');
  assert.equal(receive('probeResult',{...ok,id:2},8),'stale');
  assert.equal(c.send('probe',{...query,id:3,pathEpoch:8}),'');
  assert.equal(receive('probeResult',{...ok,id:3,pathEpoch:8},8),'');
}
const A=channel.owner();
assert.equal(channel.receive(packet('start','',9,{fence:1,webSession:4,documentID:2})),'');
assert.equal(channel.send('stop',A),'stale');
assert.equal(channel.send('pauseUsage',A),'stale');
assert.equal(channel.receive(packet('page',url,10,{fence:1,webSession:4,documentID:1})),'stale');
assert.equal(channel.send('stream',{...stream,id:5}),'');
const first=channel.owner();
assert.equal(channel.send('stream',{...stream,id:6}),'');
assert.equal(channel.send('pauseUsage',first),'stale');
assert.equal(channel.send('stop',first),'stale');
assert.equal(channel.send('stop',{}),'schema');
assert.equal(channel.send('stop',channel.owner()),'');
assert.equal(Object.keys(schema.commands).length,52);
assert.doesNotMatch(JSON.stringify(schema),/lens|avkit|keychain/i);
const outgoing=[];
const golden=require('../App/protocol').channel(schema,m=>outgoing.push(m),()=>{});
let wireSeq=0;
const lifecycle=require('./lifecycle.json');
// The full-host native replay compares both handshake payloads exactly to the
// ordered iOS offer, unlike the JS channel's partial-host negotiation.
assert.deepEqual(lifecycle[0].packet.value.capabilities,schema.offers.ios,'native lifecycle hello must offer the full host');
assert.deepEqual(lifecycle[1].packet.value.capabilities,schema.offers.ios,'native lifecycle ready must echo the full host');
for(const {packet:m,intent,value,expect,wireOnly,jsSeq} of lifecycle){
  if(intent){
    assert.equal(golden.send(intent,value),expect);
    assert.equal(outgoing.length,0);
    continue;
  }
  if(m.op){
    assert.equal(codec.inspect('commands',m,schema.capabilities),'');
    assert.equal(m.seq<=wireSeq,expect==='sequence');
    wireSeq=Math.max(wireSeq,m.seq);
  }
  if(wireOnly)continue;
  const result=m.type?golden.receive(m):m.op==='ready'?'':golden.send(m.op,m.value);
  assert.equal(result,expect,JSON.stringify(m));
  if(m.op&&!result)assert.deepEqual(outgoing.shift(),{...m,seq:jsSeq});
}
assert.equal(outgoing.length,0);
console.log('PASS shared lifecycle, rejection before init, late A commands and clear fence');
console.log('PASS',samples.length,'shared vectors, version, session, clear, lifecycle and request correlation');

// A rejected replacement cannot leave a known predecessor mounted beneath an
// error view. An accepted candidate and an unrelated later/unknown owner survive.
for(const scenario of ['policyOpen','stream','accepted','laterAccepted','laterRejected','unknown']){
 const out=[],c=require('../App/protocol').channel(schema,m=>out.push(m),()=>{});
 let n=0;
 const event=(type,value)=>c.receive(packet(type,value,++n));
 const ack=(requestSeq,owner)=>event('ownership',{requestSeq,owner});
 assert.equal(event('hello',{capabilities:schema.capabilities,formats:['mp4'],releaseSuffix:'-x.bin'}),'');
 for(const [k,v] of [['stores',stores],['init',''],['path',path]])assert.equal(event(k,v),'');
 assert.equal(c.send('stream',{...stream,id:1}),'');
 assert.equal(ack(out.at(-1).seq,{id:1}),'');
 const site={host,url,block:true,privateMode:false,pathEpoch:7,webSession:1,revision:2,requireGesture:true};
 assert.equal(scenario==='policyOpen'?c.send('policyOpen',site):c.send('stream',{...stream,id:2}),'');
 const b=out.at(-1).seq;
 if(scenario.startsWith('later')){
   assert.equal(c.send('stream',{...stream,id:3}),'');
   const last=out.at(-1).seq;
   assert.equal(ack(b,{id:1}),'stale');
   assert.equal(ack(last,{id:scenario==='laterAccepted'?3:2}),'');
   if(scenario==='laterAccepted'){assert.equal(out.at(-1).seq,last);assert.deepEqual(c.owner(),{id:3});continue;}
 }else if(scenario==='accepted'||scenario==='unknown'){
   const next=scenario==='accepted'?{id:2}:{id:99};
   assert.equal(ack(b,next),'');
   assert.equal(event('streamError',next.id),''); // ordinary runtime retry
   assert.equal(out.at(-1).seq,b);
   assert.deepEqual(c.owner(),next);
   continue;
 }else{
   assert.equal(event('path',{...path,pathEpoch:8}),'');
   assert.equal(event(scenario==='policyOpen'?'openRejected':'streamError',scenario==='policyOpen'?1:2),'');
   assert.equal(ack(b,{id:1}),'');
 }
 const stop=out.at(-1);
 assert.equal(stop.op,'stop',scenario);
 assert.deepEqual(stop.value,{id:scenario==='laterRejected'?2:1},scenario);
 assert.equal(ack(stop.seq,{}),'');
 assert.deepEqual(c.owner(),{});
}
console.log('PASS replacement owner invariant and ordinary accepted/runtime behavior');

// A document stop may lose a race to start(B). Closing a viewing spans only this web session.
{
 const out=[],c=require('../App/protocol').channel(schema,m=>out.push(m),()=>{});
 let n=0;
 const event=(type,value,extra={})=>c.receive(packet(type,value,++n,extra));
 const outcome=owner=>event('ownership',{requestSeq:out.at(-1).seq,owner});
 const open={host,url,block:true,privateMode:false,pathEpoch:7,webSession:1};
 assert.equal(event('hello',{capabilities:schema.capabilities,formats:['mp4'],releaseSuffix:'-x.bin'}),'');
 for(const [k,v] of [['stores',stores],['init',''],['path',path]])assert.equal(event(k,v),'');
 assert.equal(c.send('open',open),'');
 assert.equal(event('start','',{webSession:1,documentID:1}),'');
 assert.equal(c.send('stop',c.owner()),'');
 assert.equal(event('start','',{webSession:1,documentID:2}),'');
 assert.equal(outcome({webSession:1,documentID:2}),'');
 const lateFrame={frame,top:false,url,pathEpoch:7,webSession:1};
 assert.equal(event('sample',lateFrame,{webSession:1,documentID:1}),'stale');
 assert.equal(event('sample',lateFrame,{webSession:1,documentID:2}),'');
 const close={webSession:1,closeViewing:true};
 assert.equal(c.send('stop',close),'');
 assert.equal(outcome({}),'');
 assert.equal(c.send('open',{...open,webSession:2}),'');
 assert.equal(c.send('stop',close),'stale');
 assert.equal(c.send('stream',{...stream,id:1}),'');
 assert.equal(outcome({id:1}),'');
 assert.equal(c.send('playLocal',{key:panel,id:2,customControls:true,lang:'en',restart:false}),'');
 assert.deepEqual(c.state().confirmed,{id:1});
 assert.equal(outcome({id:1}),'');
 assert.equal(out.at(-1).op,'stop');
 assert.deepEqual(out.at(-1).value,{id:1});
 assert.equal(outcome({}),'');
 assert.equal(c.send('stream',{...stream,id:3}),'');
 assert.equal(outcome({id:3}),'');
 const cancel={previousID:3,id:4,resumeToken:11,pathEpoch:7};
 assert.equal(c.send('stream',{...stream,...cancel}),'');
 assert.equal(c.send('stop',{...cancel,resumeToken:12}),'stale');
 assert.equal(c.send('stop',cancel),'');
 assert.equal(event('resumeDecision',{...cancel,accepted:true}),'stale');
 assert.equal(outcome({}),'');
 assert.equal(c.send('stream',{...stream,id:5}),'');
 assert.equal(c.send('stop',cancel),'stale');
 console.log('PASS scoped close, retained owner cleanup after rejection, cancellation across resume ACK');
}

// Host may reject the replacement, then the user wants to leave the viewing.
// A wire stop sent before that ACK cannot identify the real owner.
for (const outcome of ['accepted','rejected','laterAccepted','laterRejected','reentrantError']) {
 const out=[];
 let c,n=0;
 c=require('../App/protocol').channel(schema,m=>out.push(m),m=>{
   if(outcome==='reentrantError' && m.type==='streamError')
     assert.equal(c.send('stop',c.closeTarget()),'');
 });
 const event=(type,value)=>c.receive(packet(type,value,++n));
 const ack=(requestSeq,owner)=>event('ownership',{requestSeq,owner});
 assert.equal(event('hello',{capabilities:schema.capabilities,formats:['mp4'],releaseSuffix:'-x.bin'}),'');
 for(const [k,v] of [['stores',stores],['init',''],['path',path]])assert.equal(event(k,v),'');
 assert.equal(c.send('stream',{...stream,id:1}),'');
 assert.equal(ack(out.at(-1).seq,{id:1}),'');
 assert.equal(c.send('stream',{...stream,id:2}),'');
 const replaceSeq=out.at(-1).seq;
 if(outcome==='reentrantError')assert.equal(event('streamError',2),'');
 else assert.equal(c.send('stop',c.closeTarget()),'');
 assert.equal(out.at(-1).seq,replaceSeq,outcome+': close must await ownership');
 if(outcome.startsWith('later')){
   assert.equal(c.send('stream',{...stream,id:3}),'');
   const cSeq=out.at(-1).seq;
   assert.equal(ack(replaceSeq,{id:2}),'stale');
   assert.equal(ack(cSeq,{id:outcome==='laterAccepted'?3:2}),'');
   if(outcome==='laterAccepted'){
     assert.equal(out.at(-1).seq,cSeq);
     assert.deepEqual(c.owner(),{id:3});
     continue;
   }
 }else assert.equal(ack(replaceSeq,{id:outcome==='accepted'?2:1}),'');
 const stop=out.at(-1);
 assert.equal(stop.op,'stop',outcome);
 assert.deepEqual(stop.value,{id:outcome==='accepted'||outcome==='laterRejected'?2:1},outcome);
 assert.equal(ack(stop.seq,{}),'');
 assert.deepEqual(c.owner(),{});
}
console.log('PASS replacement close ACK ordering, reentrant error, unrelated later viewing');

// Synchronous host callback during the ACK-triggered stop must not roll back
// the inbound sequence or resurrect the viewer when the outer receive returns.
{
 const out=[];
 let c,n=0,sync=false;
 const event=(type,value)=>c.receive(packet(type,value,++n));
 c=require('../App/protocol').channel(schema,m=>{
   out.push(m);
   if(sync&&m.op==='stop')assert.equal(event('ownership',{requestSeq:m.seq,owner:{}}),'');
 },()=>{});
 assert.equal(event('hello',{capabilities:schema.capabilities,formats:['mp4'],releaseSuffix:'-x.bin'}),'');
 for(const [k,v] of [['stores',stores],['init',''],['path',path]])assert.equal(event(k,v),'');
 const web={host,url,block:true,privateMode:false,pathEpoch:7,webSession:1};
 assert.equal(c.send('open',web),'');
 assert.equal(event('ownership',{requestSeq:out.at(-1).seq,owner:{webSession:1,documentID:2}}),'');
 assert.equal(c.send('open',{...web,webSession:2}),'');
 const replacement=out.at(-1).seq;
 assert.equal(c.send('stop',c.closeTarget()),'');
 sync=true;
 assert.equal(event('ownership',{requestSeq:replacement,owner:{webSession:1,documentID:4}}),'');
 assert.deepEqual(out.at(-1).value,{webSession:1,closeViewing:true});
 assert.deepEqual(c.owner(),{});
 assert.equal(c.receive(packet('storageError','',n)),'sequence');
}
console.log('PASS reentrant ACK and session-scoped deferred close');

{
  const sent=[];
  const delayed=require('../App/protocol').channel(schema,m=>sent.push(m),()=>{});
  for(const {packet:m,expect} of require('./ownership.json')){
    const result=m.type?delayed.receive(m):m.op==='ready'?'':delayed.send(m.op,m.value);
    assert.equal(result,expect,JSON.stringify(m));
    if(m.op)assert.deepEqual(sent.shift(),m);
  }
  assert.deepEqual(delayed.state().confirmed,{id:2});
  console.log('PASS delayed ownership after save, wrong and duplicate ACK, revision rollback and v1');
}

'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=name=>fs.readFileSync('App/'+name+'.js','utf8');
let encoded,timer;
const deltas=[],boundary={},ctx={URL,mode:'watch',net:{kind:'wifi',allowed:true},streamID:1,direct:{},opened:true,media:null,prefs:{},loading:false,
 window:{addEventListener(){}},document:{addEventListener(){}},setTimeout(fn){timer=fn;return 1},clearTimeout(){},
 post:(op,m)=>{assert.equal(op,'traffic');encoded=m.data},Adaptive:{reset(){},update(){throw boundary}},Usage:{bytes(n,native,ambiguous=false){assert.equal(ambiguous,n===400000);deltas.push([n,native,ambiguous])}}};
function run(code){return vm.runInNewContext(code,ctx)}
run(source('accounting')+';'+source('traffic')+';Traffic.init("")');
const S=run(source('stream')+';NativeStream');
function sample(v){try{S.sample(v)}catch(e){if(e!==boundary)throw e}}
sample({id:1,epoch:1,bytes:100000}); // first access-log poll recorded on Wi-Fi
ctx.net={kind:'cell',allowed:true}; // path event; same underlying item
sample({id:1,epoch:2,bytes:100000}); // AV log still cached: nothing new
sample({id:1,epoch:2,bytes:500000}); // poll result includes 400k transferred immediately before handoff
sample({id:1,epoch:2}); // unavailable reading must not count as measured zero
assert.deepEqual(deltas,[[100000,true,false],[0,true,false],[400000,true,true]]);
timer();
const rows=Object.entries(JSON.parse(encoded).hours);
for(const [key,row] of rows) console.log('stored bytes',key.slice(-4),row);
assert.equal(rows.find(([k])=>k.endsWith('/wifi'))[1][8],100000);
assert.equal(rows.find(([k])=>k.endsWith('/other'))[1][8],400000);
assert(!rows.some(([k])=>k.endsWith('/cell')));
console.log('PASS ambiguous change counted once without a cellular warning');

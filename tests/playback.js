'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const adaptive=vm.runInNewContext(fs.readFileSync('App/playback.js','utf8')+';Adaptive');
const net={kind:'wifi',allowed:true};
const sample={rate:5e6,peak:2e6,pos:25,buffer:18};
assert.equal(adaptive.update(sample,net,'fast',0),0);
assert.equal(adaptive.update({...sample,rate:1e6},net,'fast',1000),32);
for(let i=2;i<21;i++)assert.equal(adaptive.update(sample,net,'fast',i*1000),32);
assert.equal(adaptive.update(sample,net,'fast',21000),0);
assert.equal(adaptive.update(sample,net,'adsl',22000),35);
assert.equal(adaptive.update({...sample,stalled:true},net,'adsl',23000),55);
for(const limits of [{limited:true},{costly:true},{kind:'cell'},{allowed:false}])
  assert.equal(adaptive.update(sample,{...net,...limits},'adsl',24000),0);
console.log('PASS adaptive Wi-Fi buffer, recovery, low-data and metered paths');

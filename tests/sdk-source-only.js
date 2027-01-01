'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');

// App sources must not select a substitute Apple ABI, even in fixture builds.
// Actual arm64 device layout and toolchain provenance are checked by sdk-binary.js.
const app=path.join(__dirname,'..','App');
const sources=fs.readdirSync(app,{recursive:true}).filter(name=>/\.(?:[chm]|mm)$/.test(name));
assert(sources.includes('main.m'),'iOS native sources not found');
const violations=sources.filter(name=>{
  const src=fs.readFileSync(path.join(app,name),'utf8');
  return /^\s*#\s*[^\n]*\bKADR_CROSS\b/m.test(src) ||
    /^\s*#\s*(?:import|include)\s*["<](?:[^"<>\n]*\/)?Bindings\.h[">]/m.test(src);
});
assert.deepEqual(violations,[],'App must use Apple SDK declarations: '+violations.join(', '));
console.log('PASS iOS sources do not select the retired manual ABI');

'use strict';
const assert=require('node:assert/strict'), inspect=require('../tools/check-release');
const account='ag'+'ent', check=s=>inspect(Buffer.from(s),[account]);
check('\0User-'+'Ag'+'ent\0');
check('\n'+account+'.aralego.com\n');
for(const bad of [account,account+'.aralego.com.fake','/'+account+'/private','User-'+'Ag'+'ent: '+account])
  assert.throws(()=>check(bad),/identifier/);
for(const bad of ['/ho'+'me/example/path','gh'+'p_'+'z'.repeat(24),'-----BEGIN '+'PRIVATE KEY-----'])
  assert.throws(()=>check(bad));
console.log('PASS privacy positive and negative cases');
const hosted='run'+'ner', workflow='.github/workflows/build.yml';
const expression="if: "+hosted+".os == 'Windows'";
inspect(Buffer.from(expression),[hosted],workflow);
assert.throws(()=>inspect(Buffer.from(expression),[hosted]),/identifier/);
assert.throws(()=>inspect(Buffer.from(expression+'\n/'+hosted+'/private'),[hosted],workflow),/identifier/);
console.log('PASS source-only hosted account literals and private path rejection');

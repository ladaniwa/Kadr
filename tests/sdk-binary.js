'use strict';
// Mutate copies in memory. Never rewrite the executable or produce an IPA.
const assert=require('node:assert/strict');
const check=require('../tools/sdk-binary');
const {checkExecutable}=require('../tools/check-release');
const binary=require('node:fs').readFileSync(process.argv[2]);
const u=i=>binary.readUInt32LE(i);
checkExecutable(binary);
const slots=check(binary);
assert.equal(slots.size,11);
assert.equal(new Set(slots.values()).size,slots.size);
let build,section,ivars;
for(let i=32;i<32+u(20);i+=u(i+4)){
  if(u(i)===0x32)build=i;
  if(u(i)!==0x19)continue;
  for(let j=i+72;j<i+72+80*u(i+64);j+=80){
    if(binary.toString('ascii',j,j+12)==='__objc_ivar\0'){
      section=j;
      ivars=u(j+48);
    }
  }
}
assert(build && section && ivars);
function reject(edit,pattern,verify=check){
  const bad=Buffer.from(binary);
  edit(bad);
  assert.throws(()=>verify(bad),pattern);
}
reject(b=>b.writeUInt32LE(7,build+8),/iPhoneOS device/);
reject(b=>b.writeUInt32LE(4,build+24),/LLD fixture/);
reject(b=>b.writeUInt32LE(0x1d,build),/unsigned/,checkExecutable);
for(const [name,slot] of slots)
  reject(b=>b.writeUInt32LE(0,slot),err=>err.message.includes(name+' must follow isa'));
reject(b=>b.fill(0,ivars,ivars+u(section+40)),/must follow isa/);
for(const name of ['__entitlements','__ents_der'])
  reject(b=>b.write(name+'\0',section),/embedded test entitlements/,checkExecutable);
reject(b=>b.write('KADRTEST00.',ivars),/test Keychain group/);
console.log('PASS device ABI and rejection of simulator, LLD, signatures and fixture entitlements');

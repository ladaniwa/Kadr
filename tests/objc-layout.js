'use strict';
// Inspect the linked arm64 iOS cross executable (LLD chained fixups).
// Direct NSObject subclasses can use immediate offsets even though the
// runtime can slide ivars of UIKit subclasses. Never overlap the isa word.
const assert = require('node:assert/strict');
const data = require('node:fs').readFileSync(process.argv[2] || '.build/legacy-abi');
const u = at => data.readUInt32LE(at);
const word = at => data.readBigUInt64LE(at);
const str = at => {
  const end = data.indexOf(0, at);
  assert(end >= at && end - at < 1024);
  return data.toString('utf8', at, end);
};
assert.equal(u(0), 0xfeedfacf);
assert.equal(u(4), 0x0100000c);
assert.equal(u(12), 2);
let classes, ivars, fixups;
const segments = [];
for (let p = 32; p < 32 + u(20); p += u(p + 4)) {
  assert(u(p + 4) >= 8 && p + u(p + 4) <= data.length);
  if (u(p) === 0x80000034) fixups = u(p + 8);
  if (u(p) !== 0x19) continue;
  segments.push({vm:word(p+24), file:Number(word(p+40)), size:word(p+48)});
  for (let i = 0; i < u(p+64); i++) {
    const s = p + 72 + 80*i;
    const name = data.toString('ascii', s, s+16).split('\0')[0];
    const section = {offset:u(s+48), length:Number(word(s+40))};
    if (name === '__objc_classlist') classes = section;
    if (name === '__objc_ivar') ivars = section;
  }
}
assert(classes && ivars && fixups && classes.length % 8 === 0);
assert.equal(u(fixups+20), 1, 'expected DYLD_CHAINED_IMPORT');
assert.equal(u(fixups+24), 0);
const base = segments.find(s => !s.file && s.size).vm;
function pointer(at) {
  const v = word(at);
  assert(!(v >> 63n), 'unexpected external pointer');
  // DYLD_CHAINED_PTR_64 or PTR_64_OFFSET with no high-byte tags.
  let addr = v & 0xfffffffffn;
  if (addr < base) addr += base;
  const seg = segments.find(s => addr >= s.vm && addr - s.vm < s.size);
  assert(seg, 'rebase outside linked image');
  return seg.file + Number(addr - seg.vm);
}
function superclass(at) {
  const v = word(at);
  assert(v >> 63n);
  const index = Number(v & 0xffffffn);
  assert(index < u(fixups+16));
  const entry = u(fixups + u(fixups+8) + 4*index);
  return str(fixups + u(fixups+12) + (entry >>> 9));
}
const expected = new Map(Object.entries({
  KadrPanel:'WKWebView', KadrVideoSurface:'UIView', KadrTrackButton:'UIButton',
  KadrLensView:'UIView', Cinema:'UIViewController', AppDelegate:'UIResponder',
  SceneDelegate:'UIResponder', KadrNetworkGuard:'NSObject',
  KadrPlaybackSession:'NSObject', KadrStore:'NSObject', KadrPathMonitor:'NSObject', KadrRequestClient:'NSObject', KadrSiteSession:'NSObject', KadrWebRelay:'NSObject', KadrArchiveStore:'NSObject', KadrLensSurface:'NSObject', KadrAVKitSurface:'NSObject', KadrPlaybackTick:'NSObject'
}));
const first = new Map([['KadrNetworkGuard','_policy'], ['KadrPlaybackSession','delegate'],
  ['KadrStore','delegate'], ['KadrPathMonitor','sink'], ['KadrRequestClient','sink'], ['KadrSiteSession','sink'], ['KadrWebRelay','target'], ['KadrArchiveStore','sink'], ['KadrLensSurface','host'], ['KadrAVKitSurface','host'], ['KadrPlaybackTick','_owner']]);
const errors = [];
const damaged=Buffer.from(data);
function checkFirst(image,slot,start,name) {
  assert.equal(image.readUInt32LE(slot),8,name+' must follow isa');
  assert.equal(image.readUInt32LE(slot),start);
}
for (let p=classes.offset; p<classes.offset+classes.length; p+=8) {
  const cls=pointer(p), ro=pointer(cls+32), name=str(pointer(ro+24));
  const start=u(ro+4), size=u(ro+8);
  assert(expected.has(name), name);
  assert.equal(superclass(cls+8), '_OBJC_CLASS_$_'+expected.get(name));
  expected.delete(name);
  if (start < 8 || size < start) errors.push(name+' start='+start+' size='+size);
  const list=word(ro+48) ? pointer(ro+48) : 0;
  const count=list ? u(list+4) : 0;
  if (list) assert.equal(u(list), 32);
  if (first.has(name)) assert(count > 0);
  let end=start;
  for (let i=0; i<count; i++) {
    const entry=list+8+i*32, slot=pointer(entry), field=str(pointer(entry+8));
    assert(slot >= ivars.offset && slot+4 <= ivars.offset+ivars.length);
    const offset=u(slot), bytes=u(entry+28);
    if (offset < 8 || offset < end || !bytes || offset+bytes > size)
      errors.push(name+'.'+field+' offset='+offset+' bytes='+bytes);
    if (!i && first.has(name)) {
      assert.equal(field, first.get(name));
      checkFirst(data,slot,start,name);
      damaged.writeUInt32LE(0,slot);
      assert.throws(()=>checkFirst(damaged,slot,start,name),/must follow isa/);
      damaged.writeUInt32LE(offset,slot);
      console.log(name+'.'+field, 'offset', offset, 'instanceSize', size);
    }
    end=offset+bytes;
  }
}
assert.equal(expected.size, 0);
assert.equal(errors.length, 0, errors.join('\n'));
console.log('PASS arm64 cross Objective-C headers, superclass bindings and ivar bounds');
require('../tools/check-release').checkExecutable(data);
assert.throws(()=>require('../tools/sdk-binary')(data),/LLD fixture|missing Apple linker record/);
console.log('PASS legacy image excluded from SDK packaging');

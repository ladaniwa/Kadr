'use strict';
const assert=require('node:assert/strict');

// Check the actual device image, including the SDK and linker recorded in
// LC_BUILD_VERSION. The legacy fixture uses LLD and a synthetic SDK version.
module.exports=function checkDeviceImage(exe,sdk){
  const u=i=>exe.readUInt32LE(i);
  assert.equal(u(0),0xfeedfacf);
  assert.equal(u(4),0x100000c);
  assert.equal(u(12),2);
  const end=32+u(20), libs=[];
  assert(end<=exe.length);
  assert(!exe.includes('KADRTEST00.'),'test Keychain group');
  for(const marker of ['KadrStoreFixture','KadrStoreLastBackupReadStatus','media-port.txt','installFixtureView:','dropIndexes','bridge-vectors','bridge-lifecycle'])
    assert(!exe.includes(marker),'test-only marker '+marker);
  let ios=false,main=false,table,ivars;
  for(let i=32;i<end;i+=u(i+4)){
    const size=u(i+4);
    assert(size>=8 && i+size<=end);
    if(u(i)===2)table=i;
    if(u(i)===0x19){
      assert(72+80*u(i+64)<=size);
      for(let j=i+72;j<i+72+80*u(i+64);j+=80){
        if(exe.toString('ascii',j,j+12)==='__objc_ivar\0')
          ivars={addr:exe.readBigUInt64LE(j+32),size:exe.readBigUInt64LE(j+40),file:u(j+48)};
      }
    }
    if(u(i)===0x32){
      assert(!ios && size>=24 && size===24+8*u(i+20));
      assert.equal(u(i+8),2,'expected iPhoneOS device');
      assert.equal(u(i+12),0x100000,'expected iOS 16.0 deployment target');
      assert(u(i+16)>=u(i+12));
      if(sdk!==undefined){
        assert.match(sdk,/^\d+\.\d+(?:\.\d+)?$/);
        const [major,minor,patch=0]=sdk.split('.').map(Number);
        assert.equal(u(i+16),major*65536+minor*256+patch,'SDK version mismatch');
      }
      for(let j=i+24;j<i+size;j+=8){
        assert.notEqual(u(j),4,'LLD fixture cannot ship');
        if(u(j)===3 && u(j+4)>0)ios=true; // TOOL_LD
      }
      assert(ios,'missing Apple linker record');
    }
    if(u(i)===0x80000028)main=u(i+8)>0 && u(i+8)<exe.length;
    if(u(i)===12)libs.push(exe.toString('utf8',i+24,exe.indexOf(0,i+24)));
    assert.notEqual(u(i),0x1d,'IPA must be unsigned');
  }
  assert(ios && main);
  // Apple ld preserves local symbols in this unstripped image. Resolve the
  // actual ivar slots without assuming the LLD chained fixup encoding.
  assert(table && ivars,'missing device ABI metadata');
  const slots=new Map();
  const first=new Set(['KadrNetworkGuard._policy','KadrPlaybackSession.delegate','KadrStore.delegate','KadrPathMonitor.sink','KadrRequestClient.sink','KadrSiteSession.sink','KadrWebRelay.target','KadrArchiveStore.sink','KadrLensSurface.host','KadrAVKitSurface.host','KadrPlaybackTick._owner']);
  for(let j=u(table+8);j<u(table+8)+16*u(table+12);j+=16){
    if((exe[j+4]&0x0e)!==0x0e)continue;
    const at=u(table+16)+u(j);
    const name=exe.toString('utf8',at,exe.indexOf(0,at)).replace(/^_?OBJC_IVAR_\$_/,'');
    if(!first.has(name))continue;
    const offset=exe.readBigUInt64LE(j+8)-ivars.addr;
    assert(offset>=0n && offset+4n<=ivars.size,name);
    assert.equal(u(ivars.file+Number(offset)),8,name+' must follow isa');
    slots.set(name,ivars.file+Number(offset));
    first.delete(name);
  }
  assert.equal(first.size,0,'missing ivar symbols: '+[...first]);
  for(const name of ['WebKit','UIKit','Foundation','Network','AVKit','AVFAudio','AVFoundation','CoreMedia','UniformTypeIdentifiers'])
    assert(libs.some(l=>l.endsWith('/'+name)),name);
  return slots;
};

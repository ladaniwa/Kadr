const fs=require('node:fs'), zlib=require('node:zlib'), assert=require('node:assert/strict');
assert.equal(process.platform,'darwin','Run sh build-mac.sh with Xcode on macOS');
assert(process.argv[2],'Missing Xcode SDK version');
const {files:resources,stage,ruleCount}=require('./resources');
const info=resources['Info.plist'];
assert.match(process.argv[3],/^\.build\/iphoneos\.[a-zA-Z0-9]{8}\/Kadr$/);
const exe=fs.readFileSync(process.argv[3]);
require('./sdk-binary')(exe,process.argv[2]);
const files={Kadr:exe,...resources};
stage(files);
// ZIP with POSIX modes, no signing material, stable timestamps.
const records=[],central=[];let offset=0;
for(const [key,data] of Object.entries(files)){
  const raw=Buffer.from(data), def=zlib.deflateRawSync(raw), name=Buffer.from('Payload/Kadr.app/'+key);
  const hdr=Buffer.alloc(30);
  hdr.writeUInt32LE(0x04034b50);hdr.writeUInt16LE(20,4);hdr.writeUInt16LE(8,8);hdr.writeUInt16LE(0x5c00+12*32+16,12);
  hdr.writeUInt32LE(zlib.crc32(raw),14);hdr.writeUInt32LE(def.length,18);hdr.writeUInt32LE(raw.length,22);hdr.writeUInt16LE(name.length,26);
  const z=Buffer.alloc(46);z.writeUInt32LE(0x02014b50);z.writeUInt16LE(0x314,4);hdr.copy(z,6,4);
  z.writeUInt32LE((key==='Kadr'?0o100755:0o100644)*65536,38);z.writeUInt32LE(offset,42);
  records.push(hdr,name,def);central.push(z,name);offset+=hdr.length+name.length+def.length;
}
const entries=Buffer.concat(central),end=Buffer.alloc(22);
end.writeUInt32LE(0x06054b50);end.writeUInt16LE(central.length/2,8);end.writeUInt16LE(central.length/2,10);
end.writeUInt32LE(entries.length,12);end.writeUInt32LE(offset,16);
const {version,build}=require('./version.js')(info);
const output='Kadr-'+version+'-build'+build+'-unsigned.ipa';
const candidate=require('node:path').join(require('node:path').dirname(process.argv[3]),output);
fs.writeFileSync(candidate,Buffer.concat([...records,entries,end]),{flag:'wx'});
require('node:child_process').execFileSync(process.execPath,['tools/check-release.js',candidate],{
  stdio:'inherit',env:{...process.env,KADR_DEVICE_BINARY:process.argv[3]}
});
fs.renameSync(candidate,output);
console.log('ARM64 iOS 16+, unsigned,',ruleCount,'rules');

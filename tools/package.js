const fs=require('node:fs'), zlib=require('node:zlib'), assert=require('node:assert/strict');
const file=name=>fs.readFileSync('App/'+name,'utf8').replace(/\r\n/g,'\n');
const be=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
const chunk=(tag,data)=>{
  const parts=Buffer.concat([Buffer.from(tag),data]);
  return Buffer.concat([be(data.length),parts,be(zlib.crc32(parts))]);
};
// App icon. Render the same framing marks as the toolbar at 4x coverage.
function icon(n){
  const lines=[];
  for(let j=0;j<n;j++){
    const line=Buffer.alloc(1+3*n);
    for(let i=0;i<n;i++){
      let v=[0,0,0];
      for(let a=0;a<4;a++)for(let b=0;b<4;b++){
        const x=((i+(a+.5)/4)/n-.5)*100,y=((j+(b+.5)/4)/n-.5)*100;
        const xx=Math.abs(x),yy=Math.abs(y),high=Math.max(xx,yy),low=Math.min(xx,yy);
        const corner=low>21?Math.abs(Math.hypot(xx-21,yy-21)-9):
          Math.hypot(high-30,Math.max(0,15-low));
        const mark=corner<2.65 || (x>-10 && Math.abs(y)<(18-x)*.585);
        const g=Math.max(0,1-Math.hypot(x+28,y+45)/115);
        const pixel=mark?[101+g*55,218+g*35,181+g*44]:[8+g*16,13+g*35,19+g*33];
        for(let k=0;k<3;k++)v[k]+=pixel[k]/16;
      }
      for(let k=0;k<3;k++)line[1+i*3+k]=Math.round(v[k]);
    }
    lines.push(line);
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([be(n),be(n),Buffer.from([8,2,0,0,0])])),
    chunk('IDAT',zlib.deflateSync(Buffer.concat(lines))),chunk('IEND',Buffer.alloc(0))]);
}
const {filters,extended}=require('./filters.js')(file);
const strings=JSON.parse(file('strings.json'));
for(const [key,values] of Object.entries(strings)){
  assert(values.length===2 && values.every(v=>typeof v==='string' && v.length>0),key);
  assert(!/[а-яё]/i.test(values[1]),key);
  assert.deepEqual(values[0].match(/\{\w+\}/g)?.sort(),values[1].match(/\{\w+\}/g)?.sort(),key);
}
const script='"use strict";\nconst strings='+JSON.stringify(strings).replaceAll('<','\\u003c')+';\n'+file('panel.js');
const digest=require('node:crypto').createHash('sha256').update(script).digest('base64');
const html=file('panel.html').replace('/*APP*/',()=>script).replace('SCRIPT_DIGEST',digest);
const exe=fs.readFileSync('.build/Kadr');
const u=i=>exe.readUInt32LE(i);
assert.equal(u(0),0xfeedfacf);assert.equal(u(4),0x100000c);assert.equal(u(12),2);
let ios=false,main=false,libs=[];
for(let i=32;i<32+u(20);i+=u(i+4)){
  assert(u(i+4)>=8);
  if(u(i)===0x32)ios=u(i+8)===2 && u(i+12)===0x100000;
  if(u(i)===0x80000028)main=u(i+8)>0 && u(i+8)<exe.length;
  if(u(i)===12)libs.push(exe.toString('utf8',i+24,exe.indexOf(0,i+24)));
  assert.notEqual(u(i),0x1d);
}
assert(ios&&main);
for(const name of ['WebKit','UIKit','Foundation','Network','AVKit','AVFAudio','AVFoundation','CoreMedia'])assert(libs.some(l=>l.endsWith('/'+name)));
assert.match(file('Info.plist'),/<key>CFBundleIdentifier<\/key>\s*<string>app\.ladaniwa\.kadr<\/string>/);
const rules=JSON.stringify(filters), hosts=JSON.stringify(extended);
const hash=data=>require('node:crypto').createHash('sha256').update(data).digest('hex');
const info=file('Info.plist').replace(/<\/dict>\s*<\/plist>/,
  '<key>KadrCoreDigest</key><string>'+hash(rules)+'</string>\n'+
  '<key>KadrHostsDigest</key><string>'+hash(hosts)+'</string>\n</dict></plist>');
const files={'Kadr':exe,'Info.plist':info,'AppIcon60x60@2x.png':icon(120),'AppIcon60x60@3x.png':icon(180),
  'ru.lproj/InfoPlist.strings':'"CFBundleDisplayName" = "Кадр";\n',
  'en.lproj/InfoPlist.strings':'"CFBundleDisplayName" = "Kadr";\n',
  'Panel.html':html,'sensor.js':file('sensor.js'),'rules.json':rules,
  'hosts.json':hosts,'ads.js':file('ads.js'),'AdAway.txt':file('AdAway.txt'),
  'PrivacyInfo.xcprivacy':file('PrivacyInfo.xcprivacy')};
const dir='.build/Payload/Kadr.app/';
fs.mkdirSync(dir,{recursive:true});
// ZIP with POSIX modes, no signing material, stable timestamps.
const records=[],central=[];let offset=0;
for(const [key,data] of Object.entries(files)){
  const raw=Buffer.from(data), def=zlib.deflateRawSync(raw), name=Buffer.from('Payload/Kadr.app/'+key);
  fs.mkdirSync(require('node:path').dirname(dir+key),{recursive:true});
  fs.writeFileSync(dir+key,raw);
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
const version=info.match(/<key>CFBundleShortVersionString<\/key>\s*<string>(\d+(?:\.\d+){1,2})<\/string>/)[1];
const build=info.match(/<key>CFBundleVersion<\/key>\s*<string>(\d+)<\/string>/)[1];
const output='Kadr-'+version+'-build'+build+'-unsigned.ipa';
fs.writeFileSync(output,Buffer.concat([...records,entries,end]));
require('node:child_process').execFileSync(process.execPath,['tools/check-release.js',output],{stdio:'inherit'});
console.log('ARM64 iOS 16+, unsigned,',libs.length,'system libraries,',filters.length+extended.length,'rules');

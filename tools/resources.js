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
const html=require('./shared.js')(file);
const rules=JSON.stringify(filters), hosts=JSON.stringify(extended);
const hash=data=>require('node:crypto').createHash('sha256').update(data).digest('hex');
const info=file('Info.plist').replace(/<\/dict>\s*<\/plist>/,
  '<key>KadrCoreDigest</key><string>'+hash(rules)+'</string>\n'+
  '<key>KadrHostsDigest</key><string>'+hash(hosts)+'</string>\n</dict></plist>');
const files={'Info.plist':info,'AppIcon60x60@2x.png':icon(120),'AppIcon60x60@3x.png':icon(180),
  'ru.lproj/InfoPlist.strings':'"CFBundleDisplayName" = "Кадр";\n',
  'en.lproj/InfoPlist.strings':'"CFBundleDisplayName" = "Kadr";\n',
  'Panel.html':html,'sensor.js':file('sensor.js'),'rules.json':rules,
  'hosts.json':hosts,'ads.js':file('ads.js'),'AdAway.txt':file('AdAway.txt'),
  'PrivacyInfo.xcprivacy':file('PrivacyInfo.xcprivacy')};
const dir='.build/Payload/Kadr.app/';
// Windows browser fixtures use the same resources as the SDK build.
function stage(entries){
  for(const [key,data] of Object.entries(entries)){
    fs.mkdirSync(require('node:path').dirname(dir+key),{recursive:true});
    fs.writeFileSync(dir+key,data);
  }
}
if(require.main===module)stage(files);
module.exports={files,stage,ruleCount:filters.length+extended.length};

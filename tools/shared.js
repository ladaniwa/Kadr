'use strict';
// Platform-independent bundle for a trusted local web view.
const fs=require('node:fs'),assert=require('node:assert/strict');
function buildPanel(file){
const plist=file('Info.plist');
const buildInfo={
  version:plist.match(/<key>CFBundleShortVersionString<\/key>\s*<string>(\d+(?:\.\d+){1,2})<\/string>/)[1],
  build:Number(plist.match(/<key>CFBundleVersion<\/key>\s*<string>(\d+)<\/string>/)[1])
};
const strings=JSON.parse(file('strings.json'));
for(const [key,values] of Object.entries(strings)){
  assert(values.length===2 && values.every(v=>typeof v==='string' && v.length>0),key);
  assert(!/[а-яё]/i.test(values[1]),key);
  assert.deepEqual(values[0].match(/\{\w+\}/g)?.sort(),values[1].match(/\{\w+\}/g)?.sort(),key);
}
const commands=file('Bridge.def').trim().split(/\r?\n/).map(row=>{
  const match=/^KADR_COMMAND\((\w+), (Always|Normal|Player|Browser|Active)\)$/.exec(row);
  assert(match,'invalid bridge declaration');
  return match[1];
});
assert.equal(new Set(commands).size,commands.length,'duplicate bridge command');
const script='"use strict";\nconst bridgeCommands='+JSON.stringify(commands)+';\nconst buildInfo='+JSON.stringify(buildInfo)+';\nconst strings='+JSON.stringify(strings).replaceAll('<','\\u003c')+';\n'+['sources','playback','library','traffic','updates','navigation','player','usage','posters','panel'].map(n=>file(n+'.js')).join(';\n');
assert(!/<\/script[\s/>]/i.test(script),'Unexpected closing script tag in panel source');
new (require('node:vm').Script)(script);
const digest=require('node:crypto').createHash('sha256').update(script).digest('base64');
const html=file('panel.html').replace('/*THEME*/',()=>['theme','library','traffic','updates','player','usage','sources'].map(n=>file(n+'.css')).join('\n')).replace('/*APP*/',()=>script).replace('SCRIPT_DIGEST',digest);
return html;
}
module.exports=buildPanel;
if(require.main===module){
  const out='.build/shared/';
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(out+'Panel.html',buildPanel(name=>fs.readFileSync('App/'+name,'utf8').replace(/\r\n/g,'\n')));
  console.log('Built '+out+'Panel.html');
}

'use strict';
const assert=require('node:assert/strict');
const schema=require('../App/Bridge.json'), codec=require('../App/protocol')(schema);
const p={v:1,preferences:{language:'ru',theme:'winter',playerBackground:'oled',player:{step:10,rate:1,height:0}}};
const valid=v=>codec.valid('commands','preferencesFile',v);
assert(valid({action:'export',document:p}));assert(valid({action:'import'}));
assert(valid({action:'apply',token:'12345678-ABCD-ABCD-ABCD-123456789ABC'}));
for(const bad of [
 {...p,v:2}, {...p,host:'example.org'}, {...p,preferences:{...p.preferences,backup:true}},
 {...p,preferences:{...p.preferences,last:{}}}, {...p,preferences:{...p.preferences,language:'secret'}},
 {...p,preferences:{...p.preferences,player:{step:10,rate:4,height:0}}},
 {...p,preferences:{...p.preferences,theme:'https://example.org'}}]) assert(!valid({action:'export',document:bad}));
assert(!valid({action:'apply',token:'bad'}));assert(!valid({action:'import',document:p}));
console.log('PASS exact preferences document schema, version and non-transferable fields');

// Exercise the real panel controller in a small VM, without a simulated DOM.
// The native durable-write acknowledgement is the only path to UI application.
const fs=require('node:fs'),vm=require('node:vm');
const strings=require('../App/strings.json');
const prefs={language:'en',theme:'classicTheme',lensMatte:'oled',host:'example.org',hosts:['example.org'],last:{secret:'secret'},
 player:{step:10,rate:1,height:0},gestures:Object.fromEntries(['brightness','volume','scrub','boost','pinch','autoHide','feedback'].map(k=>[k,false])),
 comfort:{rewind:0,threshold:95,ask:false,adapt:true,preload:0},backup:true};
const sent=[],context=vm.createContext({
 prefs,language:'en',mode:'preferencesTransfer',opened:false,direct:null,
 Shared:{preferences:{themes:[],selectTheme:(p,t)=>{p.theme=t;p.winter=t==='winter';p.newYear=t==='holidayTheme'}}},
 post:(op,v)=>{const clean=JSON.parse(JSON.stringify(v));assert(codec.valid('commands',op,clean),JSON.stringify(clean));sent.push(clean);return ''},
 performance:{now:()=>2000},
 settingsIssue:()=>false,supports:()=>true,render:()=>{},renderChrome:()=>{},
 $:()=>({querySelector:()=>null}),languageNames:{ru:'Русский',en:'English'},
 t:k=>{assert(Object.hasOwn(strings,k),k);return strings[k][0]},row:(a,b)=>a+': '+b,
 speedLabel:x=>String(x),item:(a,b,c)=>c,button:(a,b)=>b
});
vm.runInContext(fs.readFileSync('App/preferences.js','utf8'),context);
const run=s=>vm.runInContext(s,context);
run("PreferenceFiles.action('preferences-export')");
assert.equal(sent[0].action,'export');
assert(!JSON.stringify(sent[0]).includes('secret'));assert(!JSON.stringify(sent[0]).includes('example.org'));assert(!JSON.stringify(sent[0]).includes('backup'));
assert.equal(run('PreferenceFiles.busy()'),true);
run("PreferenceFiles.receive({status:'exported'})");
const token='00000000-0000-0000-0000-000000000001',preview={status:'preview',token,document:p};
run("PreferenceFiles.action('preferences-import')");
const count=sent.length;run("PreferenceFiles.action('preferences-import')");
assert.equal(sent.length,count,'duplicate import while picker/read pending ignored');
assert.equal(run('PreferenceFiles.busy()'),true);
run('PreferenceFiles.sent(1);PreferenceFiles.receive('+JSON.stringify(preview)+')');
assert.equal(run('PreferenceFiles.busy()'),false);
assert.match(run('PreferenceFiles.settings()'),/Применить настройки/);
run("PreferenceFiles.action('preferences-apply')");
assert.equal(prefs.language,'en');assert.equal(prefs.theme,'classicTheme');
assert(!sent.some(v=>v.enabled===true),"no backup before durable ACK");
run("PreferenceFiles.receive({status:'failed'})");
assert.equal(prefs.language,'en');assert.equal(prefs.theme,'classicTheme');
run("PreferenceFiles.action('preferences-import')");
run('PreferenceFiles.sent(1);PreferenceFiles.receive('+JSON.stringify(preview)+')');
run("PreferenceFiles.action('preferences-apply')");
run('PreferenceFiles.receive('+JSON.stringify({...preview,status:'applied'})+')');
assert.equal(prefs.language,'ru');assert.equal(prefs.theme,'winter');
assert.equal(prefs.host,'example.org');assert.deepEqual(prefs.last,{secret:'secret'});assert.equal(prefs.backup,true);
assert.equal(run('PreferenceFiles.busy()'),false);
assert.equal(sent.at(-1).enabled,true,'refresh only after durable ACK and prior opt-in');
assert.equal(JSON.parse(sent.at(-1).data).language,'ru');
const backups=sent.filter(v=>v.enabled===true).length;
prefs.backup=false;run("PreferenceFiles.action('preferences-import')");run('PreferenceFiles.sent(1);PreferenceFiles.receive('+JSON.stringify(preview)+')');run("PreferenceFiles.action('preferences-apply')");
run('PreferenceFiles.receive('+JSON.stringify({...preview,status:'applied'})+')');
assert.equal(sent.filter(v=>v.enabled===true).length,backups,'no backup for opted-out user');
assert.equal(prefs.backup,false);
console.log('PASS controller export strips private state; preview/failure preserve old state; durable ack applies only allowlisted values');
run("PreferenceFiles.action('preferences-import');PreferenceFiles.sent(Number.MAX_SAFE_INTEGER);PreferenceFiles.leave()");
assert.deepEqual(sent.at(-1),{action:'cancel',token:'00000000-0000-0000-9007-199254740991'});
run("PreferenceFiles.receive({status:'busy'})");
assert.equal(run('PreferenceFiles.busy()'),false,'terminal rejection before cancellation frees the panel');

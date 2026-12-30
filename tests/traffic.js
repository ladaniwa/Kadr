'use strict';
// Run without a network connection, native bridge, or browser.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
let now=new Date(2026,11,31,23,55).getTime(),timer=null,paints=0;
const saved=[],events={},sheet={};
class Clock extends Date{
  constructor(...args){super(...(args.length?args:[now]))}
  static now(){return now}
}
const listen=(name,handler)=>events[name]=handler;
const ctx={Date:Clock,language:'en',mode:'watch',net:{kind:'wifi'},
  window:{addEventListener:listen},document:{addEventListener:listen,getElementById:()=>sheet},
  render:()=>paints++,post:(op,{data})=>{assert.equal(op,'traffic');assert(data.length<512000);saved.push(data)},
  setTimeout:fn=>{assert.equal(timer,null);timer=fn;return 1},clearTimeout:()=>timer=null};
ctx.strings=require('../App/strings.json');
vm.runInNewContext(fs.readFileSync('App/i18n.js','utf8'),ctx);
const t=vm.runInNewContext(fs.readFileSync('App/accounting.js','utf8')+';'+fs.readFileSync('App/traffic.js','utf8')+';Traffic',ctx);
const diff={rx:2000000,tx:1000000,in:150,out:75,errors:2,drops:1};
t.init('');
assert.equal(t.action('traffic-7'),false);
for(const bad of [NaN,Infinity,1,-1,7000])t.add('wifi',diff,bad);
t.add('off',diff,2000);
t.add('wifi',{...diff,rx:-1},2000);t.add('wifi',{...diff,in:1e8},2000);
t.web(NaN);t.player(-1);
assert.equal(timer,null);
t.add('wifi',diff,2000);t.web(1000);t.player(1500000);
assert.match(t.render(),/tr-total">3.00 MB/);
assert.match(t.render(),/8.00 Mbps/);
assert.match(t.render(),/150 \/ 75/);
assert.match(t.render(),/23:00/);
assert.equal(saved.length,0);
now+=600000;ctx.net.kind='cell';
t.add('cell',{...diff,rx:4000000},2000);
t.player(600000);t.web(200000);
timer();
assert.equal(saved.length,1);
assert.equal(Object.keys(JSON.parse(saved[0]).hours).length,2);
t.init(saved[0]);ctx.mode='traffic';
assert.match(t.render(),/tr-total">5.00 MB/);
assert(t.action('traffic-7'));
assert.match(t.render(),/tr-total">8.00 MB/);
assert.match(t.render(),/12.00 Mbps/);
assert.match(t.render(),/16.00 Mbps/);
assert.match(t.render(),/2.10 MB/);
assert(t.action('traffic-wifi'));
assert.match(t.render(),/tr-total">3.00 MB/);
assert(t.action('traffic-day-1'));assert.equal(sheet.scrollTop,0);
assert.match(t.render(),/31.12/);assert.match(t.render(),/23:00/);
assert(t.action('traffic-next'));assert.match(t.render(),/No samples/);
assert(t.action('traffic-cell'));assert.match(t.render(),/tr-total">5.00 MB/);
assert(!t.action('traffic-day-999'));assert(!t.action('traffic-erase'));
t.action('traffic-clear');t.action('traffic-cancel');assert.equal(saved.length,1);
ctx.language='ru';
assert.match(t.render(),/5,00 МБ/);
assert(t.action('traffic-clear'));assert(t.action('traffic-erase'));
assert.deepEqual(JSON.parse(saved.at(-1)).hours,{});
assert(paints>0);
t.add('wifi',diff,2000);ctx.document.hidden=true;events.visibilitychange();events.pagehide();
assert.equal(saved.length,3);
t.add('wifi',diff,2000);t.reset();events.pagehide();assert.equal(saved.length,3);
const clean=JSON.parse(saved[0]),row=Object.values(clean.hours)[0];
clean.hours['2027-01-01T10/wifi<img>']=row;
clean.hours['2027-01-01T11/wifi']=row.map(()=>'<img>');
clean.hours['2027-01-01T12/cell']=row.map(()=>-1);
t.init(JSON.stringify(clean));assert.doesNotMatch(t.render(),/<img/);
now+=29*86400000;t.action('traffic-30');
assert.match(t.render(),/tr-total">5,00 МБ/);
now+=86400000;assert.match(t.render(),/нет замеров/);
t.action('traffic-90');assert.match(t.render(),/tr-total">8,00 МБ/);
events.pagehide();t.init(saved.at(-1));t.action('traffic-90');assert.match(t.render(),/8,00 МБ/);
now+=60*86400000;t.render();
events.pagehide();assert.deepEqual(JSON.parse(saved.at(-1)).hours,{});
for(const raw of ['invalid','null','[]','x'.repeat(512001)]){
  t.init(raw);assert.match(t.render(),/нет замеров/);
}
console.log('PASS local traffic history, independent estimates, time and network filters, year rollover, retention, validation and deletion');

// Offline regression for the packaged panel and a recording native bridge.
'use strict';
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
(async()=>{const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch(require('./browser-options')());try{
const page=await browser.newPage({viewport:{width:390,height:760},hasTouch:true,isMobile:true});let network=0;
await page.route(/^https?:/,r=>{network++;return r.abort()});
await page.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}}});
const send=(type,value)=>page.evaluate(m=>receive(m),{type,value});
const path=(kind,epoch,allowed,extra={})=>send('path',{kind,pathEpoch:epoch,allowed,costly:kind==='cell',loaded:true,...extra});
async function init(){await page.goto(pathToFileURL('.build/Payload/Kadr.app/Panel.html').href);
await send('stores',{library:'',traffic:'',updates:'{"v":1,"auto":false}'});
await send('init',JSON.stringify({host:'example.org',hosts:['example.org'],auto:false,remember:false,lens:true,language:'en'}));await path('wifi',1,true);}
const url='https://example.org/series?ep=2';
await init();await page.evaluate(u=>openPage(u),url);await send('page',url);
await page.evaluate(()=>{show('settings');action('allow-network');show('watch')});
assert.equal(await page.evaluate(()=>calls.find(m=>m.op==='networkSession').pageURL),url);
await path('wifi',2,true,{networkSession:true});
await page.evaluate(()=>{media={pos:0,id:'a'};NativeStream.open('https://example.org/video.mp4',true)});
await path('cell',3,true,{networkSession:true});await page.evaluate(()=>NativeStream.returnToSite());
const pair=await page.evaluate(()=>[calls.filter(m=>m.op==='stream').at(-1).pageURL,calls.filter(m=>m.op==='open').at(-1).url]);
assert.equal(await page.evaluate(()=>calls.filter(m=>m.op==='open').at(-1).returning===streamID),true);
console.log('native return guard operands',pair);assert.deepEqual(pair,[url,url]);
await init();await page.evaluate(u=>openPage(u),url);await send('page',url);
await path('cell',2,false,{loaded:false,networkSession:false});await path('cell',2,true,{loaded:false,networkSession:false});
const gates=await page.evaluate(()=>calls.filter(m=>m.op==='open').map(m=>m.url));console.log('default ask→approve reopens:',gates);
assert.deepEqual(gates,[url,url]);assert.equal(network,0);
await page.evaluate(()=>{
 prefs.remember=true; committed=true; media={duration:650,pos:180,paused:false};
 remember('https://example.org/watch?v=FilmOne');
 media.pos=0;remember('https://example.org/watch?v=FilmTwo');
});
assert.equal(await page.evaluate(()=>last()?.pos || 0),0);
assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(calls.filter(m=>['library','save','backup'].includes(m.op)))),/FilmOne|FilmTwo|ep=2/);
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});

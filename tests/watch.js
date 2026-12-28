'use strict';
// Packaged panel, synthetic bridge messages. No remote pages or media.
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const base=process.argv.includes('--base'),wk=process.argv.includes('--webkit');
(async()=>{
 const browser=wk?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
 for(const language of ['ru','en']){
  const p=await browser.newPage({viewport:{width:390,height:844},locale:language,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const issues=[];
  p.on('pageerror',e=>issues.push(e.message));p.setDefaultTimeout(5000);
  await p.route(/^https?:/,r=>{issues.push('network');return r.abort()});
  await p.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}}});
  const send=(type,value)=>p.evaluate(m=>receive(m),{type,value});
  const get=op=>p.evaluate(op=>calls.filter(m=>m.op===op),op);
  const tap=a=>p.locator('[data-do="'+a+'"]:visible').first().tap();
  const shot=async name=>{
   if(process.argv.includes('--shots'))await p.screenshot({path:'.build/views5/'+(base?'254':'255')+'-'+language+'-'+name+'.png'});
  };
  const bounds=async()=>{
   for(const [width,height] of [[320,568],[375,667],[430,932],[568,320],[844,390],[390,844]]){
    await p.setViewportSize({width,height});
    const bad=await p.evaluate(()=>[...document.querySelectorAll('#nav button:not([hidden])')].filter(el=>{
     const r=el.getBoundingClientRect();
     return r.width<44||r.height<44||r.top<innerHeight-56||r.left<0||r.right>innerWidth||
      !el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))||!el.getAttribute('aria-label');
    }).map(el=>[el.dataset.do,el.offsetWidth,el.getBoundingClientRect().right]));
    assert.deepEqual(bad,[],language+' '+width+' '+bad);
   }
  };
  const host='example.org',url='https://example.org/',link='https://media.example.org/movie.m3u8';
  const init=async(extra={})=>{
   await p.goto(pathToFileURL(base?'.build/base254.html':'.build/Payload/Kadr.app/Panel.html').href);
   await send('stores',{library:'',traffic:'',updates:'{"v":1,"auto":false}'});
   await send('init',JSON.stringify({host,hosts:[host],language,auto:false,wifi:'save',...extra}));
   await send('path',{kind:'wifi',allowed:true,costly:false});
   await tap('sites');await tap('site-0');await send('start');await send('http',200);await send('page',url);
  };
  const frame={id:'A',video:true,paused:false,buffer:20,pos:96,duration:3600,height:480,stalls:0,wait:0};
  const sample=change=>send('sample',{top:true,url,frame:{...frame,...change}});
  await init();
  if(!base){
   await tap('settings');
   for(const reason of ['unknown','local','protected','insecure']){
    await sample({direct:'',unavailable:reason});
    assert.equal(!!(await p.innerText('#detected')),reason!=='unknown');
    assert.equal(await p.locator('#whyPlayer').evaluate(el=>!el.hidden),reason!=='unknown');
   }
   await tap('close');await tap('why-player');
   assert.match(await p.innerText('#content'),/HTTPS/);
   await tap('close');
  }
  await sample({direct:link});
  if(!base)await bounds();
  await shot('web');await tap('player');
  await sample({direct:link+'?token=SECRET'});
  await tap('startPlayer');assert.equal((await get('stream')).length,0);
  assert(!(await p.innerText('#content')).includes('SECRET'));
  await shot('reconfirm');await tap('startPlayer');
  const tick={id:1,epoch:8,quality:0,pos:100,duration:3600,height:480,buffer:22,stalls:0,bytes:10,paused:true,speed:1};
  await send('streamSample',tick);
  await send('variants',{id:1,sizes:[{height:480},{height:720},{height:1080}]});
  if(!base)await bounds();
  await shot('native');
  await tap('quality');
  if(!base)assert.match(await p.innerText('#watchPolicy'),/Авто|Auto/);
  await tap('height-720');await send('streamSample',{...tick,quality:720,epoch:9});
  await tap('quality');await shot('quality');
  if(!base){
   assert.equal(await p.innerText('#actual'),'480p');
   assert.match(await p.innerText('#watchPolicy'),/720p/);
   assert.match(await p.innerText('#watchEconomy'),/Экономия|Data saver/);
  }
  await tap('close');
  if(base){await tap('settings');await shot('quick');await p.close();continue}
  const before=await get('quality');
  await tap('pt-quick');await shot('quick');
  await p.setViewportSize({width:320,height:568});
  assert(await p.evaluate(()=>document.querySelector('#sheet').scrollWidth<=innerWidth &&
    [...document.querySelectorAll('.watch-quick button:not([hidden])')].every(el=>el.offsetWidth>=44&&el.offsetHeight>=44&&el.scrollWidth<=el.clientWidth+1)));
  await shot('small');await tap('speed-1.25');assert.equal((await get('speed')).at(-1).rate,1.25);
  await tap('pt-sleep-15');assert((await get('sleep')).at(-1).until>Date.now());
  await tap('stats');await tap('close');await tap('pt-quick');
  await send('restore',0);await send('sleepEnded',{id:0});await send('streamSample',{...tick,id:0,height:1080});
  assert.equal(await p.innerText('#ptActual'),'480p');
  assert.deepEqual(await get('quality'),before);
  assert.equal((await get('stream')).length,1);
  assert.deepEqual(await p.evaluate(()=>[media.paused,streamID,requestedHeight]),[true,1,720]);
  await tap('pt-lock');assert.equal((await get('lock')).at(-1).id,1);
  await send('restore',1);assert(await p.locator('#nav').isVisible());
  await init({usage:{wifi:{action:'notify',limits:[1,0,0]}}});
  await sample({direct:link});await tap('player');await tap('startPlayer');
  await send('streamSample',{...tick,bytes:600000});
  const height=(await get('alertArea')).at(-1).height;
  assert(height>=56&&height<=230);
  await p.setViewportSize({width:844,height:390});
  await p.waitForFunction(()=>calls.filter(m=>m.op==='alertArea').at(-1).height===
   Math.ceil(innerHeight-document.getElementById('usage-alert').getBoundingClientRect().top));
  await tap('usage-dismiss');
  assert.equal((await get('alertArea')).at(-1).height,0);await bounds();
  assert.deepEqual(issues,[]);await p.close();
  console.log('PASS',language,'transfer, reconfirmation, 6 sizes, alert, quality, speed, sleep, lock, stale events, no restart');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

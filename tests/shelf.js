'use strict';
const {webkit,chromium}=require('../.build/node_modules/playwright-core');
const assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const baseline=process.argv.includes('--base'),wk=process.argv.includes('--webkit');
(async()=>{
 const browser=wk?await webkit.launch():await chromium.launch({executablePath:process.env.EDGE});
 try{
 for(const locale of ['ru-RU','en-US']){
  const ru=locale==='ru-RU';
  const p=await browser.newPage({viewport:{width:390,height:844},locale,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  p.setDefaultTimeout(3500);
  const errors=[];
  p.on('pageerror',e=>errors.push(String(e)));
  await p.route(/^https?:/,r=>{errors.push('network');return r.abort()});
  await p.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}}});
  const film={kind:'site',url:'https://example.org/north.html',title:ru?'Северное сияние':'Northern Lights',episode:'S1E3',pos:1450,duration:2700};
  const history=[film,{...film,episode:'S1E2',watched:true},{...film,url:'https://example.org/other.html'},
   {...film,title:ru?'Вечерний поезд':'Evening Train',episode:'',type:'movie',pos:75,duration:0,url:'https://example.org/train.html'}];
  const start=async rows=>{
   await p.goto(pathToFileURL(baseline?'.build/base252.html':'.build/Payload/Kadr.app/Panel.html').href);
   await p.evaluate(rows=>{
    receive({type:'stores',value:{library:JSON.stringify({v:1,history:rows,favorites:rows.slice(0,1),later:rows.slice(-1)}),traffic:''}});
    receive({type:'init',value:JSON.stringify({auto:false,hosts:['example.org'],winter:false,comfort:{ask:false}})});
    receive({type:'path',value:{kind:'wifi',allowed:1}});
   },rows);
  };
  const tap=a=>p.locator('[data-do="lib-'+a+'"]').tap();
  const shot=async name=>{
   if(process.argv.includes('--shots'))await p.screenshot({path:'.build/shelf/'+(baseline?'252':'253')+'-'+locale+'-'+name+'.png'});
  };
  await start(history);
  await shot('home');
  assert.equal(await p.locator('.lib-series').count(),1);
  assert.equal(await p.locator('.lib-item').count(),4);
  for(const [width,height] of [[375,720],[430,932],[740,320],[320,568]]){
   await p.setViewportSize({width,height});
   assert(await p.evaluate(()=>document.querySelector('#sheet').scrollWidth<=innerWidth));
   if(!baseline)assert(await p.evaluate(()=>{
    const box=q=>document.querySelector(q).getBoundingClientRect();
    return box('.lib-feature .lib-cover').bottom<box('.lib-timeline').top &&
     box('.lib-feature .lib-play').height>=44 && box('.lib-feature h2').right<box('.lib-feature .lib-cover').left;
   }),locale+' '+width);
  }
  await shot('compact');
  await p.fill('#lib-search',ru?'поезд':'train');
  await shot('search');
  assert.equal(await p.locator('.lib-item').count(),1);
  assert.equal(await p.locator('.lib-item .lib-progress').count(),0);
  if(!baseline){
   assert(await p.locator('.lib-hero').isHidden());
   assert(await p.locator('#lib-search').evaluate(n=>n===document.activeElement));
   await p.fill('#lib-search','');
   await tap('filters');await p.selectOption('#lib-filter','movie');
   assert.equal(await p.locator('#lib-filter').inputValue(),'movie');
   assert.equal(await p.locator('.lib-item').count(),1);
   await tap('filters');assert(await p.locator('.lib-filter-on').isVisible());
   await tap('favorites');await tap('later');await tap('history');
   assert(await p.locator('.lib-top .title-mark').isVisible());
   await tap('open-0');
   assert.equal(await p.evaluate(()=>calls.filter(m=>m.op==='open').length),1);
   await start([history[3]]);
   assert.equal(await p.locator('.lib-hero .lib-progress').count(),0);
   await start([]);
   await shot('empty');
   assert(await p.locator('.lib-empty').isVisible());
  }
  assert.deepEqual(errors,[]);
  await p.close();console.log('PASS',locale,'library');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

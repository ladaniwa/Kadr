'use strict';
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
 const wk=process.argv.includes('--webkit'), baseline=process.argv.includes('--baseline');
 const browser=wk?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
 for(const locale of ['ru-RU','en-US']){
  const page=await browser.newPage({locale,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route(/^https?:/,r=>{errors.push('external request');return r.abort()});
  await page.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}}});
  const start=async data=>{
   await page.goto(pathToFileURL('.build/Payload/Kadr.app/Panel.html').href);
   await page.evaluate(value=>{
    receive({type:'stores',value:{library:'',traffic:''}});
    receive({type:'init',value});
    receive({type:'installation',value:{bundle:'app.ladaniwa.kadr',existing:true}});
    receive({type:'path',value:{kind:'wifi',allowed:true}});
   },data);
  };
  await start('');
  for(const theme of ['springTheme','summerTheme','autumnTheme','halloweenTheme','retroTheme','holidayTheme','winter','classicTheme']){
   await page.evaluate(()=>show('themes'));
   await page.locator('[data-do="theme-'+theme+'"]').tap({timeout:3000});
   await start(await page.evaluate(()=>calls.filter(m=>m.op==='save').at(-1).data));
   assert.equal(await page.evaluate(()=>currentTheme()),theme);
   assert.equal(await page.locator('.theme-list').count(),0);
   if(!['winter','holidayTheme','classicTheme'].includes(theme)){
    await page.evaluate(()=>show('library'));
    assert(await page.locator('.art-'+theme).isVisible());
    if(locale==='ru-RU'){
     await page.setViewportSize({width:390,height:760});
     const scenes=[];
     for(const tab of ['library','sites','traffic','settings']){
      await page.locator('#tabs [data-do='+tab+']').tap();
      await page.evaluate(()=>document.querySelector('#sheet').scrollTop=0);
      const shot=await page.locator('header .solstice').screenshot({animations:'disabled'});
      assert(!scenes.some(other=>other.equals(shot)),theme+' duplicate art in '+tab);
      scenes.push(shot);
     }
     console.log('PASS four distinct rendered scenes',theme);
    }
   }
   for(const width of [320,375,390,430,740]){
    await page.evaluate(()=>show("settings"));
    await page.setViewportSize({width,height:width===740?320:780});
    for(const tab of ['library','sites','traffic','settings','themes']){
     if(tab==='themes')await page.locator('[data-do=themes]').tap({timeout:3000});
     else await page.locator('#tabs [data-do='+tab+']').tap({timeout:3000});
     await page.evaluate(()=>document.querySelector('#sheet').scrollTop=0);
     await page.waitForTimeout(65);
     const label=[wk?'wk':'cr',locale,width,theme,tab].join('-');
     const state=await page.evaluate(()=>{
      const s=document.querySelector('#sheet'),art=s.querySelector('.solstice');
      return [s.dataset.mode,s.scrollWidth<=s.clientWidth,getComputedStyle(art).pointerEvents,art.getAnimations({subtree:true}).length,
       [...art.querySelectorAll('.holiday-view')].filter(n=>getComputedStyle(n).display!=='none').map(n=>n.id)];
     });
     assert.deepEqual(state.slice(0,4),[tab,true,'none',0],label);
     if(!baseline&&theme==='holidayTheme')assert.deepEqual(state[4],['ny-'+(tab==='themes'?'settings':tab)],label);
     if(process.argv.includes('--shots'))await page.screenshot({path:'.build/views/'+label+'.png'});
     assert.deepEqual(errors,[]);
    }
   }
   console.log('PASS',locale,theme);
  }
  // Keep the same document through the last rotation.
  // A short landscape viewport makes even the empty library scrollable.
  await page.setViewportSize({width:740,height:275});
  await page.evaluate(()=>show('settings'));
  for(const tab of ['library','sites','traffic','settings']){
   await page.locator('#tabs [data-do='+tab+']').tap();
   await page.waitForFunction(t=>document.querySelector('#sheet').dataset.mode===t,tab);
   const move=async (top,hidden)=>{
    await page.evaluate(async y=>{
     document.querySelector('#sheet').scrollTop=y;
     // Scroll listeners update the direction anchor on the next frame.
     await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
    },top);
    try {
     await page.waitForFunction(h=>document.querySelector('#sheet').classList.contains('header-away')===h,hidden,{timeout:2000});
    } catch(error) {
     console.error(tab,top,await page.evaluate(()=>{
      const s=document.querySelector('#sheet');
      return {maxScroll:s.scrollHeight-s.clientHeight,scrollTop:s.scrollTop,clientHeight:s.clientHeight,
       scrollHeight:s.scrollHeight,away:s.classList.contains('header-away')};
     }));
     throw error;
    }
   };
   await move(0,false);
   await move(100,true);
   await move(0,false);
   const close=page.locator('#close');
   if(await close.isVisible()){
    await move(100,true);
    await close.focus();
    assert.equal(await page.locator('#sheet.header-away').count(),0);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    assert(await close.evaluate(n=>n===document.activeElement));
   }
  }
  await page.setViewportSize({width:320,height:568});
  await page.addStyleTag({content:'#content :is(button,small,p,h1,h2,input){font-size:120%}'});
  for(const tab of ['library','sites','traffic','settings','themes']){
   await page.evaluate(t=>show(t),tab);
   assert(await page.evaluate(()=>document.querySelector('#sheet').scrollWidth<=innerWidth),tab);
  }
  console.log('PASS',locale,'scroll, focus and enlarged text');
  await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

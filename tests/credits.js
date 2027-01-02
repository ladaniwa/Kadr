'use strict';
// Exercise the packaged trusted panel; not a detached markup fixture or site.
const {chromium,webkit}=require('./domain-browser');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');

(async()=>{
 const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
  for(const [language,reducedMotion] of [['ru','reduce'],['en','no-preference']]){
   const page=await browser.newPage({locale:language,viewport:{width:320,height:568},hasTouch:true,isMobile:true,reducedMotion});
   const errors=[];
   page.on('pageerror',e=>errors.push(String(e)));
   await page.route(/^https?:/,r=>{errors.push('unexpected network');return r.abort()});
   await page.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}}});
   await page.goto(pathToFileURL('.build/Payload/Kadr.app/Panel.html').href);
   await page.evaluate(lang=>{
    receive({type:'stores',value:{library:'',traffic:''}});
    receive({type:'init',value:JSON.stringify({language:lang,auto:false})});
    show('settings');
   },language);
   const open=page.locator('#content button[data-do="about-logo"]'),dialog=page.locator('#about-credits');
   const prefsBefore=await page.evaluate(()=>JSON.stringify(prefs));
   assert.equal(await page.locator('[data-do="about-open"]').count(),0);
   assert((await page.locator('#content').innerText()).includes('MIT'));
   const hint=await open.evaluate(b=>document.getElementById(b.getAttribute('aria-describedby'))?.textContent);
   assert(hint?.includes(language==='ru'?'три':'three'));
   assert.equal(await open.count(),1);
   const partial=async()=>{await open.tap();await open.tap();assert.equal(await dialog.count(),0)};
   const roll=async()=>{await partial();await open.tap();assert(await dialog.isVisible())};
   await partial();await page.evaluate(()=>{show('library');show('settings')});
   await partial();await page.locator('#content h1').first().evaluate(n=>n.click());
   await partial();await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
   await roll();
   assert.equal(await page.locator('dialog[open]').count(),1);
   const copy=await dialog.textContent();
   for(const name of ['ladaniwa','Codex','MIT','AVFoundation','WebKit'])assert(copy.includes(name),name);
   for(const name of ['С.Р.Е.Д.А.','AdAway'])assert(!copy.includes(name),name);
   assert(copy.includes(await page.evaluate(()=>buildInfo.display)));
   assert(copy.includes(language==='ru'?'Автор и ведущий разработчик':'Creator & lead developer'));
   assert.equal(await dialog.locator('[data-about="motion"], [data-about="skip"]').count(),0);
   assert.equal(await dialog.locator('.about-cut').isVisible(),false);
   assert.equal(await dialog.locator('audio,video,iframe').count(),0);
   const scroller=dialog.locator('.about-roll'),mark=dialog.locator('[data-about="mark"]');
   // Readable, bounded, high-contrast first frame and reachable exit on small and horizontal displays.
   for(const [width,height] of [[320,568],[740,320],[390,844]]){
    await page.setViewportSize({width,height});
    assert(await dialog.evaluate(node=>{
     const r=node.getBoundingClientRect(),close=node.querySelector('[data-about="close"]').getBoundingClientRect(),scroll=node.querySelector('.about-roll');
     return r.width<=innerWidth && r.height<=innerHeight && r.left>=-1 && r.top>=-1 &&
       close.width>=44 && close.height>=44 && close.bottom<=innerHeight && scroll.scrollWidth<=scroll.clientWidth+1;
    }));
   }
   await page.setViewportSize({width:320,height:568});
   if(reducedMotion==='reduce'){
    await page.waitForTimeout(220);assert.equal(await scroller.evaluate(e=>e.scrollTop),0);
    // Static credits remain manually scrollable; not hidden behind motion.
    await scroller.evaluate(e=>e.scrollTop=e.scrollHeight);
    assert(await scroller.evaluate(e=>e.scrollTop>0));
    await scroller.evaluate(e=>e.scrollTop=0);
   }else{
    await page.waitForFunction(()=>document.querySelector('.about-roll').scrollTop>3,null,{timeout:3000});
    await scroller.dispatchEvent('pointerdown');
    const paused=await scroller.evaluate(e=>e.scrollTop);
    await page.waitForTimeout(210);assert.equal(await scroller.evaluate(e=>e.scrollTop),paused);
    await dialog.locator('[data-about="close"]').tap();await roll();
    await page.waitForFunction(()=>document.querySelector('.about-roll').scrollTop>3,null,{timeout:3000});
    await page.emulateMedia({reducedMotion:'reduce'});
    const still=await scroller.evaluate(e=>e.scrollTop);
    await page.waitForTimeout(250);assert.equal(await scroller.evaluate(e=>e.scrollTop),still);
   }
   // Discoverable close/focus restoration and no incidental extra presentation.
   await dialog.locator('[data-about="close"]').tap();assert.equal(await dialog.count(),0);
   assert(await open.evaluate(e=>e===document.activeElement));
   await open.press('Enter');await open.press('Space');assert.equal(await dialog.count(),0);
   await open.press('Enter');assert(await dialog.isVisible());
   await page.keyboard.press('Escape');assert.equal(await dialog.count(),0);
   assert(await open.evaluate(e=>e===document.activeElement));
   await roll();
   for(let i=0;i<4;i++)await mark.tap();
   assert.equal(await dialog.locator('.about-cut').isVisible(),false);
   await dialog.locator('.about-opening h3').tap(); // unrelated activation clears the sequence
   for(let i=0;i<4;i++)await mark.tap();
   assert.equal(await dialog.locator('.about-cut').isVisible(),false);
   await mark.tap();
   assert(await dialog.locator('.about-cut').isVisible());
   assert.equal(await scroller.isVisible(),false);
   assert.equal(await page.locator('dialog[open]').count(),1);
   assert((await dialog.locator('#about-credits-title').textContent()).includes(language==='ru'?'Режиссёрская версия':"Director’s cut"));
   assert.equal(await dialog.locator('audio,video,iframe').count(),0);
   assert(await dialog.locator('.about-cut').evaluate(node=>[...node.querySelectorAll('*')].every(el=>getComputedStyle(el).animationName==='none')));
   assert((await dialog.locator('[data-about="close"]').boundingBox()).height>=44);
   await page.evaluate(()=>{render();});assert(await dialog.isVisible());
   await page.evaluate(()=>show('library'));assert.equal(await dialog.count(),0);
   await page.evaluate(()=>show('settings'));
   assert.equal(await page.evaluate(()=>JSON.stringify(prefs)),prefsBefore);
   if(reducedMotion==='no-preference'){
    await page.emulateMedia({reducedMotion:'no-preference'});
    await roll();
    // Actual automatic film roll ends in a bounded time (not a minute-long static list).
    await page.waitForFunction(()=>{const e=document.querySelector('.about-roll');return e.scrollTop>=e.scrollHeight-e.clientHeight-1},null,{timeout:18000});
    assert(await dialog.isVisible());
    await page.keyboard.press('Escape');await roll();
    for(let i=0;i<5;i++)await mark.tap();
    assert(await dialog.locator('.about-cut').isVisible());
    const sequence=dialog.locator('.about-projector');assert(await sequence.evaluate(e=>getComputedStyle(e).animationName!=='none'));
    await page.emulateMedia({reducedMotion:'reduce'});
    assert(await sequence.evaluate(e=>getComputedStyle(e).animationName==='none'));
    await page.keyboard.press('Escape');assert.equal(await dialog.count(),0);
   }
   assert.deepEqual(errors,[]);
   console.log('PASS',language,'compact credits, bounded roll, reduced motion, local presentation and navigation');
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

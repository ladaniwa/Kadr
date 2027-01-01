'use strict';
// About credits use the packaged trusted panel, not a detached markup fixture.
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
   const open=page.locator('#content button[data-do="about-logo"]'), dialog=page.locator('#about-credits');
   assert.equal(await page.locator('[data-do="about-open"]').count(),0);
   assert((await page.locator('#content').innerText()).includes('MIT'));
   assert.match(await open.getAttribute('aria-describedby')||'',/./);
   const hint=await open.evaluate(b=>document.getElementById(b.getAttribute('aria-describedby'))?.textContent);
   assert(hint?.includes(language==='ru'?'три':'three'));
   assert.equal(await open.count(),1);
   const partial=async()=>{await open.tap();await open.tap();assert.equal(await dialog.count(),0)};
   await partial();
   await page.evaluate(()=>{show('library');show('settings')});
   await partial();
   // A click elsewhere, backgrounding and expiry cannot be carried to a later attempt.
   await page.locator('#content h1').first().evaluate(n=>n.click());
   await partial();
   await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
   if(language==='ru'){
    await partial();
    await page.waitForTimeout(6600);
   }
   await partial();await open.tap();
   assert.equal(await page.locator('dialog[open]').count(),1);
   assert(await dialog.isVisible());
   const copy=await dialog.textContent();
   for(const name of ['ladaniwa','Codex','С.Р.Е.Д.А.','MIT','AVFoundation','WebKit','AdAway'])assert(copy.includes(name),name);
   assert(copy.includes(await page.evaluate(()=>buildInfo.display)));
   assert(copy.includes(language==='ru'?'Автор и ведущий разработчик':'Creator & lead developer'));
   // No clipping, controls always accessible even at small landscape sizes.
   for(const [width,height] of [[320,568],[740,320]]){
    await page.setViewportSize({width,height});
    assert(await dialog.evaluate(node=>{
     const r=node.getBoundingClientRect();
     const close=node.querySelector('[data-about="close"]').getBoundingClientRect();
     return r.width<=innerWidth && r.height<=innerHeight && r.left>=-1 && r.top>=-1 &&
       close.width>=44 && close.height>=44 && close.bottom<=innerHeight;
    }));
   }
   await page.setViewportSize({width:320,height:568});
   const scroller=dialog.locator('.about-roll'), motion=dialog.locator('[data-about="motion"]');
   if(reducedMotion==='reduce'){
    assert.equal(await motion.isVisible(),false);
    await page.waitForTimeout(200);
    assert.equal(await scroller.evaluate(e=>e.scrollTop),0);
   }else{
    await page.waitForFunction(()=>document.querySelector('.about-roll').scrollTop>3,null,{timeout:3000});
    await motion.tap();
    const paused=await scroller.evaluate(e=>e.scrollTop);
    await page.waitForTimeout(200);
    assert.equal(await scroller.evaluate(e=>e.scrollTop),paused);
    await motion.tap();
    await page.waitForFunction(p=>document.querySelector('.about-roll').scrollTop>p+3,paused,{timeout:3000});
    await page.emulateMedia({reducedMotion:'reduce'});
    await motion.waitFor({state:'hidden'});
    const pos=await scroller.evaluate(e=>e.scrollTop);
    await page.waitForTimeout(250);
    assert.equal(await scroller.evaluate(e=>e.scrollTop),pos);
   }
   await dialog.locator('[data-about="skip"]').tap();
   assert(await scroller.evaluate(e=>Math.abs(e.scrollHeight-e.clientHeight-e.scrollTop)<2));
   await dialog.locator('[data-about="close"]').tap();
   assert.equal(await dialog.count(),0);
   // Returning focus and reopening reset the roll; a native-driven mode change closes it.
   assert(await open.evaluate(e=>e===document.activeElement));
   await open.press('Enter');await open.press('Space');assert.equal(await dialog.count(),0);
   await open.press('Enter');assert(await dialog.isVisible());
   await page.keyboard.press('Escape');
   assert.equal(await dialog.count(),0);
   assert(await open.evaluate(e=>e===document.activeElement));
   await partial();await open.tap();assert(await dialog.isVisible());
   await page.evaluate(()=>{render();});
   assert(await dialog.isVisible());
   await page.evaluate(()=>show('library'));
   assert.equal(await dialog.count(),0);
   assert.deepEqual(errors,[]);
   console.log('PASS',language,'About credits, scroll, reduced motion, skip, close, focus and lifecycle');
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

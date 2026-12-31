'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require('../.build/node_modules/playwright-core');
const dir='android/app/build/';
const html=fs.readFileSync(dir+'generated/kadrAssets/Panel.html','utf8');
const packets=JSON.parse(fs.readFileSync(dir+'host.json','utf8'));
(async()=>{
 const browser=await chromium.launch(require('./browser-options')());
 try{
  for(const [locale,width,height] of [['ru',320,580],['en',720,290]]){
   const page=await browser.newPage({locale,viewport:{width,height}});
   const errors=[];
   page.on('pageerror',e=>errors.push(String(e)));
   await page.evaluate(()=>{window.sent=[];window.KadrHost={postMessage:s=>sent.push(JSON.parse(s))}});
   await page.setContent(html);
   assert.deepEqual(errors,[]);
   assert(await page.locator('#play').isDisabled());
   for(const packet of packets){
    if(packet.type)assert.equal(await page.evaluate(m=>receive(m),packet),'',packet.type);
    else{
     if(packet.op==='stream'){
      assert.equal(await page.locator('#play b').textContent(),locale==='ru'?'Смотреть':'Play');
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.click('#play',{timeout:5000});
      assert(await page.locator('#play').isDisabled());
     }
     assert.deepEqual(await page.evaluate(()=>sent.shift()),packet);
    }
   }
   assert.deepEqual(errors,[]);
   assert(await page.locator('#play').isEnabled());
   assert.equal(await page.locator('#status').textContent(),locale==='ru'?'Ошибка воспроизведения':'Playback failed');
   await page.evaluate(lang=>language(lang),locale==='ru'?'en':'ru');
   assert.equal(await page.locator('#status').textContent(),locale==='ru'?'Playback failed':'Ошибка воспроизведения');
   console.log('PASS real Kotlin transcript / bundled panel',locale,width,height,packets.length);
   assert(await page.evaluate(()=>{
     const frame=document.createElement('iframe');
     try{frame.srcdoc='<p id="nested">blocked</p>'}catch(e){if(!(e instanceof TypeError))throw e}
     document.body.appendChild(frame);
     return !frame.hasAttribute('srcdoc') && !frame.contentDocument.getElementById('nested');
   }),'untrusted srcdoc');
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

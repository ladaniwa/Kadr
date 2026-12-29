'use strict';
// The shipping Panel.html, through the same theme, tab and range controls as the iPhone.
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
(async()=>{
 const wk=process.argv.includes('--webkit'),baseline=process.argv.includes('--baseline');
 const browser=wk?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
  for(const language of ['ru','en'])for(const width of [320,390]){
   const p=await browser.newPage({viewport:{width,height:width===320?568:844},locale:language,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
   p.setDefaultTimeout(6500);
   const errors=[];p.on('pageerror',e=>errors.push(e.message));
   await p.route(/^https?:/,r=>{errors.push('external request');return r.abort()});
   await p.addInitScript(()=>{window.webkit={messageHandlers:{controls:{postMessage(){}}}}});
   await p.goto(pathToFileURL(baseline?'.build/rc2-panel.html':'.build/Payload/Kadr.app/Panel.html').href);
   await p.evaluate(language=>{
    receive({type:'stores',value:{library:'',traffic:'',updates:'{"v":1,"auto":false}'}});
    receive({type:'init',value:JSON.stringify({auto:false,language})});
    receive({type:'installation',value:{bundle:'app.ladaniwa.kadr',existing:true}});
    receive({type:'path',value:{kind:'wifi',allowed:true}});
   },language);
   for(const theme of ['springTheme','summerTheme','autumnTheme','halloweenTheme','retroTheme','classicTheme','winter','holidayTheme']){
    await p.evaluate(()=>show('themes'));
    await p.locator('[data-do="theme-'+theme+'"]').tap();
    await p.locator('#close').tap();
    await p.locator('#tabs [data-do="traffic"]').tap();
    await p.locator('[data-do="traffic-range"]').tap();
    const from=p.getByRole('combobox',{name:language==='ru'?'С':'From',exact:true});
    const to=p.getByRole('combobox',{name:language==='ru'?'По':'To',exact:true});
    assert.equal(await from.count(),1);assert.equal(await to.count(),1);
    if(!baseline){
     for(const control of [from,to]){
      const result=await control.evaluate(el=>{
       const c=getComputedStyle(el),r=el.getBoundingClientRect();
       const luminance=color=>color.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>v/255)
        .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((y,v,i)=>y+v*[.2126,.7152,.0722][i],0);
       const ratio=(a,b)=>{const l=[luminance(a),luminance(b)].sort((a,b)=>b-a);return (l[0]+.05)/(l[1]+.05);};
       return {native:el.tagName==='SELECT' && !el.multiple,choices:el.options.length,h:r.height,
        fit:r.left>=0 && r.right<=innerWidth && document.querySelector('#sheet').scrollWidth<=innerWidth,
        appearance:c.appearance||c.webkitAppearance,radius:parseFloat(c.borderRadius),
        solid:c.backgroundColor!=='transparent' && c.backgroundColor!=='rgba(0, 0, 0, 0)',
        text:ratio(c.color,c.backgroundColor),edge:ratio(c.borderTopColor,c.backgroundColor)};
      });
      assert(result.native && result.choices===90 && result.h>=44 && result.fit &&
       result.appearance==='none' && result.radius>=8 && result.solid && result.text>=4.5 && result.edge>=3,JSON.stringify(result));
     }
     await from.focus();await p.keyboard.press('Tab');
     assert(await to.evaluate(el=>document.activeElement===el && getComputedStyle(el).outlineStyle==='solid'));
     await to.evaluate(el=>el.blur());
    }
    if(wk && process.argv.includes('--shots') && language==='ru' && width===320 && theme==='holidayTheme'){
     await p.locator('.tr-select').scrollIntoViewIfNeeded();await p.screenshot({path:'.build/'+(baseline?'RC2':'RC3')+'-dates-WebKit-320.png'});
    }
    await from.selectOption('7');await to.selectOption('1');
    const labels=[await from.locator('option:checked').innerText(),await to.locator('option:checked').innerText()];
    await p.locator('[data-do="traffic-apply"]').tap();
    assert.equal(await p.locator('#tr-from').count(),0);
    assert.equal((await p.locator('.tr-date b').innerText()).trim(),labels.join(' – '));
    console.log('PASS',wk?'WebKit':'Chromium',language,width,theme,'native date selection + apply');
   }
   assert.deepEqual(errors,[]);await p.close();
  }
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});

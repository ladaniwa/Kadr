'use strict';
// Packaged local panel. UIKit and VoiceOver are checked separately.
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
(async()=>{
 const wk=process.argv.includes('--webkit');
 const browser=wk?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
 for(const language of ['ru','en']){
  const p=await browser.newPage({viewport:{width:320,height:568},locale:language,hasTouch:true,isMobile:true});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route(/^https?:/,r=>{errors.push('network');return r.abort()});
  await p.addInitScript(()=>{window.webkit={messageHandlers:{controls:{postMessage(){}}}}});
  await p.goto(pathToFileURL('.build/Payload/Kadr.app/Panel.html').href);
  await p.evaluate(language=>{
   receive({type:'stores',value:{library:'',traffic:'',updates:'{"v":1,"auto":false}'}});
   receive({type:'init',value:JSON.stringify({auto:false,language})});
   receive({type:'path',value:{kind:'wifi',allowed:true}});show('settings');
  },language);
  const jump=i=>p.locator('[data-do=section-'+i+']');
  await p.waitForTimeout(450);
  await jump(0).focus();await p.keyboard.press('Enter');
  await p.waitForTimeout(850);
  assert.equal(await p.evaluate(()=>document.activeElement.id),'sg-0');
  await p.evaluate(()=>{action('section-5');action('section-2')});
  await p.waitForTimeout(1200);
  const g=await p.evaluate(()=>[document.activeElement.id,document.activeElement.getBoundingClientRect().top,
   document.querySelector('header').getBoundingClientRect().bottom]);
  assert(g[0]==='sg-2'&&g[1]>=g[2]-1&&g[1]<568,JSON.stringify(g));
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.addStyleTag({content:'.row b,.row small,.sg-index button,.sg-index small,.card p,h2,.segmented button{font-size:20px!important}'});
  for(const theme of ['springTheme','summerTheme','autumnTheme','halloweenTheme','retroTheme','classicTheme','winter','holidayTheme']){
   const contrast=await p.evaluate(theme=>{
    show('themes');action('theme-'+theme);
    const css=getComputedStyle(document.documentElement);
    const lum=k=>{
     const a=css.getPropertyValue('--'+k).trim().slice(1).match(/../g).map(c=>parseInt(c,16)/255)
       .map(n=>n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4);
     return .2126*a[0]+.7152*a[1]+.0722*a[2];
    };
    const ratio=(a,b)=>(lum(a)+.05)/(lum(b)+.05);
    return Math.min(ratio('a','ink'),...['bg','card','raised','mint-bg'].flatMap(b=>
     ['text','muted','a','warn','danger'].map(a=>ratio(a,b))));
   },theme);
   assert(contrast>=4.5,theme+' '+contrast);
   for(const width of [320,375,390,430,750]){
    await p.setViewportSize({width,height:width===750?320:740});
    const issues=await p.evaluate(()=>{
     const bad=[],s=document.getElementById('sheet');
     for(const section of ['library','sites','traffic','settings','themes','language','wifi','limit','playerTools','usage','updates','erase','stats']){
      show(section);
      if(s.scrollWidth>s.clientWidth+1)bad.push([section,s.scrollWidth,s.clientWidth]);
      if(section==='settings'){
       for(let i=0;i<6;i++){
        action('section-'+i);
        if(document.activeElement.id!=='sg-'+i||document.activeElement.getBoundingClientRect().top>=innerHeight)bad.push(['focus',i]);
        action('sections');
        if(s.scrollTop>1)bad.push(['return',i,s.scrollTop]);
       }
      }
     }
     return bad;
    });
    assert.deepEqual(issues,[],[language,theme,width,JSON.stringify(issues)].join(' '));
   }
   console.log('PASS',language,theme,'min palette contrast',contrast.toFixed(2),'5 sizes, 13 routes, 6 jumps');
  }
  assert.deepEqual(errors,[]);await p.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

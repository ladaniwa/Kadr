'use strict';
// Real packaged panel, CSS text stress (not iOS Dynamic Type).
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
 const wk=process.argv.includes('--webkit'),base=process.argv.includes('--base');
 const browser=wk?await webkit.launch():await chromium.launch({executablePath:process.env.EDGE});
 try{
  for(const locale of ['ru-RU','en-US']){
   const p=await browser.newPage({locale,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
   await p.addInitScript(()=>{window.webkit={messageHandlers:{controls:{postMessage(){}}}}});
   const errors=[];
   p.on('pageerror',e=>errors.push(String(e)));
   await p.route(/^https?:/,r=>{errors.push('external request');return r.abort()});
   await p.goto(pathToFileURL(base?'.build/base251.html':'.build/Payload/Kadr.app/Panel.html').href);
   await p.evaluate(()=>{
    receive({type:'init',value:''});
    receive({type:'path',value:{kind:'wifi',allowed:1}});
   });
   let checked=0;
   for(const [width,height] of [[320,568],[375,760],[390,844],[393,852],[430,932],[568,320],[844,390]]){
    await p.setViewportSize({width,height});
    const rows=await p.evaluate(([baseFlag,widthFlag])=>{
     const results=[];
     for(const tab of ['library','sites','traffic','settings','themes','wifi','language','limit','updates','playerTools','usage','stats']){
      show(tab);
      const s=document.querySelector('#sheet'),h=s.querySelector('#content h1');
      if(!h)throw Error('No heading '+tab);
      const mark=h.querySelector('.title-mark'),label=h.querySelector('.title-text')||h;
      const normal=parseFloat(getComputedStyle(h).fontSize);
      for(const scale of [1,1.4,1.8,2]){
       h.style.fontSize=normal*scale+'px';
       s.scrollTop=0;
       const line=parseFloat(getComputedStyle(h).lineHeight);
       const range=document.createRange();
       range.selectNodeContents(label);
       const first=range.getClientRects()[0],box=h.getBoundingClientRect(),bar=mark?.getBoundingClientRect();
       const offset=first.y+first.height/2-box.y;
       const centered=bar&&Math.abs(bar.y+bar.height/2-first.y-first.height/2)<line*.2;
       const aligned=centered&&bar.right<first.left&&bar.width>=4&&first.right<=innerWidth+1&&s.scrollWidth<=innerWidth;
       if(!baseFlag && tab==='settings' && widthFlag===320 && label.textContent==='Настройки' && scale===2){
        const tail=document.createRange();
        tail.setStart(label.firstChild,label.textContent.length-2);tail.setEnd(label.firstChild,label.textContent.length);
        if(tail.getClientRects().length!==1)throw Error('orphan final letter');
       }
       results.push({tab,scale,aligned,displaced:offset>line,offset,line});
      }
     }
     return results;
    },[base,width]);
    if(base)console.log(locale,width,'detached first line',rows.filter(r=>r.displaced).map(r=>r.tab+'@'+r.scale));
    else assert.deepEqual(rows.filter(r=>!r.aligned),[],locale+' '+width+' '+JSON.stringify(rows.filter(r=>!r.aligned).slice(0,2)));
    checked+=rows.length;
   }
   assert.deepEqual(errors,[]);
   console.log(locale,checked,'heading measurements');await p.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

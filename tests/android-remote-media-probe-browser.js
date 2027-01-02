'use strict';
// Actual layout, frame origins and browser-selected currentSrc. Route every request
// in memory: neither a live site, a public media URL nor an Android test is required.
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {chromium}=require('../.build/node_modules/playwright-core');
const root=path.join(__dirname,'..');
const probe=fs.readFileSync(path.join(root,'android/app/src/main/assets/remote-media-probe.js'),'utf8');
const movie=fs.readFileSync(path.join(root,'android/app/src/androidTest/assets/library-probe.mp4'));
const site='https://watch.example.org', foreign='https://embed.example.org', cdn='https://media.example.org';
const stream=cdn+'/clip/play', start=site+'/start';
const incidental=site+'/ordinary.mp4', competing=site+'/another.mp4', choices=site+'/choices';
const frame='<button id="play">Play sample</button><video width="240" height="130" muted playsinline></video>'+
  '<script>play.onclick=()=>{const v=document.querySelector("video"),source=document.createElement("source");'+
  'source.src="'+stream+'";source.type="video/mp4";v.append(source);v.load();v.play().catch(()=>{});}</script>';
(async()=>{
  const browser=await chromium.launch(require('./browser-options')());
  try{
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
    const reached=[];
    await context.route('**/*',async r=>{
      const u=new URL(r.request().url()); reached.push(u.href);
      if ([stream,incidental,competing].includes(u.href)) return r.fulfill({contentType:'video/mp4',body:movie,headers:{'Cache-Control':'no-store'}});
      if (u.href===site+'/embedded' || u.href===foreign+'/embedded')
        return r.fulfill({contentType:'text/html',body:frame});
      if (u.href===start) return r.fulfill({contentType:'text/html',
        body:'<style>*{margin:0}iframe{border:0;width:340px;height:250px}</style><iframe src="/embedded"></iframe>'});
      if (u.href===choices) return r.fulfill({contentType:'text/html',
        body:`<style>*{margin:0}video{display:block;width:240px;height:130px}</style>
          <section class="advertisement"><video id="ad" src="${incidental}" muted autoplay playsinline></video></section>
          <button id="start">Start sample</button>
          <script>start.onclick=()=>{const v=document.querySelector('#main'),s=document.createElement('source');
          s.src="${stream}";s.type="video/mp4";v.append(s);v.load();v.play().catch(()=>{});};</script>`});
      return r.abort();
    });
    const p=await context.newPage(); await p.goto(start);
    const f=p.frameLocator('iframe');
    assert.equal((await p.evaluate(probe)).reason,'waiting_source');
    await f.locator('#play').click();
    await f.locator('video').evaluate(v=>new Promise((ok,fail)=>{
      const check=()=>{if(v.currentTime>0 && v.readyState>=2){clearTimeout(timer);v.removeEventListener('timeupdate',check);ok();}};
      const timer=setTimeout(()=>fail(Error('sample failed to advance: '+v.readyState)),10000);
      v.addEventListener('timeupdate',check);check();
    }));
    assert.deepEqual(await p.evaluate(probe),{page:start,urls:[stream],types:['video/mp4'],reason:'ready'});

    // A visible same-origin nested element counts; one behind a zero-area wrapper or
    // in a sandbox/foreign iframe does not. No URL is reported for either rejection.
    await p.evaluate(()=>{const wrap=document.createElement('div');wrap.style='height:0;overflow:hidden';
      const f=document.querySelector('iframe');document.body.insertBefore(wrap,f);wrap.append(f);});
    assert.equal((await p.evaluate(probe)).reason,'no_video');
    await p.evaluate(url=>{document.body.replaceChildren();const f=document.createElement('iframe');f.src=url;document.body.append(f);},foreign+'/embedded');
    await f.locator('#play').click();
    assert.deepEqual(await p.evaluate(probe),{page:start,urls:[],types:[],reason:'embedded_unavailable'});
    // srcdoc inherits the page's origin unless sandboxed without allow-same-origin.
    await p.evaluate(markup=>{const f=document.querySelector('iframe');f.removeAttribute('src');f.srcdoc=markup;},frame);
    await f.locator('#play').click();
    await p.waitForFunction(url=>document.querySelector('iframe').contentDocument?.querySelector('video')?.currentSrc===url,stream);
    assert.equal((await p.evaluate(probe)).reason,'ready');
    await p.evaluate(()=>{const f=document.querySelector('iframe');f.setAttribute('sandbox','allow-scripts');f.srcdoc+=' ';});
    await f.locator('#play').click();
    assert.equal((await p.evaluate(probe)).reason,'embedded_unavailable');
    // Distinguish only explicit labels and autoplay-without-controls, not URLs or
    // the length of the clip. All three fixture resources use the same short MP4.
    await p.goto(choices);
    await p.waitForFunction(url=>document.querySelector('#ad').currentSrc===url,incidental);
    assert.deepEqual(await p.evaluate(probe),{page:choices,urls:[],types:[],reason:'ad_or_preview'});
    await p.evaluate(()=>{const v=document.createElement('video');v.id='main';v.muted=true;v.playsInline=true;document.body.append(v);});
    assert.equal((await p.evaluate(probe)).reason,'waiting_source');
    await p.locator('#start').click();
    await p.waitForFunction(url=>{const v=document.querySelector('#main');return v.currentSrc===url && v.currentTime>0;},stream);
    assert.deepEqual(await p.evaluate(probe),{page:choices,urls:[stream],types:['video/mp4'],reason:'ready'});
    await p.evaluate(url=>{const v=document.createElement('video');v.id='other';v.src=url;v.controls=true;document.body.append(v);},competing);
    await p.waitForFunction(url=>document.querySelector('#other').currentSrc===url,competing);
    assert.deepEqual(await p.evaluate(probe),{page:choices,urls:[],types:[],reason:'ambiguous_media'});
    await p.evaluate(()=>document.querySelector('#other').remove());
    await p.evaluate(()=>document.querySelector('#ad').parentElement.removeAttribute('class'));
    assert.deepEqual(await p.evaluate(probe),{page:choices,urls:[stream],types:['video/mp4'],reason:'ready'});
    await p.evaluate(()=>document.querySelector('#ad').autoplay=false);
    assert.deepEqual(await p.evaluate(probe),{page:choices,urls:[],types:[],reason:'ambiguous_media'});
    assert(reached.includes(stream));

    await context.close();
    console.log('PASS Chromium: delayed clear extensionless MP4 advanced, same-origin frame and inherited srcdoc recognized, hidden/foreign/sandboxed frames excluded; marked ad and muted autoplay excluded; short selected clip advanced; competing videos refused.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

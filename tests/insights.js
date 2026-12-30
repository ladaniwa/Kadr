'use strict';
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const base=process.argv.includes('--base'),wk=process.argv.includes('--webkit');
(async()=>{
 const browser=wk?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
 for(const language of ['ru','en']){
  const p=await browser.newPage({viewport:{width:390,height:844},locale:language,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  p.setDefaultTimeout(6000);
  const issues=[];
  p.on('pageerror',e=>issues.push(e.message));
  await p.route(/^https?:/,r=>{issues.push('network');return r.abort()});
  await p.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}}});
  const send=(type,value)=>p.evaluate(m=>receive(m),{type,value});
  const tap=a=>p.locator('[data-do="'+a+'"]:visible').first().tap();
  const shot=async name=>{
    if(process.argv.includes('--shots'))await p.screenshot({path:'.build/views6/'+(base?'255':'256')+'-'+language+'-'+name+'.png'});
  };
  const fit=async name=>{
    await p.setViewportSize({width:320,height:568});
    const larger=await p.addStyleTag({content:'.sg-index button,.sg-index small,.traf button,.tr-split small,.dx-state p,.sg-head h2{font-size:20px!important}'});
    assert(await p.evaluate(()=>document.getElementById('sheet').scrollWidth<=innerWidth),'overflow '+name);
    await shot(name+'-320');await larger.evaluate(el=>el.remove());
    await p.setViewportSize({width:390,height:844});
  };
  await p.goto(pathToFileURL(base?'.build/base255.html':'.build/Payload/Kadr.app/Panel.html').href);
  const id=await p.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')+'T00/'});
  const hours={[id+'wifi']:[300000000,20000000,10,2,0,0,600000,5000000,110000000,24000000],[id+'cell']:[0,0,0,0,0,0,2000,0,0,0]};
  await send('stores',{library:'',traffic:JSON.stringify({version:1,hours}),updates:'{"v":1,"auto":false}'});
  await send('init',JSON.stringify({auto:false,language,usage:{cell:{limits:[0,500,0],action:'ask'}}}));
  const wifi={kind:'wifi',allowed:true,costly:false};
  await send('path',wifi);await tap('settings');await shot('settings');await fit('settings');
  if(!base){
    assert.equal(await p.locator('.sg-index button').count(),6);
    for(let i=0;i<6;i++){
      await tap('section-'+i);assert.equal(await p.evaluate(()=>document.activeElement.id),'sg-'+i);
      await p.locator('.sg-up').nth(i).tap();
    }
  }
  await tap('stats');
  const checkState=async key=>{const got=await p.getAttribute('.dx-state','data-state');console.log(language,key,got);assert.equal(got,key)};
  await checkState('dxIdle');
  await send('path',{kind:'cell',costly:true,allowed:false});await checkState('dxMetered');
  await send('path',{kind:'wifi',costly:false,allowed:false});await checkState('dxLoading');
  await send('path',wifi);await tap('close');await tap('settings');
  await tap('themes');await shot('themes');await tap('close');await tap('traffic');
  await shot('traffic');await fit('traffic');
  if(!base){
    const value=()=>p.innerText('.tr-total');
    assert.match(await value(),/^320 /);
    assert.match(await p.innerText('#tr-native strong'),/^110 /);
    assert.match(await p.innerText('#tr-web strong'),/^24[.,]00 /);
    await tap('traffic-cell');assert.match(await value(),/^0 /);
    await tap('traffic-prev');assert.equal(await value(),'—');
    await tap('traffic-7');await tap('traffic-wifi');assert.match(await value(),/^320 /);
    await tap('usage-open');await tap('usage-save');assert.equal(await p.getAttribute('#sheet','data-mode'),'traffic');
  }
  await tap('sites');await tap('videoTab');await p.fill('#domain','https://example.org/demo.mp4');await tap('add');
  const timing={firstFrame:1,start:3,firstMovement:6,startupWait:5,preload:2,played:120,wait:4,stops:1,recovery:4,networkRecovery:-1,changes:2,missing:0};
  const tick=(over={})=>send('streamSample',{id:1,epoch:3,buffer:18,pos:110,duration:300,height:720,timing,stalls:1,bytes:10000000,...over});
  for(const buffer of [18,20,19,22,24,18,14,10,8,5])await tick({buffer});
  await tick({buffer:1,stalled:true});await tap('stats');await shot('stats');await fit('stats');
  if(!base){
    const status=()=>p.getAttribute('.dx-state','data-state');
    assert.equal(await status(),'dxWaiting');
    await p.evaluate(()=>{
      const d=document.getElementById('sessionDetails');d.open=true;d.firstElementChild.focus();
    });
    // WebKit scrolls the focused summary into view asynchronously after resize.
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await p.evaluate(()=>{
      const d=document.getElementById('sessionDetails');
      d.firstElementChild.scrollIntoView({block:'center'});
      window.kept=[d,document.querySelector('svg.chart'),document.getElementById('sheet').scrollTop];
    });
    for(let i=0;i<18;i++)await tick({pos:111+i,buffer:12+i,timing:{...timing,played:121+i}});
    assert(await p.evaluate(()=>kept[2]>0&&kept[0]===document.getElementById('sessionDetails')&&kept[0].open&&
      kept[0].firstElementChild===document.activeElement&&kept[1]===document.querySelector('svg.chart')&&
      Math.abs(document.getElementById('sheet').scrollTop-kept[2])<2),'live identity, focus and scroll');
    // With the layout established, numeric updates should touch existing
    // text and SVG paths without parsing any of the three fragments.
    assert(await p.evaluate(()=>{
      const create=document.createElement;
      let parses=0;
      document.createElement=function(tag,...args){
        if(tag==='template')parses++;
        return create.call(this,tag,...args);
      };
      try{
        const before=document.querySelector('svg.chart path:last-child').getAttribute('d');
        const v={...media,buffer:32,timing:{...media.timing,played:143}};
        receive({type:'streamSample',value:v});
        const after=document.querySelector('svg.chart path:last-child').getAttribute('d');
        const full=document.createElement('div');
        full.innerHTML=Diagnostics.render();
        return before!==after && parses===0 && ['dx-graph','dx-timing','dx-usage'].every(id=>
          document.getElementById(id).isEqualNode(full.querySelector('#'+id)));
      }finally{document.createElement=create}
    }),'live diagnostic values match a full render without template parsing');
    await tick({note:'filling',buffer:1});await checkState('dxNow');
    const old=await p.innerText('#dx-graph');
    await tick({epoch:2,buffer:77});assert.equal(await p.innerText('#dx-graph'),old);
    for(const [data,expected] of [[{paused:true},'dxPaused'],[{buffer:1},'dxLow'],[{mediaError:2},'dxError'],[{buffer:1,pos:299,peak:2000000,rate:2},'dxGood']]){
      await tick(data);assert.equal(await status(),expected);
    }
    assert.equal(await p.locator('.dx-tip').count(),0);
    // Preserve a real timer tick while advancing measurement clocks only.
    await p.evaluate(()=>{window.realNow=Date.now;window.mono=performance.now.bind(performance);
      const origin=mono();window.ms=0;performance.now=()=>origin+window.ms;});
    const rate=()=>p.locator('#dx-interface .row b').first().innerText();
    const counter=async(ms,rx,found=1)=>{
      await p.evaluate(v=>window.ms=v,ms);
      await send('counters',{kind:'wifi',stats:{found,rx,tx:0,in:0,out:0,drops:0,errors:0}});
    };
    await counter(0,0);await counter(2000,2000000);assert.match(await rate(),/^8/);
    await counter(14000,3000000);assert.equal(await rate(),'—');
    await counter(15000,4000000);assert.match(await rate(),/^8/);
    await counter(16000,4100000,2);assert.equal(await rate(),'—');
    await counter(17000,5100000,2);assert.match(await rate(),/^8/);
    await counter(18000,10,2);assert.equal(await rate(),'—');
    await counter(19000,1000010,2);assert.match(await rate(),/^8/);
    await p.evaluate(()=>{window.ms=25500;Date.now=()=>realNow()+6000});
    await p.waitForFunction(()=>document.querySelector('#dx-interface .row b').textContent==='—' &&
      !document.querySelector('svg.chart'));
    assert.equal(await status(),'dxLoading');
    assert(await p.evaluate(()=>kept[0].open && kept[0]===document.getElementById('sessionDetails')));
    await p.evaluate(()=>{Date.now=realNow;performance.now=mono});
    await tick({epoch:2});assert.equal(await status(),'dxLoading');
    await tick();await tick();assert.equal(await p.locator('svg.chart').count(),1);
    console.log('PASS',language,'gap, interface count, reset, silent expiry, active stream, stale epoch and recovery');
    await send('path',{kind:'off',allowed:false});assert.equal(await status(),'offline');
    await send('path',wifi);
    await tap('wifi');await tap('close');assert.equal(await p.getAttribute('#sheet','data-mode'),'stats');await tap('close');assert(await p.locator('#nav').isVisible());
    await send('path',{kind:'cell',allowed:true,costly:true});
    await tap('stats');await tap('limit');await tap('close');
    assert.equal(await p.getAttribute('#sheet','data-mode'),'stats');
    await tap('close');await send('path',wifi);
    await tap('pt-quick');await tap('pt-open');await tap('close');assert(await p.locator('#nav').isVisible());
    assert.equal(await p.evaluate(()=>calls.filter(m=>m.op==='stream').length),1);
    console.log('PASS',language,'six sections, independent totals, zero vs missing, state priority, live chart, focus, details, scroll, stale epoch and return');
  }
  assert.deepEqual(issues,[]);await p.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

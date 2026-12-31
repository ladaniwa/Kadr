'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const html=require('../tools/shared')(name=>fs.readFileSync('App/'+name,'utf8').replace(/\r\n/g,'\n'));
(async()=>{
 const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
  const page=await browser.newPage();
  // Control both freshness clocks and run the real panel's expiry timer independent of CI speed.
  await page.clock.install({time:new Date('2025-01-01T00:00:00Z')});
  await page.clock.pauseAt(new Date('2025-01-01T00:01:00Z'));
  await page.evaluate(()=>{window.log=[]});
  await page.setContent(html);
  await page.evaluate(require('./mock-host'),{});
  await page.evaluate(()=>{
    receive({type:'stores',value:{}});
    receive({type:'init',value:JSON.stringify({language:'en',hosts:[],auto:false})});
    receive({type:'path',value:{kind:'wifi',allowed:true,costly:false}});
    show('stats');
  });
  const button=page.getByRole('button',{name:'Export diagnostics',exact:true});
  assert(await button.isVisible());
  assert.equal(await page.evaluate(()=>packets.filter(p=>p.op==='diagnosticExport').length),0,'no automatic export');
  const clickExport=async expected=>{
    await button.click();
    const reports=await page.evaluate(()=>packets.filter(p=>p.op==='diagnosticExport').map(p=>p.value));
    assert.equal(reports.length,expected,'each click must issue exactly one new export');
    return reports.at(-1);
  };
  const report=await clickExport(1);
  assert.equal(report.media,null);assert.equal(report.interface,null);
  assert.equal(report.source,'none');assert.equal(report.route,'wifi');
  assert.deepEqual(report.usage,{watchSeconds:null,nativeBytes:null,visibleWebBytes:null});
  // A native sample must arrive through the real bridge so its receipt time and owner are valid.
  await page.evaluate(()=>{
    NativeStream.open('https://example.org/token=SECRET',false);
    const stream=packets.find(p=>p.op==='stream');
    if(!stream)throw Error('native stream not opened');
    const id=stream.value.id;
    const event=(type,value)=>{const error=receive({type,value});if(error)throw Error(type+': '+error)};
    event('ownership',{requestSeq:stream.seq,owner:{id}});
    event('streamSample',{id,epoch:1,buffer:42,pos:10,duration:300,height:480,bytes:1000,
      rate:222222,peak:123456,stalls:0,paused:true,stalled:false,sleepEnd:false,sleepUntil:0,speed:1,quality:0,
      timing:{firstFrame:1,start:1,firstMovement:1,recovery:-1,networkRecovery:-1,startupWait:0,
        preload:0,played:10,wait:0,missing:0,stops:0,changes:0}});
    // UI-only fields and event descriptions must never reach the exported report.
    direct.title=media.note=media.title='SECRET';
    Diagnostics.record(()=> 'SECRET');
    Diagnostics.record(()=> 'SECRET','waiting');
    show('stats');
  });
  await page.clock.runFor(1000); // A normal polling tick must not erase a fresh paused sample.
  assert.equal(await page.locator('.dx-state').getAttribute('data-state'),'dxPaused');
  const active=await clickExport(2);
  assert.equal(active.source,'native');
  assert.ok(active.media,'fresh native sample missing from export');
  assert.equal(active.media.bufferSeconds,42);
  assert.equal(active.media.stalls,0);
  assert.equal(active.media.bytes,1000);
  assert.equal(active.status,'dxPaused');
  assert(active.events.some(e=>e.code==='waiting'));
  assert(!JSON.stringify(active).includes('SECRET'));
  assert(!JSON.stringify(active).includes('example.org'));
  // Resume after suspension: wall time advanced while polling was frozen.
  const wall=await page.evaluate(()=>Date.now());
  await page.clock.setSystemTime(new Date(wall+20000));
  assert(await page.evaluate(()=>!!media && sampleAge()>4200),'stale sample retained before expiry tick');
  const resumed=await clickExport(3);
  assert.equal(resumed.media,null,'export before the next timer must reject stale samples');
  assert.equal(resumed.targetSeconds,null);
  assert.equal(resumed.status,'dxLoading');
  assert.equal(resumed.usage.nativeBytes,1000,'keep measured session totals');
  await page.clock.setSystemTime(new Date(wall));
  await page.clock.runFor(4000); // Past the 4.2 s freshness limit, the next tick must clear it.
  assert(await page.evaluate(()=>media===null),'expiry tick must clear the live sample');
  const stale=await clickExport(4);
  assert.equal(stale.source,'native');
  assert.equal(stale.media,null,'expired sample must not be exported as current');
  await page.evaluate(()=>receive({type:'diagnosticExportResult',value:'failed'}));
  assert.equal(await page.locator('#dx-export-message').textContent(),'Could not create the diagnostic file.');
  await page.close();
  const restricted=await browser.newPage();
  await restricted.evaluate(()=>{window.log=[]});
  await restricted.setContent(html);
  await restricted.evaluate(require('./mock-host'),{caps:['core','playback']});
  await restricted.evaluate(()=>{
    receive({type:'stores',value:{}});
    receive({type:'init',value:JSON.stringify({language:'ru',hosts:[],auto:false})});
    show('stats');
  });
  assert.equal(await restricted.locator('[data-do="diagnostic-export"]').count(),0);
  await restricted.evaluate(()=>action('diagnostic-export'));
  assert.equal(await restricted.evaluate(()=>packets.filter(p=>p.op==='diagnosticExport').length),0);
  await restricted.close();
  console.log('PASS diagnostic export actual panel action, missing values, privacy and capability');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});

'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const html=require('../tools/shared')(name=>fs.readFileSync('App/'+name,'utf8').replace(/\r\n/g,'\n'));
(async()=>{
 const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
  const page=await browser.newPage();
  await page.evaluate(()=>{window.log=[]});
  await page.setContent(html);
  await page.evaluate(require('./mock-host'),{});
  const before=await page.evaluate(()=>{
    receive({type:'stores',value:{}});
    receive({type:'init',value:JSON.stringify({language:'en',hosts:[],auto:false})});
    receive({type:'path',value:{kind:'wifi',allowed:true,costly:false}});
    show('stats');
    return packets.length;
  });
  const button=page.getByRole('button',{name:'Export diagnostics',exact:true});
  assert(await button.isVisible());
  assert.equal(await page.evaluate(()=>packets.filter(p=>p.op==='diagnosticExport').length),0,'no automatic export');
  await button.click();
  const report=await page.evaluate(()=>packets.filter(p=>p.op==='diagnosticExport').at(-1)?.value);
  assert.equal(report.media,null);assert.equal(report.interface,null);
  assert.equal(report.source,'none');assert.equal(report.route,'wifi');
  assert.deepEqual(report.usage,{watchSeconds:null,nativeBytes:null,visibleWebBytes:null});
  // Add sensitive values to the UI-only state; export must never read them.
  await page.evaluate(()=>{
    direct={url:'https://example.org/token=SECRET',host:'example.org'};
    opened=true;
    media={id:'SECRET',note:'SECRET',title:'SECRET',buffer:42,height:480,peak:123456,rate:222222,bytes:1000,
      paused:true,pos:10,duration:300,stalls:0,wait:0};
    Diagnostics.record(()=> 'SECRET');
    Diagnostics.record(()=> 'SECRET','waiting');
    render();
  });
  await button.click();
  const active=await page.evaluate(()=>packets.filter(p=>p.op==='diagnosticExport').at(-1).value);
  assert.equal(active.media.bufferSeconds,42);
  assert.equal(active.media.stalls,0);
  assert.equal(active.media.bytes,1000);
  assert.equal(active.status,'dxPaused');
  assert(active.events.some(e=>e.code==='waiting'));
  assert(!JSON.stringify(active).includes('SECRET'));
  assert(!JSON.stringify(active).includes('example.org'));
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

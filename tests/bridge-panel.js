'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const html=fs.readFileSync('.build/Payload/Kadr.app/Panel.html','utf8');
assert.equal(html,require('../tools/shared')(n=>fs.readFileSync('App/'+n,'utf8').replace(/\r\n/g,'\n')));
(async()=>{
 const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
  for(const android of [false,true]){
   const page=await browser.newPage({locale:android?'en-US':'ru-RU',reducedMotion:'reduce'});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>{errors.push('network');return r.abort()});
   await page.evaluate(()=>{window.log=[];window.KadrHost={postMessage:()=>{throw Error('pre-hello write')}}});
   await page.setContent(html);
   assert.equal(await page.evaluate(()=>receive({type:'init',value:''})),'version');
   await page.evaluate(require('./mock-host'),{android,caps:android?['core','playback','localMedia']:undefined});
   const res=await page.evaluate(android=>{
    const results=[];
    function event(type,value){
      const err=receive({type,value});
      if(err)throw Error(type+' '+err);
    }
    event('stores',{});
    event('init',JSON.stringify({language:android?'en':'ru',hosts:['example.org'],host:'example.org',lens:true}));
    event('installation',{bundle:'app.ladaniwa.kadr',settingsIssue:0,existing:true,restored:false});
    event('path',{kind:'wifi',allowed:true,costly:false});
    const id='12345678-ABCD-ABCD-ABCD-123456789ABC';
    results.push(channel.send('archive',{action:'thumbnail',key:id}));
    results.push(channel.send('pip',{auto:true}));
    results.push(channel.send('clear',{extra:1}));
    if(!android){
      openPage('https://example.org/watch');
      event('start','');event('page','https://example.org/watch');event('finish','https://example.org/watch');
      post('command',{action:'restore',id:'frame',time:2,duration:90,page:'https://example.org/watch',episode:'',paused:false});
      if(packets.at(-1).value.paused!==true)throw Error('restore needs a new gesture');
      post('stop');
    }
    NativeStream.open('https://example.org/test.mp4?token=PRIVATE',false);
    if(loading||!direct?.failed||packets.some(m=>m.op==='stream'))throw Error('unsafe stream not rejected locally');
    NativeStream.open('https://example.org/test.mp4',false);
    const stream=packets.find(m=>m.op==='stream');
    if(!stream)throw Error('stream missing '+log.map(m=>m.op));
    post('resumeUsage');
    if(packets.at(-1).op!=='resumeUsage'||packets.at(-1).value.id!==streamID)throw Error('resume identity');
    post('speed',{id:streamID,rate:1.25});
    return {results,names:log.map(m=>m.op),stream,lang:language};
   },android);
   assert.deepEqual(res.results,['',android?'unsupported':'','schema']);
   assert.equal(res.lang,android?'en':'ru');
   assert.equal(res.names.filter(n=>n==='ready').length,1);
   assert(!res.names.includes('clear'));
   if(!android)assert(res.names.includes('open') && res.names.includes('speed'));
   assert.equal(res.stream.value.pathEpoch,1);
   assert(!('lens' in res.stream.value));
   assert.deepEqual(errors,[]);
   await page.close();
   console.log('PASS strict bundled panel transport',android?'mock Android JSON':'mock iOS dictionary',res.names.join(','));
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

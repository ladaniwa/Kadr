'use strict';
// Deterministic interval delivery counts. No device or battery measurement.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const html=require('../tools/shared')(n=>fs.readFileSync('App/'+n,'utf8').replace(/\r\n/g,'\n'));
(async()=>{
  const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch(require('./browser-options')());
  try{
    const page=await browser.newPage();
    await page.evaluate(()=>{
      window.log=[];
      let next=0,now=0,hidden=false;
      const jobs=new Map();
      Object.defineProperty(document,'hidden',{get:()=>hidden,configurable:true});
      window.visibility=on=>{hidden=on;document.dispatchEvent(new Event('visibilitychange'))};
      Date.now=()=>1700000000000+now;
      Object.defineProperty(performance,'now',{value:()=>now});
      window.setInterval=(fn,ms)=>{jobs.set(++next,{fn,ms,due:now+ms});return next};
      window.clearInterval=id=>jobs.delete(id);
      window.advance=duration=>{
        let calls=0;
        const end=now+duration;
        while(now<end){
          now+=1000;
          for(const [id,j] of jobs){
            if(j.due<=now){j.due+=j.ms;j.fn();calls++}
          }
        }
        return calls;
      };
      window.jobs=jobs;
    });
    await page.setContent(html);
    await page.evaluate(require('./mock-host'),{});
    await page.evaluate(()=>{
      receive({type:'stores',value:{}});
      receive({type:'init',value:JSON.stringify({language:'en',hosts:['example.org'],host:'example.org',auto:false})});
      receive({type:'path',value:{kind:'wifi',allowed:true,costly:false}});
      show('settings');
    });
    const result=await page.evaluate(()=>{
      const counters=()=>packets.filter(p=>p.op==='counters').length;
      const summary={idle:advance(60000)};
      // A live site still collects counters; neither interval ticks nor post
      // should accumulate while the document is hidden.
      opened=true;refresh();
      const before=counters();
      advance(6000);
      summary.activePosts=counters()-before;
      visibility(true);
      const hiddenBefore=counters();
      media={pos:25,duration:300,buffer:10};acceptSampleTime(Date.now());
      summary.hidden=advance(60000);
      summary.hiddenPosts=counters()-hiddenBefore;
      visibility(false);
      summary.expiredOnReturn=media===null;
      const visibleBefore=counters();
      advance(6000);
      summary.resumedPosts=counters()-visibleBefore;
      // Suspend counter collection if access is withdrawn, without touching
      // the grant or deciding whether the active site is allowed to recover.
      net={...net,allowed:false};refresh();
      const deniedBefore=counters();
      summary.denied=advance(60000);
      summary.deniedPosts=counters()-deniedBefore;
      net={...net,allowed:true};refresh();
      const allowedBefore=counters();
      advance(6000);
      summary.allowedPosts=counters()-allowedBefore;
      // A counter answer that arrives before close still needs expiry.
      receive({type:'counters',value:{kind:'wifi',stats:{rx:1000,tx:800,in:1,out:1,found:1}}});
      opened=false;refresh();
      summary.baselineExpired=advance(10000);
      summary.closed=advance(60000);
      return summary;
    });
    console.log('Synthetic interval deliveries',result);
    assert.deepEqual(result,{idle:0,activePosts:3,hidden:0,hiddenPosts:0,expiredOnReturn:true,resumedPosts:3,denied:0,deniedPosts:0,allowedPosts:3,baselineExpired:7,closed:0});
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});

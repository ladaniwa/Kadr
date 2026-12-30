'use strict';
// Local panel replay. No media, decoder, network or energy measurement.
// node tests/playback-panel.js [baseline Panel.html] [candidate Panel.html]
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const engines=require('../.build/node_modules/playwright-core');
const paths=process.argv.slice(2);
if(!paths.length)paths.push('.build/Payload/Kadr.app/Panel.html');
const panels=paths.map(p=>fs.readFileSync(p,'utf8'));
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
async function run(browser,html,locale){
  const page=await browser.newPage({viewport:{width:390,height:844},locale,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{errors.push(r.request().url());return r.abort()});
  try{
    await page.evaluate(()=>{
      window.jobs=[];window.messages=[];
      window.setInterval=(fn,ms)=>jobs.push({fn,ms});
      window.KadrHost={postMessage:s=>messages.push(JSON.parse(s).op)};
    });
    await page.setContent(html);
    const result=await page.evaluate(()=>{
      let now=1700000000000;
      Date.now=()=>now;
      const clock=performance.now.bind(performance);
      Object.defineProperty(performance,'now',{value:()=>now-1699999990000});
      const send=(type,value)=>receive({type,value});
      const host='example.org',url='https://example.org/movie.html';
      send('stores',{library:'',traffic:''});
      send('streamRecovered',{url:'https://media.example.org/a.m3u8',host:'media.example.org',id:41,
        fromPage:true,siteHost:host,pageURL:url,episode:'S1E2',time:182,bytes:2000,quality:480});
      send('init',JSON.stringify({hosts:[host],host,remember:false}));
      send('path',{kind:'wifi',allowed:true,loaded:true});
      if(mode!=='watch'||!direct||streamID!==41)throw Error('no player');
      const create=document.createElement.bind(document);
      let templates=0;
      document.createElement=(name,...rest)=>{
        if(name==='template')templates++;
        return create(name,...rest);
      };
      const out={},count=120;
      let tick=0,played=0;
      const sample=(paused,legacy=false)=>{
        now+=1000;tick++;
        if(!paused)played++;
        const timing={firstFrame:1,start:3,preload:2,played,wait:4,stops:1,recovery:4,networkRecovery:-1,changes:2,missing:0};
        if(!legacy)Object.assign(timing,{firstMovement:3,startupWait:1});
        send('streamSample',{id:41,pos:182+played,duration:1800,bytes:2000,buffer:paused?30:18+tick%17,stalls:1,height:480,paused,timing});
        for(const job of jobs)if(now%job.ms===0)job.fn();
      };
      const verify=()=>{
        const full=create('div');full.innerHTML=Diagnostics.render();
        for(const id of ['dx-graph','dx-timing','dx-usage']){
          if(!$(id).isEqualNode(full.querySelector('#'+id)))throw Error('stale '+id+' at '+tick);
        }
      };
      for(const key of ['watch','stats','paused']){
        if(key==='stats')show('stats');
        for(let i=0;i<8;i++)sample(key==='paused');
        const start=clock(),calls=messages.length;
        templates=0;
        for(let i=0;i<count;i++)sample(key==='paused');
        out[key]={ms:clock()-start,templates,messages:messages.length-calls};
        if(media.pos!==182+played||media.paused!==(key==='paused'))throw Error('sample not accepted');
        if(key!=='watch')verify();
      }
      const details=$('sessionDetails');
      details.open=true;details.firstElementChild.focus();
      for(const legacy of [true,false,false]){
        sample(false,legacy);verify();
      }
      if(!details.open||document.activeElement!==details.firstElementChild)throw Error('lost disclosure');
      return out;
    });
    assert.deepEqual(errors,[]);
    return result;
  }finally{await page.close()}
}
(async()=>{
  for(const engine of ['chromium','webkit']){
    const browser=await engines[engine].launch(engine==='chromium'?require('./browser-options')():{});
    try{
      const rows=panels.map(()=>[]);
      for(let i=-1;i<7;i++){
        for(const index of (i%2?[...panels.keys()].reverse():[...panels.keys()])){
          const row=await run(browser,panels[index],i<0?'ru-RU':'en-US');
          if(i>=0)rows[index].push(row);
        }
      }
      for(const [i,runs] of rows.entries()){
        const summary={};
        for(const key of Object.keys(runs[0])){
          const ms=runs.map(r=>r[key].ms).sort((a,b)=>a-b);
          const counts=runs.map(r=>[r[key].templates,r[key].messages]);
          assert(counts.every(c=>String(c)===String(counts[0])),JSON.stringify({engine,key,counts}));
          if(i)assert.equal(counts[0][1],rows[0][0][key].messages);
          summary[key]={median:ms[3],range:[ms[0],ms[6]],templates:counts[0][0],messages:counts[0][1]};
        }
        console.log(JSON.stringify({engine,version:browser.version(),panel:sha(panels[i]),summary,runs}));
      }
    }finally{await browser.close()}
  }
})().catch(e=>{console.error(e);process.exitCode=1});

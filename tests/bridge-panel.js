'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const html=fs.readFileSync('.build/Payload/Kadr.app/Panel.html','utf8');
assert.equal(html,require('../tools/shared')(n=>fs.readFileSync('App/'+n,'utf8').replace(/\r\n/g,'\n')));
(async()=>{
 const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
  // An optional non-UI capability must not label a full iOS panel partial;
  // replacing a real UI capability with it still disables the missing control.
  for(const full of [true,false]){
    const page=await browser.newPage();
    await page.evaluate(()=>{window.log=[]});
    await page.setContent(html);
    const ios=await page.evaluate(()=>bridgeSchema.offers.ios);
    const caps=full?ios:ios.filter(cap=>cap!=='backup').concat('appTrafficV1');
    await page.evaluate(require('./mock-host'),{caps});
    const state=await page.evaluate(()=>{
      receive({type:'stores',value:{}});
      receive({type:'init',value:JSON.stringify({language:'en',hosts:[],auto:false})});
      show('settings');
      return {notice:!!document.querySelector('[data-unavailable]'),
        backup:document.querySelector('button[data-do="backup"]').disabled};
    });
    assert.deepEqual(state,{notice:!full,backup:!full},'iOS capability-based settings');
    await page.close();
  }
  // Separate site URLs require an explicit new request. A stale button cannot switch items.
  {
    const page=await browser.newPage();
    await page.evaluate(()=>{window.log=[]});
    await page.setContent(html);
    await page.evaluate(require('./mock-host'),{android:false});
    const observed=await page.evaluate(()=>{
      receive({type:'stores',value:{}});
      receive({type:'init',value:JSON.stringify({language:'en',hosts:['example.org'],host:'example.org',lens:true,auto:false})});
      receive({type:'path',value:{kind:'wifi',allowed:true,costly:false}});
      const pageURL='https://example.org/watch';
      openPage(pageURL);
      const ack=owner=>receive({type:'ownership',value:{requestSeq:packets.filter(m=>['open','stream'].includes(m.op)).at(-1).seq,owner}});
      ack({webSession:1,documentID:0});
      for(const type of ['start','page','finish'])receive({type,value:type==='start'?'':pageURL});
      media={pos:13,choices:[{height:360,url:'https://example.org/a.mp4'},{height:720,url:'https://example.org/b.mp4'}]};
      NativeStream.open(media.choices[0].url,true);
      const id=streamID;
      ack({id});
      const stale=receive({type:'controlsQuality',value:id+1});
      const before=mode;
      receive({type:'controlsQuality',value:id});
      return [stale,before,mode,document.body.innerText.includes(t('sourceHint')),packets.filter(m=>m.op==='stream').length];
    });
    assert.deepEqual(observed,['stale','watch','quality',true,1]);
    await page.locator('[data-do="source-1"]').click();
    const streams=await page.evaluate(()=>packets.filter(m=>m.op==='stream').map(m=>m.value));
    assert.equal(streams.length,2);assert.equal(streams[1].time,13);
    assert.equal(streams[1].id,streams[0].id+1);
    assert.equal(streams[1].url,'https://example.org/b.mp4');
    await page.close();
    console.log('PASS Lens opens site sources only for owner and switches explicitly with saved time');
  }
  // Use Lens's exact step-65 readiness probe with the strict bundled panel.
  // A URL/open ACK or provisional start alone must never authorize a stale-doc test.
  {
    const page=await browser.newPage();
    await page.evaluate(()=>{window.log=[]});
    await page.setContent(html);
    await page.evaluate(require('./mock-host'),{android:false});
    const fixture=fs.readFileSync('tests/simulator-lens.m','utf8');
    const line=fixture.split('\n').find(l=>l.includes('const o=channel.owner(),s=channel.state(),c=s.confirmed;return {ready:'));
    assert(line,'Lens returned site must have a committed panel owner');
    const probe=line.slice(line.indexOf('@"')+2,line.lastIndexOf('"')).replace('%ld','1').replace('%lu','1');
    await page.evaluate(()=>{
      receive({type:'stores',value:{}});
      receive({type:'init',value:JSON.stringify({language:'en',hosts:['example.org'],host:'example.org',auto:false})});
      receive({type:'path',value:{kind:'wifi',allowed:true,costly:false}});
      openPage('https://example.org/rc2.html?ep=2');
      const request=packets.find(m=>m.op==='open');
      receive({type:'ownership',value:{requestSeq:request.seq,owner:{webSession:1,documentID:0}}});
    });
    assert.equal((await page.evaluate(probe)).ready,false);
    await page.evaluate(()=>receive({type:'start',value:''}));
    assert.equal((await page.evaluate(probe)).ready,false);
    await page.evaluate(()=>receive({type:'page',value:'https://example.org/rc2.html?ep=2'}));
    assert.equal((await page.evaluate(probe)).ready,false);
    await page.evaluate(()=>receive({type:'finish',value:'https://example.org/rc2.html?ep=2'}));
    assert.equal((await page.evaluate(probe)).ready,true);
    const close=await page.evaluate(()=>{closeViewing();return packets.filter(m=>m.op==='stop').at(-1)});
    assert.deepEqual(close.value,{webSession:1,closeViewing:true});
    await page.evaluate(seq=>receive({type:'ownership',value:{requestSeq:seq,owner:{}}}),close.seq);
    assert.equal(await page.evaluate(()=>{const s=channel.state();return !Object.keys(s.owner).length&&!Object.keys(s.confirmed).length&&!s.transition}),true);
    await page.close();
    console.log('PASS Lens exact returned-site probe waits for commit and finish, then closes confirmed owner');
  }
  // Native-only negative-seek fixture allocates 900/901 outside the panel.
  // Execute its actual reservation statement against the strict bundled JS.
  {
    const page=await browser.newPage();
    await page.evaluate(()=>{window.log=[]});
    await page.setContent(html);
    await page.evaluate(require('./mock-host'),{android:false});
    await page.evaluate(()=>{
      receive({type:'stores',value:{}});
      receive({type:'init',value:JSON.stringify({language:'en',hosts:[],auto:false})});
      receive({type:'path',value:{kind:'wifi',allowed:true,costly:false}});
    });
    const floor=901;
    const fixture=fs.readFileSync('tests/simulator-lens.m','utf8');
    const reservation=fixture.match(/streamID=Math\.max\(streamID,%ld\);/);
    assert(reservation,'Lens native-only allocation must be reserved before real panel launch');
    await page.evaluate(reservation[0].replace('%ld',String(floor)));
    const issued=await page.evaluate(()=>{
      NativeStream.open('https://example.org/fixture.mp4',false);
      const request=packets.filter(m=>m.op==='stream').at(-1);
      return {id:request.value.id,owner:channel.owner().id,opened};
    });
    assert.deepEqual(issued,{id:floor+1,owner:floor+1,opened:true});
    await page.close();
    console.log('PASS Lens fixture reservation produces a fresh real bridge player ID');
  }
  // A route revision can invalidate either type of replacement while keeping A
  // mounted. Rejection is delivered before the authoritative ownership ACK.
  const rejectedReplacements=[];
  for(const kind of ['policyOpen','stream']){
    const page=await browser.newPage();
    await page.evaluate(()=>{window.log=[]});
    await page.setContent(html);
    await page.evaluate(require('./mock-host'),{android:false});
    const result=await page.evaluate(kind=>{
      const event=(type,value)=>{const e=receive({type,value});if(e)throw Error(type+' '+e)};
      const meter={mode:3,revision:7,remaining:0,viewing:false,canRequest:false,revokePending:false};
      event('stores',{});event('init',JSON.stringify({language:'en',hosts:['example.org'],host:'example.org',auto:false}));
      event('path',{kind:'wifi',allowed:true,costly:false,pathEpoch:7,meter});
      NativeStream.open('https://example.org/a.mp4',false);
      const a=packets.filter(m=>m.op==='stream').at(-1);
      event('ownership',{requestSeq:a.seq,owner:{id:a.value.id}});
      const start=packets.length;
      if(kind==='policyOpen')openPage('https://example.org/watch',null,false,0,true);
      else NativeStream.open('https://example.org/b.mp4',false);
      const b=packets.slice(start).find(m=>m.op===kind);
      if(!b||b.value.pathEpoch!==7)throw Error('missing old-epoch replacement');
      event('path',{kind:'wifi',allowed:true,costly:false,limited:true,loaded:true,pathEpoch:8,meter});
      event(kind==='policyOpen'?'openRejected':'streamError',kind==='policyOpen'?b.value.webSession:b.value.id);
      const before=packets.slice(start).filter(m=>m.op==='stop').length;
      event('ownership',{requestSeq:b.seq,owner:{id:a.value.id}});
      const stops=packets.slice(start).filter(m=>m.op==='stop');
      if(stops.length)event('ownership',{requestSeq:stops.at(-1).seq,owner:{}});
      return {before,stops:stops.map(m=>m.value),owner:channel.owner(),opened,mode};
    },kind);
    rejectedReplacements.push({kind,...result});
    await page.close();
  }
  assert.deepEqual(rejectedReplacements,['policyOpen','stream'].map(kind=>({kind,before:0,stops:[{id:1}],owner:{},opened:false,mode:'error'})));
  console.log('PASS rejected old-epoch policyOpen and stream close retained viewing');
  // The strict bundled transport, not the loose domain adapter: local B fails
  // while native A is still playing, before ownership(A) is delivered.
  {
    const page=await browser.newPage();
    await page.evaluate(()=>{window.log=[]});
    await page.setContent(html);
    await page.evaluate(require('./mock-host'),{android:true,caps:['core','playback','localMedia']});
    const result=await page.evaluate(()=>{
      const A='12345678-ABCD-ABCD-ABCD-123456789ABC',B='12345678-ABCD-ABCD-ABCD-123456789ABD';
      const event=(type,value)=>{const e=receive({type,value});if(e)throw Error(type+' '+e)};
      const rows=[A,B].map((key,i)=>({key,title:'Film '+i,filename:'Film.mp4',metadata:'',ext:'mp4',duration:90,pos:0,size:65536}));
      event('stores',{});event('init',JSON.stringify({language:'en',hosts:[],auto:false}));
      show('archive');event('archive',{busy:false,writable:true,status:'',reason:'',rows});
      document.querySelector('[data-do="movie-play-'+A+'"]').click();
      const a=packets.find(m=>m.op==='playLocal');
      event('ownership',{requestSeq:a.seq,owner:{id:a.value.id}});
      show('archive');
      document.querySelector('[data-do="movie-play-'+B+'"]').click();
      const b=packets.filter(m=>m.op==='playLocal').at(-1);
      event('streamError',b.value.id);
      const before=packets.filter(m=>m.op==='stop').map(m=>m.value);
      const ack=receive({type:'ownership',value:{requestSeq:b.seq,owner:{id:a.value.id}}});
      const stops=packets.filter(m=>m.op==='stop');
      if(stops.length)event('ownership',{requestSeq:stops.at(-1).seq,owner:{}});
      return {before,ack,after:stops.map(m=>m.value),owner:channel.owner(),opened,mode};
    });
    assert.deepEqual(result,{before:[],ack:'',after:[{id:1}],owner:{},opened:false,mode:'archive'});
    await page.close();
    console.log('PASS local replacement error before owner ACK closes actual native player');
  }

  {
    const page=await browser.newPage();
    await page.evaluate(()=>{window.log=[]});
    await page.setContent(html);
    await page.evaluate(require('./mock-host'),{android:true,caps:['core','playback','localMedia']});
    const result=await page.evaluate(()=>{
      const key='12345678-ABCD-ABCD-ABCD-123456789ABC';
      const event=(type,value)=>{const e=receive({type,value});if(e)throw Error(type+' '+e)};
      const archive=rows=>event('archive',{busy:false,writable:true,status:'',reason:'',rows});
      event('stores',{});archive([]);
      event('streamRecovered',{localID:key,id:5,time:0,bytes:0,quality:0,customControls:true,lang:'en'});
      event('init',JSON.stringify({language:'en',hosts:[],auto:false}));
      archive([{key,title:'Film',filename:'Film.mp4',metadata:'',ext:'mp4',duration:90,pos:0,size:65536}]);
      document.querySelector('[data-do="movie-play-'+key+'"]').click();
      return packets.filter(m=>['stop','playLocal'].includes(m.op)).map(m=>[m.op,m.value.id]);
    });
    assert.deepEqual(result,[['stop',5],['playLocal',6]]);
    await page.close();
    console.log('PASS missing recovered row reserves player 5, first healthy click starts 6');
  }
  for(const playback of [false,true]){
    const page=await browser.newPage();
    await page.evaluate(()=>{window.log=[]});
    await page.setContent(html);
    await page.evaluate(require('./mock-host'),{android:true,caps:playback?['core','playback']:['core']});
    const result=await page.evaluate(()=>{
      receive({type:'stores',value:{}});
      receive({type:'init',value:''});
      receive({type:'installation',value:{officialInstall:false,settingsIssue:0,existing:false,restored:false}});
      action('intro-next');action('intro-next');
      const visible=a=>!!document.querySelector('[data-do="intro-'+a+'"]');
      const buttons=[visible('site'),visible('list'),visible('video')];
      Intro.action('intro-site');Intro.action('intro-list');
      if(!visible('video'))Intro.action('intro-video');
      if(mode!=='intro')throw Error('unsupported intro destination');
      action(visible('video')?'intro-video':'intro-done');
      return {buttons,mode};
    });
    assert.deepEqual(result,{buttons:[false,false,playback],mode:playback?'sites':'library'});
    await page.close();
    console.log('PASS cold intro, playback capability',playback);
  }
  {
    const page=await browser.newPage();
    await page.evaluate(()=>{window.log=[]});
    await page.setContent(html);
    await page.evaluate(require('./mock-host'),{android:true,caps:['core','updates'],suffix:'-debug.apk'});
    await page.evaluate(()=>{
      receive({type:'stores',value:{}});
      receive({type:'init',value:JSON.stringify({language:'en',hosts:[],auto:false})});
      receive({type:'path',value:{kind:'wifi',allowed:true,costly:false}});
      const request=packets.find(m=>m.op==='checkUpdates').value;
      const {id,pathEpoch}=request, next=buildInfo.build+1;
      const tag='v'+buildInfo.version+'-build.'+next,name='Kadr-'+buildInfo.version+'-build'+next+'-debug.apk';
      const root='https://github.com/ladaniwa/Kadr/releases/';
      const body=JSON.stringify({tag_name:tag,draft:false,prerelease:false,html_url:root+'tag/'+tag,
        published_at:'2026-12-01T10:00:00Z',assets:[{name,state:'uploaded',size:10,
        browser_download_url:root+'download/'+tag+'/'+name}]});
      if(receive({type:'updateResult',value:{id,pathEpoch,status:200,body}}))throw Error('update event');
      for(language of ['ru','en']){
        const card=Updates.render();
        if(!card.includes(t('updatesHostInstall'))||/IPA|certificate|сертификат/i.test(card))throw Error('wrong install hint');
      }
    });
    await page.close();
    console.log('PASS neutral installation instructions for mock host artifact RU/EN');
  }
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
    event('installation',{officialInstall:!android,settingsIssue:0,existing:true,restored:false});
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
      const prior='https://example.org/watch',signed=prior+'?token=PRIVATE';
      const wire=createProtocol(bridgeSchema);
      if(wire.valid('events','page',signed))throw Error('unsafe page accepted');
      const hidden={resumable:false};
      const inbound=[],deliver=window.receive;
      window.receive=m=>{inbound.push(m);return deliver(m)};
      prefs.remember=true;
      resumeRequest={transient:true,url:prior,paused:true,episode:'S1E2',pos:25,duration:600,
        observedAt:performance.now(),capturedAt:Date.now(),id:'old',frame:'old'};
      const before=packets.length;
      event('start','');
      if(!loading||committed)throw Error('missing start');
      event('page',hidden);
      event('finish',hidden);
      const frame={id:'fresh',frame:'top',video:true,single:true,episode:'S1E2',pos:3,duration:600,
        paused:true,buffer:5,stalls:0,wait:0,bytes:100,resources:1,ads:0,adAttempts:0,hiddenSizes:0};
      event('sample',{frame,webSession,pathEpoch:1,top:true,url:hidden});
      if(loading||!committed||!opened||media?.pos!==3||episode!=='S1E2'||!bytes||
         openURL||resumeRequest||webPoint||currentLibraryEntry()||previous||tracked)throw Error('signed document state');
      if(packets.slice(before).some(m=>m.op==='command'))throw Error('automatic restore');
      const stale=post('command',{action:'restore',id:'fresh',time:25,duration:600,page:prior,episode:'S1E2',paused:true});
      if(stale!=='stale')throw Error('stripped identity accepted');
      action('fill');
      const fill=packets.at(-1);
      if(fill.op!=='command'||fill.value.action!=='fill'||fill.value.id!=='fresh'||
         fill.value.pathEpoch!==1||fill.value.webSession!==webSession)throw Error('fill binding');
      window.receive=deliver;
      if(/PRIVATE|token=/.test(JSON.stringify([inbound,packets.slice(before)])))throw Error('query leaked');
      if(inbound.map(m=>m.type).join(',')!=='start,page,finish,sample')throw Error('incomplete page sequence');
      const safe='https://example.org/series?ep=2';
      event('start','');event('page',safe);event('finish',safe);
      if(openURL!==safe||loading)throw Error('ordinary query lost');
      post('stop');
    }
    if(android){
      action('sites');
      if(mode!=='sites'||inputMode!=='video'||!document.querySelector('[data-do="webTab"]').disabled)
        throw Error('playback-only source picker unavailable');
    }
    NativeStream.open('https://example.org/test.mp4?token=PRIVATE',false);
    if(loading||!direct?.failed||packets.some(m=>m.op==='stream'))throw Error('unsafe stream not rejected locally');
    NativeStream.open('https://example.org/test.mp4',false);
    const stream=packets.find(m=>m.op==='stream');
    if(!stream)throw Error('stream missing '+log.map(m=>m.op));
    if(!android){
      const variants={id:streamID,sizes:[{width:640,height:360},{width:1280,height:720}]};
      event('variants',variants);
      const qCount=()=>packets.filter(p=>p.op==='quality'||p.op==='stream').length;
      const initial=qCount();
      event('variants',{...variants,selectedHeight:720});
      if(requestedHeight!==720||prefs.player.height!==720)throw Error('native limit not reflected');
      event('variants',{...variants,selectedHeight:1080});
      if(requestedHeight!==720||prefs.player.height!==720)throw Error('unavailable limit');
      if(receive({type:'variants',value:{...variants,id:streamID+1,selectedHeight:0}})!=='stale'||requestedHeight!==720)
        throw Error('stale quality owner');
      event('variants',{...variants,selectedHeight:0});
      if(requestedHeight||prefs.player.height||qCount()!==initial)throw Error('Auto or command echo');
      const timing={firstFrame:-1,start:-1,firstMovement:-1,recovery:-1,networkRecovery:-1,
        startupWait:0,preload:0,played:0,wait:0,missing:0,stops:0,changes:0};
      const tick={id:streamID,paused:true,stalled:false,sleepEnd:false,timing,epoch:1,
        buffer:0,pos:0,duration:24,height:0,sleepUntil:0,speed:1,quality:0,targetSeconds:90};
      show('stats');
      for(const value of [null,0,1600]){
        event('streamSample',{...tick,bytes:value,stalls:value,rate:value,peak:value});
        action('diagnostic-export');
        const report=packets.filter(m=>m.op==='diagnosticExport').at(-1)?.value;
        if(!report?.media || report.targetSeconds!==90 || report.media.bytes!==value ||
           report.media.downloadBitsPerSecond!==value || report.media.peakBitsPerSecond!==value ||
           report.usage.nativeBytes!==value)
          throw Error('native sample lost before diagnostic export: '+value);
      }
      show('watch');
    }
    if(android){
      const before=direct;
      if(!available('reload')||available('resume'))throw Error('wrong direct retry capability');
      action('resume');openPage('https://example.org/');
      if(direct!==before||!opened)throw Error('partial host lost player');
      prefs.player.rate=1.5;prefs.player.height=720;
      PlayerTools.action('pt-reset');
      if(prefs.player.rate!==1.5||prefs.player.height!==720)throw Error('lost hidden settings');
    }
    post('resumeUsage');
    if(packets.at(-1).op!=='resumeUsage'||packets.at(-1).value.id!==streamID)throw Error('resume identity');
    post('speed',{id:streamID,rate:1.25});
    if(android){
      event('ownership',{requestSeq:stream.seq,owner:{id:streamID}});
      event('path',{kind:'wifi',allowed:true,costly:false,pathEpoch:2,resumeID:streamID,resumeToken:9});
      const attempt=packets.filter(m=>m.op==='stream').at(-1).value;
      if(attempt.resumeToken!==9)throw Error('resume missing');
      event('path',{kind:'off',allowed:false,costly:false,pathEpoch:3});
      action('cancel-recovery');
      const cancel=packets.filter(m=>m.op==='stop').at(-1);
      if(mode!=='library'||opened||cancel.value.previousID!==stream.value.id||cancel.value.id!==attempt.id||
        cancel.value.resumeToken!==9||cancel.value.pathEpoch!==2)throw Error('cancel ownership');
      if(receive({type:'resumeDecision',value:{...cancel.value,accepted:true}})!=='stale')throw Error('late ACK');
      event('ownership',{requestSeq:cancel.seq,owner:{}});
      if(mode!=='library'||opened||direct||streamID!==attempt.id)throw Error('cancel resurrected');
    }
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
  {
    const page=await browser.newPage();
    await page.evaluate(()=>{window.log=[]});
    await page.setContent(html);
    await page.evaluate(require('./mock-host'),{android:true,caps:['core']});
    const result=await page.evaluate(()=>{
      receive({type:'stores',value:{}});
      receive({type:'init',value:JSON.stringify({language:'en',hosts:['example.org'],host:'example.org',auto:true,backup:true})});
      receive({type:'path',value:{kind:'wifi',allowed:true,costly:false}});
      const initial=mode;
      show('settings');
      const disabled=['backup','pip','cover-toggle','update-open','sites'].map(a=>
        document.querySelector('[data-do="'+a+'"]')?.disabled??true);
      const before=packets.length;
      action('backup');action('sites');action('update-open');Updates.path();
      return {initial,disabled,mode,notice:!!document.querySelector('[data-unavailable]'),
        unchanged:prefs.backup&&packets.length===before,ops:packets.map(p=>p.op)};
    });
    assert(result.initial==='library'&&result.mode==='settings'&&result.notice&&result.unchanged&&
      result.disabled.every(Boolean)&&!result.ops.includes('checkUpdates'),JSON.stringify(result));
    await page.close();
    console.log('PASS partial host, unavailable settings and preserved preferences');
  }
  for(const caps of [['core','playback'],['core','localMedia'],['core','localMedia','playback']]){
    const page=await browser.newPage({locale:'en-US',reducedMotion:'reduce'});
    await page.evaluate(()=>{window.log=[]});
    await page.setContent(html);
    await page.evaluate(require('./mock-host'),{android:true,caps});
    const state=await page.evaluate(caps=>{
      const key='12345678-ABCD-ABCD-ABCD-123456789ABC';
      const event=(type,value)=>{const error=receive({type,value});if(error)throw Error(type+' '+error)};
      event('stores',{});
      event('init',JSON.stringify({language:'en',hosts:[]}));
      event('installation',{officialInstall:false,settingsIssue:0,existing:true,restored:false});
      event('path',{kind:'off',allowed:false,costly:false});
      if(installation.bundle)throw Error('Android mock received iOS identity');
      LocalMovies.enter();
      if(caps.includes('localMedia')){
        event('archive',{busy:false,writable:true,status:'',reason:'',rows:[
          {key,title:'Film',filename:'Film.mp4',metadata:'',ext:'mp4',duration:90,pos:0,size:65536}]});
        document.querySelector('[data-do="movie-play-'+key+'"]').click();
      }
      return {mode,opened,loading,local:direct?.localID===key,notice:document.body.innerText.includes(t('movie_unavailable')),
        count:packets.filter(m=>m.op==='playLocal').length};
    },caps);
    if(caps.length===3)assert(state.local && state.opened && state.count===1);
    else assert(state.mode==='archive'&&!state.opened&&!state.loading&&!state.local&&state.notice&&!state.count,JSON.stringify(state));
    await page.close();
    console.log('PASS strict offline archive UI',caps);
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

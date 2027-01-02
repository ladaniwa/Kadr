'use strict';
// Run after packaging. Keep the previous unsigned IPAs beside the candidate.
// Only generated neutral records cross the in-memory mock of the native bridge.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const historical=require('./history');
const target=require('../tools/version')(fs.readFileSync('App/Info.plist','utf8'));
function panel(version,build){
  const path=version==='2.8' && build===10 && process.env.KADR_B10 ||
    version==='2.9' && build===1 && process.env.KADR_B1 || 'Kadr-'+version+'-build'+build+'-unsigned.ipa';
  if(version==='2.8' && build===10)assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    '429e16e3fe88ebaf7156f185d14a50b9f0c1d3a2fff4e2f8ce3787d63a717164','Use published 2.8.10');
  if(version==='2.9' && build===10)assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    'a6956c5f7098ae98fad5f3d22d8a59739c294b1b51706d8bb2ff03cdb7cd2109','Use published 2.9.10');
  if(version==='2.9' && build===1)assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    'b5de752f9858d3ffcc147c6c5868b95ca97cdeb98b54dd043ecaf0e78b459fe8','Use CI 38 SDK build 1');
  if(version===target.version && build===target.build)
    execFileSync(process.execPath,['tools/check-release.js',path],{stdio:'inherit'});
  if(version==='2.7' && build===4)assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    '3ec36c17a3ad9bcfeb16d30d2e2121df515fd56629a2cbe171a85bd5c12ae2be','Use unpublished 2.7.4 cross IPA');
  if(version==='2.7' && build===3)assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    '39598f6aae865521b1a074e90d4dde98848feab3338ed8a6d6efa13aa0d01aa4','Use 2.7.3 cross IPA');
  if(version==='2.7' && build===2)assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    '5d6e6eeabb4b8083fd2d4d93d7bb35a4bae75ef1ef894d89f6f616b7eff79766','Use accepted private 2.7.2 candidate');
  if(version==='2.7' && build===1)assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    '30b431da4cccfd747733ccce0bfd5f3f8bae75bdf0b671003d9ef0b8008b2c70','Use accepted private 2.7.1 candidate');
  if(version==='2.6' && build===7)assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    '26b1b346aaf739e5d16077279a76badaef61351e2f82c94dd3c8afc231f68c5c','Use published 2.6.7');
  if(version==='2.0')assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    '29dfd01aa4129de72fca64ae32a60435e4949ff006456f6a81df9ccc2d2968ee','Unexpected 2.0 baseline');
  if(version==='2.3'&&build===3)assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    'd8944cb933fbadf396700de88fd7eff917a744cc8dc550e27633197e079c1dea','Use the published Build 3 IPA for migration');
  if(version==='2.3'&&build===4)assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    'f79f37e6d2b5954de665cf08050c8565b888e207427667350a8a9c0e7edf48b9','Use the published Build 4 IPA for migration');
  if(version==='2.3'&&build===5)assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    'e4c2f440c4df3128e0040b0a3ada714955418f926b1b498baf84b52701234add','Use the published Build 5 IPA for migration');
  if(version==='2.3'&&build===6)assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    '2262d90d0bf7908cac7110fb05bf2c625ab21c2610d9cd5ffea54b6479be50c9','Use the published 2.3.6 IPA');
  if(version==='2.4'&&build===1)assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    '579b20c158df51abf9ab3b81b0b4f5938c5ebeb27cc1a4080423913597af7b83','Use the published 2.4.1 IPA');
  if(version==='2.4'&&build===2)assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    '3b1e89efefd61906491b68dae51e2d59bf88f0a35a6d71cd03047101ee919fa3','Use the published 2.4.2 IPA');
  const read=file=>execFileSync(process.platform==='linux'?'unzip':'tar',
    [process.platform==='linux'?'-p':'-xOf',path,'Payload/Kadr.app/'+file],{encoding:'utf8'});
  const info=read('Info.plist');
  const display=historical.displayVersion(version,build);
  for(const [k,v] of Object.entries({CFBundleIdentifier:'app.ladaniwa.kadr',CFBundleShortVersionString:display,CFBundleVersion:build}))
    assert(info.includes('<key>'+k+'</key><string>'+v+'</string>'));
  return read('Panel.html');
}
const profile={host:'example.org',hosts:['example.org','my.example.org'],remember:true,block:false,
  auto:false,language:'ru',wifi:'adsl',limit:1500000,pipAuto:true,zoom:true,session:true,backup:true,
  last:{'example.org':{url:'https://example.org/series.html#t:3-s:2',episode:'S2E3',pos:451,duration:2543}},
  pinned:{url:'https://media.example.org/film.mp4',time:121,fromPage:false}};
const controls={player:{rate:1.25,step:30,height:720},usage:{buffer:60,
  wifi:{limits:[500,1500,5000],action:'notify'},cell:{limits:[100,200,1000],action:'ask'}}};
const sources={primary:'example.org',items:{'example.org':{name:'Studio',path:'/movies/',pinned:true}},hidden:['kinogo.luxury']};
const later={kind:'site',url:'https://example.org/tomorrow.html',title:'Tomorrow',episode:'',duration:0,pos:0};
async function launch(browser,html,stores,seed=false,expected=null){
  const page=await browser.newPage({locale:'ru-RU',reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{errors.push('Unexpected request');return r.abort()});
  await page.clock.setFixedTime(new Date('2026-12-15T14:00:00Z'));
  await page.evaluate(()=>{
    window.log=[];
    window.webkit={messageHandlers:{controls:{postMessage:m=>log.push(m)}}};
  });
  await page.setContent(html);
  await page.evaluate(require('./mock-host'),{strict:html.includes('const bridgeSchema=')});
  const {calls,version,build}=await page.evaluate(({stores,profile,seed,controls,sources,later,expected})=>{
    const {save:priorSave,probe:passes,...snapshots}=stores;
    receive({type:'stores',value:snapshots});
    receive({type:'init',value:seed?JSON.stringify(profile):stores.save});
    receive({type:'path',value:{kind:'wifi',allowed:true,costly:false}});
    if(seed){
      if(buildInfo.version==='2.8'||['2.9.1','2.9.2','2.9.3','2.9.4','2.9.10'].includes(buildInfo.display)){
        Object.assign(prefs,controls,{sources});
        Library.later(later);
      }
      const entry={...profile.last[profile.host],kind:'site',title:'Northern lights'};
      Library.record({...entry,episode:'S2E2',pos:140});
      Library.record(entry);show('library');
      Library.action('lib-fav-1');
      Traffic.add('cell',{rx:3000000,tx:2300,in:700,out:55,errors:1,drops:3},2000);
      Updates.action('update-open');Updates.action('update-auto');
    }else{
      const prior=JSON.parse(stores.save);
      if(expected){
        if(!Library.hasLater(later))throw Error('B10 watch later missing');
      }else if(buildInfo.version!=='2.0'){
        if(!prior.player)Object.assign(prefs,controls);
        if(buildInfo.version>='2.2'||buildInfo.build>=2){
          if(!prior.sources) prefs.sources=sources;
          if(!JSON.parse(stores.library).later?.length)Library.later(later);
          if(!Library.hasLater(later))throw Error('Watch later was lost');
        }
      }
      // Force a new complete serialization in each module, including the library.
      Library.record({kind:'site',url:'https://example.org/probe.html',title:'Probe',
        episode:'',duration:600,pos:20+(JSON.parse(stores.library).history.find(e=>e.url==='https://example.org/probe.html')?.pos||0)});
      show('updates');Updates.action('update-wifi');Updates.action('update-wifi');
    }
    save();
    Traffic.add('wifi',{rx:25000,tx:200,in:7,out:3,errors:0,drops:0},2000);
    window.dispatchEvent(new Event('pagehide'));
    return {calls:log,version:buildInfo.version,build:buildInfo.build};
  },{stores,profile,seed,controls,sources,later,expected});
  if(expected)assert.equal(version+'.'+build,expected);
  await page.close();assert.deepEqual(errors,[]);
  assert.equal(calls.filter(c=>c.op==='ready').length,1);
  assert(!calls.some(c=>['open','stream','clear','releaseLink'].includes(c.op)));
  const backup=JSON.parse(calls.filter(c=>c.op==='backup').at(-1).data);
  assert(!('pinned' in backup));assert(!('session' in backup));
  const state={probe:seed?0:stores.probe+1};
  for(const key of ['save','library','traffic','updates']){
    const item=calls.filter(c=>c.op===key).at(-1);
    assert(item?.data,'Missing '+key);
    state[key]=item.data;
  }
  const prefs=JSON.parse(state.save);
  for(const [key,value] of Object.entries(profile)){
    if((version>='2.2'||build>=3)&&key==='session'){
      assert(!('session' in prefs));
      assert(!Object.values(prefs.sources.items).some(item=>item.privateMode),
        'Legacy session must not switch sources to private mode');
      continue;
    }
    assert.deepEqual(prefs[key],value,key);
  }
  const lib=JSON.parse(state.library);
  if(version!=='2.0'){
    assert.deepEqual(prefs.player,controls.player);
    if(version>='2.2'){
      assert.equal(prefs.gestures.autoHide,true);
      assert.equal(prefs.gestures.feedback,false);
      assert.equal(prefs.gestures.volume,true);
    }
    assert.deepEqual(prefs.usage,controls.usage);
    if(version>='2.2'||build>=2){
      assert.equal(prefs.sources.primary,sources.primary);
      assert.deepEqual(prefs.sources.items['example.org'],sources.items['example.org']);
      assert.deepEqual(prefs.sources.hidden,sources.hidden);
      assert.equal(lib.later.length,1);
      assert.equal(lib.later[0].url,later.url);
      assert.equal(lib.later[0].pos,0);
    }
  }
  assert.equal(lib.favorites.length,1);
  assert.equal(lib.favorites[0].episode,'S2E3');
  assert.equal(lib.favorites[0].pos,451);
  assert.equal(lib.history.length,seed?3:4);
  for(const [episode,pos] of [['S2E3',451],['S2E2',140]])
    assert.equal(lib.history.find(e=>e.episode===episode)?.pos,pos);
  assert.equal(lib.history.find(e=>e.url===profile.pinned.url)?.pos,121);
  const usage=Object.entries(JSON.parse(state.traffic).hours);
  assert.deepEqual(usage.find(([k])=>k.endsWith('/cell'))[1],
    [3000000,2300,700,55,1,3,2000,12000000,0,0]);
  assert.equal(usage.find(([k])=>k.endsWith('/wifi'))[1][0],25000*(state.probe+1));
  assert.equal(JSON.parse(state.updates).auto,false);
  assert.equal(JSON.parse(state.updates).wifiOnly,true);
  return state;
}
// Simulate the separate numeric store across real packaged panel restarts.
async function learningRoundTrip(browser,html,raw,op){
  const page=await browser.newPage({locale:'en-US'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{errors.push('Unexpected request');return r.abort()});
  await page.evaluate(()=>{
    window.log=[];
    window.webkit={messageHandlers:{controls:{postMessage:m=>log.push(m)}}};
  });
  await page.setContent(html);
  await page.evaluate(require('./mock-host'),{strict:html.includes('const bridgeSchema=')});
  const result=await page.evaluate(({profile,raw,op})=>{
    const emit=(type,value)=>receive({type,value});
    emit('stores',{library:'',traffic:'',learning:raw,learningUnavailable:op==='unavailable'});
    emit('init',JSON.stringify(profile));
    emit('path',{kind:'wifi',allowed:true,costly:false});
    const before=WifiHistory.score('adsl');
    show('wifi');
    if(op==='unavailable'){
      if(WifiHistory.available() || document.querySelector('[data-do="learn-wifi"]'))throw Error('unreadable learning offered');
      action('learn-wifi');action('forget-wifi');
    }
    if(op==='enable'){
      action('learn-wifi');
      for(let t=0;t<=30;t++)WifiHistory.observe({id:9,epoch:2,pos:t,buffer:12,duration:500,
        bytes:500*Math.floor(t/5),speed:1,rate:500000,peak:2000000},net,'adsl',1000*t);
    }
    if(op==='disable')action('learn-wifi');
    if(op==='erase'){
      show('settings');action('erase');action('confirmErase');
      emit('stores',{learning:'[1,90,90,90,90,90]'});
      emit('streamSample',{id:9,pos:50,duration:500,buffer:5});
      emit('cleared',true);
      emit('streamSample',{id:9,pos:70,duration:500,buffer:5});
    }
    save();
    return {before,after:WifiHistory.score('adsl'),enabled:WifiHistory.enabled(),log};
  },{profile,raw,op});
  await page.close();
  assert.deepEqual(errors,[]);
  for(const call of result.log.filter(m=>['backup','save'].includes(m.op)))
    assert(!/learning|scores/i.test(call.data));
  return result;
}
async function learningChecks(browser,html,previous=html){
  const themes=await browser.newPage();
  await themes.evaluate(()=>{window.KadrHost={postMessage(){}}});
  await themes.setContent(html);
  const values=await themes.evaluate(()=>{
    const read=data=>{const {theme,winter,newYear}=Preferences.read({hosts:[],...data});return [theme,winter,newYear]};
    return [{},{newYear:true},{winter:false},{winter:false,newYear:true},{theme:'bad class',winter:false,newYear:true},
      {theme:['winter'],winter:false},...Preferences.themes.map(theme=>({theme,winter:true,newYear:true}))].map(read);
  });
  await themes.close();
  const winter=['winter',true,false],classic=['classicTheme',false,false],holiday=['holidayTheme',false,true];
  assert.deepEqual(values,[winter,winter,classic,holiday,holiday,classic,classic,winter,holiday,
    ...['springTheme','summerTheme','autumnTheme','halloweenTheme','retroTheme'].map(n=>[n,false,false])]);
  console.log('PASS eight themes and malformed/legacy precedence');
  const first=await learningRoundTrip(browser,previous,'','enable');
  const writes=r=>r.log.filter(m=>m.op==='learning');
  assert(first.enabled && first.after>60 && writes(first).length===3);
  const stored=JSON.stringify([1,...writes(first).at(-1).scores]);
  const blocked=await learningRoundTrip(browser,html,stored,'unavailable');
  assert(!blocked.enabled && !writes(blocked).length);
  const restart=await learningRoundTrip(browser,html,stored,'read');
  assert.equal(restart.before,first.after);
  assert.equal(writes(restart).length,0);
  const off=await learningRoundTrip(browser,html,stored,'disable');
  assert.deepEqual(writes(off),[{op:'learning',scores:[]}]);
  assert(!off.enabled && !(await learningRoundTrip(browser,html,'','read')).enabled);
  const erased=await learningRoundTrip(browser,html,stored,'erase');
  assert(erased.log.some(m=>m.op==='clear') && !erased.enabled && !writes(erased).length);
  const damaged=await learningRoundTrip(browser,html,'[1,null,900,74,0,-1]','read');
  assert.equal(damaged.before,74);
  console.log('PASS Wi-Fi opt-in, persisted restart, opt-out, clear with stale events, invalid scores, backup isolation');
}
async function migratePanel(browser,previous,candidate,display){
  const original=await launch(browser,previous,{},true,display);
  const migrated=await launch(browser,candidate,original,false,target.display);
  await launch(browser,candidate,migrated,false,target.display);
  await learningChecks(browser,candidate,previous);
  console.log('PASS',display,'panel stores, migration and restart',target.display);
}
(async()=>{
  const browser=process.argv.includes('--webkit')?await webkit.launch():
    await chromium.launch(require('./browser-options')());
  try{
    const previousBuild=process.argv.includes('--from-29')?10:
      [1,2,3,4].find(build=>process.argv.includes('--from-b'+build));
    if(process.argv.includes('--from-28')||previousBuild){
      const previous=previousBuild?historical(previousBuild,previousBuild===1 && process.env.KADR_B1?panel('2.9',1):undefined):panel('2.8',10);
      const staged=fs.readFileSync('.build/Payload/Kadr.app/Panel.html','utf8');
      const candidate=process.argv.includes('--staged')?staged:panel(target.version,target.build);
      assert.equal(candidate,staged);
      assert(candidate.includes('const bridgeSchema='));
      await migratePanel(browser,previous,candidate,previousBuild?'2.9.'+previousBuild:'2.8.10');
      return;
    }
    if(process.argv.includes('--learning-only')){
      const candidate=fs.readFileSync('.build/Payload/Kadr.app/Panel.html','utf8');
      assert(candidate.includes('const bridgeSchema='));
      const previous=process.argv.includes('--require-28')?panel('2.8',10):candidate;
      await learningChecks(browser,candidate,previous);
      return;
    }
    const legacy=panel('2.0',2);
    const original=await launch(browser,legacy,{},true);
    if(process.argv.includes('--baseline')){
      await launch(browser,legacy,original);
      console.log('PASS 2.0 (2) fixture round trip');return;
    }
    if(process.argv.includes('--available')){
      if(process.argv.includes('--require-27')){
        panel('2.7',3);
        panel('2.7',4);
      }
      const candidate=panel(target.version,target.build);
      if(target.version==='2.7'){
        panel('2.6',7);
        for(let i=1;i<target.build;i++)panel(target.version,i);
      }
      const previous=process.argv.includes('--require-28')?panel('2.8',10):candidate;
      await learningChecks(browser,candidate,previous);
      let state=original;
      for(const name of fs.readdirSync('.').sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))){
        const m=/^Kadr-([23]\.\d+)-build(\d+)-unsigned\.ipa$/.exec(name);
        if(!m || !historical.earlierBuild(m[1],+m[2],target) || name==='Kadr-2.0-build1-unsigned.ipa')continue;
        if(m[1]!=='2.0')state=await launch(browser,panel(m[1],+m[2]),state);
        const next=await launch(browser,candidate,state);
        await launch(browser,candidate,next);
        console.log('PASS migration and restart',name);
      }
      await launch(browser,candidate,{...original,save:state.save,library:state.library});
      console.log('PASS mixed state');
      return;
    }
    const first=panel('2.1',1);
    const migrated=await launch(browser,first,original);
    await launch(browser,first,migrated);
    // A process interruption can leave a mix of old and new atomic files.
    await launch(browser,first,{...original,save:migrated.save,library:migrated.library});
    const second=panel('2.1',2);
    const chain=await launch(browser,second,migrated);
    const direct=await launch(browser,second,original);
    await launch(browser,second,chain);
    await launch(browser,second,{...original,save:direct.save,library:direct.library});
    const third=panel('2.1',3);
    const upgraded=await launch(browser,third,chain);
    const fromLegacy=await launch(browser,third,original);
    const fromFirst=await launch(browser,third,migrated);
    await launch(browser,third,upgraded);
    await launch(browser,third,{...chain,save:upgraded.save,library:upgraded.library});
    assert.deepEqual(JSON.parse(fromLegacy.library).later,JSON.parse(fromFirst.library).later);
    const prior=await launch(browser,panel('2.2',1),upgraded);
    const second22=await launch(browser,panel('2.2',2),prior);
    const third22=await launch(browser,panel('2.2',3),second22);
    const first23=await launch(browser,panel('2.3',1),third22);
    const second23=await launch(browser,panel('2.3',2),first23);
    const third23=await launch(browser,panel('2.3',3),second23);
    const fourth23=await launch(browser,panel('2.3',4),third23);
    const fifth23=await launch(browser,panel('2.3',5),fourth23);
    const sixth23=await launch(browser,panel('2.3',6),fifth23);
    const first24=await launch(browser,panel('2.4',1),sixth23);
    const {build,version}=target;
    const candidate=panel(version,build);
    await learningChecks(browser,candidate);
    const states=[original,migrated,chain,upgraded,prior,second22,third22,first23,second23,third23,fourth23,fifth23,sixth23,first24];
    for(let i=2;i<=7;i++)states.push(await launch(browser,panel('2.4',i),states.at(-1)));
    for(let i=1;i<=7;i++)states.push(await launch(browser,panel('2.5',i),states.at(-1)));
    for(let i=1;i<=7;i++)states.push(await launch(browser,panel('2.6',i),states.at(-1)));
    // 3.0 Builds 1–7 were Android-only. Use the last published iOS panel as the
    // predecessor without inventing iOS archives for those builds.
    if(version==='3.0')states.push(await launch(browser,historical(10),states.at(-1)));
    for(let i=version==='3.0'?8:1;i<build;i++)states.push(await launch(browser,panel(version,i),states.at(-1)));
    for(const state of states){
      const next=await launch(browser,candidate,state);
      await launch(browser,candidate,next);
    }
    await launch(browser,candidate,{...original,save:upgraded.save,library:chain.library});
    console.log('PASS 2.0 (2) and all 2.1 builds plus 2.2 (1, 2, 3) and 2.3 (1, 2, 3, 4, 5, 6) and 2.4 (1 through 7) and 2.5/2.6 (1 through 7) to '+version+' ('+build+'), restart and mixed-generation files');
    console.log('PASS local IPA panels 2.0 (2) -> 2.1 (1), restart, mixed-generation files, pinned link, history, favorites, traffic and settings');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

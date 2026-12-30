'use strict';
// Smoke-test the JSON host contract with no WebKit command object.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {webkit,chromium}=require('./domain-browser');
const html=require('../tools/shared.js')(n=>fs.readFileSync('App/'+n,'utf8').replace(/\r\n/g,'\n'));
assert.throws(()=>require('../tools/shared.js')(n=>fs.readFileSync('App/'+n,'utf8')+(n==='panel.js'?'\n// </ScRiPt>':'')),/closing script/);
assert.equal(html,fs.readFileSync('.build/Payload/Kadr.app/Panel.html','utf8'));
// Check native storage wiring. The browser bridge cannot lock an iOS device.
const native=['main.m','PlayerPresentation.h','SceneLifecycle.h','PanelCommands.h','KadrPlaybackSession.m','PlaybackSession.h','PlaybackTransport.h','PlaybackCheckpoint.h','KadrSiteData.h','KadrSiteSession.m','SiteBrowser.h','NetworkMonitor.h','SnapshotStore.h']
  .map(n=>fs.readFileSync('App/'+n,'utf8')).join('\n');
// The native cancellation result reaches the panel with the previous path.
const requests=fs.readFileSync('App/KadrRequestClient.m','utf8');
const boot=fs.readFileSync('App/SnapshotStore.h','utf8');
assert.match(boot,/initializePanel \{\s*\/\/[^\n]*\s*if\(!panelSession \|\| !negotiated \|\| clearing \|\| ready\)return;[\s\S]*?protectedDataAvailable[\s\S]*?ready = YES/);
assert.match(boot,/@"officialInstall":@\(\[\[NSBundle mainBundle\].bundleIdentifier isEqualToString:@"app\.ladaniwa\.kadr"\]\)/);
assert.match(requests,/finishResource:probeSession status:0/);
assert.match(native,/requests revalidate[\s\S]*?emit:@"path"/);
assert(requests.includes('status == 0 && (![self canLoadResource:NO] || !mediaNumber(epoch,[sink requestEpoch])) ? @"network"'));
assert(requests.includes('probeSession && (!mediaNumber(probeEpoch,[sink requestEpoch]) || ![self canLoadResource:NO])'));
assert(requests.includes('probeEpoch=msg[@"pathEpoch"]'));
assert(native.includes('websiteConfiguration(privateMode,requireWebGesture)'));
assert(fs.readFileSync('tests/session-fixture.h','utf8').includes('websiteConfiguration(i>=1 && i<=3 && self.relaunch,NO)'));
assert(native.includes('privateMode?[WKWebsiteDataStore nonPersistentDataStore]:[WKWebsiteDataStore defaultDataStore]'));
assert(native.includes('epoch!=[owner->sink siteGeneration] || revision!=owner->presenceRevision'));
assert(native.includes('owner->site.configuration.websiteDataStore!=store'));
assert(native.includes('!allowed(owner->site.URL,host)'));
const diagnostic=native.slice(native.indexOf('static int cookieLifetimeMask'),native.indexOf('- (void)closeSite'));
assert.equal(native.split('getAllCookies').length,2);
assert.match(diagnostic,/if\(!saved\).*return;[\s\S]*store.httpCookieStore getAllCookies/);
assert.doesNotMatch(diagnostic,/cookie\.(name|value|properties|description)|setCookie:|NSLog|deleteCookie:/);
assert(native.includes('if(blocking && filter)[self pruneRules:filter hosts:NO]'));
assert(native.includes('if(blocking && hostFilter)[self pruneRules:hostFilter hosts:YES]'));
assert(native.includes('[candidate isEqualToString:current] || !ownRuleKey(candidate,hosts)'));
assert(native.includes('[owner->sink siteGeneration]!=epoch || [owner->sink siteClearing] || !owner->site'));
assert(requests.includes('@"reason":reason'));
assert(requests.includes('@"pathEpoch":epoch'));
assert(native.includes('@"pathEpoch":msg[@"pathEpoch"],@"status":@0,@"reason":@"network"'));
assert(requests.includes('token:probeID status:status epoch:probeEpoch'));
assert(requests.includes('emitProbeForHost:host token:token status:0 epoch:msg[@"pathEpoch"]'));
const storage=fs.readFileSync('App/KadrStore.m','utf8');
assert.match(storage,/if\(absent\)\{\s*saved=legacy \?: readBackup\(state\);\s*if\(!legacy\)/);
assert.match(storage,/!saved \|\| \(saved.length && !settingsEnvelope\(saved,YES\)\)[^]*?state->ready=NO;[^]*?return nil;[^]*?state->ready=KadrStoreConfirmedAbsent\(@"settings.json"\) && persist\(file,saved\);\s*state->restored=state->ready;/);
assert.match(native,/command==KadrOp_backup[^]*?if\(!storageReady\)\{\[self emit:@"backupResult" value:@NO\];return;\}[^]*?file:@"keychain"/);
assert.match(storage,/NSDataWritingAtomic\s*\|\s*NSDataWritingFileProtectionComplete/);
assert.match(native,/applicationProtectedDataDidBecomeAvailable:[^{]*\{[\s\S]*?\bflushPendingWrites\b/);
assert(native.includes('learningReady=kadrLearningReady(learning!=nil,learning.length)'));
assert(native.includes('[snapshots pending:@"learning.json"] ?: KadrStoreRead(@"learning.json")'));
assert(native.includes('command==KadrOp_learning) {\n        if(!learningReady)'));
assert(native.includes('self->learningReady=removed'));
assert(native.includes('[msg[@"epoch"] doubleValue]==policyEpoch'));
assert(native.includes('current || (!goal && !msg[@"epoch"])'));
const commands=JSON.parse(html.match(/const bridgeCommands=(\[[^\n;]+\]);/)[1]);
assert.deepEqual([...commands].sort(),[...new Set([...native.matchAll(/command==KadrOp_(\w+)/g)].map(m=>m[1]))].sort());
assert.throws(()=>require('../tools/shared.js')(n=>n==='Bridge.def'?'KADR_COMMAND(test, Wrong)':fs.readFileSync('App/'+n,'utf8')),/invalid bridge/);
assert.match(storage,/if\(!persist\(KadrStoreURL\(name\),data\)\)return NO;[\s\S]*?library-copy.json[\s\S]*?removeObjectForKey:@"preferences"/);
assert.match(storage,/activeWrites\[name\] \|\| !\[UIApplication sharedApplication\].protectedDataAvailable\)return/);
assert.match(storage,/addOperationWithBlock:[\s\S]*?KadrStoreWriteSnapshot\(name,data\)[\s\S]*?dispatch_async\(dispatch_get_main_queue\(\)/);
assert.match(storage,/if\(!clearing \|\| activeWrites.count \|\| deleting\)return;[\s\S]*?KadrStoreRemove\(files\[i\]\)/);
assert.match(native,/removeScriptMessageHandlerForName:@"sensor" contentWorld:\[WKContentWorld defaultClientWorld\]/);
assert.match(native,/isValidJSONObject:payload/);
assert.match(native,/privateMode\?\[WKWebsiteDataStore nonPersistentDataStore\]:\[WKWebsiteDataStore defaultDataStore\]/);
assert.match(storage,/pendingWrites\[[^\]]+\]\s*=/);
assert.match(storage,/\[pendingWrites removeAllObjects\]/);
(async()=>{
  const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({executablePath:process.env.EDGE||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'});
  try{
    for(const en of [false,true]){
      const page=await browser.newPage({viewport:{width:390,height:790},locale:en?'en-US':'ru-RU'});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/*',route=>{errors.push(route.request().url());route.abort()});
      await page.evaluate(()=>{window.log=[];window.KadrHost={postMessage:s=>log.push(JSON.parse(s))}});
      await page.setContent(html);
      assert.equal(await page.evaluate(()=>log[0].op),'ready');
      // Keep the simulator's competing-primary cases aligned with the actual panel parser.
      assert.deepEqual(await page.evaluate(()=>[
        '{"hosts":[], }','{"hosts":["a",]}','\uFEFF{"hosts":[]}',
        '{"hosts":[],"extra":"a\\",}"}'
      ].map(raw=>Array.isArray(Preferences.parse(raw).hosts))),[false,false,false,true]);
      assert.equal(await page.evaluate(()=>{
        const count=log.length;
        post('unknownOp',{op:'clear'});
        post('haptic',{op:'clear'});
        const valid=log.length===count+1 && log.at(-1).op==='haptic';
        log.length=count;
        return valid;
      }),true);
      await page.evaluate(({en,preview})=>{
        const titles=en?['Northern Lights','The Last Train','Across the Pacific','Winter Sun','Open Water']:['Северное сияние','Последний поезд','Через Тихий океан','Зимнее солнце','Открытая вода'];
        const history=titles.map((title,i)=>({kind:'site',url:'https://example.org/movie-'+i+'.html',title,pos:1340-i*192,duration:2910,episode:i%2?'':'S1E'+(i+1)}));
        if(!preview)history[0].title+=' <em data-fixture="stored-title">Cut</em>';
        receive({type:'stores',value:{library:JSON.stringify({v:1,history,favorites:history.slice(1,3)}),traffic:''}});
        receive({type:'init',value:''});
        receive({type:'path',value:{kind:'wifi',allowed:true}});
        for(let i=0;i<27;i++)Traffic.add('wifi',{rx:32000000,tx:360000,in:3000,out:140,errors:0,drops:0},2000);
      },{en,preview:process.argv.includes('--preview')});
      const snap=async name=>{
        await page.waitForTimeout(500);
        assert(await page.evaluate(()=>document.getElementById('sheet').scrollWidth<=innerWidth));
        if(process.argv.includes('--preview'))await page.screenshot({path:'preview/'+(en?'en/':'')+name+'.png'});
      };
      await snap('library');
      assert.equal(await page.locator('#lib-list .lib-item').count(),5);
      assert.equal(await page.locator('#content img[src]').count(),0);
      assert.equal(await page.locator('#lib-list [data-fixture="stored-title"]').count(),0);
      if(!process.argv.includes('--preview'))assert.match(await page.locator('#lib-list').innerText(),/<em data-fixture="stored-title">Cut<\/em>/);
      const activate=async selector=>{await page.focus(selector);await page.keyboard.press('Enter')};
      await activate('[data-do="lib-favorites"]');
      assert.equal(await page.locator('#lib-list .lib-item').count(),2);
      await activate('[data-do="lib-later"]');
      assert.equal(await page.locator('#lib-list .lib-item').count(),0);
      await activate('[data-do="lib-history"]');
      await activate('#sourcesButton');
      assert.equal(await page.evaluate(()=>log.filter(x=>['open','stream','poster','probe'].includes(x.op)).length),0);
      await page.click('#trafficButton');await snap('traffic');
      await page.click('#libraryButton');await page.click('[data-do="lib-open-0"]');
      const cmds=await page.evaluate(()=>{
        const url='https://example.org/movie-0.html';
        receive({type:'start'});receive({type:'page',value:url});
        const frame={id:'movie',video:true,paused:false,episode:'S1E1',pos:1,duration:2910,stalls:0,buffer:10,wait:0};
        for(const duration of [30,2910,2910])receive({type:'sample',value:{top:true,url,frame:{...frame,duration}}});
        return log.filter(x=>x.op==='command');
      });
      assert.equal(cmds.length,1);assert.equal(cmds[0].time,1340);
      const result=await page.evaluate(()=>{
        const entry={kind:'site',url:'https://example.org/a',pos:10,duration:900};
        const valid=JSON.stringify({v:1,history:[entry],favorites:[entry],later:[]});
        const writes=op=>log.filter(m=>m.op===op);
        const boot=(library,libraryCopy,settings,libraryUnavailable=false)=>{
          log.length=0;
          receive({type:'stores',value:{library,libraryCopy,libraryUnavailable,traffic:''}});
          receive({type:'init',value:JSON.stringify(settings)});
        };
        const settings={hosts:[],auto:false,backup:true};
        boot('{',valid,settings);
        const recovered=libraryNotice==='libraryDamaged'&&!writes('library').length;
        for(const [raw,blocked] of [['',true],['{"v":2}',false],['x'.repeat(1000001),true],['{',false]]){
          boot(raw,valid,settings,blocked);
          show('library');
          if(!document.querySelector('.lib-item')) throw Error('backup hidden');
          Library.record({...entry,pos:99});
          save();
          if(writes('library').length || writes('checkpointConsumed').length || !writes('save').length)
            throw Error('unsafe recovery or settings blocked');
        }
        const locked=[];
        for(const [raw,copy,blocked] of [['{','{}'],['{"v":2}',valid],['',valid,true],[JSON.stringify({v:1,history:[null],favorites:[]}),'{']]){
          boot(raw,copy,settings,blocked);
          Library.record(entry);
          locked.push(libraryNotice==='libraryDamaged'&&!writes('library').length);
        }
        const partial=JSON.stringify({v:1,history:[null],favorites:[]});
        for(const pair of [[partial,valid],[valid,partial]]){
          boot(...pair,settings);
          show('library');
          Library.record({...entry,pos:99});
          if(!document.querySelector('.lib-item') || writes('library').length || libraryNotice!=='libraryDamaged')
            throw Error('incomplete snapshot replaced');
        }
        boot(valid,valid,{hosts:'invalid',extraSites:true,winter:false});
        const rejected=!prefs.extraSites&&prefs.winter;
        boot(valid,valid,{...settings,wifi:'invalid',language:'xx'});
        const defaultsOk=prefs.wifi==='fast'&&prefs.language===systemLanguage();
        const winter=()=>getComputedStyle(document.querySelector('.solstice')).display!=='none';
        show('settings');
        const visible=winter();
        document.querySelector('[data-do="themes"]').click();
        document.querySelector('[data-do="theme-classicTheme"]').click();
        const off=!winter();
        const changed=JSON.parse(writes('save').at(-1).data);
        boot(valid,valid,changed);
        const remembered=!winter();
        prefs.last['example.org']={url:entry.url,pos:10};
        for(let i=0;i<12;i++){prefs.last['example.org'].pos+=5;save(true)}
        const limited=writes('backup').length===1&&writes('save').length===12;
        const later=performance.now()+60001;
        Object.defineProperty(performance,'now',{configurable:true,value:()=>later});
        save(true);save();
        delete performance.now;
        const dedup=writes('backup').length===2;
        receive({type:'backupResult',value:false});save(true);
        return {recovered,locked:locked.every(Boolean),rejected,defaultsOk,visible,off,remembered,limited,dedup,retried:writes('backup').length===3};
      });
      for(const [test,passed] of Object.entries(result))assert(passed,test);
      await page.reload();
      await page.evaluate(()=>{window.log=[];window.KadrHost={postMessage:s=>log.push(JSON.parse(s))}});
      await page.setContent(html);
      const recovery=await page.evaluate(()=>{
        const host='example.org',url='https://example.org/film.html',episode='S1E2';
        const entry={kind:'site',url,episode,pos:15,duration:900,title:'Winter'};
        const settings={hosts:[host],host,last:{[host]:entry},auto:true,remember:true};
        const library=JSON.stringify({v:1,history:[entry],favorites:[entry],later:[]});
        const pos=JSON.stringify({...entry,pos:180,time:Date.now()});
        const send=(type,value)=>receive({type,value});
        send('stores',{library,mirrored:true,playbackPosition:pos});
        const live={url:'https://media.example.org/a.m3u8?ticket=TEMP',host:'media.example.org',
          id:41,fromPage:true,siteHost:host,pageURL:url,episode,time:182,bytes:2000,quality:720};
        send('streamRecovered',live);
        send('init',JSON.stringify(settings));
        const first=log.find(m=>m.op==='library');
        const restored=first&&JSON.parse(first.data).favorites[0].pos===180&&last().pos===180;
        const ack=log.findIndex(m=>m.op==='checkpointConsumed'&&m.snapshot===pos);
        const ordered=ack>log.findIndex(m=>m.op==='save')&&ack>log.indexOf(first);
        send('path',{kind:'wifi',allowed:true,loaded:true});
        send('variants',{id:41,sizes:[{height:720},{height:1080}]});
        const attached=opened&&streamID===41&&direct?.time===182&&mode==='watch'&&requestedHeight===720;
        const sample={id:41,pos:222,duration:900,bytes:2400,buffer:15,stalls:0};
        const increments=[];
        const player=Traffic.player;
        Traffic.player=n=>{increments.push(n);player(n)};
        send('streamSample',{...sample,id:40});
        const stale=last().pos===180;
        const timing={firstFrame:1,start:3,preload:2,played:120,wait:4,stops:1,recovery:4,networkRecovery:-1,changes:2,missing:0};
        send('streamSample',{...sample,timing:{...timing,wait:-1}});
        send('streamSample',{...sample,timing:{...timing,stops:1.5}});
        send('streamSample',{...sample,timing:{...timing,missing:null}});
        for(const extension of [{firstMovement:1},{startupWait:0},{extra:0,startupWait:1},
          {firstMovement:-2,startupWait:0},{firstMovement:1,startupWait:-1},
          {firstMovement:NaN,startupWait:0},{firstMovement:1,startupWait:Infinity},
          {firstMovement:1,startupWait:2},{firstMovement:1,startupWait:0,other:0}])
          send('streamSample',{...sample,timing:{...timing,...extension}});
        const invalidTiming=last().pos===180;
        send('streamSample',{...sample,timing});
        show('stats');
        const details=$('sessionDetails');
        details.open=true;
        details.firstElementChild.focus();
        for(let i=0;i<30;i++)refresh();
        const retained=details===$('sessionDetails') && $('qualityAdvice').textContent.includes('720p');
        send('streamSample',{...sample,timing,stalled:true,buffer:1,peak:2e6,rate:1e6});
        const priority=$('playbackReason').textContent===t('lowStall') &&
          $('sessionDetails').open && document.activeElement===$('sessionDetails').firstElementChild;
        send('streamSample',{...sample,timing});
        const legacy=media.wait===4 && !Diagnostics.render().includes(t('firstMovement'));
        send('streamSample',{...sample,timing:{...timing,firstMovement:-1,startupWait:5}});
        const pending=media.timing?.firstMovement===-1 && Diagnostics.render().includes(t('startupWait'));
        send('streamSample',{...sample,timing:{...timing,firstMovement:6,startupWait:5}});
        const measured=legacy && pending && media.timing?.firstMovement===6 &&
          Diagnostics.render().includes(t('firstMovement')) && media.wait===4 && media.stalls===0 && Diagnostics.render().includes(t('waitPerHour')) &&
          Diagnostics.render().includes(decimal(120,1)+t('sec'));
        send('playbackPosition',JSON.stringify({...entry,episode:'S2E1',pos:408,time:Date.now()}));
        const progress=last().pos===222;
        const identity=NativeStream.checkpoint();
        suppressHistory(entry);
        send('streamSample',{...sample,pos:300});
        const blocked=last().pos===222&&log.some(m=>m.op==='checkpointOff'&&m.id===41);
        const isolated=!log.some(m=>['open','stream','stop'].includes(m.op)||JSON.stringify(m).includes('TEMP'));
        return {retained,priority,invalidTiming,measured,restored,ordered,attached,stale,progress,blocked,isolated,delta:increments.length===1&&increments[0]===400,identity:identity?.url===url&&identity.episode===episode};
      });
      for(const [test,passed] of Object.entries(recovery))assert(passed,test);
      assert.deepEqual(errors,[]);
      await page.close();
    }
    console.log('PASS recovery, write protection, winter toggle, settings validation and backup limits');
    console.log('PASS diagnostic priority, disclosure, focus and 30 unchanged refreshes');
    console.log('PASS shared panel, JSON bridge, persisted collections, matching episode resume');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});

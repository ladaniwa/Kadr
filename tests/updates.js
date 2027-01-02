'use strict';
// Local-only GitHub fixtures. The browser never opens a real release or downloads a file.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {webkit,chromium}=require('./domain-browser');
const html=require('../tools/shared.js')(n=>fs.readFileSync('App/'+n,'utf8').replace(/\r\n/g,'\n'));
function release(version='2.0',build=10){
  const tag='v'+version+'-build.'+build,root='https://github.com/ladaniwa/Kadr/releases/';
  const name='Kadr-'+version+'-build'+build+'-unsigned.ipa';
  return {tag_name:tag,draft:false,prerelease:false,html_url:root+'tag/'+tag,published_at:'2026-03-12T01:23:45Z',
    body:'<img src=x onerror="alert(1)">\nRelease notes',
    assets:[{name,size:280000,state:'uploaded',browser_download_url:root+'download/'+tag+'/'+name}]};
}
(async()=>{
  const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({executablePath:process.env.EDGE||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'});
  try{
    const page=await browser.newPage({viewport:{width:320,height:760},locale:'en-US'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{errors.push(route.request().url());return route.abort()});
    await page.evaluate(()=>{window.log=[];window.KadrHost={postMessage:s=>log.push(JSON.parse(s))}});
    await page.setContent(html);
    const wifi={kind:'wifi',allowed:true};
    const start=(raw='',network=wifi)=>page.evaluate(({raw,network})=>{
      log.length=0;
      receive({type:'stores',value:{updates:raw}});
      receive({type:'init',value:''});
      receive({type:'path',value:network});
    },{raw,network});
    const path=network=>page.evaluate(value=>receive({type:'path',value}),network);
    const check=()=>page.evaluate(()=>Updates.action('update-check'));
    const finish=(raw,status=200)=>page.evaluate(value=>{
      const {id,pathEpoch}=log.filter(v=>v.op==='checkUpdates').at(-1)||{};
      receive({type:'updateResult',value:{...value,id,pathEpoch}});
    },
      {status,body:typeof raw==='string'?raw:JSON.stringify(raw)});
    const clicks=id=>page.locator('[data-do="update-'+id+'"]').first().click({timeout:2500});
    const get=op=>page.evaluate(op=>log.filter(v=>v.op===op),op);
    const saved=async()=>JSON.parse((await get('updates')).at(-1).data);
    const visible=async()=>page.locator('.upd-banner').isVisible();
    const installed=(version,build)=>page.evaluate(v=>Object.assign(buildInfo,v),{version,build});
    const builds=[['2.0',2],['2.1',1],['2.1',2],['2.1',3],['2.2',1],['2.2',2],['2.2',3],['2.3',1],['2.3',2],['2.3',3],['2.3',4],['2.3',5],['2.3',6],['2.4',1],['2.4',2],['2.4',3],['2.4',4],['2.4',5],['2.4',6],['2.4',7],['2.5',1],['2.5',2],['2.5',3],['2.5',4],['2.5',5],['2.5',6],['2.5',7],['2.6',1],['2.6',2],['2.6',3],['2.8',10],['2.9',1],['2.9',2],['2.9',3],['2.9',4],['2.9',10],['3.0',8]];
    for(const [i,from] of builds.entries())for(const [j,to] of builds.entries()){
      await installed(...from);
      await start();await finish(release(...to));
      const state=await saved();
      assert.equal(state.status,j>i?'ready':'current',from+' to '+to);
      assert.equal(await visible(),j>i);
      if(j>i){
        await installed(...to);
        await start(JSON.stringify(state));
        assert(!await visible(),'Cached update must disappear after installation');
      }else{
        assert.equal(state.release,null,'Do not retain a downgrade');
      }
    }
    console.log('PASS all '+builds.length**2+' update directions and cached release validation');
    await installed('2.0',9);
    await start();
    assert.deepEqual((await get('checkUpdates')).map(({id,...rest})=>rest),[{op:'checkUpdates',wifiOnly:true}]);
    await path(wifi);await path(wifi);
    assert.equal((await get('checkUpdates')).length,1);
    await page.evaluate(()=>show('sites'));
    await page.fill('#domain','https://example.org/private');
    await finish(release());
    assert(await visible());
    assert.equal(await page.inputValue('#domain'),'https://example.org/private');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'domain');
    assert(!(await get('updates')).at(-1).data.includes('private'));
    await clicks('open');
    assert.equal(await page.locator('.upd-notes img').count(),0);
    assert.match(await page.innerText('.upd-notes'),/<img src=x/);
    assert.match(await page.innerText('#content'),/280 KB/);
    assert(await page.evaluate(()=>$('sheet').scrollWidth<=innerWidth));
    await clicks('release');await clicks('download');
    assert.deepEqual(await get('releaseLink'),[false,true].map(download=>({op:'releaseLink',tag:'v2.0-build.10',download})));
    await clicks('later');
    const later=await saved();
    await start(JSON.stringify(later));assert(!await visible());
    assert.equal((await get('checkUpdates')).length,0);
    await start(JSON.stringify({...later,until:Date.now()-1}));assert(await visible());
    await clicks('open');await clicks('skip');
    const skip=await saved();
    await start(JSON.stringify(skip));assert(!await visible());
    await page.evaluate(()=>show('updates'));
    await check();await check();assert.equal((await get('checkUpdates')).length,1);
    await finish(release());assert.equal((await saved()).skip,'v2.0-build.10');
    await check();await finish(release('2.1',1));
    await page.evaluate(()=>show('library'));assert(await visible());
    await start(JSON.stringify({...skip,checked:Date.now()-86400001}));
    assert.equal((await get('checkUpdates')).length,1);
    await finish(release());
    await page.evaluate(()=>show('updates'));await clicks('auto');
    await start(JSON.stringify({...await saved(),checked:0}));
    assert.equal((await get('checkUpdates')).length,0);
    await page.evaluate(()=>show('updates'));await check();
    assert.equal((await get('checkUpdates')).length,1);
    await finish(release());
    await page.evaluate(()=>Updates.reset());
    await path(wifi);await check();
    assert.equal((await get('checkUpdates')).length,2);
    await finish(release('2.0.1',1));
    await finish(release('2.0',2));
    assert.equal((await saved()).release.tag_name,'v2.0.1-build.1');
    await start('broken',wifi);
    assert.equal((await get('checkUpdates')).length,0,'Do not auto-check on corrupt preferences');
    await start('',{kind:'off',allowed:false});
    await page.evaluate(()=>show('updates'));await check();
    assert.match(await page.innerText('#content'),/No internet/);
    await path({kind:'cell',costly:true,allowed:true});await check();
    assert.equal((await get('checkUpdates')).length,0);
    await clicks('wifi');await path({kind:'cell',costly:true,allowed:false});await check();
    assert.equal((await get('checkUpdates')).length,0);
    await path({kind:'cell',costly:true,allowed:true});
    assert.deepEqual((await get('checkUpdates')).map(({id,...rest})=>rest),[{op:'checkUpdates',wifiOnly:false}]);
    await finish('',0);assert.equal((await saved()).status,'network');
    await installed('2.0',20);
    await start();await finish(release('2.1',1));assert(await visible());
    await installed('2.9',9);
    await start();await finish(release('2.10',1));assert(await visible());
    await installed('2.0',9);
    await page.evaluate(()=>show('updates'));
    const badURL={...release().assets[0],browser_download_url:'https://other.example/file.ipa'};
    const cases=[
      [release('2.0',9),'current'],[release('2.0',8),'current'],[{...release(),draft:true},'missing'],
      [{...release(),prerelease:true},'missing'],[{...release(),assets:[]},'missing'],
      [{...release(),assets:[{...badURL,name:'other.ipa'}]},'missing'],
      [{...release(),assets:[badURL]},'invalid'],[{...release(),html_url:'https://example.org'},'invalid'],
      [{...release(),assets:[{...release().assets[0],size:-10}]},'invalid'],
      [{...release(),assets:[...release().assets,...release().assets]},'invalid'],
      [{...release(),tag_name:'v2.0-build.3/../4'},'invalid'],[{...release(),published_at:'2026-02-31T01:00:00Z'},'invalid'],
      ['{','invalid'],[null,'invalid'],['','limited',403],['','limited',429],['','service',500],['','missing',404]
    ];
    for(const [raw,status,code] of cases){
      await check();await finish(raw,code);
      assert.equal((await saved()).status,status);
      assert.equal(await page.locator('[data-do="update-download"]').count(),0);
    }
    await start(JSON.stringify({...skip,release:{...release(),assets:[badURL]}}));
    await page.evaluate(()=>{language='ru';show('updates')});
    assert.match(await page.innerText('#content'),/Не удалось проверить данные/);
    await path({...wifi,pathEpoch:7});await check();
    const old=(await get('checkUpdates')).at(-1);
    const respond=v=>page.evaluate(value=>receive({type:'updateResult',value}),v);
    assert.equal(old.pathEpoch,7);
    await path({...wifi,pathEpoch:9});
    await respond({id:old.id,pathEpoch:7,cancelled:true,status:0});
    assert.equal((await saved()).status,'network');
    await check();
    const current=(await get('checkUpdates')).at(-1);
    assert(current.id>old.id && current.pathEpoch===9);
    for(const [id,pathEpoch] of [[old.id,7],[current.id,7],[old.id,9]]){
      await respond({id,pathEpoch,cancelled:true,status:0});
      assert.equal((await saved()).status,'interrupted');
    }
    await finish(release('9.0',1));assert.equal((await saved()).status,'ready');
    const egg=()=>page.locator('.update-aside').allTextContents();
    const compare=async (local,build,raw,status=200)=>{
      await installed(local,build);await check();await finish(raw,status);
      const snapshot=JSON.stringify(await saved());
      assert(!/updateFuture|updateMuseum|Постойте|музейный/.test(snapshot));
      return egg();
    };
    const future='Постойте… вы из будущего? Эта сборка ещё даже не появилась на GitHub.';
    const museum='Эта сборка уже почти музейный экспонат. Пора её обновить?';
    assert.deepEqual(await compare('2.6',10,release('2.6',9)),[future]);
    assert.equal((await saved()).release,null);
    assert.equal(await page.locator('[data-do="update-download"]').count(),0);
    for(const raw of [release('2.6',10),release('2.6',11),release('2.6.99',1),release('2.7',1),
      {...release(),assets:[]},{...release(),assets:[badURL]},{...release(),draft:true},{...release(),prerelease:true},
      {...release(),assets:[...release().assets,...release().assets]}])
      assert.deepEqual(await compare('2.6',10,raw),[]);
    assert.deepEqual(await compare('2.6',7,release('2.8',1)),[museum]);
    assert.equal(await page.locator('[data-do="update-download"]').count(),1);
    const cache=await saved();
    await path({kind:'off',allowed:false,pathEpoch:10});assert.deepEqual(await egg(),[]);
    await path({...wifi,pathEpoch:11});assert.deepEqual(await egg(),[]);
    assert.deepEqual(await compare('2.10',7,release('3.0',1)),[museum]);
    assert.deepEqual(await compare('2.10',7,release('2.9',1),503),[]);
    await check();const stale=(await get('checkUpdates')).at(-1);
    await path({...wifi,pathEpoch:12});
    await respond({...stale,status:200,body:JSON.stringify(release('2.0',1))});
    assert.deepEqual(await egg(),[]);
    await installed('2.6',7);await start(JSON.stringify(cache),{...wifi,pathEpoch:13});
    await page.evaluate(()=>{language='en';show('updates')});
    assert.deepEqual(await egg(),[]);
    assert.match((await compare('2.6',7,release('2.6',6)))[0],/future/);
    assert.match((await compare('2.6',7,release('2.8',1)))[0],/museum/);
    await path({kind:'cell',allowed:false,costly:true,pathEpoch:14});assert.deepEqual(await egg(),[]);
    await start(JSON.stringify({...cache,wifiOnly:false,auto:false}),{kind:'cell',allowed:true,costly:true,pathEpoch:15});
    await page.evaluate(()=>show('updates'));
    assert.equal((await compare('2.6',7,release('2.8',1))).length,1);
    await clicks('wifi');assert.deepEqual(await egg(),[]);
    await clicks('wifi');assert.deepEqual(await egg(),[]);
    assert.equal((await compare('2.6',7,release('2.8',1))).length,1);
    await page.evaluate(()=>{Updates.reset();show('updates')});
    assert.deepEqual(await egg(),[]);
    console.log('PASS fresh-only bilingual comparisons, exact assets, cache, error and path invalidation');
    console.log('PASS same-kind epoch flap, terminal cancellation, retry, stale ID and epoch');
    assert.deepEqual(errors,[]);
    console.log('PASS release identity, numeric versions, unavailable assets, daily checks, skips, reminders, metering, errors, input focus');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});


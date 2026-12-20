'use strict';
// Smoke-test the JSON host contract with no WebKit command object.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {webkit,chromium}=require('../.build/node_modules/playwright-core');
const html=require('../tools/shared.js')(n=>fs.readFileSync('App/'+n,'utf8').replace(/\r\n/g,'\n'));
assert.equal(html,fs.readFileSync('.build/Payload/Kadr.app/Panel.html','utf8'));
// Check native storage wiring. The browser bridge cannot lock an iOS device.
const native=fs.readFileSync('App/main.m','utf8');
const storage=fs.readFileSync('App/LocalSettings.h','utf8');
assert.match(storage,/NSDataWritingAtomic\s*\|\s*NSDataWritingFileProtectionComplete/);
assert.match(native,/applicationProtectedDataDidBecomeAvailable:[^{]*\{[\s\S]*?\bflushPendingWrites\b/);
const store=native.slice(native.indexOf('- (BOOL)storeSnapshot:'),native.indexOf('- (void)initializePanel'));
assert.match(store,/protectedDataAvailable\)return YES;[\s\S]*?if\(!persist\([^)]+\),data\)\)return NO;[\s\S]*?removeObjectForKey:@"preferences"/);
assert.match(native,/removeScriptMessageHandlerForName:@"sensor" contentWorld:\[WKContentWorld defaultClientWorld\]/);
assert.match(native,/isValidJSONObject:payload/);
assert.match(native,/privateMode\?\[WKWebsiteDataStore nonPersistentDataStore\]:\[WKWebsiteDataStore defaultDataStore\]/);
assert.match(native,/pendingWrites\[[^\]]+\]\s*=/);
assert.match(native,/\[pendingWrites removeAllObjects\]/);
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
      assert.deepEqual(errors,[]);
      await page.close();
    }
    console.log('PASS shared panel, JSON bridge, persisted collections, matching episode resume');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});

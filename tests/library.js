'use strict';
// Offline integration with real panel helpers and mock native persistence.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const file=name=>readFileSync('App/'+name,'utf8').replace(/\r\n/g,'\n');
const html=require('../tools/shared.js')(file);
(async()=>{
  const browser=process.argv.includes('--webkit')?await webkit.launch():
    await chromium.launch({executablePath:process.env.EDGE||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'});
  try{
    const p=await browser.newPage({viewport:{width:320,height:660},locale:'ru-RU'});
    const errors=[];
    p.on('pageerror',error=>errors.push(error.message));
    await p.route('**/*',route=>{errors.push(route.request().url());return route.abort()});
    await p.evaluate(()=>{
      window.messages=[];
      window.webkit={messageHandlers:{controls:{postMessage:m=>messages.push(m)}}};
    });
    await p.setContent(html);
    const tap=id=>p.locator('#content [data-do="'+id+'"]:visible').first().click({timeout:2500});
    const saved=()=>p.evaluate(()=>JSON.parse(messages.filter(m=>m.op==='library').at(-1).data));
    await p.evaluate(()=>{
      receive({type:'init',value:''});
      receive({type:'path',value:{kind:'wifi',allowed:true}});
      show('library');
    });
    assert.match(await p.innerText('#content'),/Медиатека/);
    assert(await p.evaluate(()=>document.querySelector('#sheet').scrollWidth<=innerWidth));
    await p.evaluate(()=>{
      window.example={kind:'site',url:'https://example.org/alpha.html',title:'Test <img src=x>',episode:'S1E1',pos:30,duration:500};
      Library.init('not json');
      const count=messages.filter(m=>m.op==='library').length;
      Library.record(example);
      if(messages.filter(m=>m.op==='library').length!==count)throw Error('damaged library overwritten');
      Library.init('');
      Library.record({...example,kind:'video',url:'https://example.org/clip.mp4'});
      for(const url of ['http://example.org/no','https://name:pass@example.org/secret','https://example.org/login','https://example.org/watch?secret=123','javascript:alert(1)']){
        Library.record({...example,url});
      }
      Library.record(example);
      Library.record({...example,pos:32});
      show('library');
    });
    assert.equal((await saved()).history.length,1);
    assert.equal((await saved()).history[0].pos,30);
    assert.equal(await p.locator('#content img').count(),0);
    await tap('lib-fav-0');
    assert.equal((await saved()).favorites.length,1);
    await p.evaluate(()=>{
      Library.record({...example,episode:'S1E2',pos:60});
      Library.record({...example,pos:120});
      Library.init(messages.filter(m=>m.op==='library').at(-1).data);
      language='en';show('library');
    });
    assert.equal((await saved()).history.length,2);
    assert.equal((await saved()).favorites[0].pos,120);
    await tap('lib-favorites');
    assert.match(await p.innerText('#lib-list'),/Season 1/);
    await tap('lib-open-1');
    assert.equal(await p.evaluate(()=>messages.filter(m=>m.op==='open').at(-1).url),'https://example.org/alpha.html');
    await p.evaluate(()=>show('library'));
    await tap('lib-history');assert.equal(await p.locator('.lib-series .lib-item').count(),2);await tap('lib-edit-1');await tap('lib-remove-1');await tap('lib-cancel');
    assert.equal((await saved()).history.length,2);
    await tap('lib-edit-1');await tap('lib-remove-1');await tap('lib-confirm');
    assert.equal((await saved()).history.length,1);
    assert.equal((await saved()).favorites[0].pos,0);
    assert.equal(await p.evaluate(()=>Object.keys(prefs.last).length),0);
    await p.evaluate(()=>{
      for(let i=0;i<125;i++)Library.record({...example,title:'Example '+i,url:'https://example.org/'+i+'.html'});
      show('library');
    });
    assert.equal((await saved()).history.length,120);
    assert.equal(await p.locator('.lib-item').count(),12);
    await tap('lib-more');
    assert.equal(await p.locator('.lib-item').count(),24);
    await p.fill('#lib-search','42');
    assert.match(await p.locator('#answer42').innerText(),/5opka/);
    assert.equal(await p.locator('.lib-item').count(),1);
    await p.fill('#lib-search','42 ');
    assert.equal(await p.locator('#answer42').count(),0);
    await p.fill('#lib-search','example 119');
    assert.equal(await p.locator('.lib-item').count(),1);
    await p.fill('#lib-search','');
    await tap('lib-clear');await tap('lib-confirm');
    assert.equal((await saved()).favorites.length,1);
    assert.equal((await saved()).history.length,0);
    await p.evaluate(()=>{
      prefs.pinned={url:'https://video.example.org/a.mp4',time:120};
      Library.record({...example,kind:'video',url:prefs.pinned.url,pos:120});
      show('library');
    });
    await tap('lib-open-0');
    assert.equal(await p.evaluate(()=>messages.filter(m=>m.op==='stream').at(-1).time),120);
    await p.evaluate(()=>Library.unpin(prefs.pinned.url));
    assert.equal((await saved()).history.length,0);
    assert.equal((await saved()).favorites.length,1);
    assert.deepEqual(errors,[]);
    console.log('PASS library validation, localization, favorites, episodes, pagination, search, removal and native resume');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});

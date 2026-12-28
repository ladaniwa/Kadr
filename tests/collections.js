'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const html=require('../tools/shared.js')(n=>fs.readFileSync('App/'+n,'utf8').replace(/\r\n/g,'\n'));
(async()=>{
  const browser=process.argv.includes('--webkit')?await webkit.launch():
    await chromium.launch({executablePath:process.env.EDGE||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'});
  try{
    const page=await browser.newPage({viewport:{width:320,height:568},locale:'ru-RU',reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>{errors.push(r.request().url());r.abort()});
    await page.evaluate(()=>{
      window.log=[];window.KadrHost={postMessage:s=>log.push(JSON.parse(s))};
    });
    await page.setContent(html);
    const tap=a=>page.locator('#content [data-do="lib-'+a+'"]').click({timeout:2000});
    const saved=()=>page.evaluate(()=>JSON.parse(log.filter(m=>m.op==='library').at(-1).data));
    await page.evaluate(()=>{
      receive({type:'init',value:''});receive({type:'path',value:{kind:'wifi',allowed:true}});
      window.a={kind:'site',url:'https://example.org/a.html',title:'Orion',type:'movie',poster:'https://example.org/sky.jpg'};
      prefs.remember=false;
      Library.later(a);Library.record({...a,pos:20,duration:600});
      show('library');
    });
    assert.equal((await saved()).history.length,0);
    assert.equal((await saved()).later[0].poster,'https://example.org/sky.jpg');
    await tap('later');await tap('fav-0');await tap('edit-0');
    await page.fill('#lib-title','Orion <b>Star</b>');await tap('rename');
    assert.equal((await saved()).favorites[0].title,'Orion <b>Star</b>');
    assert.equal(await page.locator('#lib-list b b').count(),0);
    await tap('edit-0');await tap('watched');
    await page.evaluate(()=>Library.clearHistory());
    assert((await saved()).later[0].watched);
    await page.evaluate(()=>{
      Library.init(log.filter(m=>m.op==='library').at(-1).data);
      if(!Library.hasLater(a))throw Error('Lost queue');
      prefs.remember=true;Library.begin();Library.record({...a,pos:120,duration:900});
      for(const suffix of ['b','c'])Library.record({...a,url:'https://example.org/'+suffix+'.html',
        episode:'S1E2',pos:21,duration:600,poster:'https://example.org/a.jpg?token=private'});
      show('library');
    });
    assert(!(await saved()).later[0].watched);
    assert.equal((await saved()).later[0].title,'Orion <b>Star</b>');
    assert.equal((await saved()).history[0].poster,'');
    assert.equal(await page.locator('.lib-series').count(),0);
    await tap('filters');
    await page.selectOption('#lib-sort','title');
    await page.selectOption('#lib-filter','movie');
    assert.equal(await page.locator('.lib-item').count(),1);
    await tap('edit-1');await tap('reset');
    await page.evaluate(()=>Library.record({...a,pos:121,duration:900}));
    assert.equal((await saved()).later[0].pos,0);
    await tap('later');await tap('edit-1');await tap('toggle-later');
    assert.equal((await saved()).later.length,0);
    await tap('history');await tap('clear');await tap('confirm');
    await page.evaluate(()=>Library.record({...a,pos:121,duration:900}));
    assert.equal((await saved()).history.length,0);
    assert.equal((await saved()).favorites.length,1);
    // Full lists with long origins, maximum paths and expensive JSON escaping.
    const sizes=await page.evaluate(()=>{
      const base='https://'+'a'.repeat(60)+'.'+'b'.repeat(60)+'.'+'c'.repeat(24);
      const entries=(n,offset)=>Array.from({length:n},(_,i)=>{
        const path=('/'+(i+offset)).padEnd(900,'x');
        return {kind:'site',url:base+path+'#t:'+'1'.repeat(97),type:'series',episode:'S1234E1234',
          pos:22000,duration:25000,lastViewed:Date.now(),renamed:true,title:'\ud800'.repeat(120),
          poster:(base+'/').padEnd(508,'images/zoom/')+'.jpg'};
      });
      const history=entries(120,0),favorites=entries(80,120),later=entries(80,200);
      Library.init(JSON.stringify({v:1,history,favorites,later}));
      const lengths=[];
      for(let k=0;k<2;k++){
        Library.record({...history[0],pos:23000+k*10});
        const raw=log.filter(x=>x.op==='library').at(-1).data;
        const obj=JSON.parse(raw);
        lengths.push([raw.length,obj.history.length,obj.favorites.length,obj.later.length,obj.history[0].poster.length]);
        Library.init(raw);
      }
      return lengths;
    });
    for(const [bytes,...counts] of sizes){
      assert(bytes<1000000);assert.deepEqual(counts,[120,80,80,512]);
    }
    console.log('Full library JSON lengths',sizes.map(s=>s[0]));
    assert.deepEqual(errors,[]);
    console.log('PASS watch later without history, poster validation, rename, filters, resume reset, suppression, grouping');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

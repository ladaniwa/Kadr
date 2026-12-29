'use strict';
// Exercise the packaged panel. The native transfer is simulated. No network.
const {webkit,chromium}=require('../.build/node_modules/playwright-core');
const fs=require('node:fs'),assert=require('node:assert/strict');
const base='.build/Payload/Kadr.app/';
const png=fs.readFileSync(base+'AppIcon60x60@2x.png');
const oversized=Buffer.from(png);oversized.writeUInt32BE(65535,16);
(async()=>{
  const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({executablePath:process.env.EDGE||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'});
  try{
    const page=await browser.newPage({viewport:{width:375,height:667},reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https?:/,r=>{errors.push(r.request().url());return r.abort()});
    page.setDefaultTimeout(3500);
    await page.addInitScript(()=>{window.log=[];window.webkit={messageHandlers:{controls:{postMessage:m=>log.push(m)}}}});
    await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(base+'Panel.html')).href);
    const validate=await page.evaluate(large=>{
      window.send=(type,value)=>receive({type,value});
      window.requests=()=>log.filter(m=>m.op==='poster');
      send('stores',{updates:'{"auto":false,"v":1}',traffic:'',library:''});
      send('init',JSON.stringify({host:'example.org',hosts:['example.org'],auto:false}));
      send('path',{kind:'wifi',allowed:true});
      window.entry={kind:'site',url:'https://example.org/movie.html',title:'Orbit',poster:'https://example.org/public/film.jpg',duration:500,pos:54};
      Library.record(entry);show('library');
      return ['https://elsewhere.org/a.jpg','https://example.org/a.jpg?key=x','https://example.org/private/a.jpg',
        'https://example.org/access_token/x.png','https://example.org/film.svg','https://example.org/a.png#p',
        'https://example.org/'+'x'.repeat(48)+'/a.jpg','http://example.org/a.jpg','https://user'+'@example.org/a.png']
        .every(u=>!Posters.clean(u,entry.url))&&!Posters.decode(large)&&!Posters.decode(btoa('<svg>'))&&
        !Posters.decode('A'.repeat(350000))&&Posters.clean(entry.poster,entry.url)===entry.poster;
    },oversized.toString('base64'));
    assert.equal(validate,true);
    const count=async()=>{await page.waitForTimeout(140);return page.evaluate(()=>requests().length)};
    assert.equal(await count(),0);
    await page.evaluate(()=>{
      show('settings');action('cover-toggle');
      send('path',{kind:'cell',costly:true,allowed:true});show('library');
    });
    assert.equal(await count(),0);
    await page.evaluate(()=>send('path',{kind:'wifi',allowed:true}));
    await page.waitForFunction(()=>requests().length===1);
    const first=await page.evaluate(()=>requests()[0]);
    assert.equal(first.url,'https://example.org/public/film.jpg');
    assert.equal(first.wifiOnly,true);
    const reply=(id,data)=>page.evaluate(v=>send('posterResult',v),{id,data});
    await reply(first.id+1,png.toString('base64'));
    assert.equal(await page.locator('img[data-poster][src]').count(),0);
    await reply(first.id,png.toString('base64'));
    await page.waitForFunction(()=>document.querySelector('img[data-poster]:not([hidden])')?.naturalWidth>0);
    await page.evaluate(()=>{show('settings');show('library')});
    assert.equal(await count(),1);
    await page.evaluate(()=>{show('settings');action('cover-clear');show('library')});
    await page.waitForFunction(()=>requests().length===2);
    await page.evaluate(()=>send('path',{kind:'cell',costly:true,allowed:false}));
    await page.waitForFunction(()=>log.some(m=>m.op==='cancelPoster'));
    await reply(first.id+1,png.toString('base64'));
    assert.equal(await page.locator('img[data-poster][src]').count(),0);
    await page.evaluate(()=>{show('settings');action('cover-data');show('library')});
    assert.equal(await count(),2);
    await page.evaluate(()=>send('path',{kind:'cell',costly:true,allowed:true}));
    await page.waitForFunction(()=>requests().length===3);
    assert.equal(await page.evaluate(()=>requests().at(-1).wifiOnly),false);
    await reply(first.id+2,'');
    assert.equal(await count(),3);
    await page.evaluate(()=>{
      send('path',{kind:'wifi',allowed:true,pathEpoch:7});
      show('settings');action('cover-clear');show('library');
    });
    await page.waitForFunction(()=>requests().length===4);
    const old=await page.evaluate(()=>requests().at(-1));
    assert.equal(old.pathEpoch,7);
    const respond=v=>page.evaluate(value=>send('posterResult',value),v);
    await respond({id:old.id,pathEpoch:7,cancelled:true,status:0});
    assert.equal(await count(),4);
    await page.evaluate(()=>send('path',{kind:'wifi',allowed:true,pathEpoch:9}));
    await page.waitForFunction(()=>requests().length===5);
    const current=await page.evaluate(()=>requests().at(-1));
    assert(current.id>old.id && current.pathEpoch===9);
    for(const [id,pathEpoch] of [[old.id,7],[current.id,7],[old.id,9]])
      await respond({id,pathEpoch,cancelled:true});
    await respond({id:current.id,pathEpoch:9,data:png.toString('base64')});
    await page.waitForFunction(()=>document.querySelector('img[data-poster]:not([hidden])')?.naturalWidth>0);
    assert.equal(await count(),5);
    console.log('PASS cancelled before path, retry without negative caching, stale ID and epoch');
    assert.deepEqual(errors,[]);
    console.log('PASS artwork opt-in, URL and image bounds, Wi-Fi default, cache, clear, offline, cancellation, stale result and metered consent');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

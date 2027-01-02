'use strict';
// Actual packaged panel. UIKit, AVPlayerLayer and VoiceOver need device tests.
const {chromium,webkit}=require('./domain-browser');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs');
const native=fs.readFileSync('App/LensView.h','utf8');
const palette=fs.readFileSync('App/KadrPlayerSurface.h','utf8');
const selection=fs.readFileSync('App/MediaSelection.h','utf8');
assert.doesNotMatch(selection,/localTrackIDsByOption|trackAssociation|armLocalAudioSelection|\.enabled\s*=\s*(YES|NO)/);
assert.doesNotMatch(selection.slice(selection.indexOf('- (void)refreshLensTracks')),/localAudioEvidence|trackDiagnosticSelections/);
assert.doesNotMatch(selection,/\[option propertyList\]|option\.propertyList/);
assert.match(selection,/localOptionMatches\(localTrackEvidence,mediaOptions\[slot\],slot,matches\)/);
assert.match(selection,/localTrackNamesByID\[@\(matches\[i\]\)\]/);
assert.match(selection,/appendUnmatchedTrackTitles:rows/);
assert.match(selection,/LocalImported\?localTrackTitle\(mediaOptions\[slot\]\[i\]\):nil/);
assert.match(native,/applyMatte:@"oled"/);
const wk=process.argv.includes('--webkit'),shots=process.argv.includes('--shots');
(async()=>{
 const browser=await (wk?webkit:chromium).launch(wk?{}:require('./browser-options')());
 try{
 for(const language of ['ru','en']){
  const p=await browser.newPage({locale:language==='ru'?'ru-RU':'en-US',viewport:{width:390,height:844},
    hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  p.setDefaultTimeout(5000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route(/^https?:/,r=>{errors.push('external request');return r.abort()});
  await p.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}}});
  async function boot(settings){
   await p.goto(pathToFileURL('.build/Payload/Kadr.app/Panel.html').href);
   await p.evaluate(value=>{
    receive({type:'stores',value:{library:'',traffic:''}});
    receive({type:'init',value:JSON.stringify(value)});
    receive({type:'installation',value:{bundle:'app.ladaniwa.kadr',existing:true}});
    receive({type:'path',value:{kind:'wifi',allowed:true}});
    show('settings');
   },settings);
   await p.locator('[data-do=themes]').tap();
   await p.waitForSelector('.matte-options');
  }
  const tap=action=>p.locator('[data-do="'+action+'"]').tap();
  const read=()=>p.evaluate(()=>JSON.parse(calls.filter(m=>m.op==='save').at(-1).data));
  const raw={language,hosts:[],theme:'classicTheme',lens:true};
  await boot({...raw,lensMatte:'invalid'});
  assert.equal(await p.evaluate(()=>prefs.lensMatte),'oled');
  await boot(raw);
  assert.equal(await p.locator('[data-do=matte-oled]').getAttribute('aria-pressed'),'true');
  const scenes=await p.evaluate(()=>[...document.querySelectorAll('.theme-list use[href^="#obj-"]')].map(u=>{
    const b=u.getBBox();return [u.getAttribute('href'),b.width,b.height];
  }));
  assert.equal(scenes.length,5);
  for(const [i,name] of ['spring','summer','autumn','halloween','retro'].entries()){
    const [id,w,h]=scenes[i];assert.equal(id,'#obj-'+name+'-settings');assert(w>60&&h>18,name+' empty');
  }
  await tap('matte-graphite');await boot(await read());
  assert.equal(await p.evaluate(()=>prefs.lensMatte),'graphite');
  await tap('matte-theme');await boot(await read());
  assert.equal(await p.evaluate(()=>prefs.lensMatte),'theme');
  for(const name of await p.evaluate(()=>Preferences.themes)){
    await tap('theme-'+name);
    const rgb=await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().slice(1));
    assert(palette.includes('@"'+name+'"])return 0x'+rgb+';'),name+' color');
  }
  await tap('theme-springTheme');
  for(const [width,height] of [[320,568],[740,320],[390,844]]){
    await p.setViewportSize({width,height});
    await p.evaluate(()=>document.querySelector('#sheet').scrollTop=0);
    const fit=await p.evaluate(()=>[...document.querySelectorAll('.matte-option,.theme-list button')].every(b=>
      b.scrollWidth<=b.clientWidth+1 && b.offsetHeight>=44 && b.getBoundingClientRect().right<=innerWidth));
    assert(fit,language+' '+width);
    if(shots && width!==740)await p.screenshot({path:'.build/matte-'+language+'-'+width+'.png'});
  }
  if(shots && language==='ru'){
    for(const name of ['spring','halloween']){
      await p.locator('[data-do=theme-'+name+'Theme]').evaluate(b=>b.scrollIntoView({block:'start'}));
      await p.screenshot({path:'.build/scenes-'+name+'.png'});
    }
  }
  await p.evaluate(()=>NativeStream.open('https://example.org/fixture.mp4',false));
  const last=()=>p.evaluate(()=>calls.filter(m=>m.op==='gestures').at(-1));
  assert.equal((await last()).matte,'springTheme');
  await p.evaluate(()=>show('themes'));
  await tap('matte-oled');assert.equal((await last()).matte,'oled');
  await tap('matte-graphite');assert.equal((await last()).matte,'graphite');
  assert.deepEqual(errors,[]);await p.close();
  console.log('PASS',language,'preview art, native palette, old settings, restart, active Lens and compact layouts');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

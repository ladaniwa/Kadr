'use strict';
// Packaged panel and sensor, synthetic HTML and disposable loopback state only.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{spawn}=require('node:child_process');
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kadr-compat-')),port=path.join(dir,'port');
const fixture=spawn(process.execPath,['tests/session-fixture.js',port],{stdio:'inherit'});
const base='.build/Payload/Kadr.app/';
const engine=process.argv.includes('--webkit')?webkit:chromium;
const options=engine===webkit?{}:require('./browser-options')();
(async()=>{
 let browser,ctx;
 try{
  browser=await engine.launch(options);
  const errors=[];
  const p=await browser.newPage({viewport:{width:375,height:740}});
  p.setDefaultTimeout(4000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route(/^https?:/,r=>{errors.push('network');return r.abort()});
  await p.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}}});
  await p.goto(pathToFileURL(base+'Panel.html').href);
  const send=(type,value)=>p.evaluate(m=>receive(m),{type,value});
  await send('stores',{library:'',traffic:'',updates:'{"v":1,"auto":false}'});
  await send('init',JSON.stringify({host:'example.org',hosts:['example.org'],auto:false,language:'en'}));
  await send('path',{kind:'wifi',allowed:true,pathEpoch:1});
  await p.evaluate(()=>{openPage('https://example.org/title');show('settings')});
  const all=()=>p.evaluate(()=>calls.filter(m=>m.op==='sessionPresence'));
  assert.equal((await all()).length,0);
  const status=()=>p.locator('#site-presence').innerText();
  const check=()=>p.locator('[data-do="presence"]').click();
  await check();await check();
  const [old,now]=await all();
  assert.deepEqual(Object.keys(now).sort(),['id','op','webSession']);
  const result={id:now.id,webSession:now.webSession,temporary:false,cookies:1,storage:0};
  for(const patch of [{id:old.id},{webSession:0},{cookies:2},{storage:'secret'},{storage:false},{cookies:true},{temporary:0},{temporary:1}]){
   await send('sessionPresence',{...result,...patch});assert.equal(await status(),'Unknown');
  }
  await send('sessionPresence',result);assert.match(await status(),/Standard session.*Present.*Absent/);
  await check();
  await send('sessionPresence',{...result,id:(await all()).at(-1).id,temporary:true,cookies:-1});
  assert.match(await status(),/Temporary.*Unknown/);
  await check();const last=(await all()).at(-1);
  await p.evaluate(()=>{openPage('https://example.org/other');show('settings')});
  await send('sessionPresence',{...result,id:last.id});assert.equal(await status(),'');
  assert.deepEqual(errors,[]);
  console.log('PASS local opt-in, modes, invalid data, stale ID and site replacement');
  const page=await browser.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(4000);
  const sensor=fs.readFileSync(base+'sensor.js','utf8');
  const form=(attrs='',u='',pw='',extra='')=>'<form method="post" '+attrs+'><input '+u+'><input type="password" '+pw+'>'+extra+'</form>';
  const forms=[form(),form('action="https://other.example/"'),form('autocomplete=off'),form('','readonly'),
    form('','','disabled'),form('','','hidden'),form('','','autocomplete=new-password'),form('','','','<input>'),
    form('','','','<button formaction="/override">'),form('','','','<button formmethod="get">'),
    form('','autocomplete=email','autocomplete=current-password'),form('','','','<input type=password>')];
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body>'+forms.join('')}));
  await page.addInitScript({content:"window.webkit={messageHandlers:{sensor:{postMessage:async()=>({})}}};window.kadrLoginHost='example.org';"+sensor});
  await page.goto('https://example.org/login');
  const attrs=await page.evaluate(()=>Array.from(document.forms,f=>[f.elements[0].autocomplete,f.elements[1].autocomplete]));
  assert.deepEqual(attrs[0],['username','current-password']);
  for(let i=1;i<forms.length;i++)assert.deepEqual(attrs[i],i===6?['','new-password']:i===10?['email','current-password']:['',''],String(i));
  await page.evaluate(()=>document.forms[1].remove());
  await page.evaluate(html=>document.body.insertAdjacentHTML('beforeend',html),form());
  await page.waitForFunction(()=>document.forms[11].elements[1].autocomplete==='current-password');
  await page.evaluate(html=>{document.body.insertAdjacentHTML('beforeend',html);document.forms[12].elements[0].focus()},form());
  assert.equal(await page.evaluate(()=>document.forms[12].elements[0].autocomplete),'username');
  assert.deepEqual(errors,[]);
  console.log('PASS early hints, dynamic insertion, focus fallback, disabled, hidden, explicit fields, overrides and ambiguity');

  const root='http://127.0.0.1:'+fs.readFileSync(port,'utf8');
  const launch=()=>engine.launchPersistentContext(path.join(dir,'profile'),options);
  async function read(route,expected){
   const tab=await ctx.newPage();
   await tab.goto(root+route,{timeout:5000});
   assert.equal(await tab.title(),expected,route);
   await tab.close();
  }
  ctx=await launch();
  await read('/default','D');await read('/read','D');
  await ctx.close();ctx=await launch();
  await read('/read','D');
  for(const write of [true,false]){
   const temp=await browser.newContext();
   const tab=await temp.newPage();
   await tab.goto(root+'/read',{timeout:5000});
   assert.equal(await tab.title(),'empty');
   if(write){await tab.goto(root+'/temporary',{timeout:5000});assert.equal(await tab.title(),'T')}
   await temp.close();
  }
  await read('/read','D');
  console.log('PASS temporary stores isolated from each other and persistent profile');
  await read('/revoke','revoked');await read('/read','revoked');
  await read('/session','revoked');await read('/session-read','session');
  console.log('PASS synthetic persistent HttpOnly across browser relaunch, server revoke, session-only in same process');
 }finally{
  fixture.kill();
  if(browser)await browser.close();
  if(ctx)await ctx.close();
  fs.rmSync(dir,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1});

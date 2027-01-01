'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const html=require('../tools/shared')(n=>fs.readFileSync('App/'+n,'utf8').replace(/\r\n/g,'\n'));
(async()=>{
 const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
  const page=await browser.newPage({viewport:{width:320,height:568},reducedMotion:'reduce'});
  await page.evaluate(()=>{window.log=[]});
  await page.setContent(html);
  await page.evaluate(require('./mock-host'),{});
  await page.evaluate(()=>{
    receive({type:'stores',value:{}});
    receive({type:'init',value:JSON.stringify({language:'en',hosts:['example.org'],host:'example.org',auto:false,theme:'classicTheme',backup:true})});
    receive({type:'path',value:{kind:'wifi',allowed:true,costly:false}});
    show('library');
  });
  await page.locator('#tabs [data-do="settings"]').click();
  const fileMenu=page.locator('[data-do="preferences-open"]');
  const imp=page.locator('[data-do="preferences-import"]');
  const exp=page.locator('[data-do="preferences-export"]');
  assert.equal(await imp.count(),0,'file actions belong to the transfer page, not the settings list');
  await fileMenu.click();
  assert(await page.getByRole('heading',{level:1,name:'Import and export preferences'}).isVisible());
  await page.locator('#close').click();
  assert(await fileMenu.evaluate(b=>b===document.activeElement),'back restores focus to the entry row');
  await fileMenu.click();
  for(const [site,video,phrase] of [[true,false,'Close the website to import preferences.'],[false,true,'Close the video to import preferences.']]){
    // Simulate host ownership after the actual transfer page is already open.
    await page.evaluate(([site,video])=>{opened=site;direct=video?{id:1}:null;refresh()},[site,video]);
    assert(await imp.isVisible() && await imp.isDisabled(),'blocked import must stay visible');
    assert.equal(await imp.getAttribute('aria-describedby'),'preferences-blocked');
    assert(await page.getByText(phrase,{exact:true}).isVisible());
    assert(await exp.isEnabled(),'export remains available while watching');
    await page.evaluate(()=>action('preferences-import'));
    assert.equal(await page.evaluate(()=>packets.filter(p=>p.op==='preferencesFile').length),0);
  }
  await page.evaluate(()=>{opened=false;direct=null;refresh()});
  assert(await imp.isEnabled());
  await exp.click();
  const exported=await page.evaluate(()=>packets.filter(p=>p.op==='preferencesFile').at(-1).value);
  assert.equal(exported.action,'export');
  assert(!JSON.stringify(exported).includes('example.org'));assert(!JSON.stringify(exported).includes('backup'));
  await page.evaluate(()=>receive({type:'preferencesFileResult',value:{status:'exported'}}));
  await page.locator('[data-do="preferences-import"]').click();
  const last=await page.evaluate(()=>packets.filter(p=>p.op==='preferencesFile').at(-1).value);
  assert.deepEqual(last,{action:'import'});
  const count=await page.evaluate(()=>packets.filter(p=>p.op==='preferencesFile').length);
  await page.evaluate(()=>action('preferences-import'));
  assert.equal(await page.evaluate(()=>packets.filter(p=>p.op==='preferencesFile').length),count);
  const document={v:1,preferences:{language:'ru',theme:'winter',playerBackground:'oled',player:{step:15,rate:1.25,height:720}}};
  const requestToken=async()=>await page.evaluate(()=>{
    const seq=packets.filter(p=>p.op==='preferencesFile'&&p.value.action==='import').at(-1).seq;
    return '00000000-0000-0000-0000-'+String(seq).padStart(12,'0');
  });
  const old=await requestToken();
  const cancel=page.locator('[data-do="preferences-cancel"]');
  assert(await cancel.isVisible(),'cancel must be accessible while provider stalls');
  await cancel.click();
  assert.deepEqual(await page.evaluate(()=>packets.at(-1).value),{action:'cancel',token:old});
  const late={status:'preview',token:old,document};
  await page.evaluate(v=>receive({type:'preferencesFileResult',value:v}),late);
  assert(await page.evaluate(()=>PreferenceFiles.busy()),'wait for cancellation acknowledgement');
  await page.evaluate(()=>receive({type:'preferencesFileResult',value:{status:'cancelled'}}));
  await page.locator('[data-do="preferences-import"]').click();
  const token=await requestToken();
  assert.notEqual(token,old);
  await page.evaluate(v=>receive({type:'preferencesFileResult',value:v}),late);
  assert(await page.evaluate(()=>PreferenceFiles.busy()),'late preview must not release B');
  assert.equal(await page.locator('[data-do="preferences-apply"]').count(),0);
  const abandoned={status:'preview',token,document};
  await page.evaluate(v=>receive({type:'preferencesFileResult',value:v}),abandoned);
  await page.locator('#close').click();
  assert.deepEqual(await page.evaluate(()=>packets.filter(p=>p.op==='preferencesFile').at(-1).value),{action:'cancel',token},
    'return to settings cancels the previous preview');
  await page.evaluate(()=>receive({type:'preferencesFileResult',value:{status:'cancelled'}}));
  await fileMenu.click();
  await imp.click();
  const preview={status:'preview',token:await requestToken(),document};
  await page.evaluate(v=>receive({type:'preferencesFileResult',value:v}),preview);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'preferences-preview',
    'preview receives heading focus, not a scroll directly to Apply');
  assert.equal(await page.evaluate(()=>document.getElementById('sheet').scrollTop),0,
    'show the beginning of the preview on small screens');
  await page.locator('[data-do="preferences-apply"]').click();
  assert(await cancel.isDisabled());
  await page.evaluate(()=>action('preferences-cancel'));
  assert.equal(await page.evaluate(()=>packets.at(-1).value.action),'apply');
  assert.equal(await page.evaluate(()=>prefs.language),'en');
  await page.evaluate(()=>receive({type:'preferencesFileResult',value:{status:'failed'}}));
  assert.equal(await page.evaluate(()=>prefs.theme),'classicTheme');
  // Restart import after a storage failure, and apply only after confirmed persistence.
  await page.locator('[data-do="preferences-import"]').click();
  preview.token=await requestToken();
  await page.evaluate(v=>receive({type:'preferencesFileResult',value:v}),preview);
  await page.locator('[data-do="preferences-apply"]').click();
  await page.evaluate(v=>receive({type:'preferencesFileResult',value:v}),{...preview,status:'applied'});
  const result=await page.evaluate(()=>({language:prefs.language,theme:prefs.theme,host:prefs.host,backup:prefs.backup,rate:prefs.player.rate,height:prefs.player.height}));
  assert.deepEqual(result,{language:'ru',theme:'winter',host:'example.org',backup:true,rate:1.25,height:720});
  assert(await page.getByText('Настройки применены.',{exact:true}).isVisible());
  assert.equal(await page.locator('#close').getAttribute('aria-label'),'Назад',
    'language import does not reset an auxiliary page back button');
  await page.evaluate(()=>{opened=true;direct={id:2};refresh()});
  assert(await imp.isDisabled());
  assert(await page.getByText('Закройте видео, чтобы импортировать настройки.',{exact:true}).isVisible());
  // Hosts which cannot transfer private settings must not offer a dead end.
  const limited=await browser.newPage();await limited.evaluate(()=>{window.log=[]});
  await limited.setContent(html);
  await limited.evaluate(require('./mock-host'),{caps:['core','playback'],android:true});
  await limited.evaluate(()=>{
    receive({type:'stores',value:{}});
    receive({type:'init',value:JSON.stringify({language:'en',hosts:[],auto:false})});
    show('settings');
  });
  assert.equal(await limited.locator('[data-do="preferences-open"]').count(),0);
  await limited.close();
  await page.close();
  console.log('PASS actual panel preference export/import, preview, failure rollback and committed ack');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

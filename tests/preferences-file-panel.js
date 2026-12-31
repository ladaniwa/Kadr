'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium,webkit}=require('../.build/node_modules/playwright-core');
const html=require('../tools/shared')(n=>fs.readFileSync('App/'+n,'utf8').replace(/\r\n/g,'\n'));
(async()=>{
 const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch(require('./browser-options')());
 try{
  const page=await browser.newPage();
  await page.evaluate(()=>{window.log=[]});
  await page.setContent(html);
  await page.evaluate(require('./mock-host'),{});
  await page.evaluate(()=>{
    receive({type:'stores',value:{}});
    receive({type:'init',value:JSON.stringify({language:'en',hosts:['example.org'],host:'example.org',auto:false,theme:'classicTheme',backup:true})});
    receive({type:'path',value:{kind:'wifi',allowed:true,costly:false}});
    show('settings');
  });
  await page.locator('[data-do="preferences-export"]').click();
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
  const token='12345678-ABCD-ABCD-ABCD-123456789ABC';
  const preview={status:'preview',token,document};
  await page.evaluate(v=>receive({type:'preferencesFileResult',value:v}),preview);
  await page.locator('[data-do="preferences-apply"]').click();
  assert.equal(await page.evaluate(()=>prefs.language),'en');
  await page.evaluate(()=>receive({type:'preferencesFileResult',value:{status:'failed'}}));
  assert.equal(await page.evaluate(()=>prefs.theme),'classicTheme');
  // Restart import after a storage failure, and apply only after confirmed persistence.
  await page.locator('[data-do="preferences-import"]').click();
  await page.evaluate(v=>receive({type:'preferencesFileResult',value:v}),preview);
  await page.locator('[data-do="preferences-apply"]').click();
  await page.evaluate(v=>receive({type:'preferencesFileResult',value:v}),{...preview,status:'applied'});
  const result=await page.evaluate(()=>({language:prefs.language,theme:prefs.theme,host:prefs.host,backup:prefs.backup,rate:prefs.player.rate,height:prefs.player.height}));
  assert.deepEqual(result,{language:'ru',theme:'winter',host:'example.org',backup:true,rate:1.25,height:720});
  assert(await page.getByText('Настройки применены.',{exact:true}).isVisible());
  await page.close();
  console.log('PASS actual panel preference export/import, preview, failure rollback and committed ack');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

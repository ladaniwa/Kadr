'use strict';
// Offline WebKit checks against the exact panel shipped in the IPA.
const assert=require('node:assert/strict');
const {mkdirSync,writeFileSync,readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {webkit}=require('../.build/node_modules/playwright-core');
const out='.build/qa21/';
mkdirSync(out,{recursive:true});
const source=process.argv.includes('--source');
if(source)writeFileSync(out+'Panel.html',require('../tools/shared.js')(n=>readFileSync('App/'+n,'utf8').replace(/\r\n/g,'\n')));
const panel=pathToFileURL(resolve(source?out+'Panel.html':'.build/Payload/Kadr.app/Panel.html')).href;
const screens=[[320,568],[375,667],[375,812],[390,844],[393,852],[414,896],[430,932]];
const wifi={kind:'wifi',costly:false,allowed:1};
const cell={kind:'cell',costly:true,allowed:0,loaded:0};
const film={kind:'site',url:'https://example.org/s2.html',title:'Orion',pos:455,episode:'S2E4',duration:2550};
const frame={id:'test',episode:film.episode,duration:film.duration,video:true,pos:1,paused:false,stalls:0,wait:0,buffer:15};
async function run(browser,locale){
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale,reducedMotion:'reduce'});
  page.setDefaultTimeout(4000);
  const issues=[],matrix=[];
  page.on('pageerror',error=>issues.push(error.message));
  await page.route(/^https?:/,route=>{issues.push('Unexpected request');return route.abort()});
  await page.addInitScript(()=>{
    window.calls=[];
    window.webkit={messageHandlers:{controls:{postMessage:m=>calls.push(m)}}};
  });
  const emit=(type,value)=>page.evaluate(m=>receive(m),{type,value});
  const get=op=>page.evaluate(op=>calls.filter(c=>c.op===op),op);
  const init=async (path,stress=false)=>{
    await page.goto(panel);
    assert.equal((await get('ready')).length,1,issues.join('\n'));
    const history=stress?[{...film,title:'Orion'.repeat(24)}, {...film,episode:'S2E3',pos:219}, {...film,url:'https://example.org/other.html',episode:''}]:[film];
    await emit('stores',{library:JSON.stringify({v:1,history,favorites:stress?[film]:[]}),traffic:''});
    const sources=stress?{items:{'example.org':{name:'Studio'.repeat(8),path:'/archive/',pinned:true}},hidden:[]}:undefined;
    await emit('init',JSON.stringify({hosts:['example.org'],host:'example.org',sources,last:{'example.org':film},auto:false,language:locale.slice(0,2)}));
    await emit('path',path);
    assert.equal((await get('open')).length,0);
  };
  const tap=id=>page.locator('[data-do="'+id+'"]:visible').first().tap();
  const verifyResume=async()=>{
    assert.deepEqual((await get('open')).map(o=>o.url),[film.url]);
    await emit('start');await emit('page',film.url);
    const sample=v=>emit('sample',{top:true,url:film.url,frame:v});
    await sample({...frame,duration:15});
    await sample({...frame,episode:'S2E5'});
    assert.equal((await get('command')).length,0,'Skipped into another episode');
    await sample(frame);await sample(frame);
    assert.deepEqual((await get('command')).map(c=>[c.id,c.action,c.time]),[['test','seek',film.pos]]);
  };
  await init(wifi,true);
  for(const [w,h] of screens)for(const [width,height] of [[w,h],[h,w]]){
    await page.setViewportSize({width,height});
    const result=await page.evaluate(async()=>{
      const sheet=document.getElementById('sheet'),tabs=document.getElementById('tabs');
      const errors=[],sections=[];
      const buttons=[...tabs.querySelectorAll('button')];
      if(buttons.length!==4)errors.push('Missing section controls');
      for(const b of buttons){
        b.click();
        await new Promise(requestAnimationFrame);
        const name=b.dataset.do;
        sections.push(name);
        const check=(condition,text)=>{if(!condition)errors.push(name+' '+text)};
        check(sheet.dataset.mode===name&&b.getAttribute('aria-current')==='page','wrong selection');
        check(tabs.querySelectorAll('[aria-pressed="true"]').length===1,'ambiguous selection');
        check(!tabs.hidden&&!sheet.hidden&&document.getElementById('nav').hidden,'wrong layout');
        check(sheet.scrollWidth<=innerWidth&&document.body.scrollWidth<=innerWidth,'horizontal overflow');
        check(!document.getAnimations().some(a=>a.playState==='running'&&a.effect.getTiming().duration>10),'motion enabled');
        for(const control of document.querySelectorAll('#content button,#content input,#content select')){
          if(!control.getClientRects().length)continue;
          const r=control.getBoundingClientRect();
          check(r.left>=-1&&r.right<=innerWidth+1,'control clipped '+(control.id||control.dataset.do));
          check(control.labels?.length||control.getAttribute('aria-label')||control.textContent.trim(),'missing label '+control.id);
        }
        for(const btn of buttons){
          const r=btn.getBoundingClientRect();
          check(r.width>=44&&r.height>=44&&r.left>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,'tab bounds '+btn.id);
          check(btn.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),'obstructed '+btn.id);
        }
        sheet.scrollTop=sheet.scrollHeight;
        const last=[...document.querySelectorAll('#content button')].filter(b=>b.getClientRects().length).at(-1);
        if(last)check(last.getBoundingClientRect().bottom<=tabs.getBoundingClientRect().top+1,'covered last control');
        sheet.scrollTop=0;
        if(name==='sites'){
          document.querySelector('[data-do="src-edit-0"]').click();
          await new Promise(requestAnimationFrame);
          sections.push('sourceEdit');
          check(sheet.dataset.mode==='sourceEdit'&&tabs.hidden,'missing editor');
          check(sheet.scrollWidth<=innerWidth,'editor overflow');
          check(document.getElementById('src-name').value==='Studio'.repeat(8),'missing custom name');
          check(document.getElementById('src-home').value==='https://example.org/archive/','wrong home');
          for(const input of document.querySelectorAll('#content input'))check(input.labels.length>0,'unlabeled source input');
          document.querySelector('[data-do="src-cancel"]').click();
          check(sheet.dataset.mode==='sites','editor cancellation');
        }
      }
      return {errors,sections};
    });
    matrix.push({width,height,...result});
    if(width===390&&height===844){
      await page.click('#libraryButton');
      await page.screenshot({path:out+locale+'-library-long.png'});
    }
    if(result.errors.length||process.argv.includes('--shots'))await page.screenshot({path:out+locale+'-'+width+'x'+height+'.png'});
  }
  for(const [w,h] of screens)for(const [width,height] of [[w,h],[h,w]]){
    await page.setViewportSize({width,height});
    const errors=await page.evaluate(()=>{
      const originalOpened=opened,originalWinter=prefs.winter;
      const result=[];
      opened=true;
      for(const winter of [false,true]){
        document.documentElement.classList.toggle('winter',winter);
        for(const name of ['library','sites','traffic','settings']){
          show(name);
          const button=$('close');
          const box=button.getBoundingClientRect();
          const brand=$('brand').getBoundingClientRect();
          const label=document.createRange();
          label.setStartBefore(button.lastChild);label.setEndAfter(button.lastChild);
          const text=label.getBoundingClientRect();
          if(!button.classList.contains('resume')||box.left<brand.right||box.right>innerWidth
             ||text.width<=0||text.left<box.left||text.right>box.right)
            result.push(name+' winter='+winter+' resume control out of bounds');
        }
      }
      opened=originalOpened;
      document.documentElement.classList.toggle('winter',originalWinter);
      return result;
    });
    assert.deepEqual(errors,[],locale+' '+width+'x'+height);
  }
  assert.deepEqual(await get('probe'),[]);
  assert.deepEqual(await get('poster'),[]);
  assert.deepEqual(await get('open'),[]);
  await page.setViewportSize({width:390,height:844});
  await init(wifi);await tap('sites');
  await page.fill('#domain','https://media.example.org/orion.mp4');await tap('add');
  assert.equal((await get('stream')).length,1);
  await emit('streamSample',{...frame,id:1,height:720,bytes:2048,peak:2000000,rate:5000000});
  await tap('settings');
  for(const row of matrix){
    const {width,height}=row;
    await page.setViewportSize({width,height});
    for(const [action,name] of [['pt-open','playerTools'],['usage-open','usage']]){
      const errors=await page.evaluate(async({action,name})=>{
        const sheet=document.getElementById('sheet'),errors=[];
        document.querySelector('[data-do="'+action+'"]').click();
        await new Promise(requestAnimationFrame);
        if(sheet.dataset.mode!==name||sheet.hidden||!document.getElementById('tabs').hidden)errors.push(name+' navigation');
        if(sheet.scrollWidth>innerWidth||document.body.scrollWidth>innerWidth)errors.push(name+' overflow');
        const controls=[...document.querySelectorAll('#content input,#content select,#content button')];
        if(!controls.length)errors.push(name+' no controls');
        for(const control of controls){
          if(!control.getClientRects().length)continue;
          const bounds=control.getBoundingClientRect();
          if(control.dataset.do?.startsWith('pt-threshold-')){
            const range=document.createRange();
            range.selectNodeContents(control);
            if(range.getClientRects().length!==1||control.scrollWidth>control.clientWidth+1||bounds.width<44||
              bounds.height<44)errors.push('threshold label clipped or wrapped '+control.textContent);
          }
          if(bounds.left<0||bounds.right>innerWidth+1)errors.push(name+' out of bounds '+control.id);
          if(!control.labels?.length&&!control.getAttribute('aria-label')&&!control.textContent.trim())errors.push(name+' unlabeled control '+control.id);
        }
        return errors;
      },{action,name});
      row.sections.push(name);row.errors.push(...errors);
      if(errors.length||width===390&&height===844)await page.screenshot({path:out+locale+'-'+name+'-'+width+'x'+height+'.png'});
      await page.evaluate(()=>document.getElementById('close').click());
      assert.equal(await page.getAttribute('#sheet','data-mode'),'settings');
    }
  }
  writeFileSync(out+locale+'-matrix.json',JSON.stringify(matrix,null,2));
  assert.deepEqual(matrix.flatMap(m=>m.errors.map(e=>m.width+'x'+m.height+' '+e)),[]);
  await page.setViewportSize({width:390,height:844});
  await init(wifi);
  // Inject touch coordinates only into the local navigation gesture handlers.
  const steps=await page.evaluate(()=>{
    const states=[];
    const swipe=(selector,x,y,dx,dy)=>{
      const el=document.querySelector(selector);
      for(const name of ['touchstart','touchend']){
        const first=name==='touchstart';
        const event=new Event(name,{bubbles:true});
        Object.defineProperties(event,{
          touches:{value:first?[{clientX:x,clientY:y}]:[]},
          changedTouches:{value:[{clientX:x+dx,clientY:y+dy}]}
        });
        el.dispatchEvent(event);
      }
      states.push(mode);
    };
    swipe('#content',260,140,-130,4);
    swipe('#domain',250,180,-150,2);
    swipe('#content',200,200,-100,240);
    swipe('#content',260,140,-130,1);
    swipe('#content',80,140,130,2);
    return states;
  });
  assert.deepEqual(steps,['sites','sites','sites','traffic','sites']);
  assert.equal((await get('haptic')).length,3);
  for(const motion of ['no-preference','reduce']){
    await page.emulateMedia({reducedMotion:motion});
    await init(wifi);
    const motionState=await page.evaluate(()=>{
      const active=selector=>[...document.querySelectorAll(selector)].some(el=>el.getAnimations().some(a=>a.effect.getTiming().duration>10));
      const click=selector=>document.querySelector(selector).click();
      click('#sourcesButton');
      const slide=active('#content');
      const snow=active('#sheet .winter-snow');
      document.getElementById('domain').value='https://example.org/a?secret=temp';
      click('#trafficButton');click('#sourcesButton');
      const draft=document.getElementById('domain').value;
      click('[data-do="site-0"]');
      const clean=!document.querySelector('.sheet-exit input,.sheet-exit [id],.sheet-exit [data-do],#domain');
      const exit=active('.sheet-exit');
      const snowInWatch=active('.winter-snow');
      const watch=document.getElementById('sheet').hidden&&document.getElementById('tabs').hidden&&!document.getElementById('nav').hidden;
      click('#nav [data-do="settings"]');
      const enter=active('#sheet')&&active('#tabs');
      click('#sourcesButton');
      return {slide,exit,enter,watch,clean,draft,snow,snowInWatch,after:document.getElementById('domain').value};
    });
    const enabled=motion==='no-preference';
    assert.deepEqual(motionState,{slide:enabled,exit:enabled,enter:enabled,watch:true,clean:true,snow:enabled,snowInWatch:false,draft:'https://example.org/a?secret=temp',after:''});
    assert.deepEqual((await get('open')).map(o=>o.url),['https://example.org/']);
    assert.equal(JSON.parse((await get('save')).at(-1).data).last['example.org'].pos,film.pos);
    assert.equal(await page.locator('.sheet-exit').count(),0);
    await page.click('#libraryButton');await tap('lib-open-0');
    assert.equal((await get('open')).at(-1).url,film.url);
    await page.waitForFunction(()=>!document.querySelector('.sheet-exit'));
    assert(!JSON.stringify(await get('save')).includes('secret'));
  }
  await init(cell);await tap('lib-open-0');
  assert.equal((await get('open')).length,0);
  await tap('permit');
  assert.equal((await get('open')).length,0,'Native approval required');
  await emit('path',{...cell,allowed:1});
  await verifyResume();
  await emit('path',wifi);
  assert.equal((await get('open')).length,1);
  await emit('sample',{top:true,url:film.url,frame:{...frame,pos:602}});
  await emit('sample',{top:true,url:film.url,frame:{...frame,pos:604}});
  await emit('path',cell);
  assert.equal((await get('open')).length,1);
  await tap('stay');await emit('path',wifi);
  await emit('start');await emit('page',film.url);
  await emit('sample',{top:true,url:film.url,frame});
  assert.deepEqual((await get('command')).map(c=>c.time),[455,604]);
  await init(cell);await tap('lib-open-0');await tap('stay');
  await emit('path',wifi);await verifyResume();
  await init(wifi);await tap('lib-open-0');
  await emit('path',{kind:'off',allowed:0,loaded:0,costly:false});
  await emit('path',wifi);
  assert.deepEqual((await get('open')).map(o=>o.url),[film.url,film.url]);
  await emit('start');await emit('page',film.url);
  await emit('sample',{top:true,url:film.url,frame});
  assert.equal((await get('command')).at(-1)?.time,film.pos);
  assert.deepEqual(issues,[]);
  await page.close();
  console.log('PASS',locale,matrix.length,'viewports, tab bounds, gestures, reduced motion, transitions, private input, home, resume, reconnect');
}
(async()=>{
  const browser=await webkit.launch();
  try{await Promise.all(['ru-RU','en-US'].map(locale=>run(browser,locale)))}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

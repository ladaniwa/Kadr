'use strict';
// Legacy UI unit tests inject partial domain events, including deliberately
// malformed ones, and observe flat commands. Keep these doubles out of the
// packaged HTML. Contract, migration and simulator tests use the real channel.
const engines=require('../.build/node_modules/playwright-core');
function domainFixture(){
  Object.defineProperty(window,'receive',{configurable:true,set(fn){
    const domain=typeof handlePanelEvent==='function';
    Object.defineProperty(window,'receive',{configurable:true,writable:true,value:domain?handlePanelEvent:fn});
    if(!domain)return;
    hostState=()=>({capabilities:bridgeSchema.capabilities,formats:['mp4','mov'],releaseSuffix:'-unsigned.ipa'});
    const original=window.receive;
    window.receive=m=>original(m.type==='error'&&Number.isInteger(m.value?.code)?
      {...m,value:{...m.value,reason:({0:'closed','-1001':'timeout','-1003':'dns','-1009':'offline','-1200':'tls'})[m.value.code]||'other'}}:m);
    sendPanelCommand=message=>{
      if(window.webkit?.messageHandlers?.controls)window.webkit.messageHandlers.controls.postMessage(message);
      else window.KadrHost.postMessage(JSON.stringify(message));
    };
    post('ready');
  }});
}
function withDomain(engine){
  return {launchPersistentContext:(...args)=>engine.launchPersistentContext(...args),async launch(options){
    const browser=await engine.launch(options);
    const fresh=browser.newPage.bind(browser);
    browser.newPage=async options=>{
      const page=await fresh(options);
      await page.addInitScript(domainFixture);
      await page.evaluate(domainFixture);
      return page;
    };
    return browser;
  }};
}
module.exports={chromium:withDomain(engines.chromium),webkit:withDomain(engines.webkit)};

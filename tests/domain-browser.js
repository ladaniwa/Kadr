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

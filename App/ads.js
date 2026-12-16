// Runs in the isolated WebKit client world, only when the filter is enabled.
(()=>{
  const rezka=/(^|\.)(hd)?rezka\./i.test(location.hostname);
  const targets=[
    'ins.adsbygoogle','[data-ad-slot]','[data-ad-client]','[data-advertisement]',
    '[id^="google_ads_iframe_"]','[id^="yandex_rtb_"]','[id^="adfox_"]',
    '.ad-banner','.ads-banner','.ad-container','.advertisement','.ad-branding',
    '.ad-overlay','.ads-overlay','.ad-popup','.popup-ad','.video-ads-overlay',
    '.adblock-wrapper[data-ad]','iframe[src*="//ads."]','iframe[src*="/vast/"]'
  ];
  if(rezka)targets.push('div[id^="bn_"]','[id^="movie_banner_"]','a[href^="/help/aHR0c"]',
    '.b-content__main > div[id]:not([class])[style*="250px"][style*="hidden"]',
    '[style*="680px"][style*="250px"]:not(video):not(#player)',
    '.b-post__banner','.b-player__banner','.b-advert','.b-top-banner','.b-branding');
  const selectors=targets.join(',');
  const seen=new WeakSet();
  let hidden=0,queued=false;
  const style=document.createElement('style');
  style.textContent=selectors+'{display:none!important;pointer-events:none!important}'+
    (rezka?'body.active-brand{background-image:none!important}':'');
  // Inline styles may be restricted. The hidden attribute also works without a style sheet.
  function scan(){
    queued=false;
    if(!document.documentElement)return;
    if(!style.isConnected)(document.head||document.documentElement).append(style);
    if(rezka && document.body?.classList.contains('active-brand'))document.body.classList.remove('active-brand');
    for(const node of document.querySelectorAll(selectors)){
      if(!node.hasAttribute('hidden'))node.setAttribute('hidden','');
      if(!seen.has(node)){seen.add(node);hidden++}
    }
  }
  function schedule(){
    if(queued)return;
    queued=true;setTimeout(scan,120);
  }
  new MutationObserver(schedule).observe(document,{subtree:true,childList:true,attributes:true,
    attributeFilter:['id','class','href','hidden','data-ad-slot','src']});
  globalThis.kadrHiddenAds=()=>hidden;
  scan();
})();

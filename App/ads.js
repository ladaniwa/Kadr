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
    '.b-post__banner','.b-player__banner','.b-advert','.b-top-banner','.b-branding',
    '.reklama','ins[data-cp-domain]','ins[data-cp-host]','[style*="/branding/"]',
    'a[href*=".traffer.net/"]','img[src*=".adnetwork.bet/"]','img[src*=".traffer.biz/"]');
  const selectors=targets.join(',');
  const seen=new WeakSet(),advanced=new WeakMap(),clicked=new WeakMap(),lastAd=new WeakMap();
  let hidden=0,queued=false,skips=0;
  const style=document.createElement('style');
  style.textContent=selectors+'{display:none!important;pointer-events:none!important}'+
    (rezka?'body.active-brand{background-image:none!important}':'');
  function hide(node){
    if(!node.hasAttribute('hidden'))node.setAttribute('hidden','');
    if(node.style.getPropertyValue('display')!=='none'||node.style.getPropertyPriority('display')!=='important'){
      node.style.setProperty('display','none','important');
    }
    if(!seen.has(node)){seen.add(node);hidden++}
  }
  function sideRails(){
    // A desktop sidebar can be static and much taller than the visible viewport.
    const w=document.documentElement.clientWidth||innerWidth;
    const railMedia=new Set(Array.from(document.querySelectorAll('img,iframe,canvas,object,[style*="background"],picture')).slice(0,600));
    for(const y of [.25,.55,.82]){
      for(const node of document.elementsFromPoint(w*.88,innerHeight*y))railMedia.add(node);
    }
    for(const node of railMedia){
      if(node.hidden || node.closest('form,header,nav,#player,.player-container,[hidden],[role=dialog]'))continue;
      const r=node.getBoundingClientRect();
      if(r.width<80 || r.width>w*.36 || r.height<r.width*1.9 || r.height<250)continue;
      if(r.left<w*.62 && r.right>w*.38)continue;
      if(node.querySelector('video,form,nav,input,article,h2,h3,#player')||node.innerText?.trim().length>80)continue;
      const link=node.closest('a');
      if(r.height<r.width*2.65 && !node.matches('iframe') && !link?.matches('[target="_blank"],[rel~="sponsored"],[href*="/help/"]'))continue;
      if(link && !link.querySelector('video,input') && link.innerText.trim().length<60)hide(link);
      else if(node.matches('img,iframe,canvas,object,picture')||getComputedStyle(node).backgroundImage!=='none')hide(node);
    }
  }
  function banners(){
    // Sample along both viewport edges. No dependence on rotating IDs or ad domains.
    const w=innerWidth,h=innerHeight;
    if(w<280||h<200)return;
    const candidates=new Set();
    for(const y of [8,h-8,h*.91,h*.82]){
      for(const x of [w*.25,w*.75]){
        let node=document.elementFromPoint(x,y);
        for(let depth=0;node&&node!==document.body&&depth<8;depth++,node=node.parentElement)candidates.add(node);
      }
    }
    for(const node of candidates){
      if(node===document.documentElement||node.hidden||node.closest('#player,form,nav,header,[role=dialog],video'))continue;
      const css=getComputedStyle(node);
      if(css.position!=='fixed'&&css.position!=='sticky')continue;
      const r=node.getBoundingClientRect();
      if(r.width<w*.56 || r.height<44 || r.height>h*.41 || (r.top>12 && r.bottom<h-12))continue;
      if(node.matches('video,input,button')||node.querySelector('video,form,input,textarea,select,nav,#player,[role=dialog]'))continue;
      const graphic=node.matches('iframe,img,canvas')||node.querySelector('iframe,img,picture,canvas,svg')||
        css.backgroundImage!=='none'||node.querySelector('[style*="background"]');
      const text=(node.textContent||'').trim().slice(0,300);
      if(/cookie|согласие|войти|конфиденциальност|обработк.{0,8}данных/i.test(text))continue;
      const adLink=node.querySelector('a[href*="/help/"],a[target="_blank"],a[rel~="sponsored"]');
      const close=node.querySelector('[aria-label*="close" i],[aria-label*="закрыть" i],[class*="close" i],button')||/[×✕✖]/.test(text);
      if(graphic&&(adLink||close||node.matches('iframe')||node.querySelector('iframe')||
        (text.length<15 && r.width/r.height>=2 && r.width/r.height<9)))hide(node);
    }
  }
  const adLabel=/(?:реклама|advertisement|\bad)\s*\d+\s*(?:\/|из|of)\s*\d+/i;
  const skipLabel=/пропустить|skip\s*(?:ad|in\s*\d)/i;
  const readyLabel=/^(?:пропустить(?: рекламу)?|skip(?: ad)?)(?:\s*(?:через|in)?\s*:?\s*(?:0+:)?0+\s*(?:с|сек\.?|s)?)?$/i;
  function adRoot(video){
    if(!rezka && window===window.top)return null;
    for(let p=video.parentElement,n=0;p&&n<9;p=p.parentElement,n++){
      if(p===document.body&&window===window.top)break;
      const text=p.innerText||'';
      if(text.length>2400)break;
      if(adLabel.test(text)&&skipLabel.test(text))return p;
      if(p.id==='player')break;
    }
    return null;
  }
  function handleAd(v){
    if(!Number.isFinite(v.duration)||v.duration<=1||v.duration>180)return;
    let root=adRoot(v);
    const recent=lastAd.get(v);
    if(root)lastAd.set(v,{root,src:v.currentSrc,badge:root.innerText.match(adLabel)?.[0],until:performance.now()+3500});
    else if(recent && recent.src===v.currentSrc && recent.root.contains(v) && recent.until>performance.now() &&
      (v.ended||v.duration-v.currentTime<.5))root=recent.root;
    if(!root)return;
    // Only a short, separately playing ad with both visible labels qualifies.
    const key=v.currentSrc+'|'+v.duration+'|'+lastAd.get(v).badge;
    // The player can pause or end the ad before enabling its skip control.
    // Check the control independently of the media playback state.
    for(const b of root.querySelectorAll('button,[role=button],[class*="skip" i],[id*="skip" i],span,div')){
      if(b===root||b.contains(v)||b.closest('a,form,[disabled],[aria-disabled=true],[hidden]')||
        b.querySelector('a,input,form,video,button,[role=button]')||!b.getClientRects().length)continue;
      const label=(b.innerText||'').replace(/\s+/g,' ').trim();
      if(!readyLabel.test(label))continue;
      const css=getComputedStyle(b);
      if(css.visibility!=='visible'||css.pointerEvents==='none'||css.opacity==='0')continue;
      if(!b.matches('button,[role=button],[class*="skip" i],[id*="skip" i]')&&css.cursor!=='pointer')continue;
      const state=key+'|'+label;
      if(clicked.get(root)===state)return;
      clicked.set(root,state);
      b.click();skips++;return;
    }
    if(v.paused||v.ended||v.seeking||!v.readyState||!adLabel.test(root.innerText))return;
    if(advanced.get(v)!==key && v.seekable.length && v.seekable.end(v.seekable.length-1)>=v.duration-.2){
      try{
        advanced.set(v,key);
        v.currentTime=v.duration-.1;
        skips++;
        return;
      }catch{}
    }
  }
  const checkVideos=()=>document.querySelectorAll('video').forEach(handleAd);
  document.addEventListener('playing',e=>{if(e.target instanceof HTMLVideoElement)handleAd(e.target)},true);
  document.addEventListener('emptied',e=>{advanced.delete(e.target);lastAd.delete(e.target)},true);
  // Inline styles may be restricted. The hidden attribute also works without a style sheet.
  function scan(){
    queued=false;
    if(!document.documentElement)return;
    if(!style.isConnected)(document.head||document.documentElement).append(style);
    if(rezka && document.body?.classList.contains('active-brand'))document.body.classList.remove('active-brand');
    for(const node of document.querySelectorAll(selectors)){
      if(rezka && node.matches('[style*="/branding/"],a[href*=".traffer.net/"],img[src*=".adnetwork.bet/"]')){
        const parent=node.parentElement;
        if(parent && parent!==document.body && getComputedStyle(parent).position==='fixed' &&
          !parent.querySelector('video,form,input,article,nav,#player'))hide(parent);
      }
      hide(node);
    }
    if(rezka){banners();sideRails()}
    checkVideos();
  }
  function schedule(){
    if(queued)return;
    queued=true;setTimeout(scan,120);
  }
  new MutationObserver(schedule).observe(document,{subtree:true,childList:true,attributes:true,characterData:true,
    attributeFilter:['id','class','href','hidden','data-ad-slot','src','disabled','aria-disabled','data-cp-domain']});
  globalThis.kadrHiddenAds=()=>hidden;
  globalThis.kadrAdAttempts=()=>skips;
  globalThis.kadrPlayingAd=v=>v.duration<=180 && !!adRoot(v);
  window.addEventListener('resize',schedule);
  window.addEventListener('load',schedule);
  document.addEventListener('load',e=>{if(e.target?.matches?.('img,iframe'))schedule()},true);
  setInterval(()=>{if(!document.hidden){if(rezka)banners();checkVideos()}},750);
  scan();
})();

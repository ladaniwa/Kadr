// Runs in WKContentWorld.defaultClientWorld, once per frame. Never requests media.
(() => {
  const send = window.webkit.messageHandlers.sensor;
  const frame = Math.random().toString(36).slice(2);
  globalThis.kadrSensorFrame=frame;
  const videos=document.getElementsByTagName('video');
  const topFrame=window===window.top;
  // Give iOS semantic hints only. Never inspect field values or submit a form.
  if(topFrame && globalThis.kadrLoginHost && location.origin==='https://'+globalThis.kadrLoginHost){
    const visible=el=>{
      if(el.disabled || el.readOnly || el.matches(':disabled') || !el.getClientRects().length)return false;
      let parent=el;
      for(let i=0;parent && i<24;i++,parent=parent.parentElement){
        const style=getComputedStyle(parent);
        if(parent.hidden || parent.inert || style.visibility!=='visible' || Number(style.opacity)===0)return false;
      }
      const box=el.getBoundingClientRect();
      return !parent && box.width>0 && box.height>0;
    };
    function hint(form,focused){
      if(!(form instanceof HTMLFormElement) || form.method!=='post' || form.autocomplete!=='on' ||
          typeof form.action!=='string' || !(form.elements instanceof HTMLFormControlsCollection) ||
          form.elements.length>48)return;
      let action;
      try{action=new URL(form.action,location.href)}catch{return}
      if(action.origin!==location.origin || action.username || action.password)return;
      // Image submit controls are excluded from form.elements.
      const inputs=document.getElementsByTagName('input');
      if(inputs.length>128)return;
      for(const el of inputs)if(el.type==='image' && el.form===form)return;
      let user,password;
      for(const el of form.elements){
        if(el.hasAttribute('formaction') || el.hasAttribute('formmethod') || el.hasAttribute('formtarget') ||
           el.hasAttribute('formenctype') || el.hasAttribute('formnovalidate'))return;
        if(el.tagName!=='INPUT')continue;
        if(el.type==='password'){
          if(password)return;
          password=el;
        }else if(['email','text','tel'].includes(el.type)){
          if(user)return;
          user=el;
        }
      }
      if(!user || !password || (focused && focused!==user && focused!==password) ||
         !visible(user) || !visible(password))return;
      const attr=el=>(el.getAttribute('autocomplete')||'').trim().toLowerCase();
      if(!['','on','username','email'].includes(attr(user)) ||
         !['','on','current-password'].includes(attr(password)))return;
      if(!user.hasAttribute('autocomplete'))user.autocomplete='username';
      if(!password.hasAttribute('autocomplete'))password.autocomplete='current-password';
    }
    document.addEventListener('focusin',event=>hint(event.target.form,event.target),true);
    function startHints(){
      let timer=0,scans=0,closed=false;
      const scan=()=>{
        timer=0;
        if(closed)return;
        for(let i=0;i<Math.min(12,document.forms.length);i++)hint(document.forms[i]);
        if(++scans>=32)stop();
      };
      const observer=new MutationObserver(()=>{
        if(!timer && !closed)timer=setTimeout(scan,180);
      });
      function stop(){
        closed=true;
        observer.disconnect();
        clearTimeout(timer);
      }
      observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,
        attributeFilter:['hidden','class','style','disabled','readonly','type']});
      setTimeout(stop,15000);
      window.addEventListener('pagehide',stop,{once:true});
      scan();
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startHints,{once:true});
    else startHints();
  }
  let busy=false, pausePending=false, reportedAds=0, reportedAttempts=0;
  let player, playerSource, serial=0, id=frame, bytes=0, hiddenSizes=0, resources=0;
  let stalls=0, lost=0, waiting=0, active=false, bufferJob=null, note='', next=0;
  const finite = n => Number.isFinite(n) ? Math.round(n*10)/10 : 0;
  // Only the selected media element. No network interception or cookie transfer.
  // Generated from the bridge HTTPS rule by tools/contract.js.
  const publicSource=new RegExp("^(?:https://(?!.*[?&](?:[Tt][Oo][Kk][Ee][Nn]|[Aa][Cc][Cc][Ee][Ss][Ss]_[Tt][Oo][Kk][Ee][Nn]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Aa][Pp][Ii]_[Kk][Ee][Yy]|[Aa][Uu][Tt][Hh][Oo][Rr][Ii][Zz][Aa][Tt][Ii][Oo][Nn]|[Aa][Uu][Tt][Hh]_[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Ss][Ii][Gg]|[^?&#=]*[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[^?&#=]*%[^?&#=]*)(?:=|[&#]|$))(?!(?:[^/?#]*\\.)?(?:local|internal|localhost|lan|home|home\\.arpa|onion)(?:[/:?#]|$))(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}(?::443)?(?:[/?#][^\\s\\\\\\x00-\\x1f\\x7f]*)?)$");
  function eligible(u){
    if(!publicSource.test(u.href))return false;
    // URLSearchParams also decodes escaped key names and normalizes the check.
    for(const key of u.searchParams.keys())
      if(/^(token|access_token|password|cookie|api_key|authorization|auth_token|secret|sig|.*signature)$/i.test(key))return false;
    return true;
  }
  function directSource(v){
    if(!v || v.mediaKeys || v.webkitKeys || v.srcObject || !v.currentSrc || v.error || !v.readyState || globalThis.kadrPlayingAd?.(v))return '';
    try{
      const u=new URL(v.currentSrc);
      if(u.protocol==='https:' && !u.username && !u.password && !u.port && u.href.length<=8192){
        u.hash='';
        return eligible(u)?u.href:'';
      }
    }catch{}
    return '';
  }
  // Use only explicitly labeled sources published for this same video and host.
  function alternatives(v,current){
    if(!current)return [];
    const origin=new URL(current).origin, choices=new Map();
    const sources=v.getElementsByTagName('source');
    for(let index=0;index<Math.min(12,sources.length);index++){
      const source=sources[index];
      if(!source.hasAttribute('src'))continue;
      const label=source.getAttribute('data-quality')||source.getAttribute('size')||
        source.getAttribute('label')||source.getAttribute('res')||'';
      const m=/^(\d{3,4})p?$/i.exec(label.trim());
      if(!m || +m[1]<144 || +m[1]>4320)continue;
      try{
        const url=new URL(source.src);
        if(url.protocol!=='https:' || url.origin!==origin || url.username || url.password || url.href.length>2048)continue;
        url.hash='';
        if(eligible(url))choices.set(+m[1],url.href);
      }catch{}
    }
    if(![...choices.values()].includes(current)||choices.size<2)return [];
    return Array.from(choices,([height,url])=>({height,url}));
  }
  try {
    new PerformanceObserver(list=>{
      for (const entry of list.getEntries()) {
        resources++;
        if (entry.transferSize>0) bytes+=entry.transferSize;
        else hiddenSizes++;
      }
    }).observe({type:'resource',buffered:true});
  } catch {}
  function pick() {
    let best=null, score=-1;
    if(videos.length<2)return videos[0]||null;
    for(let i=0;i<Math.min(videos.length,32);i++){
      const v=videos[i];
      const r=v.getBoundingClientRect();
      const rank=(!v.paused && !v.ended ? 1e8 : 0) + (v.duration>300?1e7:0) + Math.min(9999999,r.width*r.height);
      if(rank>score){score=rank;best=v}
    }
    return best;
  }
  function reset(v){
    player=v; playerSource=v?.currentSrc; id=frame+'-'+(++serial); active=false; stalls=lost=waiting=0; bufferJob=null; note='';
  }
  function endWait(){
    if(waiting) lost+=performance.now()-waiting;
    waiting=0;
  }
  for (const name of ['playing','waiting','pause','ended','seeking','emptied','error']) {
    document.addEventListener(name,e=>{
      const v=e.target;
      if(!(v instanceof HTMLVideoElement))return;
      if(v!==player) {if(name==='playing' && v===pick())reset(v);else return}
      if(name==='emptied'){reset(v);return}
      if(name==='waiting'){
        if(active && !waiting && !v.paused && !v.seeking && !v.ended){waiting=performance.now();stalls++}
      } else {
        endWait();
        if(name==='playing'){active=true;bufferJob=null;note=''}
        if(['seeking','pause','ended','error'].includes(name))active=false;
        // Capture an explicit pause without waiting for the periodic sample.
        if(name==='pause'){
          if(!document.hidden){
            next=0;
            // Finish the command that caused a synchronous pause before
            // publishing its buffer target or restored seek position.
            if(busy)pausePending=true;
            else Promise.resolve().then(sample).catch(()=>{});
          }
        }
        if(name==='seeking'||name==='ended'||name==='error')bufferJob=null;
      }
    },true);
  }
  function ahead(v){
    const b=v.buffered,t=v.currentTime;
    for(let i=0;i<b.length;i++) if(b.start(i)<=t+0.05 && b.end(i)>t)return finite(b.end(i)-t);
    return 0;
  }
  function episode(){
    const selected=document.querySelector('[data-season][data-episode][aria-current="true"],[data-season][data-episode].active');
    if(selected && /^\d{1,4}$/.test(selected.dataset.season) && /^\d{1,4}$/.test(selected.dataset.episode))
      return 'S'+selected.dataset.season+'E'+selected.dataset.episode;
    if(!globalThis.kadrEpisodes&&!document.querySelector('.b-simple_episode__item.active'))return '';
    const season=document.querySelector('.b-simple_season__item.active')?.getAttribute('data-tab_id');
    const part=document.querySelector('.b-simple_episode__item.active');
    const s=part?.getAttribute('data-season_id') || season;
    const e=part?.getAttribute('data-episode_id');
    return /^\d{1,4}$/.test(s) && /^\d{1,4}$/.test(e) ? 'S'+s+'E'+e : '';
  }
  function timing(){
    const n=performance.getEntriesByType('navigation')[0];
    if(!n?.responseStart) return null;
    return [n.domainLookupEnd-n.domainLookupStart, n.connectEnd-n.connectStart,
      n.responseStart-n.requestStart,n.loadEventEnd].map(x=>Math.max(0,finite(x)));
  }
  async function sample(){
    if(busy || document.hidden || next>Date.now())return;
    next=Date.now()+850;
    const v=pick();
    if(player!==v || playerSource!==v?.currentSrc)reset(v);
    const ads=globalThis.kadrHiddenAds?.()||0,adAttempts=globalThis.kadrAdAttempts?.()||0;
    if(!topFrame && !v && !resources && ads===reportedAds && adAttempts===reportedAttempts)return;
    const message={id,frame,bytes,hiddenSizes,resources,ads,adAttempts};
    bytes=hiddenSizes=resources=0;
    if(topFrame){
      // Only an explicitly declared public cover path, never tokens or referrers.
      const meta=document.querySelector('meta[property="og:image"]')?.content;
      if(meta&&meta.length<=512)try{
        const u=new URL(meta,location.href);
        if(u.protocol==='https:' && u.origin===location.origin && !u.username && !u.password &&
          !u.search && !u.hash && u.href.length<=512 && eligible(u) && /\.(?:jpe?g|png|webp)$/i.test(u.pathname))message.poster=u.href;
      }catch{}
      const type=document.querySelector('meta[property="og:type"]')?.content;
      if(type==='video.movie')message.kind='movie';
      if(type==='video.episode'||type==='video.tv_show')message.kind='series';
    }
    if(topFrame)Object.assign(message,{episode:episode(),timing:timing(),title:(document.querySelector('h1')?.textContent||document.title||'').trim().slice(0,120)});
    if(v){
      const buffer=ahead(v);
      if(bufferJob){
        if(!v.paused){note='';bufferJob=null}
        else if(buffer>=bufferJob.target || (isFinite(v.duration)&&v.duration-v.currentTime<=buffer+0.2)){
          note='bufferReady';bufferJob=null;
        }else if(Date.now()-bufferJob.start>45000){
          note='bufferTimeout';bufferJob=null;
        }else note='filling';
      }
      const direct=directSource(v);
      // Report only a known local constraint. Never forward the rejected URL.
      const unavailable=direct ? '' : v.mediaKeys || v.webkitKeys ? 'protected' :
        v.srcObject || v.currentSrc?.startsWith('blob:') ? 'local' :
        v.currentSrc?.startsWith('http:') ? 'insecure' : '';
      Object.assign(message,{video:true,single:topFrame && videos.length===1 && !v.mediaKeys && !v.webkitKeys && !v.srcObject && !globalThis.kadrPlayingAd?.(v),direct,unavailable,choices:alternatives(v,direct),buffer,stalls,wait:finite((lost+(waiting?performance.now()-waiting:0))/1000),
        stalled:!!waiting,paused:v.paused,
        ...(Number.isFinite(v.playbackRate) && v.playbackRate>=0.5 && v.playbackRate<=2 ? {playbackRate:v.playbackRate} : {}),pos:finite(v.currentTime),duration:finite(v.duration),
        height:v.videoHeight,mediaError:v.error?.code||0,note,target:bufferJob?.target||0});
    }
    // Each frame can have only one native request in flight. A reused player
    // may already be showing a different episode when the reply arrives.
    const src=v?.currentSrc;
    let cmd;
    busy=true;
    try{
      cmd=await send.postMessage(message);
      reportedAds=ads;reportedAttempts=adAttempts;
    }finally{
      busy=false;
      if(pausePending){pausePending=false;Promise.resolve().then(sample).catch(()=>{});}
    }
    if(!v || !v.isConnected || document.hidden || player!==v || v.currentSrc!==src ||
       message.id!==id || cmd?.id!==id)return;
    const batch=Array.isArray(cmd.commands)?cmd.commands:[cmd];
    for(const action of batch.slice(0,32)){
      if(action?.id!==id || v.currentSrc!==src || !v.isConnected || document.hidden || player!==v)break;
      if(action.action==='fill'){
        const target=action.target===10?10:25;
        if(ahead(v)>=target){note='enough';continue}
        v.pause();bufferJob={start:Date.now(),target};note='filling';
      }else if(action.action==='restore'){
        // Recheck DOM identity after the asynchronous native reply.
        if(!topFrame || !message.single || v.mediaKeys || v.webkitKeys || v.srcObject || globalThis.kadrPlayingAd?.(v) || videos.length!==1 || videos[0]!==v || location.href!==action.page ||
           episode()!==action.episode || (!action.episode && message.kind!=='movie') ||
           !(Math.abs(v.duration-action.duration)<0.5 && action.time>v.currentTime && action.time<v.duration))continue;
        try{
          if(action.paused || action.continuePlaying)v.pause();
          note='seekFailed';
          for(let i=0;i<v.seekable.length;i++){
            if(v.seekable.start(i)<=action.time && action.time<v.seekable.end(i)){
              v.currentTime=action.time;
              if(Number.isFinite(action.rate) && action.rate>=0.5 && action.rate<=2)v.playbackRate=action.rate;
              note='seekDone';break;
            }
          }
        }catch{note='seekFailed'}
      }else if(action.action==='seek' && isFinite(v.duration) && action.time>0 && action.time<v.duration){
        try{v.currentTime=action.time;note='seekDone'}
        catch{note='seekFailed'}
      }
    }
  }
  const poll=()=>sample().catch(()=>{});
  let timer=document.hidden ? null : setInterval(poll,1000);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      if(timer!==null)clearInterval(timer);
      timer=null;
    }else{
      if(timer===null)timer=setInterval(poll,1000);
      poll();
    }
  });
})();

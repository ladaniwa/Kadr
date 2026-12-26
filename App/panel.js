'use strict';
const systemLanguage=()=>navigator.language?.toLowerCase().startsWith('ru')?'ru':'en';
let language=systemLanguage();
function t(key,params={}){
  const pair=strings[key];
  if(!pair)throw new Error('Unknown string: '+key);
  return pair[language==='ru'?0:1].replace(/\{(\w+)\}/g,(_,name)=>params[name]??'');
}
const episodeID=value=>{
  const id=String(value||'').replace(/^Сезон (\d+) · Серия (\d+)$/,'S$1E$2');
  return /^S\d{1,4}E\d{1,4}$/.test(id)?id:'';
};
const episodeLabel=value=>{
  const match=/^S(\d+)E(\d+)$/.exec(episodeID(value));
  return match?t('episode',{season:match[1],episode:match[2]}):'';
};
const $=id=>document.getElementById(id);
// Only this bundled panel is allowed to send commands to the host.
const post=(op,values={})=>{
  if(!bridgeCommands.includes(op))return;
  const message={...values,op};
  if(window.webkit?.messageHandlers?.controls)window.webkit.messageHandlers.controls.postMessage(message);
  else window.KadrHost.postMessage(JSON.stringify(message));
};
const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={
 sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0',
 sound:'M3 9h4l5-4v14l-5-4H3Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
 scrub:'M3 12h18M7 8l-4 4 4 4m10-8 4 4-4 4',
 feedback:'M8 5h8v14H8ZM5 9v6m14-6v6M2 11v2m20-2v2',
 wide:'M3 9V5h5m8 0h5v4m0 6v4h-5m-8 0H3v-4M9 12h6',
 pip:'M20 11V5H3v14h6m3-6h9v7h-9ZM7 8l3 3m0-3v3H7',
 quality:'M3 17h4v3H3zm7-6h4v9h-4zm7-7h4v16h-4z',
 logo:'M8 3H5a2 2 0 0 0-2 2v4m18 0V5a2 2 0 0 0-2-2h-3M3 15v4a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-4M9 7l8 5-8 5Z',
 back:'m15 5-7 7 7 7',next:'m9 5 7 7-7 7',close:'m6 6 12 12M18 6 6 18',
 home:'m3 10 9-7 9 7v9a2 2 0 0 1-2 2h-5v-7h-4v7H5a2 2 0 0 1-2-2Z',
 snow:'M12 2v20M4 7l16 10M4 17L20 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11l4-1-1-4M17 18l-1-4 4-1M4 13l4 1-1 4M17 6l-1 4 4 1',
 wifi:'M2 8a16 16 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0M12 19h.01',
 cell:'M4 19v-3m5 3v-7m5 7V8m5 11V4',other:'M3 12h4l3-8 4 16 3-8h4',
 off:'M3 3l18 18M2 8l2-1m4-2a17 17 0 0 1 14 3M6 12l2-1m6-1 4 2m-9 4 3-1m0 4h.01',
 reload:'M20 10a8 8 0 1 0 0 5M20 4v6h-6',
 menu:'M3 7h4m4 0h10M3 17h10m4 0h4M7 5v4h4V5ZM13 15v4h4v-4Z',
 shield:'M12 3 4 6v5q0 7 8 10 8-3 8-10V6ZM9 12l2 2 4-5',
 globe:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0Zm0 0h18M12 3q-8 9 0 18 8-9 0-18',
 check:'m4 12 5 5L20 6',trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
 play:'M6 4v16l13-8Z',pause:'M8 5v14m8-14v14',clock:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0Zm9-5v5l4 2',
 plus:'M5 12h14M12 5v14'
};
function icon(k,size=22){return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]||paths.other}"/></svg>`}
const button=(act,label,style='secondary',ico='',attrs='')=>`<button class="${style}" data-do="${act}"${attrs}>${ico?icon(ico,19):''}${label}</button>`;
const row=(label,value)=>`<div class="row"><span>${label}</span><b>${safe(value)}</b></div>`;
function item(act,ico,title,detail='',right=icon('next',18)){
  let attrs='';
  if(typeof right==='boolean'){
    attrs=` role="switch" aria-checked="${right}"`;
    right='<div class="toggle" aria-hidden="true"><i></i></div>';
  }else if(!right)attrs=` aria-pressed="${ico==='check'}"`;
  return button(act,icon(ico)+`<span>${safe(title)}${detail?'<small>'+safe(detail)+'</small>':''}</span>`+right,'row','',attrs);
}
const networkName=kind=>({wait:t('searchNetwork'),cell:t('cellular'),wifi:'Wi-Fi',off:t('offline'),other:t('other')})[kind];
function parseSite(raw){
  if(typeof raw!=='string')return '';
  const text=raw.trim().toLowerCase().replace(/^https:\/\//,'').replace(/\/$/,'');
  if(text.length>150 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(text))return '';
  if(/\.(local|internal|localhost|lan|home|home\.arpa|onion)$/.test(text))return '';
  return text;
}
function pageURL(text){
  const u=httpsURL(text);
  if(u?.origin===origin())return u;
}
const origin=()=> 'https://'+prefs.host;
const words=(ru,en)=>language==='ru'?ru:en;
let libraryCopy='',libraryUnavailable=false,libraryNotice='';
let pagePoster='',pageType='',updateState='',pageTitle='',bufferGoal=0,playerTotal=0,libraryState='',trafficState='';
const libraryName=()=>words('Медиатека','Library');
const trafficName=()=>words('Расход трафика','Data usage');
let ignoredEntry='',resumeRequest=null;
const entryKey=(url,episode)=>url.split('#')[0]+'|'+(episode||'');
function suppressHistory(e){
  const current=currentLibraryEntry();
  if(direct&&opened&&(!e||(current&&e.kind===current.kind&&entryKey(e.url,e.episode)===entryKey(current.url,current.episode)))){
    post('checkpointOff',{id:streamID});
    direct.noProgress=true;
  }
  if(!current||current.kind!=='site')return;
  const key=entryKey(current.url,current.episode);
  if(!e||entryKey(e.url,e.episode)===key){resumeRequest=null;ignoredEntry=key;previous=null;tracked=''}
}
function currentLibraryEntry(){
  if(direct && prefs.pinned?.url===direct.url && stableURL(direct.url)){
    return {kind:'video',url:direct.url,title:direct.title||direct.host,pos:prefs.pinned.time,duration:media?.duration||0,episode:direct.episode};
  }
  const url=bookmarkURL(pageURL(openURL));
  if(!url || (!committed&&!direct?.fromPage) || status>=400)return null;
  const part=direct?.episode||episode;
  const saved=last()?.url===url&&(!part||!last().episode||last().episode===part)?last():null;
  return {kind:'site',url,poster:pagePoster,type:part?'series':pageType,title:pageTitle||prefs.host,episode:direct?.episode||episode||saved?.episode||'',pos:saved?.pos||0,duration:saved?.duration||0};
}
function saveProgress(){
  const entry=currentLibraryEntry();
  if(entry && prefs.remember && entry.duration>0){
    if(media?.pos>0 && media.duration>0 && finished(media.pos,media.duration,entry.kind==='video'?10:15))entry.watched=true;
    Library.record(entry);
  }
}
let resumeChoice=null;
function finished(pos,duration,tail){
  return duration>0 && (prefs.comfort.threshold?pos*100>=duration*prefs.comfort.threshold:duration-pos<=tail);
}
function openLibraryEntry(entry,decided=false){
  if(!decided&&prefs.comfort.ask&&prefs.remember&&entry.pos>10){
    resumeChoice=entry;show('resumeChoice');return;
  }
  Library.begin();
  const u=httpsURL(entry.url);
  if(!u)return;
  if(entry.kind==='video'){
    if(!stableURL(entry.url))return;
    forgetStream();
    Usage.start();PlayerTools.stop();
    direct={url:u.href,host:u.hostname,title:entry.title,episode:entry.episode,time:Math.max(0,seconds(entry.pos)-prefs.comfort.rewind),fromPage:false,choices:[]};
    if(prefs.remember){prefs.pinned={url:u.href,time:direct.time,fromPage:false};save()}
    requestedHeight=0;startStream();return;
  }
  if(!bookmarkURL(u))return;
  if(!prefs.hosts.includes(u.hostname)&&prefs.hosts.length>=15){show('sites');invalidSource('removeFirst');return}
  if(prefs.remember)prefs.last[u.hostname]={url:bookmarkURL(u),pos:seconds(entry.pos),episode:episodeID(entry.episode),duration:seconds(entry.duration)};
  choose(u.hostname,bookmarkURL(u));
  resumeRequest=queueResume(entry);
}
function httpsURL(text){
  try{
    if(typeof text!=='string'||text.length>8192||!/^https:\/\/[^/]/i.test(text)||/[\s\\\x00-\x1f\x7f]/.test(text))return;
    const u=new URL(text);
    if(!u.port && !u.username && !u.password && u.href.length<=8192 && parseSite(u.hostname)===u.hostname)return u;
  }catch{}
}
const sourceHost=()=>direct?.host||prefs.host;
const bitrate=n=>n>0?(n/1e6).toFixed(2)+t('mbps'):'—';
function clock(sec){
  const t=Math.floor(sec), h=Math.floor(t/3600);
  return (h?h+':':'')+String(Math.floor(t/60)%60).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
}
const size=n=>n>0?(n>=1e6?(n/1e6).toFixed(2)+t('mb'):Math.ceil(n/1000)+t('kb')):t('noData');
const ms=n=>n?Math.round(n)+t('ms'):'—';
let baseline,packetTotals,rate;
const zeroTraffic=n=>n?size(n):t('zero');
function counters({kind,stats}){
  if(kind!==net.kind || !net.allowed)return;
  const now=performance.now(), dt=now-(baseline?.now??now);
  if(baseline && dt>500 && dt<6500 && baseline.found===stats.found){
    const diff={};
    for(const key of ['rx','tx','in','out','errors','drops']){
      diff[key]=(stats[key]-baseline[key])>>>0;
    }
    // Ignore counter resets and implausible deltas. Unsigned subtraction also handles wraparound.
    if(diff.rx<2e9 && diff.tx<2e9 && Math.max(diff.in,diff.out,diff.errors,diff.drops)<1e7){
      packetTotals??={rx:0,tx:0,in:0,out:0,errors:0,drops:0};
      Traffic.add(kind,diff,dt);
      for(const key in diff)packetTotals[key]+=diff[key];
      rate=(diff.rx*8/(dt*1000)).toFixed(2);
      if(diff.errors || diff.drops)record(()=>t('errorsLabel')+diff.errors+t('dropsLabel')+diff.drops);
    }
  }
  baseline={...stats,now};
}
const stamp=()=>new Date().toTimeString().slice(0,8);
const defaults=()=>({host:'',hosts:[],block:true,last:{},remember:true,limit:0,auto:true,language:systemLanguage(),wifi:'fast',winter:true,pipAuto:false,zoom:false});
let prefs=defaults(), net={kind:'wait'},
    mode='wait', openURL='', committed=false, loading=false, opened=false, filter=null, status=0, failure='', warning='',
    samples=[], media=null, historyLog=[], timing=null, episode='', previous=null, updated=0, tracked='', bytes=0, cellBytes=0, count=0, missing=0;
const fillTarget=()=>prefs.wifi==='adsl'&&!net.limited?25:10;
const nativeTarget=()=>bufferGoal&&!net.costly&&!net.limited?bufferGoal+t('sec'):net.costly||net.limited?t('eight'):
    net.kind==='wifi'&&prefs.wifi==='adsl'?45+t('sec'):t('auto');
let backupSnapshot='',backupTime=0;
function save(progressOnly=false){
  post('save',{data:JSON.stringify(prefs)});
  if(!prefs.backup){backupSnapshot='';return}
  const now=performance.now();
  if(progressOnly && backupSnapshot && now-backupTime<60000)return;
  const {pinned,...copy}=prefs;
  const data=JSON.stringify(copy);
  if(data===backupSnapshot)return;
  backupSnapshot=data;
  backupTime=now;
  post('backup',{enabled:true,data});
}
const last=()=>prefs.last[prefs.host];
const resume=()=>pageURL(last()?.url)?.href || home();
let recoveredStream=null,storedPosition='';
let direct=null,streamID=0,inputMode='site',lastTick=0,waitSeconds=0;
let heights=null,requestedHeight=0,pipSupport=null,storageError=false,clearing=false;
let popups=0;
const hiddenByFrame=new Map();
const attemptsByFrame=new Map();
let installation=null,backupError=false;
const filterStatus=()=>!prefs.block?t('off'):filter===null?t('sitesOn'):
  filter.core&&filter.hosts?t('rulesOn'):filter.core||filter.hosts?t('partialRules'):t('rulesFailed');
const seconds=x=>Number.isFinite(x)&&x>=0&&x<31536000?x:0;
function bookmarkURL(u){
  if(!u||u.pathname.length>900||u.pathname==='/'||/^\/(login|register|account|user|reset|password|auth|oauth|session|token|callback)(\/|\.|$)/i.test(u.pathname))return '';
  const hash=u.hash.length<=100 && /^#t:\d+(?:-[a-z]:\d+)*$/i.test(u.hash)?u.hash:'';
  return u.origin+u.pathname+hash;
}
function parseSettings(raw){
  if(typeof raw!=='string'||raw.length>64000)return {};
  let p;
  try{p=JSON.parse(raw)}catch{return {}}
  return Array.isArray(p?.hosts)&&p.hosts.length<=15?p:{};
}
function readPreferences(p){
  const out=defaults();
  if(!p.hosts)return out;
  out.hosts=[...new Set(p.hosts.filter(h=>h && parseSite(h)===h))];
  if(out.hosts.includes(p.host))out.host=p.host;
  for(const k of ['remember','auto','block','pipAuto','backup','zoom','covers','coverData','winter'])if(typeof p[k]==='boolean')out[k]=p[k];
  // Legacy settings predate language and network profiles.
  if(p.language===undefined||['ru','en'].includes(p.language))out.language=p.language||'ru';
  if(p.wifi===undefined||['adsl','fast','normal','unstable','save'].includes(p.wifi))out.wifi=p.wifi||'adsl';
  if([1000000,1500000,2000000,3000000].includes(p.limit))out.limit=p.limit;
  if(out.remember){
    for(const host of out.hosts){
      const entry=p.last?.[host], u=httpsURL(entry?.url);
      if(u?.hostname!==host || !bookmarkURL(u))continue;
      out.last[host]={url:bookmarkURL(u),episode:episodeID(entry.episode),pos:seconds(entry.pos),duration:seconds(entry.duration)};
    }
    const url=stableURL(p.pinned?.url);
    if(url)out.pinned={url,time:seconds(p.pinned.time),fromPage:p.pinned.fromPage===true};
  }
  return out;
}
function sameVideoOptions(v,u){
  if(!Array.isArray(v?.choices))return [];
  const valid=v.choices.slice(0,12).filter(opt=>Number.isInteger(opt?.height)&&opt.height>=144&&opt.height<=4320&&
    httpsURL(opt.url)?.origin===u.origin && opt.url.length<=2048);
  return valid.length>1 && valid.some(opt=>opt.url===u.href)?valid:[];
}
function stableURL(text){
  const u=httpsURL(text);
  return u && u.href.length<=1200 && !u.href.includes('?') && !u.hash &&
    /\.(m3u8|mp4|m4v|mov)$/i.test(u.pathname) ? u.href : '';
}
function forgetStream(){
  if(prefs.pinned){delete prefs.pinned;save()}
}
const candidate=()=>!direct && media && Date.now()-updated<4200 && httpsURL(media.direct);
let selectedVideo=null;
function switchPlayer(url,fromPage){
  Library.begin();
  const u=httpsURL(url);
  if(!u)return;
  u.hash='';
  if(prefs.pinned?.url!==u.href)forgetStream();
  const choices=fromPage?sameVideoOptions(media,u):[];
  if(!fromPage)Usage.start();
  direct={url:u.href,host:u.hostname,title:fromPage?pageTitle:'',time:fromPage?seconds(media.pos):0,fromPage,episode,failed:false,choices};
  requestedHeight=0;
  startStream();
}
// Use only an existing, permanent bookmark. Signed stream URLs stay in memory.
function checkpointForStream(){
  if(!prefs.remember||direct?.noProgress||libraryNotice==='libraryDamaged')return;
  const entry=currentLibraryEntry();
  if(!entry||Library.suppressed(entry))return;
  const {kind,url,episode=''}=entry;
  if(kind==='site'&&(!direct.fromPage||last()?.url!==url||last().episode!==episode))return;
  return {kind,url,episode};
}
function restorePosition(raw){
  if(!raw||libraryNotice==='libraryDamaged')return;
  try{
    const data=JSON.parse(raw);
    const url=httpsURL(data?.url);
    if(!prefs.remember||!url||!seconds(data.pos)||!seconds(data.duration)||data.pos>data.duration||
      !Number.isFinite(data.time)||data.time<=0||data.episode!==episodeID(data.episode))return;
    const video=data.kind==='video';
    const saved=video?prefs.pinned:prefs.last[url.hostname];
    if(!saved||saved.url!==data.url||(!video&&(data.kind!=='site'||saved.episode!==data.episode)))return;
    const watched=finished(data.pos,data.duration,video?10:15);
    const pos=watched?0:Math.floor(data.pos);
    if(!Library.restorePosition(data,pos,watched))return;
    if(video)saved.time=pos;
    else{saved.pos=pos;saved.duration=Math.floor(data.duration)}
    save(true);
  }catch{
    // An unreadable transient checkpoint must not reset the library.
  }finally{post('checkpointConsumed',{snapshot:raw})}
}
function reconnectStream(state){
  const u=httpsURL(state?.url);
  if(!u||u.hostname!==state.host||!Number.isSafeInteger(state.id)||state.id<=0)return false;
  const page=httpsURL(state.pageURL);
  const fromPage=!!(state.fromPage&&page&&page.hostname===state.siteHost&&prefs.hosts.includes(state.siteHost));
  if(fromPage){prefs.host=state.siteHost;openURL=page.href}
  streamID=state.id;
  direct={url:u.href,host:u.hostname,time:seconds(state.time),fromPage,failed:false,
    episode:episodeID(state.episode),choices:[],noProgress:!!state.noProgress};
  opened=true;loading=false;
  requestedHeight=Number.isInteger(state.quality)?state.quality:prefs.player.height;
  playerTotal=Number.isFinite(state.bytes)?Math.max(0,state.bytes):0;
  Adaptive.reset();
  show('watch');refresh();
  return true;
}
function startStream(){
  resumeRequest=null;
  const stream=direct;
  if(!stream)return;
  reset();opened=false;loading=false;
  if(!net.allowed){post('stop');show('gate');return}
  stream.failed=false;opened=loading=true;
  heights=null;pipSupport=null;
  Adaptive.reset();bufferGoal=playerTotal=0;
  waitSeconds=lastTick=0;
  post('pip',{auto:prefs.pipAuto});
  const preload=prefs.wifi!=='save'&&net.kind==='wifi'&&!net.costly&&!net.limited?prefs.comfort.preload:0;
  const checkpoint=checkpointForStream();
  const source=stream.fromPage?{fromPage:true,siteHost:prefs.host,pageURL:bookmarkURL(pageURL(openURL))||home(),episode:stream.episode||''}:{};
  post('stream',{...source,...(stream.noProgress?{noProgress:true}:{}),...(checkpoint?{checkpoint}:{}),...(preload?{preload}:{}),url:stream.url,host:stream.host,id:++streamID,time:stream.time,limit:prefs.limit,wifi:prefs.wifi});
  PlayerTools.start();
  record(()=>t('playerOpened'));show('watch');refresh();
}
function streamFailure(){
  if(!direct)return;
  direct.failed=true;loading=false;opened=false;
  failure=()=>t('streamFailure');
  record(()=>t('streamUnavailable'));show('error');
}
function streamSample(v){
  if(!direct || v.id!==streamID || !opened)return;
  loading=false;
  const now=Date.now();
  if(lastTick && media?.stalled)waitSeconds+=Math.min(2,(now-lastTick)/1000);
  if(media && !media.stalled && v.stalled)record(()=>t('waiting'));
  if(Number.isFinite(v.bytes)&&v.bytes>playerTotal){
    Traffic.player(v.bytes-playerTotal);Usage.bytes(v.bytes-playerTotal,true);playerTotal=v.bytes;
  }
  const goal=Adaptive.update(v,net,prefs.wifi,now);
  const cap=Adaptive.cap();
  if(goal!==bufferGoal||cap!==direct.cap){
    bufferGoal=goal;direct.cap=cap;post('buffer',{id:streamID,seconds:goal,cap});
  }
  lastTick=updated=now;
  media={...v,wait:Math.round(waitSeconds*10)/10};
  PlayerTools.sample(media);Usage.sample(media,true);
  samples.push(v.buffer);if(samples.length>60)samples.shift();
  if(v.pos>0)direct.time=v.pos;
  let changed=false;
  const current=currentLibraryEntry();
  if(direct.noProgress||(current&&Library.suppressed(current))){refresh();return}
  if(prefs.pinned && prefs.pinned.url===direct.url && v.duration>0 && v.pos>0){
    const position=!finished(v.pos,v.duration,10)?Math.floor(v.pos):0;
    if(Math.abs(prefs.pinned.time-position)>=5){prefs.pinned.time=position;changed=true}
  }
  if(direct.fromPage && prefs.remember && last() && pageURL(openURL)?.pathname===pageURL(last().url)?.pathname &&
     (!last().episode||last().episode===direct.episode) && v.duration>300 && v.pos>=10){
    const pos=!finished(v.pos,v.duration,15)?Math.floor(v.pos):0;
    if(Math.abs(last().pos-pos)>=5){last().pos=pos;last().duration=v.duration;changed=true}
  }
  if(changed){save(true);saveProgress()}
  refresh();
}
function returnToSite(){
  PlayerTools.stop();
  forgetStream();
  if(direct?.fromPage){openPage(openURL||resume(),queueResume(last()));return}
  post('stop');direct=null;opened=loading=false;reset();show('sites');refresh();
}
function reopen(){
  if(direct)startStream();
  else if(prefs.host){
    const request=resumeRequest&&{...resumeRequest,until:Date.now()+120000};
    openPage(openURL||resume(),request,true);
  }
  else show('sites');
}
function record(s){historyLog.unshift([stamp(),s]);historyLog.length=Math.min(historyLog.length,12)}
function reset(){
  popups=0;hiddenByFrame.clear();attemptsByFrame.clear();
  committed=false;media=null;timing=null;status=0;failure=warning=episode=tracked='';
  previous=null;samples=[];updated=0;
}
function queueResume(entry){
  if(!prefs.remember||!entry||entry.pos<=10||!entry.duration)return null;
  return {...entry,until:Date.now()+120000};
}
function openPage(url,request=null,reconnecting=false){
  PlayerTools.stop();
  if(!reconnecting)Usage.start();
  if(!prefs.host){show('sites');return}
  forgetStream();
  direct=null;
  resumeRequest=request;
  pagePoster=pageType=pageTitle='';openURL=pageURL(url)?.href||home();
  if(!net.allowed){post('stop');opened=loading=false;reset();show('gate');return}
  reset();loading=true;opened=true;filter=null;
  post('open',{url:openURL,host:prefs.host,block:prefs.block,
    loginHints:prefs.sources?.items[prefs.host]?.loginHints===true,privateMode:prefs.sources?.items[prefs.host]?.privateMode===true,adapter:Sources.adapter(prefs.host)});
  show('watch');
  refresh();
}
function remember(raw){
  const u=pageURL(raw);
  if(!u || !prefs.remember || status>=400 || !committed)return;
  // Discard search, credentials and arbitrary tokens. Preserve only recognised episode fragments.
  if(!/\/[^/]+\.html$/i.test(u.pathname) && !(media?.duration>300))return;
  const url=bookmarkURL(u);
  if(!url)return;
  if(ignoredEntry===entryKey(url,episode)||Library.suppressed({kind:'site',url,episode}))return;
  if(episode)ignoredEntry='';
  const old=last();
  if(old?.episode && episode && old.episode!==episode && new URL(old.url).pathname===u.pathname &&
     (!media || media.paused || media.pos<10)){
    previous=null;
    return;
  }
  if(old?.url!==url || (episode && episode!==old?.episode)){
    const same=old && new URL(old.url).pathname===u.pathname && (!episode||!old.episode||episode===old.episode);
    prefs.last[prefs.host]={url,episode:episode|| (same?old.episode:''),pos:same?old.pos:0,duration:same?old.duration:0};
    save();
  }
  if(!tracked || tracked!==url+'|'+episode){
    tracked=url+'|'+episode;
    previous=last().pos>10?{...last()}:null;
  }
  if(media && media.duration>300 && media.pos>=10){
    const position=!finished(media.pos,media.duration,15)?Math.floor(media.pos):0;
    if(Math.abs(position-last().pos)<5)return;
    if(previous && media.pos>=previous.pos-3)previous=null;
    // Preserve a bookmark while the site is still starting a video at 00:00.
    if(previous && media.pos<45 && previous.pos>60)return;
    last().pos=position;
    last().duration=media.duration;save(true);saveProgress();
  }
}
function onSample({frame:v,top,url}){
  if(direct || !opened || !committed || !v || typeof v.id!=='string'||v.id.length>48)return;
  for(const key of ['bytes','hiddenSizes','resources','height','wait','buffer','duration','pos','stalls','mediaError']){
    if(v[key]!==undefined && (!Number.isFinite(v[key]) || v[key]<0))return;
  }
  if(v.video && !['pos','buffer','duration','stalls','wait'].every(k=>Number.isFinite(v[k])))return;
  if(prefs.block && Number.isSafeInteger(v.ads) && v.ads>0 && typeof v.frame==='string' && v.frame.length<=48 &&
    (hiddenByFrame.has(v.frame)||hiddenByFrame.size<128))hiddenByFrame.set(v.frame,v.ads);
  if(prefs.block && Number.isSafeInteger(v.adAttempts) && v.adAttempts>0 && typeof v.frame==='string' && v.frame.length<=48 &&
    (attemptsByFrame.has(v.frame)||attemptsByFrame.size<128))attemptsByFrame.set(v.frame,v.adAttempts);
  if(v.bytes>0){Traffic.web(v.bytes);Usage.bytes(v.bytes,false)}
  bytes+=v.bytes??0; if(net.costly)cellBytes+=v.bytes??0;
  count+=v.resources??0;missing+=v.hiddenSizes??0;
  if(top){
    if(typeof v.title==='string')pageTitle=v.title.slice(0,120);
    pagePoster=Posters.clean(v.poster,url);
    pageType=['movie','series'].includes(v.kind)?v.kind:'';
    if(Array.isArray(v.timing) && v.timing.length===4 && v.timing.every(Number.isFinite))timing=v.timing;
    if(episode && episodeID(v.episode)!==episode){media=null;samples=[]}
    episode=episodeID(v.episode);
    if(pageURL(url))openURL=url;
  }
  if(v.video && (!media || media.id===v.id || Date.now()-updated>3200 ||
     (!v.paused && (media.paused || v.duration>media.duration)))){
    if(media?.id!==v.id){samples=[];record(()=>t('found'))}
    if(v.stalled && !media?.stalled)record(()=>t('stalled')+v.buffer+t('sec'));
    if(!v.stalled && media?.stalled)record(()=>t('resumed'));
    if(v.mediaError && !media?.mediaError)record(()=>t('videoError')+v.mediaError);
    media=v;Usage.sample(v,false);updated=Date.now();samples.push(v.buffer);if(samples.length>60)samples.shift();
  }
  if(resumeRequest && media && !media.paused && media.duration>0){
    const req=resumeRequest, url=bookmarkURL(pageURL(openURL));
    if(Date.now()>req.until || !prefs.remember)resumeRequest=null;
    else if(url && entryKey(url,episode)===entryKey(req.url,req.episode) && Math.abs(media.duration-req.duration)<4){
      resumeRequest=null;
      if(media.pos<req.pos-3 && req.pos<media.duration-1)post('command',{action:'seek',id:media.id,time:Math.max(1,req.pos-prefs.comfort.rewind)});
    }
  }
  if(top || media?.id===v.id)remember(openURL);
  if(top || media===v || mode==='stats')refresh();
}
function onPath(v){
  const old=net;
  net=v;
  Updates.path();Posters.schedule();
  if(old.kind!==net.kind||old.limited!==net.limited||old.costly!==net.costly){
    Adaptive.reset();bufferGoal=0;
    if(direct&&opened)post('buffer',{id:streamID,seconds:0});
  }
  if(old.kind!==v.kind || old.allowed!==v.allowed){
    baseline=packetTotals=rate=null;
    record(()=>networkName(v.kind));
  }
  if(v.kind==='wait')return;
  if(!direct && !prefs.host){if(mode==='wait')show('library');return}
  if(mode==='wait' && !prefs.auto){show('library');return}
  if(v.costly && !v.allowed){
    if(opened){
      if(!direct){
        const entry=currentLibraryEntry();
        if(entry && media && media.duration>300 && media.pos>=10 && media.pos<media.duration-15){
          entry.pos=media.pos;entry.duration=media.duration;
        }
        if(!resumeRequest)resumeRequest=queueResume(entry);
        openURL=entry?.url||bookmarkURL(pageURL(openURL))||home();
      }
      opened=loading=false;reset();
    }
    if(!['sites','library','traffic','updates'].includes(mode) && !(mode==='settings'&&!v.loaded&&!old.allowed))show('gate');
    else refresh();
  }else if(!v.allowed){
    // A disconnect during rule preparation leaves no live web view to resume.
    if(opened && loading && (v.loaded===false || v.loaded===0)){
      opened=loading=false;
      reset();
    }
    if(!opened && !['sites','settings','library','traffic','updates'].includes(mode))show('gate');
    else refresh();
  }else if(!opened && ['wait','stay','gate'].includes(mode)){
    reopen();
  }else refresh();
}
window.receive=({type,value:v})=>{
  if(clearing && !['cleared','clearUnavailable','path','init'].includes(type))return;
  if(direct && ['start','page','finish','http','blocked','error','sample','filter'].includes(type))return;
  switch(type){
    case 'posterResult':Posters.receive(v);return;
    case 'probeResult':Sources.receive(v);return;
    case 'updateResult':Updates.receive(v);return;
    case 'streamRecovered':recoveredStream=v;return;
    case 'playbackPosition':restorePosition(v);return;
    case 'stores':
      storedPosition=v.playbackPosition||'';
      libraryCopy=v.mirrored?v.library:(v.libraryCopy||'');libraryUnavailable=v.libraryUnavailable===true;
      updateState=v.updates||'';libraryState=v.library;trafficState=v.traffic;return;
    case 'init':
      const stored=parseSettings(v);
      prefs=readPreferences(stored);
      backupSnapshot='';
      language=prefs.language;
      Sources.init(stored);Posters.reset();
      PlayerTools.init(stored);Usage.init(stored);
      Updates.init(updateState);updateState='';
      libraryNotice=Library.init(libraryState,libraryCopy,libraryUnavailable)||'';
      libraryCopy='';libraryUnavailable=false;
      Traffic.init(trafficState);
      libraryState=trafficState='';
      post('zoom',{enabled:prefs.zoom});
      renderChrome();
      restorePosition(storedPosition);storedPosition='';
      const live=recoveredStream;recoveredStream=null;
      if(reconnectStream(live))return;
      const primary=Sources.primary();
      if(primary)prefs.host=primary;
      openURL=primary?home():resume();
      if(prefs.remember && prefs.pinned && stableURL(prefs.pinned.url)){
        const saved=prefs.pinned;
        direct={url:saved.url,host:new URL(saved.url).hostname,time:saved.time||0,
          fromPage:!!(saved.fromPage && prefs.host && last()),episode:last()?.episode||'',failed:false};
      }
      if((!prefs.host&&!direct)||!prefs.auto)show('library');return;
    case 'sleepEnded':PlayerTools.receive(v);return;
    case 'variants':
      if(!opened || !direct || v.id!==streamID || !Array.isArray(v.sizes))return;
      heights=[...new Set(v.sizes.map(size=>size.height).filter(h=>Number.isInteger(h)&&h>=144&&h<=4320))].sort((a,b)=>a-b);
      if(requestedHeight && heights.length>1){
        requestedHeight=heights.filter(h=>h<=requestedHeight).at(-1)||heights[0];
        post('quality',{id:streamID,height:requestedHeight});
      }
      else requestedHeight=0;
      if(mode==='quality')render();
      refresh();return;
    case 'pipSupport':pipSupport=!!v;return;
    case 'restore':if(direct&&v===streamID&&opened)show('watch');return;
    case 'installation':installation=v;if(mode==='settings')render();return;
    case 'backupResult':
      if(!v)backupSnapshot='';
      if(backupError!==!v){backupError=!v;if(mode==='settings')render()}
      return;
    case 'storageError':storageError=true;if(mode==='settings')render();return;
    case 'clearUnavailable':
      if(clearing){clearing=false;storageError=true;show('settings')}
      return;
    case 'cleared':
      if(!clearing)return;
      resumeRequest=null;clearing=false;storageError=!v;backupError=false;
      if(installation)installation={bundle:installation.bundle};
      backupSnapshot=libraryNotice='';
      prefs=defaults();language=prefs.language;inputMode='site';
      direct=null;opened=loading=false;openURL='';historyLog=[];filter=null;
      baseline=packetTotals=rate=null;bytes=cellBytes=count=missing=0;requestedHeight=0;heights=null;pipSupport=null;
      Sources.init({});Posters.reset();PlayerTools.stop();PlayerTools.init({});Usage.reset();
      resetNavigation();Updates.reset();Library.reset();Traffic.reset();reset();renderChrome();show('library');return;
    case 'streamSample':streamSample(v);return;
    case 'streamError':if(opened && v===streamID)streamFailure();return;
    case 'path':if(clearing){net=v;return}onPath(v);return;
    case 'counters':counters(v);if(mode==='stats')render();return;
    case 'filter':filter=typeof v==='object'&&v?v:{core:!!v,hosts:!!v};if(mode==='settings')render();break;
    case 'popup':if(!direct && prefs.block)popups++;break;
    case 'start':Library.begin();pagePoster=pageType=pageTitle=ignoredEntry='';reset();loading=true;break;
    case 'page':
      if(!opened)return;
      committed=true;
      if(pageURL(v))openURL=v;
      remember(v);break;
    case 'finish':
      loading=false;remember(v);break;
    case 'http':
      status=v;record(()=>t('http')+v);
      if(v>=400){failure=()=>'HTTP '+v+' · '+(v===403?t('denied'):v===404?t('missing'):v>=500?t('serverError'):t('pageFailure'));show('error')}
      break;
    case 'blocked':
      warning=()=>t('blocked')+(v?' · '+v:'');
      record(warning);if(!committed){failure=warning;show('error')}break;
    case 'error':
      if(!net.allowed && v.code===-1009){
        opened=loading=false;post('stop');show('gate');return;
      }
      loading=false;
      failure=()=>({0:t('tabClosed'),[-1001]:t('timeout'),[-1003]:t('dnsError'),[-1009]:t('noInternet'),[-1200]:t('tlsError')})[v.code]||t('pageFailure')+' ('+v.code+')';
      record(()=>t('error')+v.code);
      if(mode==='watch')show('error');break;
    case 'sample':onSample(v);return;
  }
  refresh();
};
function updateCandidate(){
  const u=candidate();
  if($('playButton').hidden!==!u)$('playButton').hidden=!u;
  const node=$('detected');
  if(node && mode==='settings'){
    const host=u?.hostname||'';
    if(node.dataset.host!==host){
      node.dataset.host=host;
      node.innerHTML=u?item('player','play',t('openNative'),host):'';
    }
  }
}
function refresh(){
  document.body.classList.toggle('loading',!!loading);
  if(media && Date.now()-updated>4200){media=null;samples=[]}
  updateCandidate();
  const nav=$('nav'), player=direct?'native':'web';
  if(nav.dataset.player!==player){
    nav.dataset.player=player;
    for(const id of ['home','reload'])nav.querySelector('[data-do="'+id+'"]').hidden=!!direct;
    for(const id of ['wide','quality'])nav.querySelector('[data-do="'+id+'"]').hidden=!direct;
  }
  const label=qualityLabel();
  if($('qualityLabel').textContent!==label){
    $('qualityLabel').textContent=label;
    $('qualityLabel').parentElement.setAttribute('aria-label',t('quality')+' · '+label);
  }
  const el=$('signal');
  const danger=!net.allowed || media?.stalled || (media && media.buffer<3 && !media.paused);
  el.classList.toggle('amber',!!danger);
  const summary=net.kind==='off'?t('offline'):media?Math.round(media.buffer)+t('sec'):loading?t('loading'):net.kind==='wifi'?'Wi-Fi':net.kind==='cell'?t('cellShort'):t('network');
  if(el.dataset.kind!==net.kind){
    el.dataset.kind=net.kind;
    el.innerHTML=icon(net.kind,18)+'<span></span>';
  }
  const signalLabel=t('stats')+' · '+(media?t('buffer')+' · ':'')+summary;
  if(el.lastElementChild.textContent!==summary)el.lastElementChild.textContent=summary;
  if(el.getAttribute('aria-label')!==signalLabel)el.setAttribute('aria-label',signalLabel);
  if(mode==='stats'||mode==='gate'||mode==='error')render();
  else if(mode==='quality' && $('actual') && $('actual').textContent!==actualQuality())$('actual').textContent=actualQuality();
}
function actualQuality(){return media?.height?Math.round(media.height)+'p':'—'}
function qualityLabel(){
  if(!direct)return t('auto');
  const exact=direct.choices?.find(opt=>opt.url===direct.url);
  if(heights?.length>1)return requestedHeight?requestedHeight+'p':t('autoShort');
  return exact?exact.height+'p':media?.height?actualQuality():t('autoShort');
}
function qualityPanel(){
  const choices=direct?.choices||[];
  const now=`<div class="card hero"><div class="spread"><span>${t('actual')}</span><strong id="actual" class="big a">${actualQuality()}</strong></div><p class="break">${safe(sourceHost())}</p></div>`;
  let list='',hint=t('oneQuality');
  if(heights?.length>1){
    hint=t('adaptiveHint');
    list=[0,...heights].map(h=>item('height-'+h,requestedHeight===h?'check':'quality',h?h+'p':t('auto'),h?t('maxQuality'):t('autoQuality'),'')).join('');
  }else if(choices.length>1){
    hint=t('sourceHint');
    list=choices.map((opt,i)=>item('source-'+i,direct.url===opt.url?'check':'quality',opt.height+'p',direct.host,'')).join('');
  }else if(!heights && loading)hint=t('readingQuality');
  return `<h1>${t('quality')}</h1>${now}${list?'<div class="card list">'+list+'</div>':''}<p class="hint">${hint}</p>
    ${net.costly&&prefs.limit?'<p class="warning">'+t('meteredLimit')+bitrate(prefs.limit)+'</p>':''}
    ${button('close',t('goBack'),'secondary','back')}`;
}
function chart(){
  if(samples.length<2)return '<p>'+t('chartPending')+'</p>';
  const peak=Math.max(25,...samples),x=i=>300-(samples.length-i-1)*300/59;
  const d=samples.map((s,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+(74-70*s/peak).toFixed(1)).join(' ');
  return `<svg class="chart" viewBox="0 0 300 80" preserveAspectRatio="none" aria-label="${t('chartLabel')}"><defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#70e6c1" stop-opacity=".35"/><stop offset="1" stop-color="#70e6c1" stop-opacity="0"/></linearGradient></defs><path d="M0 4H300M0 39H300M0 74H300" stroke="#ffffff20" stroke-dasharray="3 4"/><path d="${d}L300 78H${x(0)}Z" fill="url(#fill)"/><path d="${d}" stroke="#70e6c1" stroke-width="2.5" stroke-linejoin="round" fill="none"/></svg>`;
}
function profiles(){
  return [['fast',t('fast'),t('fastHint')],['normal',words('Обычный Wi-Fi','Balanced Wi-Fi'),words('Цель 20–40 с','20–40 s target')],
    ['adsl',t('slow'),words('Буфер 45–90 с при нехватке скорости','45–90 s when bandwidth drops')],
    ['unstable',words('Нестабильная сеть','Unstable network'),words('Цель 60–120 с','60–120 s target')],
    ['save',words('Экономия трафика','Data saver'),words('Короткий буфер, до 1,5 Мбит/с для HLS','Short buffer, 1.5 Mbps HLS target')]];
}
function preloadPanel(){
  return '<div class="kicker">'+words('Запас перед стартом','Buffer before playback')+'</div><div class="segmented">'+
    [0,15,30,60,90].map(n=>button('preload-'+n,n?n+t('sec'):words('Выкл.','Off'),prefs.comfort.preload===n?'active':'')).join('')+
    '</div><p class="hint">'+words('При следующем запуске видео по обычному Wi-Fi. Ожидание до 30 секунд. Фактический запас зависит от плеера.','Next video on unmetered Wi-Fi. Waits up to 30 seconds. The player may buffer less.')+'</p><div class="card list">'+
    item('adapt-rate','quality',words('Адаптация HLS','Adaptive HLS'),words('Снижать битрейт при нехватке запаса','Lower bitrate when the buffer runs low'),prefs.comfort.adapt)+'</div>';
}
function diagnosis(){
  if(net.kind==='off')return t('disconnected');
  if(failure)return failure();
  const reason=Usage.diagnosis();if(reason)return reason;
  if(direct&&!media)return loading?t('connecting'):t('waitNative');
  if(media?.mediaError)return ['',t('interrupted'),t('mediaNetwork'),t('decode'),t('unsupported')][media.mediaError];
  if(!media)return loading?t('waitPage'):t('noVideo');
  if(media.note && Object.hasOwn(strings,media.note))return t(media.note,{buffer:media.buffer,target:media.target});
  if(direct&&Adaptive.risk())return words('Буфер сокращается. Возможна остановка через ','Buffer shrinking. Playback may stall in ')+Adaptive.risk()+t('sec');
  if(media.stalled)return media.buffer<2?t('lowStall'):t('fullStall');
  if(media.paused)return t('paused');
  if(samples.length>=6 && samples.at(-6)-media.buffer>=3 && media.buffer<10)return t('shrinking');
  if(media.buffer<3)return t('lowBuffer');
  return t('playing');
}
function stats(){
  const m=media,times=timing||[];
  const p=baseline&&performance.now()-baseline.now<6500?packetTotals:null;
  const metric=(value,title)=>`<div><span class="num">${safe(value)}</span><small>${title}</small></div>`;
  const canSeek=previous && m && Math.abs(m.duration-previous.duration)<4 && m.pos<previous.pos-3;
  return `<h1>${t('stats')}</h1>
  <div class="spread"><b class="pill">${icon(net.kind,18)}${networkName(net.kind)}${net.limited?t('lowData'):''}</b><span class="small break">${safe(sourceHost())}</span></div>
  <div class="card hero"><div class="spread"><span>${t('buffer')}</span><span class="small">${t('duration')}</span></div>
  <div class="big a">${m?m.buffer.toFixed(1)+t('sec'):'—'}</div>${chart()}
  <div class="stats">${metric(m?.height?m.height+'p':'—',t('height'))}${metric(m?m.stalls:'—',t('stalls'))}${metric(m?m.wait+t('sec'):'—',t('waitingTime'))}</div></div>
  <p class="hint">${safe(diagnosis())}</p>
  ${!direct&&m&&net.kind==='wifi'&&!net.costly&&net.allowed?button('fill',t('fill',{target:fillTarget()}),'secondary','pause'):''}
  ${candidate()?button('player',t('openNative'),'primary','play'):''}
  ${canSeek?button('seek',t('resumeAt')+clock(previous.pos),'primary','clock'):''}
  ${direct?'':`<div class="kicker">${t('ads')}</div><div class="card list">
    ${row(t('netRules'),filterStatus())}${row(t('hiddenAds'),[...hiddenByFrame.values()].reduce((a,b)=>a+b,0))}
    ${row(t('popupCount'),popups)}${row(t('adAttempts'),[...attemptsByFrame.values()].reduce((a,b)=>a+b,0))}</div><p class="hint">${t('adStatsHint')}</p>`}
  ${direct?`<div class="kicker">${t('native')}</div><div class="card list">
  ${row(t('playerBytes'),size(m?.bytes))}${row(t('variant'),bitrate(m?.peak))}${row(t('speed'),bitrate(m?.rate))}${row(t('target'),nativeTarget())}</div>
  <p class="hint">${t('playerLog')}</p>`:`<div class="kicker">${t('pageTiming')}</div><div class="card list">
  ${row(t('response'),status?'HTTP '+status:'—')}${row('DNS',ms(times[0]))}${row(t('tls'),ms(times[1]))}${row(t('ttfb'),ms(times[2]))}${row(t('fullLoad'),ms(times[3]))}</div>
  <p class="hint">${t('pageHint')}</p>`}
  <div class="kicker">${t('interface')} · ${networkName(net.kind)}</div>
  <div class="card list">${row(t('rx'),p?rate+t('mbps'):'—')}${row(t('traffic'),p?zeroTraffic(p.rx)+' / '+zeroTraffic(p.tx):'—')}${row(t('packets'),p?p.in+' / '+p.out:'—')}${row(t('errors'),p?p.errors+' / '+p.drops:'—')}</div>
  <p class="hint">${t('deviceHint')}</p>
  ${direct?'':`<div class="kicker">${t('pages')}</div><div class="card list">${row(t('visible'),size(bytes))}${row(t('meteredBytes'),size(cellBytes))}${row(t('unknownSize'),missing+t('of')+count)}</div>
  <p class="hint">${t('webHint')}</p>`}
  ${Usage.stats()}
  ${item('traffic','other',trafficName())}
  <div class="kicker">${t('events')}</div><div class="card list" id="changes">${historyLog.map(([time,s])=>row(safe(s()),time)).join('')}</div>
  ${button('settings',t('settings'),'secondary','menu')}`;
}
function sources(){
  const video=inputMode==='video';
  const saved=Sources.list();
  const examples=catalog.map(({host,name},i)=>Sources.hidden(host)?'':button('pick-'+i,
    `<span class="badge b${i}">${name[0]}</span><span>${name}<small>${host}</small></span>${icon('next',18)}`,'row')).join('');
  return `<h1>${t('sources')}</h1>
  ${storageError?'<div class="warning">'+t('storageError')+'</div>':''}
  ${prefs.pinned && direct?`<div class="card list">${item('pinned','play',t('resumeStream'),direct.host+' · '+clock(direct.time))}</div>`:''}
  <div class="card source"><div class="segmented">
  ${button('webTab',t('site'),video?'':'active','globe',' aria-pressed="'+!video+'"')}${button('videoTab',t('link'),video?'active':'','play',' aria-pressed="'+video+'"')}</div>
  <input id="domain" maxlength="8192" aria-describedby="invalid" enterkeyhint="go" aria-label="${video?t('videoLink'):t('siteLink')}" type="url" placeholder="${video?'https://…/video.m3u8':t('address')}" autocorrect="off" autocapitalize="none" autocomplete="off" spellcheck="false">
  <p id="invalid" role="alert" class="danger"></p>
  ${button('add',video?t('openNative'):t('openSite'),'primary',video?'play':'next')}
  <p>${video?t('formats'):t('enterSite')}</p></div>
  ${saved?`<div class="kicker">${t('saved')}</div><div class="card list">${saved}</div>`:''}
  ${examples&&!video?`<div class="kicker">${saved?t('moreSites'):t('pickSite')}</div><div class="card list">${examples}</div>`:''}
  ${video?'':button('extra-sites',prefs.extraSites?words('Скрыть дополнительные сайты','Hide additional sites'):words('Показать дополнительные сайты','Show additional sites'),'secondary','shield')}
  <p class="hint">${video?t('useSite'):t('sitesHint')}</p>`;
}
function render(){
  const back=clearing||mode==='gate'||mode==='wait'||(mode==='library'&&!opened&&!direct);
  $('close').style.visibility=back?'hidden':'visible';
  if(mode!=='resumeChoice')resumeChoice=null;
  if(mode==='watch'){$('content').replaceChildren();return}
  const message=(ico,title,body,actions)=>`<div class="focus"><div class="emblem">${icon(ico,34)}</div><h1>${safe(title)}</h1><p>${safe(body)}</p>${actions}</div>`;
  const sites=button('sites',t('pick'),'secondary','globe');
  let html='';
  if(mode==='resumeChoice'&&resumeChoice)html=message('play',words('Продолжить просмотр?','Resume playback?'),resumeChoice.title||new URL(resumeChoice.url).hostname,
    button('choice-resume',t('resumeAt')+clock(resumeChoice.pos),'primary')+button('choice-start',words('С начала','From the beginning'))+button('close',t('cancel')));
  else if(mode==='sourceEdit')html=Sources.render();
  else if(mode==='playerTools')html=PlayerTools.render();
  else if(mode==='usage')html=Usage.render();
  else if(mode==='updates')html=Updates.render();
  else if(mode==='library')html=Library.render();
  else if(mode==='traffic')html=Traffic.render();
  else if(mode==='stats')html=stats();
  else if(mode==='quality')html=qualityPanel();
  else if(mode==='erase')html=message('shield',t('erase'),t('confirmErase'),clearing?'<p>'+t('erasing')+'</p>':
    button('confirmErase',t('eraseNow'),'secondary danger','trash')+button('settings',t('cancel')));
  else if(mode==='gate'){
    const mobile=net.kind==='cell';
    html=net.costly?message(net.kind,mobile?t('allowCell'):t('meteredTitle'),
      t('stopped')+sourceHost()+t('permitHint'),
      button('permit',t('permit'),'primary')+button('stay',t('stay'))+sites):
      message('off',t('noConnection'),t('willOpen')+sourceHost()+t('reconnectHint'),sites+button('stats',t('stats')));
  }else if(mode==='stay')html=message('wifi',t('waitWifi'),t('wifiHint'),button('permit',t('allowNow'))+sites);
  else if(mode==='error')html=message('globe',sourceHost(),failure?failure():t('pageFailure'),
    (direct?.fromPage?button('return',t('return'),'primary','back'):'')+
    button('reload',t('retry'),direct?.fromPage?'secondary':'primary','reload')+sites+button('stats',t('stats'))+button('settings',t('settings')));
  else if(mode==='sites')html=sources();
  else if(mode==='extraSites')html=message('shield',words('Дополнительные сайты','Additional sites'),words('Rezka, HDRezka и KinoGo могут содержать нелицензированные материалы, рекламу и опасные ссылки. «Кадр» не контролирует эти сайты. Вы отвечаете за соблюдение закона и решаете, доверять ли им.','Rezka, HDRezka and KinoGo may contain unlicensed content, ads and unsafe links. Kadr does not control these sites. You decide whether to trust them and are responsible for following local law.'),button('extra-confirm',words('Показать сайты','Show sites'),'primary')+button('extra-cancel',t('cancel')));
  else if(mode==='player'){
    const u=candidate();
    selectedVideo=u?{url:u.href,id:media.id}:null;
    html=u?message('play',t('confirm'),u.hostname+' · '+clock(media.pos)+t('handoff'),
      button('startPlayer',t('continue'),'primary','play')+button('close',t('staySite'))):
      message('globe',t('noLink'),t('replay'),button('close',t('goBack')));
  }else if(mode==='language'||mode==='wifi'){
    const picker=mode==='language';
    const choices=picker?[['ru','Русский',''],['en','English','']]:
      profiles();
    html='<h1>'+t(picker?'language':'wifiProfile')+'</h1><div class="card list">'+
      choices.map(([value,label,hint])=>item('set-'+value,prefs[mode]===value?'check':picker?'globe':'wifi',label,hint,'')).join('')+
      '</div><p class="hint">'+t(picker?'languageHint':'wifiHint2')+'</p>'+(picker?'':preloadPanel());
  }else if(mode==='limit'){
    html=`<h1>${t('limit')}</h1><p>${t('limitHint')}</p>
      <div class="card list">${[0,1000000,1500000,2000000,3000000].map(n=>item('cap-'+n,prefs.limit===n?'check':'cell',n?bitrate(n):t('auto'),n?t('about')+Math.round(n*.00045)+t('perHour'):t('unlimited'),'')).join('')}</div>
      <p class="hint">${t('estimateHint')}</p>`;
  }else if(mode==='settings'){
    const recent=last();
    const progress=recent?.pos>0 && recent.duration>recent.pos;
    const elapsed=recent?.pos?clock(recent.pos)+(progress?' / '+clock(recent.duration):''):'';
    html=`<h1>${t('settings')}</h1>${warning?'<div class="warning">'+safe(warning())+'</div>':''}
    ${storageError?'<div class="warning">'+t('storageError')+'</div>':''}
    ${direct?`<div class="card hero"><h2>${t('native')}</h2><p class="break">${safe(direct.host)}</p>
      ${opened?item('quality','quality',t('quality'),qualityLabel())+item('wide','wide',t('wide'),t('wideHint')):''}
      ${opened?'<div class="kicker">'+words('Скорость','Playback speed')+'</div><div class="segmented">'+[0.75,1,1.25,1.5,2].map(x=>button('speed-'+x,x+'×',(direct.speed||1)===x?'active':'')).join('')+'</div>':''}
      ${pipSupport===false?'<p>'+t('pipUnavailable')+'</p>':''}
      ${prefs.remember&&stableURL(direct.url)?item('pin','clock',t('pin'),t('pinHint'),!!prefs.pinned):
        '<p>'+t('temporary')+'</p>'}
      ${button('reload',t('reload'),'secondary','reload')}
      ${button('return',direct.fromPage?t('return'):t('closeVideo'),'secondary','back')}</div>`:'<div class="card list" id="detected"></div>'}
    ${currentLibraryEntry()?.kind==='site'?'<div class="card list">'+item('later','clock',Library.hasLater(currentLibraryEntry())?words('Убрать из «Посмотреть позже»','Remove from Watch later'):words('Посмотреть позже','Watch later'),currentLibraryEntry().title)+'</div>':''}
    ${PlayerTools.settings()}
    <div class="card list">${item('language','globe',t('language'),language==='ru'?'Русский / English':'English')}
    ${item('winter','snow',t('winter'),t('winterHint'),prefs.winter)}
    ${item('wifi','wifi',t('wifiProfile'),profiles().find(row=>row[0]===prefs.wifi)[1])}</div>
    <div class="card list">${item('sites','globe',t('sources'),sourceHost()||t('chooseVideo'))}${item('stats','other',t('stats'),networkName(net.kind))}
    ${recent?item('resume','play',t('recent'),[episodeLabel(recent.episode),elapsed].filter(Boolean).join(' · ')||prefs.host):''}
    ${progress?`<div class="progress" aria-hidden="true"><div style="width:${100*recent.pos/recent.duration}%"></div></div>`:''}</div>
    <div class="kicker">${t('playback')}</div><div class="card list">
    ${item('zoom','wide',words('Масштабирование страниц','Page zoom'),words('Разрешить увеличение жестами','Allow zoom gestures'),prefs.zoom)}
    ${opened&&!direct?item('resetZoom','reload',words('Сбросить масштаб страницы','Reset page zoom'),'100%'):''}
    ${item('pip','pip',t('pip'),t('pipHint'),prefs.pipAuto)}
    ${item('auto','home',t('lastSource'),t('onLaunch'),prefs.auto)}
    ${item('ad','shield',t('ads'),filterStatus(),prefs.block)}
    ${item('remember','clock',t('remember'),t('rememberHint'),prefs.remember)}</div>
    <p class="hint">${t('adHint')}</p>
    <div class="kicker">${t('data')}</div><div class="card list">
    ${item('limit','cell',t('limit'),prefs.limit?bitrate(prefs.limit):t('automaticPlayer'))}
    ${item('mobile',net.kind,t('metered'),net.costly&&net.allowed?t('stop'):t('ask'),net.costly&&net.allowed?icon('pause'):icon('shield'))}</div>
    <p class="hint">${t('disableHint')}</p>
    ${Usage.settings()}
    ${Posters.settings()}
    ${Updates.settings()}
    <div class="kicker">${t('updates')}</div><div class="card list">
      ${row('Bundle ID',installation?.bundle||'—')}
      ${row(t('onStart'),installation?t(installation.restored?'fromBackup':installation.existing?'dataFound':'newData'):'—')}
      ${item('backup','shield',t('backup'),t('backupHint'),!!prefs.backup)}</div>
    ${backupError?'<div class="warning">'+t('backupError')+'</div>':''}
    <p class="hint">${t('loginHint')}</p>
    <div class="kicker">${t('privacy')}</div><div class="card list">${item('erase','trash',t('erase'),t('eraseHint'))}</div>
    <p style="text-align:center;margin-top:24px">${t('brand')} · ${buildInfo.version} (${buildInfo.build})</p>`;
  }else html='<h1>'+t('checking')+'</h1>';
  const focused=document.activeElement?.dataset?.do;
  if(['settings','library','sites','traffic'].includes(mode))html=Updates.banner()+html;
  if(libraryNotice && (mode==='library'||mode==='settings'))
    html='<p class="warning" role="status">'+t(libraryNotice)+'</p>'+html;
  $('content').innerHTML=html;
  updateCandidate();
  if(focused && document.activeElement===document.body){
    for(const control of $('content').querySelectorAll('button[data-do]')){
      if(control.dataset.do===focused){control.focus({preventScroll:true});break}
    }
  }
}
function leave(){
  if(mode==='resumeChoice'){resumeChoice=null;show('library');return}
  if(mode==='sourceEdit'||mode==='extraSites'){show('sites');return}
  if(!opened&&!direct && ['sites','settings','traffic'].includes(mode)){show('library');return}
  if(mode==='library'&&!opened){if(!net.allowed)show('gate');else show('sites');return}
  if(['limit','wifi','language','erase','updates','playerTools','usage'].includes(mode)){show('settings');return}
  if(mode==='sites'&&direct?.failed){show('error');return}
  if(!opened){
    if(direct?.failed){show('error');return}
    if(!net.allowed && (prefs.host||direct)){show('gate');return}
    if(direct && mode!=='settings'){reopen();return}
    show('sites');return;
  }
  show('watch');
}
function invalidSource(key){
  $('domain').setAttribute('aria-invalid','true');
  $('invalid').textContent=t(key);
}
function choose(h,url){
  if(!prefs.hosts.includes(h)){
    if(prefs.hosts.length>=15)return invalidSource('removeFirst');
    prefs.hosts.push(h);
  }
  prefs.host=h;delete prefs.pinned;save();openPage(url||home());
}
function addSource(){
  const raw=$('domain').value.trim();
  const url=httpsURL(raw);
  if(inputMode==='video'||(url && /\.(mp4|m3u8|mov|m4v)$/i.test(url.pathname))){
    if(!url || url.pathname==='/' || /\.html?$/i.test(url.pathname)){
      return invalidSource('invalidVideo');
    }
    switchPlayer(url.href,false);return;
  }
  const h=parseSite(raw);
  if(h){choose(h);return}
  if(!url||/^\/(login|register|account|user|reset|password|auth)(\/|\.|$)/i.test(url.pathname)){
    return invalidSource('invalidSite');
  }
  choose(url.hostname,url.href);
}
function action(a){
  if(clearing)return;
  if(a==='later'){
    const entry=currentLibraryEntry();
    if(entry?.kind==='site'){
      if(!Library.later(entry))warning=()=>words('Список заполнен или адрес не поддерживается','List full or unsupported address');
      render();
    }
    return;
  }
  if(a.startsWith('cover-')){Posters.action(a);return}
  if(a.startsWith('src-')||a.startsWith('del-')){Sources.action(a);return}
  if(a.startsWith('update-')){Updates.action(a);return}
  if(a.startsWith('lib-')){Library.action(a);return}
  if(a.startsWith('traffic-')){Traffic.action(a);return}
  if(a==='library'||a==='traffic'){show(a);return}
  if(a==='resetZoom'&&opened&&!direct){post('resetZoom');show('watch');return}
  if(mode==='resumeChoice'&&resumeChoice&&['choice-start','choice-resume'].includes(a)){
    const entry=resumeChoice;resumeChoice=null;
    if(a==='choice-start')entry.pos=0;
    openLibraryEntry(entry,true);return;
  }
  if(a==='winter'&&mode==='settings'){
    prefs.winter=!prefs.winter;save();paintSeason();render();return;
  }
  if(mode==='wifi'&&(/^preload-(0|15|30|60|90)$/.test(a)||a==='adapt-rate')){
    if(a==='adapt-rate'){prefs.comfort.adapt=!prefs.comfort.adapt;Adaptive.reset();bufferGoal=0;if(direct&&opened)post('buffer',{id:streamID,seconds:0,cap:0})}
    else prefs.comfort.preload=+a.slice(8);
    save();render();return;
  }
  if(a==='extra-sites'&&mode==='sites'){
    if(prefs.extraSites){prefs.extraSites=false;save();render()}else show('extraSites');return;
  }
  if(mode==='extraSites'&&(a==='extra-confirm'||a==='extra-cancel')){
    if(a==='extra-confirm'){prefs.extraSites=true;save()}show('sites');return;
  }
  if(a==='zoom'){prefs[a]=!prefs[a];post(a,{enabled:prefs[a]});save();render();return}
  if(a.startsWith('pt-')||a.startsWith('speed-')){PlayerTools.action(a);return}
  if(a.startsWith('usage-')){Usage.action(a);return}
  if(a==='close')leave();
  else if(a==='wide'&&direct&&opened){show('watch');post('wide',{ru:language==='ru'})}
  else if(a==='quality'&&direct&&opened)show('quality');
  else if(a==='pip'){
    prefs.pipAuto=!prefs.pipAuto;save();post('pip',{auto:prefs.pipAuto});render();
  }else if(a==='backup'){
    prefs.backup=!prefs.backup;backupError=false;save();
    if(!prefs.backup)post('backup',{enabled:false});
    render();
  }else if(a==='erase')show('erase');
  else if(a==='confirmErase' && mode==='erase'){
    clearing=true;render();post('clear');
  }else if(a.startsWith('height-')&&mode==='quality'&&direct&&opened&&heights?.length>1){
    const height=Number(a.slice(7));
    if(height!==0 && !heights.includes(height))return;
    requestedHeight=height;PlayerTools.quality(height);
    post('quality',{id:streamID,height});show('watch');refresh();
  }else if(a.startsWith('source-')&&mode==='quality'&&direct&&opened){
    const opt=direct.choices?.[Number(a.slice(7))],u=httpsURL(opt?.url);
    if(!u||u.hostname!==direct.host)return;
    if(u.href===direct.url){show('watch');return}
    PlayerTools.quality(opt.height);forgetStream();direct.url=u.href;requestedHeight=0;startStream();
  }
  else if(a==='sites')show('sites');
  else if(['settings','stats','stay','player','limit','language','wifi'].includes(a))show(a);
  else if(mode==='language' && ['set-ru','set-en'].includes(a)){
    prefs.language=language=a.slice(4);
    if(direct&&opened)post('gestures',{...prefs.gestures,id:streamID,step:prefs.player.step,ru:language==='ru'});
    save();renderChrome();show('settings');refresh();
  }else if(mode==='wifi' && profiles().some(([key])=>a==='set-'+key)){
    prefs.wifi=a.slice(4);Adaptive.reset();bufferGoal=0;
    if(direct&&opened)post('buffer',{id:streamID,seconds:0});
    save();post('wifi',{wifi:prefs.wifi});show('settings');
  }else if(a==='startPlayer'){
    const u=candidate();
    if(u && u.href===selectedVideo?.url && media.id===selectedVideo.id)switchPlayer(u.href,true);
    else render();
  }else if(a==='return')returnToSite();
  else if(a==='home'){if(direct)show('sites');else openPage(home())}
  else if(a==='resume')openPage(resume(),queueResume(last()));
  else if(a==='back'){if(direct)returnToSite();else post('back')}
  else if(a==='reload')reopen();
  else if(a==='pinned' && direct && prefs.pinned){if(opened)show('watch');else reopen()}
  else if(a==='pin' && direct && prefs.remember && stableURL(direct.url)){
    if(prefs.pinned){direct.noProgress=true;post('checkpointOff',{id:streamID});Library.unpin(direct.url);forgetStream()}
    else{prefs.pinned={url:direct.url,time:Math.floor(direct.time),fromPage:direct.fromPage};
      direct.noProgress=false;
      save();saveProgress();
      const checkpoint=checkpointForStream();
      if(checkpoint)post('checkpointOn',{id:streamID,checkpoint});
    }
    render();
  }
  else if(a==='permit' && net.costly)post('permit',{kind:net.kind});
  else if(a==='mobile'){if(net.costly && net.allowed){show('gate');post('revoke')}else show('stats')}
  else if(a==='ad'){prefs.block=!prefs.block;save();if(opened&&!direct)reopen();else render()}
  else if(a==='auto'){prefs.auto=!prefs.auto;save();render()}
  else if(a==='remember'){prefs.remember=!prefs.remember;if(!prefs.remember){prefs.last={};delete prefs.pinned;previous=null;tracked='';Library.clearHistory()}save();render()}
  else if(a==='fill'&&!direct&&media&&net.kind==='wifi'&&!net.costly){
    post('command',{action:'fill',id:media.id,target:fillTarget()});media.note='waitPlayer';refresh();
  }else if(a==='seek'&&media&&previous){
    post('command',{action:'seek',id:media.id,time:previous.pos});previous=null;show('watch');
  }else if(a==='videoTab'||a==='webTab'){
    const raw=$('domain').value;
    inputMode=a==='webTab'?'site':'video';render();$('domain').value=raw;
  }else if(a==='add')addSource();
  else if(a.startsWith('cap-')){
    prefs.limit=Number(a.slice(4));save();post('limit',{limit:prefs.limit});show('settings');
  }else if(a.startsWith('pick-')){const h=catalog[Number(a.slice(5))]?.host;if(mode==='sites'&&h&&!Sources.hidden(h))choose(h)}
  else if(a.startsWith('site-'))choose(prefs.hosts[Number(a.slice(5))]);
}
function paintSeason(){
  document.documentElement.classList.toggle('winter',prefs.winter);
}
function renderChrome(){
  paintSeason();
  document.documentElement.lang=language;
  document.title=t('brand');
  $('close').setAttribute('aria-label',t('close'));
  navChrome();
  $('brand').innerHTML=icon('logo',25)+t('brand');
  $('close').innerHTML=icon('close',21);
  $('close').dataset.do='close';
  delete $('nav').dataset.player;
  $('nav').innerHTML=[
    ['back','back',t('back')],['home','home',t('home')],['quality','quality',t('quality')],['stats','other',t('stats')],
    ['player','play',t('native')],['wide','wide',t('wide')],['reload','reload',t('reload')],['settings','menu',t('settings')]
  ].map(([op,ico,title])=>`<button data-do="${op}" aria-label="${title}" ${op==='stats'?'id="signal"':op==='player'?'id="playButton" hidden':''}>${op==='quality'?'<span id="qualityLabel"></span>':icon(ico)}</button>`).join('');
  refresh();
}
renderChrome();render();
document.addEventListener('click',e=>{const a=e.target.closest('button')?.dataset.do;if(a)action(a)});
document.addEventListener('input',e=>{
  if(e.target.id==='domain' && e.target.hasAttribute('aria-invalid')){
    e.target.removeAttribute('aria-invalid');
    $('invalid').textContent='';
  }
});
document.addEventListener('keydown',e=>{if(e.key==='Enter' && e.target.id==='domain')action('add')});
setInterval(()=>{
  if(media && Date.now()-updated>4200)refresh();
},1000);
setInterval(()=>{if(opened && net.allowed && !document.hidden)post('counters')},2000);
post('ready');

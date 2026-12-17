// The local library never contacts a provider, even for artwork.
const Library=(()=>{
  const historyLimit=120, favoriteLimit=80, pageSize=12;
  let history,favorites,tab,limit,query,confirmation,message,view;
  const tr=(ru,en)=>language==='ru'?ru:en;
  const host=e=>new URL(e.url).hostname;
  const key=e=>e.kind+'|'+e.url.split('#')[0]+'|'+e.episode;
  const indexOf=(list,e)=>list.findIndex(item=>key(item)===key(e));
  const pinned=e=>e.kind==='video'&&prefs.pinned?.url===e.url;
  function normalize(raw){
    if(!raw||!['video','site'].includes(raw.kind))return;
    const u=httpsURL(raw.url);
    if(!u||u.search)return;
    const kind=raw.kind,url=kind==='video'?stableURL(raw.url):bookmarkURL(u);
    if(!url||url!==u.href)return;
    const clean=s=>s.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim();
    let title=typeof raw.title==='string'?clean(raw.title.slice(0,120)):'';
    // Avoid persisting a URL, access token or other query as a document title.
    if(title===u.hostname||/https?:\/\/|[?&]\S+=/i.test(title))title='';
    const episode=typeof raw.episode==='string'?episodeID(raw.episode):'';
    const duration=Math.floor(seconds(raw.duration)),pos=Math.floor(seconds(raw.pos));
    return {kind,url,title,episode,duration,pos:duration&&pos>=duration?0:pos};
  }
  function reset(){
    history=[];favorites=[];view=[];tab='history';query=message='';limit=pageSize;confirmation=null;
  }
  function persist(){
    // Length caps on URLs and titles keep the full document below 512 KiB.
    post('library',{data:JSON.stringify({v:1,history,favorites})});
  }
  function entries(raw,max){
    const list=[];
    if(Array.isArray(raw))for(const item of raw.slice(0,max)){
      const e=normalize(item);
      if(e&&indexOf(list,e)<0)list.push(e);
    }
    return list;
  }
  function init(raw){
    reset();
    if(!raw&&prefs.remember){
      const initial=Object.values(prefs.last).reverse().map(e=>({...e,kind:'site'}));
      if(prefs.pinned)initial.unshift({kind:'video',url:prefs.pinned.url,pos:prefs.pinned.time});
      history=entries(initial,historyLimit);
      if(history.length)persist();
      return;
    }
    if(typeof raw!=='string'||raw.length>512000)return;
    let data;
    try{data=JSON.parse(raw)}catch{return}
    if(data?.v!==1)return;
    favorites=entries(data.favorites,favoriteLimit);
    if(prefs.remember)history=entries(data.history,historyLimit);
    else favorites=favorites.map(withoutPosition);
  }
  function withoutPosition(e){return {...e,pos:0,duration:0}}
  function record(raw){
    if(!prefs.remember)return;
    const e=normalize(raw);
    if(!e)return;
    const fav=indexOf(favorites,e);
    if(e.kind==='video'&&!pinned(e)&&fav<0)return;
    const i=indexOf(history,e),old=history[i]||favorites[fav];
    if(old){
      if(!e.title)e.title=old.title;
      if(!e.duration){e.duration=old.duration;if(!e.pos)e.pos=old.pos}
      if(i===0&&old.url===e.url&&old.title===e.title&&old.duration===e.duration&&
        (old.pos===e.pos||old.pos&&e.pos&&Math.abs(old.pos-e.pos)<5))return;
    }
    if(i>=0)history.splice(i,1);
    history.unshift(e);
    if(history.length>historyLimit)history.pop();
    if(fav>=0)favorites[fav]=e;
    persist();
  }
  function clearHistory(){
    if(typeof suppressHistory==='function')suppressHistory(null);
    history=[];favorites=favorites.map(withoutPosition);
    confirmation=null;query='';
    if(Object.keys(prefs.last).length||prefs.pinned){
      prefs.last={};delete prefs.pinned;save();
    }
    persist();
  }
  function unpin(url){
    const matches=e=>e.kind==='video'&&e.url===url;
    history=history.filter(e=>!matches(e));
    favorites=favorites.map(e=>matches(e)?withoutPosition(e):e);
    confirmation=null;
    persist();
  }
  function forgetHost(h){
    const matches=e=>e.kind==='site'&&host(e)===h;
    history=history.filter(e=>!matches(e));
    favorites=favorites.map(e=>matches(e)?withoutPosition(e):e);
    confirmation=null;
    persist();
  }
  function remove(e){
    if(typeof suppressHistory==='function')suppressHistory(e);
    history=history.filter(row=>key(row)!==key(e));
    const i=indexOf(favorites,e);
    if(i>=0)favorites[i]=withoutPosition(favorites[i]);
    const h=host(e),last=prefs.last[h];
    if(pinned(e)){delete prefs.pinned;save()}
    else if(e.kind==='site'&&last&&key({...last,kind:'site'})===key(e)){
      delete prefs.last[h];save();
    }
    persist();
  }
  function toggle(e){
    const i=indexOf(favorites,e);
    if(i>=0)favorites.splice(i,1);
    else if(favorites.length===favoriteLimit){
      message=tr('В избранном уже 80 записей. Сначала уберите одну.','You have 80 favorites. Remove one to add another.');
      return;
    }else favorites.unshift(prefs.remember?e:withoutPosition(e));
    persist();
  }
  function title(e){
    if(e.title)return e.title;
    if(e.kind==='video')return host(e);
    let slug=new URL(e.url).pathname.split('/').filter(Boolean).pop()||'';
    try{slug=decodeURIComponent(slug)}catch{}
    slug=slug.replace(/\.[a-z\d]{1,5}$/i,'').replace(/^\d+-/,'').replace(/[-_]+/g,' ').trim();
    if(!slug||/^[a-z0-9]{24,}$/i.test(slug)||/^(master|index|video|playlist)$/i.test(slug))return host(e);
    return slug.slice(0,1).toUpperCase()+slug.slice(1,80);
  }
  const heart=`<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 21 4.4 13.6C-2 7.1 5.8-.8 12 5.6c6.2-6.4 14 1.5 7.6 8Z"/></svg>`;
  const landscape=`<svg class="lib-sky" aria-hidden="true" viewBox="0 0 380 255" preserveAspectRatio="xMaxYMin slice">
    <defs><linearGradient id="lib-dusk" x2="0" y2="1"><stop stop-color="#6dd6ca"/><stop offset="1" stop-color="#ffd590"/></linearGradient></defs>
    <circle cx="302" cy="69" r="36" fill="url(#lib-dusk)"/>
    <g fill="#b7fff1"><circle cx="207" cy="24" r="1"/><circle cx="234" cy="66" r="1.5"/><circle cx="258" cy="39" r="1"/><circle cx="362" cy="21" r="1.5"/><circle cx="347" cy="51" r="1"/><circle cx="329" cy="14" r="1"/></g>
    <path d="M80 90 150 60 233 102 278 78 292 85 339 52 380 72V255H0Z" fill="#387b7d"/>
    <path d="M0 80 115 55 256 125 334 95 380 84V255H0Z" fill="#285265"/>
    <path d="M0 110 165 86 305 147 380 118V255H0Z" fill="#1e3a50"/>
    <path d="M0 176 198 136 254 161 326 128 380 96V255H0Z" fill="#102638"/>
    <path d="m313 138 7-20 7 20m-19 8 12-20 12 20m3-22 8-27 8 27m-19 8 11-20 12 20m-3-18 9-32 9 32m-22 9 13-27 13 27" fill="#102638"/>
  </svg>`;
  const track=e=>e.pos&&e.duration?`<span class="lib-progress" aria-hidden="true"><i style="width:${100*e.pos/e.duration}%"></i></span>`:'';
  const time=e=>e.pos?clock(e.pos)+(e.duration?' / '+clock(e.duration):''):'';
  const info=e=>[episodeLabel(e.episode),time(e)].filter(Boolean).join(' · ');
  function favoriteButton(e,i){
    const active=indexOf(favorites,e)>=0;
    const label=active?tr('Убрать из избранного','Remove favorite'):tr('В избранное','Add to favorites');
    return button('lib-fav-'+i,heart,'lib-heart','',` aria-label="${label} · ${safe(title(e))}" aria-pressed="${active}"`);
  }
  function hero(entry){
    const i=entry?view.push(entry)-1:-1;
    const resume=entry&&entry.pos;
    const caption=entry?(resume?tr('Продолжить просмотр','Continue watching'):tr('Недавно открыто','Recently opened')):tr('Добро пожаловать','Welcome');
    const name=entry?safe(title(entry)):tr('Что посмотрим?','What’s on tonight?');
    return `<div class="lib-hero">${landscape}
      <div class="lib-caption">${caption}</div><h2 dir="auto">${name}</h2>
      <p>${entry?safe(host(entry)):tr('Откройте сайт или вставьте ссылку на видео.','Open a website or paste a video link.')}</p>
      ${entry?`<div class="lib-info">${info(entry)}</div>${track(entry)}`:''}
      <div class="lib-actions">${entry?button('lib-open-'+i,resume?tr('Продолжить','Resume'):tr('Открыть','Open'),'lib-play','play')+favoriteButton(entry,i):
        button('sites',t('pick'),'lib-play','plus')}</div></div>`;
  }

  function row(e){
    const i=view.push(e)-1;
    const label=`<span class="lib-cover">${icon(e.kind==='video'?'play':'globe',20)}</span>
      <span class="lib-meta"><b dir="auto">${safe(title(e))}</b><small>${safe(host(e))}</small>
      ${info(e)?`<small>${info(e)}</small>`:''}${track(e)}</span>`;
    return `<div class="lib-item">${button('lib-open-'+i,label,'lib-open')}${favoriteButton(e,i)}
      ${tab==='history'?button('lib-remove-'+i,icon('trash',18),'lib-remove','',` aria-label="${tr('Убрать из истории','Remove from history')} · ${safe(title(e))}"`):''}</div>`;
  }
  function dialog(){
    const {op,e}=confirmation;
    const prompt=op==='clear'?tr('Очистить историю?','Clear history?'):
      op==='remove'?tr('Убрать из истории?','Remove from history?'):tr('Сохранить адрес видео?','Save video link?');
    const detail=op==='save'?tr('Полный адрес сохранится на этом iPhone. Добавляйте только публичные ссылки.','The full address will be saved on this iPhone. Only add public links.'):
      tr('Отметки просмотра будут удалены. Избранное останется.','Playback positions will be deleted. Favorites will stay.');
    return `<div class="lib-dialog"><h1>${prompt}</h1>${e?`<h2 class="break">${safe(title(e))}</h2><p class="break">${safe(host(e))}</p>`:''}
      <p>${detail}</p>${button('lib-confirm',op==='save'?tr('В избранное','Add to favorites'):tr('Удалить','Delete'),op==='save'?'primary':'secondary danger')}
      ${button('lib-cancel',tr('Отмена','Cancel'))}</div>`;
  }
  function list(){
    const recent=tab==='history',items=recent?history:favorites;
    const needle=query.trim().toLowerCase();
    const matching=needle?items.filter(e=>[title(e),host(e),e.episode,info(e)].join(' ').toLowerCase().includes(needle)):items;
    if(!matching.length){
      const text=needle?tr('Совпадений нет','No matches'):recent?
        (prefs.remember?tr('Открытые фильмы и серии появятся здесь.','Movies and episodes you open will appear here.'):tr('История отключена в настройках.','History is turned off in Settings.')):
        tr('Нажмите на сердце рядом с названием, чтобы добавить в избранное.','Tap the heart next to a title to save it here.');
      return `<div class="lib-empty">${recent?icon('clock',25):heart}<p>${text}</p></div>`;
    }
    return `<div class="lib-list">${matching.slice(0,limit).map(row).join('')}</div>
      ${matching.length>limit?button('lib-more',tr('Показать ещё','Show more')):''}
      ${recent&&!needle?button('lib-clear',tr('Очистить историю','Clear history'),'lib-clear','trash'):''}`;
  }
  function render(){
    if(confirmation)return dialog();
    view=[];
    const current=normalize(currentLibraryEntry());
    const featured=current||history.find(e=>e.pos)||history[0];
    const recent=tab==='history',items=recent?history:favorites;
    const search=tr('Поиск по названию или сайту','Search by title or website');
    const segment=(id,name,count)=>button('lib-'+id,name+`<span>${count}</span>`,id===tab?'active':'','',` aria-pressed="${id===tab}"`);
    return `<div class="lib-page">
      <div class="lib-top"><h1>${tr('Медиатека','Library')}</h1></div>
      ${hero(featured)}
      ${message?`<p class="warning" role="alert">${message}</p>`:''}
      <div class="segmented">${segment('history',tr('История','History'),history.length)}${segment('favorites',tr('Избранное','Favorites'),favorites.length)}</div>
      ${items.length>6||query?`<input id="lib-search" type="search" maxlength="80" autocomplete="off" aria-label="${search}" placeholder="${search}" value="${safe(query)}">`:''}
      <div id="lib-list">${list()}</div></div>`;
  }
  let savedScroll=0;
  function cancelDialog(){confirmation=null;message=''}
  function redraw(){
    const active=document.activeElement?.dataset.do;
    const leaving=!!$('content').querySelector('.lib-dialog');
    if(confirmation&&!leaving)savedScroll=$('sheet').scrollTop;
    $('content').innerHTML=Updates.banner()+render();
    if(confirmation)$('sheet').scrollTop=0;
    else if(leaving)$('sheet').scrollTop=savedScroll;
    if(active)$('content').querySelectorAll('button').forEach(b=>{
      if(b.dataset.do===active)b.focus({preventScroll:true});
    });
  }
  function action(a){
    if(!a.startsWith('lib-'))return false;
    if(mode!=='library')return true;
    message='';
    if(a==='lib-cancel')confirmation=null;
    else if(a==='lib-confirm'&&confirmation){
      const {op,e}=confirmation;
      if(op==='clear')clearHistory();
      if(op==='remove')remove(e);
      if(op==='save')toggle(e);
      confirmation=null;
    }else if(confirmation)return true;
    else if(a==='lib-clear')confirmation={op:'clear'};
    else if(a==='lib-history'||a==='lib-favorites'){
      tab=a.slice(4);limit=pageSize;query='';
    }else if(a==='lib-more')limit+=pageSize;
    else{
      const match=/^lib-(open|fav|remove)-(\d+)$/.exec(a);
      const selected=match&&view[+match[2]];
      if(!selected)return true;
      // Playback can update the order while the user is browsing. Resolve
      // against the snapshot they saw, then use the latest matching position.
      const e=history[indexOf(history,selected)]||selected;
      if(match[1]==='open'){openLibraryEntry({...e});return true}
      if(match[1]==='remove')confirmation={op:'remove',e};
      else if(e.kind==='video'&&indexOf(favorites,e)<0)confirmation={op:'save',e};
      else toggle(e);
    }
    redraw();
    const target=$('content').querySelector('[data-do="'+a+'"]');
    if(a.startsWith('lib-fav-')&&target)target.classList.add('lib-pulse');
    if(a==='lib-confirm')$('content').querySelector('#lib-list')?.classList.add('lib-updated');
    return true;
  }
  document.addEventListener('input',event=>{
    if(event.target.id!=='lib-search'||mode!=='library')return;
    query=event.target.value.slice(0,80);limit=pageSize;
    view.length=$('content').querySelector('.lib-hero .lib-heart')?1:0;
    $('lib-list').innerHTML=list();
  });
  reset();
  return {init,render,action,record,reset,clearHistory,forgetHost,unpin,cancelDialog};
})();


// A capability is a registry key, never an address. Only the native store resolves it.
const LocalMovies = (() => {
  const valid = key => typeof key === 'string' && /^[A-F0-9]{8}(?:-[A-F0-9]{4}){3}-[A-F0-9]{12}$/.test(key);
  let rows=[], busy=false, writable=false, status='', confirm='', editing='', menu='';
  let reason='';
  const send = (action,key) => post('archive',key ? {action,key} : {action});
  const title = row => row.ext.toUpperCase()+' · '+row.key.slice(0,8);
  const caption = row => row.title || row.metadata || row.filename || title(row);
  const secondary = row => row.filename && row.filename !== caption(row) ? row.filename : '';
  const thumbnails=new Map(), attempted=new Set();
  let pending='', requestSerial=0;
  const validJPEG = jpeg => typeof jpeg==='string' && jpeg.length>=8 && jpeg.length<=32768 &&
    jpeg.length%4===0 && /^[A-Za-z0-9+/]+={0,2}$/.test(jpeg);
  const thumbnailURI = key => thumbnails.has(key) ? 'data:image/jpeg;base64,'+thumbnails.get(key) : '';
  function paintThumbnail(key) {
    const image=document.querySelector('img[data-movie-thumb="'+key+'"]');
    const uri=thumbnailURI(key);
    if(image && uri){image.src=uri;image.hidden=false;}
  }
  function pumpThumbnails() {
    if(mode!=='archive' || busy || pending || editing || confirm || menu) return;
    for(const image of document.querySelectorAll('img[data-movie-thumb]')){
      const key=image.dataset.movieThumb;
      if(!valid(key) || thumbnails.has(key) || attempted.has(key))continue;
      // Hidden images have no box; use the fixed-size preview wrapper.
      const box=image.parentElement.getBoundingClientRect();
      if(box.bottom<=0 || box.top>=innerHeight)continue;
      pending=key;attempted.add(key);const serial=++requestSerial;
      send('thumbnail',key);
      setTimeout(()=>{if(requestSerial===serial && pending===key){pending='';pumpThumbnails();}},25000);
      return;
    }
  }
  function scheduleThumbnails(){requestAnimationFrame(pumpThumbnails);}
  document.addEventListener('scroll',scheduleThumbnails,true);
  function receiveThumbnail(v) {
    if(!valid(v.thumb) || !rows.some(r=>r.key===v.thumb))return;
    if(pending===v.thumb){pending='';requestSerial++;}
    if(validJPEG(v.jpeg)){
      thumbnails.delete(v.thumb);thumbnails.set(v.thumb,v.jpeg);
      while(thumbnails.size>12){
        const old=thumbnails.keys().next().value;thumbnails.delete(old);attempted.delete(old);
        const image=document.querySelector('img[data-movie-thumb="'+old+'"]');
        if(image){image.removeAttribute('src');image.hidden=true;}
      }
      paintThumbnail(v.thumb);
    }
    const row=rows.find(r=>r.key===v.thumb);
    if(typeof v.metadata==='string' && v.metadata.length<=160 && v.metadata && !row.metadata){
      row.metadata=v.metadata;
      const card=document.querySelector('[data-movie-card="'+row.key+'"]');
      if(card){
        card.querySelector('.movie-caption').textContent=caption(row);
        const sub=card.querySelector('.movie-filename');sub.textContent=secondary(row);sub.hidden=!secondary(row);
        for(const control of card.querySelectorAll('[data-movie-label]'))
          control.setAttribute('aria-label',control.dataset.movieLabel+' · '+caption(row));
      }
    }
    scheduleThumbnails();
  }
  function receive(v) {
    if(v && typeof v==='object' && 'thumb' in v){receiveThumbnail(v);return;}
    if (!Array.isArray(v?.rows) || v.rows.length>64 || typeof v.busy!=='boolean' ||
        typeof v.writable!=='boolean' || !v.rows.every(r=>valid(r?.key) && ['mp4','mov'].includes(r.ext) &&
        Number.isSafeInteger(r.size) && r.size>0 && Number.isSafeInteger(r.pos) && r.pos>=0 && r.pos<31536000)) return;
    rows=v.rows.map(({key,ext,size,pos,title,duration,filename,metadata})=>({key,ext,size,pos,
      title:typeof title==='string'?title.slice(0,60):'',
      filename:typeof filename==='string'?filename.slice(0,160):'',
      metadata:typeof metadata==='string'?metadata.slice(0,160):'',
      duration:Number.isSafeInteger(duration)&&duration>0&&duration<31536000?duration:0})).sort((a,b)=>a.key.localeCompare(b.key));
    for(const key of thumbnails.keys())if(!rows.some(r=>r.key===key))thumbnails.delete(key);
    for(const key of attempted)if(!rows.some(r=>r.key===key))attempted.delete(key);
    if(pending){attempted.delete(pending);pending='';requestSerial++;}

    reason=v.status==='read' && ['A1','A2','A3','A4','P1','P2','L1','L2','F1','F2'].includes(v.reason)?' ('+v.reason+')':'';
    busy=v.busy;writable=v.writable;confirm=editing=menu='';
    if(status==='format' && !v.status && mode==='archive'){render();return;}
    status=['read','disk','format','size','limit','cancel','removed','added','active','invalid','importing'].includes(v.status)?v.status:'';
    if(mode==='archive')render();
  }
  function page() {
    const items=rows.map(row=>{
      const {key,pos,size,duration}=row;
      const name=safe(caption(row)),file=safe(secondary(row)),image=thumbnailURI(key);
      const buttonFor=(act,label,style='secondary',symbol='',attrs='',accessible=label)=>button('movie-'+act+'-'+key,label,style,symbol,
        ' aria-label="'+safe(accessible)+' · '+name+'" data-movie-label="'+safe(accessible)+'"'+attrs);
      const canEdit=writable && direct?.localID!==key;
      const canMenu=pos>0 || canEdit;
      const playLabel=pos?t('movieResume'):t('moviePlayShort');
      const actions=editing!==key && confirm!==key?'<div class="movie-actions">'+
        buttonFor('play',playLabel,'primary','play')+(canMenu?buttonFor('menu','…','secondary movie-more','',
          ' aria-expanded="'+(menu===key)+'"',t('movieMore')):'')+'</div>':'';
      const extra=editing===key ?
        '<div class="movie-menu"><label>'+t('movieName')+'<input id="movie-name" maxlength="60" autocomplete="off" value="'+safe(row.title)+'"></label>'+
        buttonFor('save',t('movieSave'),'primary')+button('movie-keep',t('cancel'))+'</div>' :
        confirm===key ?
        '<div class="movie-menu"><p>'+t('movieConfirm')+'</p>'+buttonFor('delete',t('movieDelete'),'secondary danger','trash')+
        button('movie-keep',t('cancel'))+'</div>' :
        menu===key?'<div class="movie-menu">'+(pos?buttonFor('restart',t('playFromStart')):'')+
          (canEdit?buttonFor('edit',t('movieRename'))+buttonFor('ask',t('movieDelete'),'secondary','trash'):'')+
          button('movie-keep',t('cancel'))+'</div>':'';
      const progress=duration?'<div class="lib-progress" aria-hidden="true"><i style="width:'+Math.min(100,100*pos/duration)+'%"></i></div>':'';
      return '<article class="card movie-row" data-movie-card="'+key+'"><div class="movie-preview">'+icon('play',22)+
        '<img data-movie-thumb="'+key+'" alt="" '+(image?'src="'+image+'"':'hidden')+'></div>'+
        '<div class="movie-details"><h2 class="movie-caption">'+name+'</h2><p class="movie-filename" '+(!file?'hidden':'')+'>'+file+'</p>'+
        '<p class="movie-stats">'+Math.ceil(size/1000000)+' '+t('usageMB')+' · '+row.ext.toUpperCase()+
        (duration?' · '+clock(pos)+' / '+clock(duration):pos?' · '+clock(pos):'')+'</p>'+progress+
        (!busy?actions:'')+'</div>'+(!busy?extra:'')+'</article>';
    });
    scheduleThumbnails();
    return '<h1>'+t('movieTitle')+'</h1><p class="hint">'+(hostState().formats.length===2?t('movieHint'):hostState().formats.join(' / ').toUpperCase())+'</p>'+
      (busy?button('movie-cancel',t('cancel')):writable?button('movie-import',t('movieImport'),'primary','plus'):'')+
      '<p role="status">'+(status?t(`movie_${status}`)+(status==='read'?reason:''):'')+'</p>'+items.join('');
  }
  function enter() {
    confirm=editing=menu='';status='';pending='';requestSerial++;attempted.clear();show('archive');
    if(send('list')){status='unavailable';render();}
  }
  function play(key,restart=false,live=null) {
    const row=rows.find(r=>r.key===key);
    if(!row || (busy && !live))return;
    const lens=live?live.lens===true:prefs.lens===true;
    if(!live){
      if(supports('pip'))post('pip',{auto:prefs.pipAuto});
      if(post('playLocal',{key,id:streamID+1,lens,ru:language==='ru',restart})){
        status='unavailable';render();return;
      }
    }
    PlayerTools.stop();Usage.start();reset();
    resumeRequest=null;openURL='';heights=[];pipSupport=null;requestedHeight=0;
    direct={localID:key,host:title(row),time:restart?0:row.pos,lens,
      choices:[],noProgress:true,failed:false,fromPage:false};
    opened=true;loading=true;
    if(live)streamID=live.id;
    else {
      streamID++;
      PlayerTools.start(false);
    }
    show('watch');refresh();
  }
  function restore(live) {
    if(!valid(live?.localID) || !Number.isSafeInteger(live.id) || live.id<=0)return false;
    streamID=Math.max(streamID,live.id);
    if(!rows.some(row=>row.key===live.localID)){post('stop');enter();return true;}
    play(live.localID,false,live);
    return true;
  }
  function close(error=false) {
    PlayerTools.stop();post('stop');direct=null;opened=loading=false;reset();
    enter();
    if(error){status='format';render();}
  }
  function action(a) {
    if(a==='movie-list' && ['library','gate'].includes(mode)){enter();return;}
    if(mode!=='archive')return;
    if(a==='movie-cancel' && busy){send('cancel');return;}
    if(busy)return;
    if(a==='movie-import' && writable){send('import');return;}
    if(a==='movie-keep'){confirm=editing=menu='';render();return;}
    const [,op,key]=/^movie-(play|restart|ask|delete|edit|save|menu)-(.+)$/.exec(a)||[];
    if(!valid(key) || !rows.some(r=>r.key===key))return;
    if(op==='play'||op==='restart')play(key,op==='restart');
    else if(op==='menu'){confirm=editing='';menu=menu===key?'':key;render();}
    else if(writable && direct?.localID!==key){
      if(op==='edit'){confirm=menu='';editing=key;render();$('movie-name')?.focus();}
      else if(op==='save' && editing===key){
        const title=$('movie-name').value.trim();
        post('archive',{action:'rename',key,title});
      }
      else if(op==='ask'){editing=menu='';confirm=key;render();}
      else if(op==='delete' && confirm===key){confirm='';send('delete',key);}
    }
  }
  return {receive,page,action,restore,close,enter};
})();

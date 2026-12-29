// A capability is a registry key, never an address. Only the native store resolves it.
const LocalMovies = (() => {
  const valid = key => typeof key === 'string' && /^[A-F0-9]{8}(?:-[A-F0-9]{4}){3}-[A-F0-9]{12}$/.test(key);
  let rows=[], busy=false, writable=false, status='', confirm='';
  const send = (action,key) => post('archive',key ? {action,key} : {action});
  const title = row => row.ext.toUpperCase()+' · '+row.key.slice(0,8);
  function receive(v) {
    if (!Array.isArray(v?.rows) || v.rows.length>64 || typeof v.busy!=='boolean' ||
        typeof v.writable!=='boolean' || !v.rows.every(r=>valid(r?.key) && ['mp4','mov'].includes(r.ext) &&
        Number.isSafeInteger(r.size) && r.size>0 && Number.isSafeInteger(r.pos) && r.pos>=0)) return;
    rows=v.rows.map(({key,ext,size,pos})=>({key,ext,size,pos})).sort((a,b)=>a.key.localeCompare(b.key));
    busy=v.busy;writable=v.writable;confirm='';
    if(status==='format' && !v.status && mode==='archive'){render();return;}
    status=['read','disk','format','size','limit','cancel','removed','added','active','importing'].includes(v.status)?v.status:'';
    if(mode==='archive')render();
  }
  function page() {
    const items=rows.map(row=>{
      const {key,pos,size}=row;
      const buttonFor=(act,label,style='secondary',symbol='')=>button('movie-'+act+'-'+key,label,style,symbol);
      const buttons=confirm===key ?
        '<p>'+t('movieConfirm')+'</p>'+buttonFor('delete',t('movieDelete'),'secondary danger','trash')+button('movie-keep',t('cancel')) :
        buttonFor('play',pos?t('resumeAt')+clock(pos):t('moviePlay'),'primary','play')+
        (pos?buttonFor('restart',t('playFromStart')):'')+
        (writable && direct?.localID!==key?buttonFor('ask',t('movieDelete'),'secondary','trash'):'');
      return '<div class="card hero"><h2>'+title(row)+'</h2><p>'+Math.ceil(size/1000000)+' '+t('usageMB')+'</p>'+(busy?'':buttons)+'</div>';
    });
    return '<h1>'+t('movieTitle')+'</h1><p class="hint">'+t('movieHint')+'</p>'+
      (busy?button('movie-cancel',t('cancel')):writable?button('movie-import',t('movieImport'),'primary','plus'):'')+
      '<p role="status">'+(status?t(`movie_${status}`):'')+'</p>'+items.join('');
  }
  function enter() {
    confirm='';status='';show('archive');send('list');
  }
  function play(key,restart=false,live=null) {
    const row=rows.find(r=>r.key===key);
    if(!row || busy)return;
    PlayerTools.stop();Usage.start();reset();
    resumeRequest=null;openURL='';heights=[];pipSupport=null;requestedHeight=0;
    direct={localID:key,host:title(row),time:restart?0:row.pos,lens:live?live.lens===true:prefs.lens===true,
      choices:[],noProgress:true,failed:false,fromPage:false};
    opened=true;loading=true;
    if(live)streamID=live.id;
    else {
      post('pip',{auto:prefs.pipAuto});
      post('playLocal',{key,id:++streamID,lens:direct.lens,ru:language==='ru',restart});
      PlayerTools.start(false);
    }
    show('watch');refresh();
  }
  function restore(live) {
    if(!valid(live?.localID) || !Number.isSafeInteger(live.id) || live.id<=0)return false;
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
    if(a==='movie-keep'){confirm='';render();return;}
    const [,op,key]=/^movie-(play|restart|ask|delete)-(.+)$/.exec(a)||[];
    if(!valid(key) || !rows.some(r=>r.key===key))return;
    if(op==='play'||op==='restart')play(key,op==='restart');
    else if(writable && direct?.localID!==key){
      if(op==='ask'){confirm=key;render();}
      else if(confirm===key){confirm='';send('delete',key);}
    }
  }
  return {receive,page,action,restore,close,enter};
})();

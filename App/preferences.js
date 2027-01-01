// Parse a snapshot once. Feature modules validate their own section of that snapshot.
const Preferences = (() => {
  const {themes,selectTheme,parse:parseSettings} = Shared.preferences;
  const defaults = () => Shared.preferences.defaults(systemLanguage());
  const readPreferences = p => Shared.preferences.read(p,systemLanguage());
  let backupSnapshot = '',
    backupTime = 0;
  function save(progressOnly = false) {
    post('save', { data: JSON.stringify(prefs) });
    syncBackup(progressOnly);
  }
  function syncBackup(progressOnly=false) {
    if (!prefs.backup || !supports('backup')) {
      backupSnapshot = '';
      return;
    }
    const now = performance.now();
    if (progressOnly && backupSnapshot && now - backupTime < 60000) return;
    const copy = { ...prefs };
    delete copy.pinned;
    const data = JSON.stringify(copy);
    if (data === backupSnapshot) return;
    backupSnapshot = data;
    backupTime = now;
    post('backup', { enabled: true, data });
  }
  function resetBackup() {
    backupSnapshot = '';
    backupTime = 0;
  }
  return { themes, selectTheme, defaults, parse: parseSettings, read: readPreferences, save, syncBackup, resetBackup };
})();
const save = Preferences.save;

// The transfer document is deliberately independent of the private snapshot.
const PreferenceFiles=(()=>{
  let candidate=null, applying=false, requesting=false, status='', readToken='';
  // Encode the panel-scoped import sequence in the existing UUID field.
  function sent(seq){
    const digits=String(seq).padStart(16,'0');
    readToken='00000000-0000-0000-'+digits.slice(0,4)+'-'+digits.slice(4);
  }
  function cancel(token){
    if(!token||post('preferencesFile',{action:'cancel',token}))return;
    requesting='cancel';candidate=null;
  }
  function document(){
    return {v:1,preferences:{
      language:prefs.language,theme:prefs.theme,playerBackground:prefs.lensMatte,
      player:{step:prefs.player.step,rate:prefs.player.rate,height:prefs.player.height},
      gestures:Object.fromEntries(['brightness','volume','scrub','boost','pinch','autoHide','feedback'].map(k=>[k,prefs.gestures[k]])),
      comfort:Object.fromEntries(['rewind','threshold','ask','adapt','preload'].map(k=>[k,prefs.comfort[k]]))
    }};
  }
  const blockedBy=()=>direct?'preferencesFileCloseVideo':opened?'preferencesFileCloseSite':settingsIssue();
  const allowed=()=>!blockedBy();
  let displayedBlock='';
  const heading=()=>'<h1>'+t('preferencesFileTitle')+'</h1>';
  function entry(){
    return supports('preferencesFile')?'<div class="card list">'+item('preferences-open','menu',t('preferencesFileTitle'))+'</div>':'';
  }
  function refresh(){
    if(mode==='preferencesTransfer'&&blockedBy()!==displayedBlock)render();
  }
  function settings(){
    if(!supports('preferencesFile'))return '';
    displayedBlock=blockedBy();
    let preview='';
    if(candidate){
      const p=candidate.document.preferences;
      const statusFlag=x=>t(x?'sgOn':'sgOff');
      const groups=[
        row(t('language'),languageNames[p.language]),
        row(t('themes'),t(p.theme)),
        row(t('preferencesFileMatte'),t(({oled:'matteOLED',graphite:'matteGraphite',theme:'matteTheme'})[p.playerBackground])),
        row(t('preferencesFileStep'),p.player.step+t('sec')),
        row(t('playerPlaybackSpeed'),speedLabel(p.player.rate)),
        row(t('quality'),p.player.height?p.player.height+'p':t('autoShort'))
      ];
      // Show every transferred setting; boolean labels and numbers are localized.
      if(p.gestures){
        const names={brightness:'playerBrightness',volume:'playerVideoVolume',scrub:'playerSeek',
          boost:'playerSpeedUpTo2',pinch:'playerZoom',autoHide:'playerAutoHide',feedback:'playerHaptics'};
        groups.push(...Object.entries(names).map(([k,name])=>row(t(name),statusFlag(p.gestures[k]))));
      }
      if(p.comfort){
        groups.push(row(t('preferencesFileRewind'),p.comfort.rewind+t('sec')),row(t('preferencesFileThreshold'),p.comfort.threshold+'%'),
          row(t('preferencesFileAsk'),statusFlag(p.comfort.ask)),row(t('preferencesFileAdapt'),statusFlag(p.comfort.adapt)),
          row(t('preferencesFilePreload'),p.comfort.preload+t('sec')));
      }
      preview='<h2 id="preferences-preview" tabindex="-1">'+t('preferencesFilePreview')+'</h2><div class="card list">'+groups.join('')+'</div>'+
        button('preferences-apply',t('preferencesFileApply'),'primary','check',applying||displayedBlock?' disabled':'')+
        button('preferences-cancel',t('cancel'),'secondary','',applying?' disabled':'');
    }
    if(requesting)return heading()+'<p role="status" class="hint">'+t('preferencesFilePending')+'</p>'+
      (requesting==='import'&&readToken?button('preferences-cancel',t('cancel'),'secondary',''):'');
    const reason=displayedBlock?'<p id="preferences-blocked" role="status" class="warning">'+t(displayedBlock)+'</p>':'';
    return heading()+'<p class="hint">'+t('preferencesFileHint')+'</p>'+reason+
      (preview||button('preferences-import',t('preferencesFileImport'),'primary','plus',displayedBlock?' disabled aria-describedby="preferences-blocked"':'')+
        button('preferences-export',t('preferencesFileExport'),'secondary','up'))+
      (status?'<p role="status" class="hint">'+t(status)+'</p>':'');
  }
  function action(a){
    if(!supports('preferencesFile')||applying)return;
    if(a==='preferences-open'){
      if(mode==='settings')show('preferencesTransfer');
      return;
    }
    if(mode!=='preferencesTransfer')return;
    if(requesting){
      if(a==='preferences-cancel'&&requesting==='import'){cancel(readToken);render();}
      return;
    }
    status='';
    if(candidate && !['preferences-cancel','preferences-apply'].includes(a))return;
    if(a==='preferences-export'){
      requesting=true;
      if(post('preferencesFile',{action:'export',document:document()})){requesting=false;status='preferencesFileFailed';}
    }else if(a==='preferences-import'){
      if(!allowed())return;
      readToken='';requesting='import';
      if(post('preferencesFile',{action:'import'})){requesting=false;status='preferencesFileFailed';}
    }else if(a==='preferences-apply'&&candidate&&allowed()){
      applying=true;
      if(post('preferencesFile',{action:'apply',token:candidate.token})){
        applying=false;status='preferencesFileFailed';
      }
    }else if(a==='preferences-cancel'&&candidate){
      cancel(candidate.token);
    }
    render();
  }
  function receive(v){
    if(v.status==='preview'){
      if(requesting!=='import'||v.token!==readToken)return;
      requesting=false;
      if(mode!=='preferencesTransfer'||!allowed()){
        cancel(v.token);return;
      }
      candidate=v;status='';applying=false;render();
      // Start at the preview, rather than scrolling straight to Apply.
      // A small display should not skip over the settings being reviewed.
      const heading=$('content').querySelector('#preferences-preview');
      if(heading){
        $('sheet').scrollTop=0;
        heading.focus({preventScroll:true});
      }
      return;
    }
    // No second request until the host has retired the first. A read
    // failure already queued before cancel is itself a terminal reply.
    if(!requesting&&!applying)return;
    if(v.status==='applied'){
      if(!applying||v.token!==candidate?.token)return;
      const p=v.document.preferences;
      prefs.language=language=p.language;
      Preferences.selectTheme(prefs,p.theme);
      prefs.lensMatte=p.playerBackground;
      prefs.player={...prefs.player,...p.player};
      if(p.gestures)prefs.gestures={...prefs.gestures,...p.gestures};
      if(p.comfort)prefs.comfort={...prefs.comfort,...p.comfort};
      // The native atomic write already persisted these exact fields. Keep an
      // already enabled backup current without importing or changing consent.
      Preferences.syncBackup();
      status='preferencesFileApplied';
      renderChrome();
    }else status=({failed:'preferencesFileFailed',busy:'preferencesFileBusy',cancelled:'preferencesFileCancelled',exported:'preferencesFileExported'})[v.status]||'preferencesFileFailed';
    requesting=false;readToken='';candidate=null;applying=false;
    if(mode==='preferencesTransfer')render();
  }
  function leave(){
    if(requesting==='import')cancel(readToken);
    else if(!applying&&!requesting&&candidate){
      cancel(candidate.token);
    }
  }
  const reset=()=>{readToken='';candidate=null;applying=false;requesting=false;status='';};
  return {entry,settings,action,receive,leave,reset,sent,refresh,busy:()=>applying||!!requesting};
})();

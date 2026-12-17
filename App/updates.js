// Release metadata is plain text. Only a validated tag crosses the bridge to open GitHub.
const Updates=(()=>{
  const root='https://github.com/ladaniwa/Kadr/releases/',day=86400000;
  const l=(ru,en)=>language==='ru'?ru:en;
  const statuses=['ready','current','missing','invalid','network','limited','service','interrupted'];
  let data,pending,started,initialized=false,notice;
  function reset(){
    data={v:1,auto:true,wifiOnly:true,checked:0,status:'',skip:'',later:'',until:0,release:null};
    // After a full data reset, manual checks still work. Auto resumes on next launch.
    pending=false;started=true;
    notice='';
  }
  function version(tag){
    if(typeof tag!=='string')return null;
    const m=/^v((?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){1,2})-build\.([1-9]\d{0,8})$/.exec(tag);
    return m?{version:m[1],build:+m[2]}:null;
  }
  function newer(release){
    const numbers=x=>{
      const [major,minor,patch=0]=x.version.split('.').map(Number);
      return [major,minor,patch,Number(x.build)];
    };
    const a=numbers(release),b=numbers(buildInfo);
    for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]>b[i];
    return false;
  }
  function parse(raw){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return {status:'invalid'};
    if(raw.draft===true||raw.prerelease===true)return {status:'missing'};
    const tag=raw.tag_name,info=version(tag);
    if(!info||raw.draft!==false||raw.prerelease!==false||raw.html_url!==root+'tag/'+tag||
      !Array.isArray(raw.assets)||typeof raw.published_at!=='string'||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(raw.published_at)||
      !Number.isFinite(Date.parse(raw.published_at))||
      new Date(raw.published_at).toISOString().replace('.000Z','Z')!==raw.published_at||
      !(raw.body==null||typeof raw.body==='string'))return {status:'invalid'};
    if(!newer(info))return {status:'current'};
    const name='Kadr-'+info.version+'-build'+info.build+'-unsigned.ipa';
    const matching=raw.assets.filter(a=>a?.name===name);
    if(!matching.length)return {status:'missing'};
    const asset=matching[0];
    if(matching.length!==1||asset.state!=='uploaded'||!Number.isSafeInteger(asset.size)||asset.size<=0||
      asset.browser_download_url!==root+'download/'+tag+'/'+name)return {status:'invalid'};
    const notes=(raw.body||'').slice(0,6000).replace(/\r\n?/g,'\n')
      .replace(/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'').trim();
    // Retain only the fields needed to revalidate a cached release on the next launch.
    return {status:'ready',release:{tag_name:tag,draft:false,prerelease:false,html_url:raw.html_url,
      published_at:raw.published_at,body:notes,assets:[{name,state:'uploaded',size:asset.size,browser_download_url:asset.browser_download_url}]}};
  }
  function init(raw){
    reset();initialized=true;started=false;
    if(!raw)return;
    // An unreadable preference must not silently opt a user into networking.
    data.auto=false;
    if(typeof raw!=='string'||raw.length>48000)return;
    let saved;
    try{saved=JSON.parse(raw)}catch{return}
    if(saved?.v!==1)return;
    if(typeof saved.auto==='boolean')data.auto=saved.auto;
    if(typeof saved.wifiOnly==='boolean')data.wifiOnly=saved.wifiOnly;
    if(Number.isSafeInteger(saved.checked)&&saved.checked>0&&saved.checked<=Date.now()){
      data.checked=saved.checked;
      if(statuses.includes(saved.status))data.status=saved.status;
    }
    if(version(saved.skip))data.skip=saved.skip;
    if(version(saved.later)&&Number.isSafeInteger(saved.until)&&saved.until>Date.now()&&saved.until<=Date.now()+day){
      data.later=saved.later;data.until=saved.until;
    }
    if(data.status==='ready'){
      const result=parse(saved.release);
      data.status=result.status;data.release=result.release||null;
    }
  }
  const save=()=>post('updates',{data:JSON.stringify(data)});
  const blocked=()=>!net||net.kind==='wait'||net.kind==='off'?'offline':
    data.wifiOnly&&(net.kind!=='wifi'||net.costly)?'wifi':!net.allowed?'permission':'';
  function check(){
    if(pending||!initialized)return;
    notice=blocked();
    if(notice){paint();return}
    started=pending=true;
    data.checked=Date.now();data.status='interrupted';data.release=null;
    // Reserve the 24-hour window before the request, even if the app is closed.
    save();paint();
    post('checkUpdates',{wifiOnly:data.wifiOnly});
  }
  function path(){
    if(!initialized)return;
    notice='';
    if(!started&&data.auto&&!blocked()&&(!data.checked||Date.now()-data.checked>=day))check();
    else if(mode==='updates')paint();
  }
  function receive(v){
    if(!pending)return;
    pending=false;
    const code=v?.status;
    let result={status:code===0?'network':code===429||code===403?'limited':code===404?'missing':'service'};
    if(code===200){
      result={status:'invalid'};
      if(typeof v.body==='string'&&v.body.length<=524288){
        try{result=parse(JSON.parse(v.body))}catch{}
      }
    }
    data.status=result.status;data.release=result.release||null;
    save();paint();
  }
  const label=info=>info.version+l(' · сборка ',' · build ')+info.build;
  const name=()=>l('Обновления Kadr','Kadr updates');
  const tag=()=>data.release?.tag_name;
  const skipped=()=>!!tag()&&data.skip===tag();
  const deferred=()=>!!tag()&&data.later===tag()&&data.until>Date.now();
  function date(value,time=false){
    if(!value)return l('Ещё не проверяли','Never checked');
    const d=new Date(value),locale=l('ru-RU','en-GB');
    return d.toLocaleDateString(locale,{day:'numeric',month:'short',year:'numeric'})+
      (time?' · '+d.toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit'}):'');
  }
  function status(){
    if(pending)return l('Проверяем GitHub…','Checking GitHub…');
    if(skipped())return l('Версия пропущена','Version skipped');
    if(deferred())return l('Напомним завтра','Reminder set for tomorrow');
    return ({
      ready:l('Доступно обновление','Update available'),
      current:l('У вас последняя версия','You’re up to date'),
      missing:l('Подходящей сборки нет','No matching build'),
      invalid:l('Не удалось проверить данные релиза','Invalid release information'),
      network:l('Нет связи с GitHub','Could not reach GitHub'),
      limited:l('GitHub ограничил запросы. Попробуйте позже.','GitHub limited requests. Try again later.'),
      service:l('Ошибка GitHub. Попробуйте позже.','GitHub error. Try again later.'),
      interrupted:l('Проверка прервана','Check interrupted')
    })[data.status]||l('Проверка ещё не запускалась','Not checked yet');
  }
  function reason(){
    return ({
      wifi:l('Для проверки нужен Wi-Fi без тарификации.','An unmetered Wi-Fi connection is required.'),
      offline:l('Нет подключения к интернету.','No internet connection.'),
      permission:l('Разрешите мобильный трафик или подключитесь к Wi-Fi.','Allow cellular data or connect to Wi-Fi.')
    })[notice||blocked()]||'';
  }
  function releaseCard(){
    if(!tag())return '';
    const r=data.release;
    const notes=r.body.length>1800?r.body.slice(0,1800)+'…':r.body;
    return `<div class="card upd-release"><div class="upd-caption">GitHub · ladaniwa/Kadr</div>
      <h2>${label(version(tag()))}</h2>
      <p>${date(r.published_at)} · ${size(r.assets[0].size)}</p>
      ${notes?`<div class="upd-notes" dir="auto">${safe(notes)}</div>`:''}
      ${button('update-download',l('Скачать IPA','Download IPA'),'primary','next')}
      ${button('update-release',l('Открыть релиз','Open release'),'secondary','globe')}
      <p>${l('Ссылки откроются в браузере. Подпишите IPA своим сертификатом и установите вручную.','Links open in your browser. Sign the IPA with your certificate and install manually.')}</p>
      <div class="upd-choices">${button('update-skip',skipped()?l('Не пропускать','Unskip'):l('Пропустить версию','Skip version'),'upd-link')}
      ${skipped()?'':button('update-later',deferred()?l('Снять отсрочку','Undo reminder'):l('Позже','Later'),'upd-link')}</div>
    </div>`;
  }

  function render(){
    return `<section id="update-screen"><h1>${name()}</h1>
      <div class="card upd-summary">
        <div class="upd-caption">${l('Установлено','Installed')} · ${label(buildInfo)}</div>
        <h2 role="status">${status()}</h2>
        <p>${date(data.checked,true)}</p>
        ${button('update-check',l('Проверить сейчас','Check now'),'secondary','reload',pending?' disabled':'')}
        ${reason()?`<p class="upd-reason">${reason()}</p>`:''}
      </div>
      ${releaseCard()}
      <div class="card list">
        ${item('update-auto','clock',l('Автопроверка','Automatic checks'),l('При запуске, раз в сутки','On launch, once a day'),data.auto)}
        ${item('update-wifi','wifi',l('Только Wi-Fi','Wi-Fi only'),l('Для всех проверок','For all checks'),data.wifiOnly)}
      </div>
      <p class="hint">${l('Проверка запрашивает сведения о последнем релизе с api.github.com. Файлы автоматически не скачиваются.','Checks request the latest release from api.github.com. Downloads always require a tap.')}</p>
    </section>`;
  }
  function settings(){
    return `<div id="update-settings" class="card list">${item('update-open','reload',name(),status())}</div>`;
  }
  function banner(){
    const visible=tag()&&!skipped()&&!deferred();
    const entry=visible?`<div class="upd-banner">
      ${button('update-open',`<span>${l('Доступно обновление','Update available')}<small>${label(version(tag()))}</small></span>`,'upd-details','reload')}
      ${button('update-later',l('Позже','Later'),'upd-link')}</div>`:'';
    return `<div id="update-banner" aria-live="polite">${entry}</div>`;
  }
  function paint(){
    // Do not rerender the enclosing panel. Its inputs may be focused or unsaved.
    const focused=document.activeElement?.dataset?.do;
    for(const [id,html] of [['update-banner',banner],['update-settings',settings],['update-screen',render]]){
      const region=$(id);
      if(region)region.outerHTML=html();
    }
    if(focused?.startsWith('update-')&&document.activeElement===document.body){
      const control=[...$('content').querySelectorAll('button')].find(b=>b.dataset.do===focused);
      control?.focus({preventScroll:true});
    }
  }
  function action(a){
    if(a==='update-open'){show('updates');return true}
    if(a==='update-later'&&tag()){
      data.until=deferred()?0:Date.now()+day;
      data.later=data.until?tag():'';
      save();paint();return true;
    }
    if(mode!=='updates')return false;
    if(a==='update-check'){check();return true}
    if(a==='update-auto'||a==='update-wifi'){
      if(a==='update-auto')data.auto=!data.auto;
      else data.wifiOnly=!data.wifiOnly;
      notice='';save();paint();return true;
    }
    if(!tag())return false;
    if(a==='update-skip'){
      data.skip=skipped()?'':tag();data.later='';data.until=0;save();paint();return true;
    }
    if(a==='update-release'||a==='update-download'){
      post('releaseLink',{tag:tag(),download:a==='update-download'});return true;
    }
    return false;
  }
  reset();
  return {init,path,receive,settings,render,action,reset,banner};
})();


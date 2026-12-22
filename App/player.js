// Persistent playback preferences and per-stream controls. AVPlayer owns the sleep timer.
const PlayerTools=(()=>{
  const l=(ru,en)=>language==='ru'?ru:en;
  const rates=[.75,1,1.25,1.5,2],steps=[0,5,10,15,30],minutes=[10,15,30,45,60,90];
  const options=[
    ['brightness','sun','Яркость','Brightness','Вверх и вниз слева','Swipe vertically on the left'],
    ['volume','sound','Громкость видео','Video volume','Вверх и вниз справа','Swipe vertically on the right'],
    ['scrub','scrub','Перемотка','Seek','Ведите по горизонтали, отпустите для перехода','Drag sideways and release to seek'],
    ['boost','play','Ускорение до 2×','Speed up to 2×','Удерживайте у края видео','Touch and hold either side'],
    ['pinch','wide','Масштаб','Zoom','Два пальца для заполнения экрана и возврата','Pinch to fill or fit the screen'],
    ['autoHide','clock','Автоскрытие','Auto-hide','Выход и замок в горизонтальном режиме','Landscape exit and lock buttons'],
    ['feedback','feedback','Тактильный отклик','Haptics','При использовании жестов','When using gestures']
  ];
  const heightOK=h=>Number.isInteger(h)&&h>=144&&h<=4320;
  const active=()=>!!direct&&opened;
  const title=()=>l('Управление плеером','Player controls');
  const off=()=>l('Выкл.','Off');
  const timerName=()=>l('Таймер сна','Sleep timer');
  const endName=()=>l('До конца видео','Until video ends');
  const send=(op,data)=>post(op,{id:streamID,...data});
  let owner,until,end,ended,rate,changedAt;
  function stop(){
    owner=null;until=0;end=ended=false;rate=1;changedAt=0;
  }
  function init(raw){
    stop();
    const p=raw?.player;
    const c=raw?.comfort;
    prefs.comfort={
      rewind:[3,5].includes(c?.rewind)?c.rewind:0,
      threshold:[90,95,98].includes(c?.threshold)?c.threshold:0,
      ask:c?.ask===true,adapt:c?.adapt!==false,
      preload:[15,30,60,90].includes(c?.preload)?c.preload:0
    };
    prefs.gestures={};
    for(const [key] of options){
      const value=raw?.gestures?.[key];
      prefs.gestures[key]=typeof value==='boolean'?value:key!=='feedback';
    }
    prefs.player={step:steps.includes(p?.step)?p.step:10,rate:rates.includes(p?.rate)?p.rate:1,
      height:heightOK(p?.height)?p.height:0};
  }
  function gestures(){send('gestures',{...prefs.gestures,step:prefs.player.step,ru:language==='ru'})}
  function speed(){
    direct.speed=rate=prefs.player.rate;
    send('speed',{rate});
  }
  function start(){
    if(owner!==direct)stop();
    owner=direct;
    requestedHeight=prefs.player.height;
    speed();gestures();
    if(until||end)send('sleep',{until,end});
  }
  function quality(height){
    if((height===0||heightOK(height))&&prefs.player.height!==height){
      prefs.player.height=height;save();
    }
  }
  function remaining(){
    if(!active()||!media||!(media.duration>0&&media.duration<31536000)||!Number.isFinite(media.pos))return null;
    return Math.ceil(Math.max(0,media.duration-Math.max(0,media.pos))/rate);
  }
  function finishTime(){
    const left=remaining();
    if(left===null||!left||media.paused||media.stalled)return '—';
    const finish=new Date(Date.now()+left*1000);
    const time=finish.toLocaleTimeString(language==='ru'?'ru-RU':'en-GB',{hour:'2-digit',minute:'2-digit'});
    return finish.toDateString()===new Date().toDateString()?time:finish.toLocaleDateString()+' · '+time;
  }
  function sleepLabel(){
    if(end)return endName()+(remaining()===null?'':' · '+clock(remaining()));
    if(until)return clock(Math.max(0,Math.ceil((until-Date.now())/1000)));
    return ended?l('Воспроизведение остановлено','Playback stopped'):off();
  }
  function summary(){
    const p=prefs.player;
    if(active()&&(end||until||ended))return timerName()+' · '+sleepLabel();
    return [p.rate+'×',p.height?p.height+'p':t('autoShort'),p.step?p.step+t('sec'):off()].join(' · ');
  }
  function settings(){
    return '<div class="card list" id="ptSummary">'+item('pt-open','clock',title(),summary())+'</div>';
  }
  function update(selector,text){
    const node=document.querySelector(selector);
    if(node&&node.textContent!==text)node.textContent=text;
  }
  function paint(){
    if(mode==='settings')update('#ptSummary small',summary());
    if(mode!=='playerTools')return;
    const left=remaining();
    update('#ptRemaining',left===null?'—':clock(left));
    update('#ptFinish',finishTime());
    update('#ptActual',actualQuality());
    update('.pt [data-do="quality"] small',actualQuality());
    update('#ptTimer',sleepLabel());
    const endButton=document.querySelector('[data-do="pt-end"]');
    if(endButton){
      endButton.disabled=!left;
      endButton.classList.toggle('primary',end);
      endButton.classList.toggle('secondary',!end);
      endButton.setAttribute('aria-pressed',String(end));
    }
    const cancel=$('ptCancel'),extend=$('ptExtend');
    if(cancel)cancel.hidden=!(until||end);
    if(extend)extend.hidden=!until||until-Date.now()>1430*60000;
  }
  function sample(v){
    if(!active()||v.id!==streamID)return;
    if(rates.includes(v.speed))rate=v.speed;
    // Allow a tick already in flight to drain before reconciling with AVKit.
    if(Date.now()-changedAt>1400&&Number.isSafeInteger(v.sleepUntil)&&v.sleepUntil>=0&&
      v.sleepUntil<=Date.now()+86400000&&[0,1,false,true].includes(v.sleepEnd)){
      end=!!v.sleepEnd;until=end?0:v.sleepUntil;
      if(end||until)ended=false;
    }
    if(ended&&!v.paused)ended=false;
    paint();
  }
  function receive(v){
    if(!active()||v?.id!==streamID||!(until||end)||until>Date.now()+1000)return;
    until=0;end=false;ended=true;changedAt=Date.now();
    paint();
  }
  function metric(id,name,value){
    return '<div><small>'+name+'</small><strong id="'+id+'">'+value+'</strong></div>';
  }
  function choice(op,name,selected){
    return button(op,name,selected?'active':'','',' aria-pressed="'+selected+'"');
  }
  function timer(){
    const left=remaining();
    return `<div class="card pt-now"><div class="pt-metrics">
      ${metric('ptRemaining',l('Осталось','Remaining'),left===null?'—':clock(left))}
      ${metric('ptFinish',l('Финиш ≈','Ends around'),finishTime())}
      ${metric('ptActual',l('Сейчас','Playing at'),actualQuality())}</div>
      <div class="spread pt-timer"><h2>${timerName()}</h2><strong id="ptTimer">${sleepLabel()}</strong></div>
      <div class="pt-presets">${minutes.map(m=>button('pt-sleep-'+m,m+l(' мин',' min'),'pt-value')).join('')}</div>
      <div class="pt-custom">
        <input id="ptMinutes" aria-describedby="ptError" maxlength="4" inputmode="numeric" autocomplete="off"
          placeholder="${l('Минуты','Minutes')}" aria-label="${l('Минуты, от 1 до 1440','Minutes, 1 to 1440')}">
        ${button('pt-custom',l('Задать','Set timer'),'pt-value')}
      </div>
      <p id="ptError" role="alert" class="danger"></p>
      ${button('pt-end',endName(),end?'primary':'secondary','clock',' aria-pressed="'+end+'"'+(left?'':' disabled'))}
      <div class="pt-actions">
        ${button('pt-extend',l('+10 мин','+10 min'),'pt-value','',' id="ptExtend"'+(!until||until-Date.now()>1430*60000?' hidden':''))}
        ${button('pt-cancel',l('Отменить','Cancel timer'),'pt-value danger','',' id="ptCancel"'+(!until&&!end?' hidden':''))}
      </div>
    </div>`;
  }
  function screen(){
    const p=prefs.player;
    return `<section class="pt"><h1>${title()}</h1>
      ${active()?timer()+'<p class="hint">'+l('Время окончания зависит от скорости. На паузе таймер в минутах продолжает отсчёт.','The finish time depends on playback speed. Timed stops still count down while paused.')+'</p>':''}
      <div class="kicker">${l('Продолжение просмотра','Resume playback')}</div>
      <div class="card list">${item('pt-ask','play',l('Продолжить или начать заново','Resume or restart'),l('Спрашивать в медиатеке','Ask in the library'),prefs.comfort.ask)}</div>
      <p>${l('Вернуться назад при продолжении','Rewind when resuming')}</p>
      <div class="segmented">${[0,3,5].map(n=>choice('pt-rewind-'+n,n?n+t('sec'):off(),prefs.comfort.rewind===n)).join('')}</div>
      <p>${l('Считать просмотренным','Mark watched at')}</p>
      <div class="segmented pt-threshold">${[0,90,95,98].map(n=>choice('pt-threshold-'+n,n?n+'%':t('auto'),prefs.comfort.threshold===n)).join('')}</div>
      <div class="kicker">${l('Двойное касание','Double tap')}</div>
      <div class="segmented">${steps.map(s=>choice('pt-step-'+s,s?s+t('sec'):off(),s===p.step)).join('')}</div>
      <p class="hint">${l('Слева — назад, справа — вперёд. Доступно в плеере iOS, если видео поддерживает перемотку.','Tap twice on the left to rewind or on the right to skip ahead. Requires a seekable video in the iOS player.')}</p>
      ${active()?button('pt-lock',l('Заблокировать касания','Lock touch controls'),'secondary','shield')+
        '<p class="hint">'+l('Коснитесь видео, затем нажмите «Разблокировать».','Tap the video, then tap Unlock.')+'</p>':''}
      <div class="kicker">${l('Жесты и кнопки','Gestures and buttons')}</div>
      <div class="card list">${options.map(([key,icon,ru,en,hint,detail])=>
        item('pt-toggle-'+key,icon,l(ru,en),l(hint,detail),prefs.gestures[key])).join('')}</div>
      <p class="hint">${l('Проведите по средней части видео. Громкость задаётся относительно системной. При выходе из плеера яркость восстанавливается.','Swipe across the middle of the video. Volume is relative to system volume. Brightness resets when you leave the player.')}</p>
      <div class="kicker">${l('Скорость','Playback speed')}</div>
      <div class="segmented">${rates.map(n=>choice('speed-'+n,n+'×',n===p.rate)).join('')}</div>
      <div class="card list">${row(l('Предпочтительный предел','Preferred limit'),p.height?p.height+'p':t('auto'))}
        ${active()?item('quality','quality',t('quality'),actualQuality()):''}</div>
      <p class="hint">${l('Скорость и выбор качества запоминаются для плеера iOS. Доступные варианты зависят от источника. На сайте действует его собственный плеер.','Speed and quality preferences apply to the iOS player. Available options depend on the source. Websites use their own controls.')}</p>
      ${button('pt-reset',l('Сбросить скорость и качество','Reset speed and quality'),'secondary','reload')}
    </section>`;
  }
  function setSleep(deadline,toEnd=false){
    until=deadline;end=toEnd;ended=false;changedAt=Date.now();
    send('sleep',{until,end});render();
  }
  function action(a){
    if(a==='pt-open'){show('playerTools');return}
    const p=prefs.player;
    if(a.startsWith('speed-')){
      const n=Number(a.slice(6));
      if(!rates.includes(n))return;
      p.rate=n;if(active())speed();save();render();return;
    }
    if(mode!=='playerTools')return;
    if(a==='pt-ask'){prefs.comfort.ask=!prefs.comfort.ask;save();render();return}
    const setting=/^pt-(rewind|threshold)-(\d+)$/.exec(a);
    if(setting){
      const [,key,value]=setting;
      if((key==='rewind'?[0,3,5]:[0,90,95,98]).includes(+value)){
        prefs.comfort[key]=+value;save();render();
      }
      return;
    }
    if(a.startsWith('pt-toggle-')){
      const key=a.slice('pt-toggle-'.length);
      if(!options.some(([name])=>name===key))return;
      prefs.gestures[key]=!prefs.gestures[key];
      if(active())gestures();
      save();render();return;
    }
    if(a.startsWith('pt-step-')){
      const step=Number(a.slice(8));
      if(!steps.includes(step))return;
      p.step=step;if(active())gestures();save();render();return;
    }
    if(a==='pt-reset'){
      p.rate=1;p.height=requestedHeight=0;
      if(active()){speed();send('quality',{height:0})}
      save();refresh();render();return;
    }
    if(!active())return;
    if(a==='pt-lock'){show('watch');send('lock',{ru:language==='ru'});return}
    const now=Date.now();
    if(a==='pt-cancel')setSleep(0);
    else if(a==='pt-end'&&remaining())setSleep(0,true);
    else if(a==='pt-extend'&&until&&until-now<=1430*60000)setSleep(Math.max(now,until)+600000);
    else if(a==='pt-custom'){
      const input=$('ptMinutes'),s=input.value.trim();
      if(!/^\d{1,4}$/.test(s)||+s<1||+s>1440){
        input.setAttribute('aria-invalid','true');
        $('ptError').textContent=l('Укажите от 1 до 1440 минут.','Enter 1 to 1440 minutes.');
        return;
      }
      setSleep(now+Number(s)*60000);
    }else if(a.startsWith('pt-sleep-')){
      const m=Number(a.slice(9));
      if(minutes.includes(m))setSleep(now+m*60000);
    }
  }
  return {init,start,settings,render:screen,action,sample,receive,stop,quality};
})();

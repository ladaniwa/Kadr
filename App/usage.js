// Local estimates only. Interface counters are intentionally not used for alerts.
const Usage=(()=>{
  const kinds=['cell','wifi'],periods=['session','day','month'],actions=['notify','pause','ask'];
  const l=(ru,en)=>language==='ru'?ru:en;
  const title=()=>l('Контроль трафика','Data alerts');
  const labels=()=>l(['За сеанс','За день','За месяц'],['Session','Day','Month']);
  const valid=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
  let state,alarm,timer;
  function dismiss(){
    if(alarm)post('alertArea',{height:0,text:''});
    clearTimeout(timer);alarm=null;
    document.getElementById('usage-alert')?.remove();
  }
  function start(){
    dismiss();
    state={wifi:0,cell:0,player:0,web:0,seconds:0,last:null,falling:0,latest:null};
  }
  function init(p){
    const config=p?.usage;
    const buffer=config?.buffer;
    prefs.usage={buffer:valid(buffer,90)&&buffer>=10?buffer:0};
    for(const k of kinds){
      const n=config?.[k];
      const values=periods.map((_,i)=>valid(n?.limits?.[i],1000000)?n.limits[i]:0);
      prefs.usage[k]={limits:values,action:actions.includes(n?.action)?n.action:'notify'};
    }
    start();
  }
  function reset(){init(null)}
  function sample(v,native){
    if(!v||!Number.isFinite(v.pos)||v.pos<0)return;
    const now=performance.now(),prev=state.last,dt=prev?(now-prev.time)/1000:0;
    const speed=native?(v.speed>0?v.speed:direct?.speed||1):1;
    const advance=prev?v.pos-prev.pos:0;
    if(prev&&prev.id===v.id&&prev.native===native&&dt>0&&dt<=5&&advance>0&&advance<=dt*speed+2&&!prev.paused&&!prev.stalled){
      // Time spent watching, not the playback cursor. A seek never adds minutes.
      state.seconds+=dt;
      state.falling=prev.buffer-v.buffer>.3*dt?state.falling+dt:0;
    }else state.falling=0;
    state.last={time:now,id:v.id,native,pos:v.pos,buffer:v.buffer,paused:v.paused,stalled:v.stalled};
    state.latest={rate:v.rate,peak:v.peak,duration:v.duration,speed};
  }
  function bytes(delta,native){
    if(!valid(delta,4e12-1)||!delta||!net.allowed)return;
    const field=native?'player':'web';
    if(!Number.isSafeInteger(state[field]+delta))return;
    state[field]+=delta;
    const k=net.kind;
    if(!kinds.includes(k)||!Number.isSafeInteger(state[k]+delta))return;
    // Web navigation is stopped when AVPlayer takes over. Each delta arrives
    // from just one mode and is charged once, including reloaded fragments.
    state[k]+=delta;
    const totals=[state[k],...Traffic.charge(k,delta)];
    const cfg=prefs.usage[k];
    const hits=[];
    for(let i=0;i<3;i++){
      const limit=cfg.limits[i]*1e6;
      if(!limit)continue;
      const threshold=[100,80,50].find(n=>totals[i]>=limit*n/100&&totals[i]-delta<limit*n/100);
      if(threshold)hits.push(labels()[i]+' '+threshold+'%');
    }
    if(!hits.length)return;
    // A crossed boundary is durable before presenting the prompt.
    Traffic.flush();
    alarm={k,action:cfg.action,native,hits,owner:native?streamID:null};
    if(cfg.action!=='notify')post('pauseUsage');
    notice();
  }
  function notice(){
    if(!alarm)return;
    const {k,action,native,hits}=alarm;
    clearTimeout(timer);
    const box=document.getElementById('usage-alert')||document.createElement('div');
    box.id='usage-alert';box.setAttribute('role','alert');
    const text=networkName(k)+' · '+hits.join(' · ');
    const detail=action==='notify'?l('Оценка расхода','Estimated usage'):
      !native?l('Продолжите в веб-плеере','Resume in the web player'):
      action==='ask'?l('Продолжить просмотр?','Continue watching?'):l('Пауза','Paused');
    box.innerHTML=`<div><b>${safe(text)}</b><small>${detail}</small></div>`+
      (native&&action==='ask'?button('usage-resume',l('Да','Yes'),'usage-yes'):'')+
      button('usage-dismiss',icon('close',17),'','',` aria-label="${t('close')}"`);
    document.body.append(box);
    post('alertArea',{height:Math.ceil(innerHeight-box.getBoundingClientRect().top),text});
    if(action==='notify')timer=setTimeout(dismiss,8000);
  }
  function diagnosis(){
    if(!net.allowed&&net.costly)return l('Ожидается разрешение на платную сеть.','Waiting for metered network permission.');
    if(!net.allowed||!media||media.paused||media.mediaError)return '';
    const demand=media.peak*(direct?.speed||1);
    if(media.rate>0&&demand>0&&media.rate<demand){
      return l('Скорость загрузки ниже битрейта с учётом скорости просмотра. Буфер может опустеть.','Download speed is below the stream bitrate at this playback speed. The buffer may run out.');
    }
    if(state.falling>=3&&media.buffer<16)return l('Запас буфера устойчиво снижается.','The playback buffer is steadily shrinking.');
    return '';
  }
  function stats(){
    const last=state.last,latest=state.latest;
    const fresh=last&&performance.now()-last.time<=5000&&media?.id===last.id;
    const peak=fresh&&last.native&&latest.peak>0?latest.peak:0;
    const hourly=peak?peak*latest.speed*450:0;
    const end=peak&&latest.duration>last.pos?peak*(latest.duration-last.pos)/8:0;
    const amount=n=>n>0&&Number.isFinite(n)?size(n):'—';
    return `<div class="kicker">${l('Текущий сеанс','Current session')}</div><div class="card list">
      ${row(l('Время просмотра','Time watched'),last?clock(state.seconds):'—')}
      ${row(l('Нативный плеер','Native player'),amount(state.player))}
      ${row(l('Видимые веб-ресурсы','Visible web resources'),amount(state.web))}
      ${row(l('Примерно за час','Estimated per hour'),amount(hourly))}
      ${row(l('До конца видео','Until the end'),amount(end))}
      </div><p class="hint">${l('Прогноз по битрейту варианта. Загруженный запас, перемотка и смена качества изменят расход.','Estimates use the variant bitrate. Buffering, seeking and quality changes affect actual downloads.')}</p>`;
  }
  function settings(){
    return `<div class="card list">${item('usage-open','cell',title(),l('Предупреждения и буфер','Alerts and buffer'))}</div>`;
  }
  function render(){
    const cfg=prefs.usage;
    const field=(name,value,max,label)=>`<input id="usage-${name}" type="number" inputmode="numeric" min="0" max="${max}" step="1" value="${value||''}" placeholder="${l('Выкл.','Off')}" aria-label="${label}">`;
    const network=k=>{
      const values=[state[k],...Traffic.charge(k)];
      return `<h2>${networkName(k)}</h2><div class="card list">${labels().map((name,i)=>
        `<label class="row"><span>${name}<small>${values[i]?size(values[i]):'—'}</small></span>${field(k+i,cfg[k].limits[i],1000000,networkName(k)+' · '+name)} ${l('МБ','MB')}</label>`).join('')}
        <label class="row"><span>${l('При достижении','At threshold')}</span><select id="usage-${k}action">
        ${actions.map((a,i)=>`<option value="${a}" ${cfg[k].action===a?'selected':''}>${l(['Уведомить','Пауза','Спросить'],['Notify','Pause','Ask'])[i]}</option>`).join('')}</select></label></div>`;
    };
    return `<section class="usage"><h1>${title()}</h1>
      <p>${l('Укажите лимит в МБ. Пустое поле или 0 отключает предупреждения. Пороги — 50%, 80% и 100%.','Enter a limit in MB. Blank or 0 disables alerts. Thresholds are 50%, 80% and 100%.')}</p>
      ${kinds.map(network).join('')}
      <p class="hint">${l('Учитываем отчёты плеера и видимые загрузки страниц по сети на момент отчёта. Данные могут запаздывать или быть неполными. День и месяц календарные. Это оценка, а не счёт оператора.','Counts player reports and visible page loads on the network active at reporting time. Data can be delayed or incomplete. Days and months follow the calendar. These estimates may differ from your bill.')}</p>
      <p class="hint">${l('Пауза не гарантирует остановку загрузок. На сайтах продолжайте вручную.','Pausing may not stop downloads. Resume manually on websites.')}</p>
      <div class="card list"><label class="row"><span>${l('Буфер Wi-Fi','Wi-Fi buffer')}<small>AVPlayer · 10–90 ${t('sec')}</small></span>${field('buffer',cfg.buffer,90,l('Цель буфера','Buffer target'))}</label></div>
      <p class="hint">${l('Пустое поле включает адаптацию. В экономном режиме и платных сетях цель ограничена. Фактический запас выбирает AVPlayer.','Leave blank for adaptive buffering. Metered and Low Data modes override this preference. AVPlayer controls actual buffering.')}</p>
      <p id="usage-error" role="alert" class="danger"></p>${button('usage-save',l('Сохранить','Save'),'primary','check')}</section>`;
  }
  function action(a){
    if(a==='usage-dismiss'||a==='usage-resume'){
      if(a==='usage-resume'&&alarm?.native&&alarm.owner===streamID&&alarm.action==='ask'&&net.allowed&&direct&&opened)post('resumeUsage');
      dismiss();return true;
    }
    if(a==='usage-open'){show('usage');return true}
    if(a!=='usage-save'||mode!=='usage')return false;
    const values={};
    for(const input of $('content').querySelectorAll('.usage input')){
      const value=Number(input.value);
      if(!input.validity.valid||!valid(value,+input.max)||input.id==='usage-buffer'&&value!==0&&value<10){
        $('usage-error').textContent=l('Введите целое число. Лимит до 1 000 000 МБ, буфер от 10 до 90 секунд.','Use whole numbers. Limits up to 1,000,000 MB, buffer from 10 to 90 seconds.');
        input.focus();return true;
      }
      values[input.id]=value;
    }
    for(const k of kinds){
      const choice=$('usage-'+k+'action').value;
      prefs.usage[k]={action:actions.includes(choice)?choice:'notify',limits:periods.map((_,i)=>values['usage-'+k+i])};
    }
    prefs.usage.buffer=values['usage-buffer'];
    Adaptive.reset();save();show('settings');return true;
  }
  return {init,start,sample,bytes,settings,stats,render,action,reset,notice,diagnosis};
})();


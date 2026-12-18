// Local, sparse hourly buckets. Keep interface totals and app observations separate.
const Traffic=(()=>{
  const kinds=['wifi','cell','other'];
  const fields=['rx','tx','in','out','errors','drops'];
  // Indices 6–9 hold measured milliseconds, peak receive bits/s, player and web bytes.
  const blank=()=>Array(10).fill(0);
  const pad=n=>String(n).padStart(2,'0');
  const key=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  const days=now=>Array.from({length:30},(_,i)=>
    key(new Date(now.getFullYear(),now.getMonth(),now.getDate()-i,12)));
  let table=new Map(),today='',dates=[],period=1,offset=0,filter='all',confirming=false;
  let timer=null,nextPaint=0;
  // Hourly charts roll off after 30 days. Preserve the current calendar
  // month's app-only total separately, including day 1 of a 31-day month.
  const fresh=()=>({day:'',month:'',wifi:[0,0],cell:[0,0]});
  let totals=fresh();
  function charge(kind,delta=0){
    const date=key(new Date()),month=date.slice(0,7);
    if(totals.month!==month){totals=fresh();totals.month=month}
    if(totals.day!==date){totals.day=date;totals.wifi[0]=totals.cell[0]=0}
    if(!['wifi','cell'].includes(kind))return [0,0];
    if(valid(delta)&&delta>0&&Number.isSafeInteger(totals[kind][1]+delta)){
      totals[kind][0]+=delta;totals[kind][1]+=delta;dirty();
    }
    return totals[kind].slice();
  }
  function flush(){
    if(timer===null)return;
    clearTimeout(timer);timer=null;
    post('traffic',{data:JSON.stringify({version:1,hours:Object.fromEntries(table),totals})});
  }
  function dirty(){
    if(timer===null)timer=setTimeout(flush,30000);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
  window.addEventListener('pagehide',flush);
  function calendar(now){
    if(today===key(now))return;
    today=key(now);dates=days(now);
    for(const id of table.keys())if(!dates.includes(id.slice(0,10))){table.delete(id);dirty()}
  }
  function reset(){
    totals=fresh();
    clearTimeout(timer);timer=null;
    table.clear();today='';period=1;offset=0;filter='all';confirming=false;nextPaint=0;
  }
  function init(raw){
    reset();calendar(new Date());
    if(typeof raw!=='string'||!raw||raw.length>512000)return;
    let parsed;
    try{parsed=JSON.parse(raw)}catch{return}
    if(parsed?.version!==1||!parsed.hours||typeof parsed.hours!=='object'||Array.isArray(parsed.hours))return;
    charge('wifi');
    for(const [id,row] of Object.entries(parsed.hours)){
      if(!/^\d{4}-\d\d-\d\dT([01]\d|2[0-3])\/(wifi|cell|other)$/.test(id) ||
        !Array.isArray(row)||row.length!==10||!row.every(valid))continue;
      if(dates.includes(id.slice(0,10)))table.set(id,row);
      else dirty();
      const kind=id.slice(14),date=id.slice(0,10);
      if(kind!=='other'&&date<=today&&date.startsWith(totals.month)){
        const n=row[8]+row[9];
        if(Number.isSafeInteger(totals[kind][1]+n)){
          totals[kind][1]+=n;
          if(date===today)totals[kind][0]+=n;
        }
      }
    }
    const old=parsed.totals;
    if(old?.month===totals.month){
      for(const kind of ['wifi','cell']){
        const pair=old[kind];
        if(Array.isArray(pair)&&pair.length===2&&pair.every(n=>Number.isSafeInteger(n)&&n>=0)&&pair[1]>=pair[0]){
          totals[kind][1]=Math.max(totals[kind][1],pair[1]);
          if(old.day===today)totals[kind][0]=Math.max(totals[kind][0],pair[0]);
        }
      }
    }
  }
  const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<4e12;
  function merge(dst,src){
    for(let i=0;i<10;i++)dst[i]=i===7?Math.max(src[i],dst[i]):dst[i]+src[i];
  }
  function record(kind,data){
    if(!kinds.includes(kind))return;
    const now=new Date();
    calendar(now);
    const id=today+'T'+pad(now.getHours())+'/'+kind;
    const row=table.get(id)?.slice()||blank();
    merge(row,data);
    if(!row.every(valid))return;
    table.set(id,row);dirty();
    if(mode==='traffic'&&!confirming&&Date.now()>=nextPaint&&!document.hidden){
      nextPaint=Date.now()+5000;
      render();
    }
  }
  function add(kind,diff,dt){
    if(!diff||!['wifi','cell'].includes(kind)||!(dt>500&&dt<6500))return;
    const data=fields.map(k=>diff[k]);
    if(data.some((n,i)=>!valid(n)||n>=(i<2?2e9:1e7)))return;
    record(kind,[...data,Math.round(dt),Math.round(diff.rx*8000/dt),0,0]);
  }
  function observed(index,delta){
    if(!valid(delta)||!delta)return;
    const data=blank();data[index]=delta;
    record(net.kind,data);
  }
  const l=(ru,en)=>language==='ru'?ru:en;
  const fmt=(n,d=0)=>n.toFixed(d).replace('.',l(',','.'));
  const size=n=>{
    const units=l(['Б','КБ','МБ','ГБ','ТБ'],['B','KB','MB','GB','TB']);
    let i=0;
    while(n>=1000&&i<4){n/=1000;i++}
    return fmt(n,i&&n<100?2:0)+' '+units[i];
  };
  const speed=n=>fmt(n/1e6,2)+l(' Мбит/с',' Mbps');
  const time=ms=>[Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60].map(pad).join(':');
  const date=id=>id.slice(8,10)+'.'+id.slice(5,7);
  const volume=row=>row[0]+row[1];
  const bytes=n=>n?size(n):'—';
  const pair=(name,value)=>`<div class="row"><span>${name}</span><b>${value}</b></div>`;
  function segments(label,options,selected){
    return `<div class="segmented" role="group" aria-label="${label}">${options.map(([value,title])=>
      `<button data-do="traffic-${value}" aria-pressed="${selected===value}" class="${selected===value?'active':''}">${title}</button>`).join('')}</div>`;
  }
  function chart(points){
    const max=Math.max(1,...points.map(p=>volume(p.data)));
    const stride=points.length===7?1:points.length===24?4:6;
    const bars=points.map(({label,data},i)=>{
      const height=100*volume(data)/max;
      const title=label+' · '+(data[6]?size(volume(data)):'—');
      return `<div class="tr-bin" role="img" aria-label="${title}">
        <div style="height:${height}%"><i style="height:${100*data[0]/(volume(data)||1)}%"></i></div>
        ${i%stride===0?`<small aria-hidden="true" style="white-space:nowrap">${label.slice(0,2)}</small>`:''}</div>`;
    }).join('');
    return `<div class="tr-chart">${bars}</div>`;
  }
  function view(){
    calendar(new Date());nextPaint=Date.now()+5000;
    const single=period===1,selected=dates[offset];
    const list=single?[selected]:dates.slice(0,period).reverse();
    const points=single?Array.from({length:24},(_,i)=>({label:pad(i)+':00',data:blank()})):
      list.map(id=>({label:date(id),data:blank()}));
    const total=blank(),wifi=blank(),cell=blank();
    for(const [id,row] of table){
      const index=list.indexOf(id.slice(0,10));
      if(index===-1)continue;
      const kind=id.slice(14);
      if(kind==='wifi')merge(wifi,row);
      if(kind==='cell')merge(cell,row);
      if(filter!=='all'&&filter!==kind)continue;
      merge(total,row);merge(points[single?+id.slice(11,13):index].data,row);
    }
    const measured=!!total[6];
    const range=single?(offset?date(selected):l('Сегодня','Today')):date(list[0])+' – '+date(list.at(-1));
    const metric=(title,number)=>`<div><small>${title}</small><strong>${measured?size(number):'—'}</strong></div>`;
    const interval=l('Период','Period'),networks=l('Сети','Networks'),mobile=l('Сотовая','Cellular');
    const rows=points.map(({label,data},i)=>{
      if(!data[6]&&!data[8]&&!data[9])return '';
      const line=`<span>${label}</span><b>${data[6]?size(volume(data)):'—'}</b>`;
      return single?`<div class="row">${line}</div>`:
        `<button class="row" data-do="traffic-day-${period-1-i}">${line}<span class="tr-arrow" aria-hidden="true">›</span></button>`;
    }).reverse().join('');
    return `<section class="traf">
      <h1>${l('Трафик','Data usage')}</h1>
      ${segments(interval,[[1,l('День','Day')],[7,l('7 дней','7 days')],[30,l('30 дней','30 days')]],period)}
      ${segments(networks,[['all',l('Все сети','All')],['wifi','Wi-Fi'],['cell',mobile]],filter)}
      <div class="card tr-hero">
        <div class="spread"><small>${l('Сетевые интерфейсы','Device interfaces')}</small>
          <div class="tr-date">${single?`<button data-do="traffic-prev" aria-label="${l('Предыдущий день','Previous day')}" ${offset>=29?'disabled':''}>‹</button>`:''}
          <b>${range}</b>${single?`<button data-do="traffic-next" aria-label="${l('Следующий день','Next day')}" ${!offset?'disabled':''}>›</button>`:''}</div></div>
        <strong class="tr-total">${measured?size(volume(total)):'—'}</strong>
        ${measured?chart(points):`<p>${l('За этот период нет замеров. Они появятся во время просмотра.','No samples for this period. Watch a video to collect data.')}</p>`}
        <div class="tr-key">${metric(l('Получено','Received'),total[0])}${metric(l('Отправлено','Sent'),total[1])}</div>
      </div>
      <p class="hint">${l('Включает трафик других приложений на устройстве за время замеров. Это не счёт оператора.','Includes traffic from other apps during sampling. This is not a carrier bill.')}</p>
      ${filter==='all'?`<div class="card list">${pair('Wi-Fi',wifi[6]?size(volume(wifi)):'—')}${pair(mobile,cell[6]?size(volume(cell)):'—')}</div>`:''}
      <div class="kicker">${l('Наблюдения приложения','App observations')}</div>
      <div class="card list">${pair(l('Плеер','Player'),bytes(total[8]))}${pair(l('Ресурсы страниц','Page resources'),bytes(total[9]))}</div>
      <p class="hint">${l('Плеер сообщает объём с задержкой, а сайты могут скрывать размеры ресурсов. Эти данные показаны отдельно и не прибавляются к общему объёму.','Player reports can be delayed. Some page resource sizes are unavailable. These estimates are separate and are not added to the total.')}</p>
      ${measured?`<div class="kicker">${l('Показатели сети','Network metrics')}</div>
      <div class="card list">${pair(l('Время замеров','Sampled time'),time(total[6]))}
      ${pair(l('Средняя скорость приёма','Average download'),speed(total[0]*8000/total[6]))}
      ${pair(l('Пик приёма за интервал','Peak download sample'),speed(total[7]))}
      ${pair(l('Пакеты ↓ / ↑','Packets ↓ / ↑'),total[2]+' / '+total[3])}
      ${pair(l('Ошибки интерфейса','Interface errors'),total[4])}${pair(l('Отброшено на входе','Input queue drops'),total[5])}</div>
      <p class="hint">${l('Ошибки и сбросы очереди относятся к устройству. По ним нельзя определить потери на всём пути до сервера.','Interface errors and queue drops are local. They do not measure end-to-end packet loss.')}</p>`:''}
      ${rows?`<div class="kicker">${single?l('По часам','By hour'):l('По дням','By day')} · ${l('Интерфейсы','Interfaces')}</div>
      <div class="card list">${rows}</div>`:''}
      <p class="hint">${l('Храним 30 дней на устройстве. Час и сеть определяются при получении данных. Долгие перерывы и смена сети могут давать пропуски. Прочерк означает отсутствие данных.','Stored on this device for 30 days. Hour and network are taken at reporting time. Network changes and long pauses can leave gaps. A dash means no data.')}</p>
      ${confirming?`<div class="card"><h2>${l('Удалить все замеры за 30 дней?','Delete all 30 days of data?')}</h2>
      <button class="secondary danger" data-do="traffic-erase">${l('Удалить замеры','Delete data')}</button>
      <button class="secondary" data-do="traffic-cancel">${l('Отмена','Cancel')}</button></div>`:
      `<button class="secondary" data-do="traffic-clear">${l('Очистить статистику','Clear statistics')}</button>`}
    </section>`;
  }
  function action(a){
    if(mode!=='traffic'||!a.startsWith('traffic-'))return false;
    const op=a.slice(8);
    if(['1','7','30'].includes(op)){period=+op;offset=0}
    else if(['wifi','cell','all'].includes(op))filter=op;
    else if(op==='prev'&&period===1&&offset<29)offset++;
    else if(op==='next'&&period===1&&offset>0)offset--;
    else if(/^day-\d{1,2}$/.test(op)&&+op.slice(4)<period){
      offset=+op.slice(4);period=1;document.getElementById('sheet').scrollTop=0;
    }else if(op==='erase'&&confirming){reset();if(typeof Usage!=='undefined')Usage.start();dirty();flush()}
    else if(op!=='clear'&&op!=='cancel')return false;
    confirming=op==='clear';render();
    return true;
  }
  return {init,render:view,action,reset,add,charge,flush,player:n=>observed(8,n),web:n=>observed(9,n)};
})();

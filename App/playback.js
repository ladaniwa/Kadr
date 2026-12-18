// Pure playback policy shared by the host adapters. No platform APIs here.
const Adaptive=(()=>{
  let target=0, stable=0, last=0, falling=0, previous=null;
  function reset(){target=stable=last=falling=0;previous=null}
  function update(v,net,profile,now){
    if(!net.allowed||net.costly||net.limited||net.kind!=='wifi'){reset();return 0}
    const base=profile==='adsl'?35:0;
    const manual=typeof prefs==='undefined'?0:prefs.usage?.buffer;
    if(Number.isInteger(manual)&&manual>=10&&manual<=90)return manual;
    if(v.paused){previous=null;stable=falling=0;return Math.max(target,base)}
    const speed=v.speed>0?v.speed:typeof direct!=='undefined'&&direct?.speed>0?direct.speed:1;
    const ratio=v.rate>0&&v.peak>0?v.rate/(v.peak*speed):null;
    const dt=previous?(now-previous.time)/1000:0;
    // A seek or suspension is not evidence of link congestion.
    const continuous=dt>0&&dt<4&&v.pos>=previous.pos&&v.pos-previous.pos<dt*speed+2;
    falling=continuous&&previous.buffer-v.buffer>.3*dt?falling+dt:0;
    const newStall=continuous&&v.stalls>previous.stalls;
    previous={time:now,pos:v.pos,buffer:v.buffer,stalls:v.stalls};
    if(v.stalled || newStall || (falling>=3&&v.buffer<16) || (ratio!==null&&ratio<1.15) || (v.buffer<4 && v.pos>8)){
      stable=0;target=profile==='adsl'?55:32;last=now;
    }else if(v.buffer>12 && !falling && (ratio===null||ratio>1.6)){
      if(++stable>=12 && now-last>=20000)target=base;
    }else stable=0;
    return Math.max(target,base);
  }
  return {reset,update};
})();

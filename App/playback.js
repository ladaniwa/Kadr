// Pure playback policy shared by the host adapters. No platform APIs here.
const Adaptive=(()=>{
  let target=0, stable=0, last=0, falling=0, previous=null;
  let cap=0,risk=0,recovery=0;
  function reset(){cap=risk=recovery=0;target=stable=last=falling=0;previous=null}
  function update(v,net,profile,now){
    if(!net.allowed||net.costly||net.limited||net.kind!=='wifi'){reset();return 0}
    const [base,high]=({adsl:[45,90],normal:[20,40],unstable:[60,120],save:[5,15]})[profile]||[0,32];
    risk=0;
    const manual=typeof prefs==='undefined'?0:prefs.usage?.buffer;
    const fixed=Number.isInteger(manual)&&manual>=10&&manual<=90?manual:0;
    if(v.paused){previous=null;stable=falling=recovery=0;return fixed||Math.max(target,base)}
    const speed=v.speed>0?v.speed:typeof direct!=='undefined'&&direct?.speed>0?direct.speed:1;
    const ratio=v.rate>0&&v.peak>0?v.rate/(v.peak*speed):null;
    const dt=previous?(now-previous.time)/1000:0;
    // A seek or suspension is not evidence of link congestion.
    const continuous=dt>0&&dt<4&&v.pos>=previous.pos&&v.pos-previous.pos<dt*speed+2;
    falling=continuous&&previous.buffer-v.buffer>.3*dt?falling+dt:0;
    if(falling>=3&&v.buffer>0&&v.buffer<16)risk=Math.ceil(v.buffer*dt/(previous.buffer-v.buffer));
    const newStall=continuous&&v.stalls>previous.stalls;
    previous={time:now,pos:v.pos,buffer:v.buffer,stalls:v.stalls};
    if(v.stalled || newStall || (falling>=3&&v.buffer<16) || (ratio!==null&&ratio<1.15) || (v.buffer<4 && v.pos>8)){
      stable=recovery=0;target=high;last=now;
      if(typeof prefs!=='undefined'&&prefs.comfort?.adapt&&v.rate>0&&v.peak>0&&(risk||newStall||ratio<1.05)){
        const safe=Math.max(250000,Math.floor(Math.min(v.peak,v.rate/speed)*0.8));
        cap=cap?Math.min(safe,cap):safe;
      }
    }else if(v.buffer>12 && !falling && (ratio===null||ratio>1.6)){
      if(++stable>=12 && now-last>=20000)target=base;
    }else stable=0;
    if(cap){
      recovery=continuous&&v.buffer>=15&&!falling&&!v.stalled&&ratio>1.4?recovery+dt:0;
      if(recovery>=25){cap=cap>=v.rate/speed*0.65?0:Math.round(cap*1.25);recovery=0}
    }
    return fixed||Math.max(target,base);
  }
  return {reset,update,cap:()=>cap,risk:()=>risk};
})();

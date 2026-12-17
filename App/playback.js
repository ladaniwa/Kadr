// Pure playback policy shared by the host adapters. No platform APIs here.
const Adaptive=(()=>{
  let target=0, stable=0, last=0;
  function reset(){target=stable=last=0}
  function update(v,net,profile,now){
    if(!net.allowed||net.costly||net.limited||net.kind!=='wifi'){reset();return 0}
    const base=profile==='adsl'?35:0;
    if(v.paused)return target;
    const ratio=v.rate>0&&v.peak>0?v.rate/v.peak:null;
    if(v.stalled || (ratio!==null&&ratio<1.15) || (v.buffer<4 && v.pos>8)){
      stable=0;target=profile==='adsl'?55:32;last=now;
    }else if(v.buffer>12 && (ratio===null||ratio>1.6)){
      if(++stable>=12 && now-last>=20000)target=base;
    }else stable=0;
    return Math.max(target,base);
  }
  return {reset,update};
})();

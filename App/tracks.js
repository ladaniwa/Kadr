// Volatile snapshots only. AVPlayerItem owns the actual selection on both surfaces.
const Tracks = (() => {
  const kinds = ['audio','subtitle'];
  const positiveID = x => Number.isSafeInteger(x) && x > 0;
  const label = (kind) => kind === 'audio' ? t('tracksAudio') : t('tracksSubtitle');
  function valid(group, kind) {
    if (group?.loading === true) return true;
    return Array.isArray(group?.names) && group.names.length <= 64 &&
      group.names.every(name => typeof name === 'string' && name.length <= 48) &&
      typeof group.off === 'boolean' && (!group.off || kind === 'subtitle') &&
      Number.isInteger(group.selected) && (group.selected === -3 ||
        (group.off && group.selected === -2) || (group.selected >= 0 && group.selected < group.names.length));
  }
  function receive(v) {
    if (!direct || !opened || v?.id !== streamID || !positiveID(v.epoch) || !positiveID(v.revision) ||
        !kinds.every(kind => valid(v[kind],kind))) return;
    const previous=direct.tracks;
    if (previous && (previous.epoch !== v.epoch || previous.revision >= v.revision)) return;
    direct.tracks=v;
    render();
  }
  function render() {
    const root=$('media-tracks');
    if (!supports('tracks') || !root || !['settings','tracks'].includes(mode) || !direct || !opened) return;
    const focused=document.activeElement?.id;
    root.replaceChildren();
    const state=direct.tracks;
    for(const kind of kinds){
      const group=state?.[kind];
      const row=document.createElement('label');
      const title=document.createElement('span');
      title.textContent=label(kind);
      row.append(title);
      if (!group || group.loading || !group.names.length){
        const status=document.createElement('small');
        status.textContent=!group || group.loading ? t('tracksLoading') : group.error ? t('tracksError') : t('tracksEmpty');
        row.append(status);
      }else{
        const picker=document.createElement('select');
        picker.id='track-'+kind;
        picker.setAttribute('aria-label',label(kind));
        const add=(index,text)=>{
          const option=document.createElement('option');
          option.value=String(index);
          option.textContent=text;
          option.disabled=index===-3;
          picker.append(option);
        };
        if (group.selected===-3) add(-3,t('tracksSystem'));
        add(-1,t('auto'));
        if(group.off)add(-2,t('tracksOff'));
        group.names.forEach((name,i)=>{
          const clean=/^[\p{L}\p{M}0-9 ()-]{1,48}$/u.test(name) ? name.trim() : '';
          const role = Array.isArray(group.roles) ? group.roles[i] : 0;
          const suffix = [1,2,3].includes(role) ? ' · ' + t(['','tracksDescribed','tracksForced','tracksTranscript'][role]) : '';
          add(i,(i+1)+' · '+(clean || label(kind))+suffix);
        });
        picker.value=String(group.selected);
        picker.onchange=()=>{
          const index=Number(picker.value);
          picker.value=String(group.selected);
          if (!picker.isConnected || !['settings','tracks'].includes(mode) || !opened || (!direct?.localID && !net.allowed) || direct?.tracks!==state ||
              streamID!==state.id || !Number.isInteger(index) ||
              !(index===-1 || (index===-2 && group.off) || (index>=0 && index<group.names.length))) return;
          post('selectTrack',{id:state.id,epoch:state.epoch,revision:state.revision,kind,index});
        };
        row.append(picker);
      }
      root.append(row);
    }
    if (focused==='track-audio' || focused==='track-subtitle') $(focused)?.focus({preventScroll:true});
  }
  return {receive,render};
})();

// Pure codec shared by the panel and headless contract tests. No UI or native APIs.
function createProtocol(schema) {
  const record = v => v !== null && typeof v === 'object' &&
    (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
  const patterns = new Map();
  function matches(t, v) {
    if (typeof t === 'string') {
      if (t === 'bool') return typeof v === 'boolean';
      if (t === 'null') return v === null;
      return Object.hasOwn(schema.types,t) && matches(schema.types[t],v);
    }
    if (Array.isArray(t)) {
      const [kind,a,b,item]=t;
      switch(kind) {
        case 'int': return Number.isSafeInteger(v) && a<=v && v<=b;
        case 'num': return Number.isFinite(v) && a<=v && v<=b;
        case 'str': return typeof v==='string' && a<=v.length && v.length<=b;
        case 'enum': return t.slice(1).includes(v);
        case 'one': return t.slice(1).some(x=>matches(x,v));
        case 'match':
          if(typeof v!=='string'||v.length>a)return false;
          if(!patterns.has(b))patterns.set(b,new RegExp('^(?:'+b+')(?![\\s\\S])'));
          return patterns.get(b).test(v);
        case 'list':
          if(!Array.isArray(v)||v.length<a||v.length>b)return false;
          for(let j=0;j<v.length;j++)if(!Object.hasOwn(v,j)||!matches(item,v[j]))return false;
          return true;
        default: return false;
      }
    }
    if(!record(v))return false;
    let count=0;
    for(const [field,rule] of Object.entries(t)){
      const optional=field.startsWith('?'), key=optional?field.slice(1):field;
      if(!Object.hasOwn(v,key)){if(optional)continue;return false;}
      if(!matches(rule,v[key]))return false;
      count++;
    }
    return Object.keys(v).length===count;
  }
  function valid(direction,name,value){
    const rules=schema[direction];
    if(typeof name!=='string'||!rules||!Object.hasOwn(rules,name)||!matches(rules[name].value,value))return false;
    if(!record(value))return true;
    if(value.capabilities && (new Set(value.capabilities).size!==value.capabilities.length ||
       !schema.required.every(k=>value.capabilities.includes(k))))return false;
    if(name==='hello' && (value.capabilities.includes('updates')!==!!value.releaseSuffix ||
       value.capabilities.includes('localMedia')!==!!value.formats))return false;
    if(value.formats && new Set(value.formats).size!==value.formats.length)return false;
    if(value.rows && new Set(value.rows.map(row=>row.key)).size!==value.rows.length)return false;
    try {
      if(value.url && value.host && new URL(value.url).hostname!==value.host)return false;
      if(value.choices && !value.choices.every(c=>new URL(c.url).hostname===value.host))return false;
    } catch {return false;}
    if(value.action==='restore' && value.time>=value.duration)return false;
    return true;
  }
  function inspect(direction,message,caps){
    if(!record(message))return 'schema';
    const field=direction==='commands'?'op':'type';
    const name=message[field];
    if(message.v!==schema.version)return 'version';
    if(!Object.hasOwn(message,field)||!Object.hasOwn(message,'value'))return 'schema';
    const header={...message};delete header[field];delete header.value;
    if(!matches(schema.envelope,header)||!valid(direction,name,message.value))return 'schema';
    const bound=direction==='events'&&schema.bindings.site.includes(name);
    if(bound!==Object.hasOwn(header,'webSession')||bound!==Object.hasOwn(header,'documentID'))return 'schema';
    const rule=schema[direction][name];
    if(!caps.includes(rule.cap)||(rule.also&&!caps.includes(rule.also)))return 'unsupported';
    for(const [field,cap] of Object.entries(rule.ifPresent||{}))
      if(Object.hasOwn(message.value,field)&&!caps.includes(cap))return 'unsupported';
    return '';
  }
  return {matches,valid,inspect};
}
if(typeof module!=='undefined')module.exports=createProtocol;

// One instance per document. Only the host can introduce the panel UUID.
function createChannel(schema,write,dispatch) {
  const codec=createProtocol(schema);
  let panel='',caps=[],input=0,output=0,fence=0,stage='hello',path=-1,meter=-1,media=-1,revision=-1;
  let active=0,site=0,lastPolicy=-1,opening=false,hiddenDocument=false;
  let documentID=0,formats=[],releaseSuffix='',highestID=0;
  let confirmed=Object.freeze({}),transition=0,replacement='';
  const offered=new Set();
  let closing=null;
  const identity=v=>v.id?'player:'+v.id:v.webSession?'site:'+v.webSession:'';
  const pending=new Map();
  const sameResume=(a,b)=>a && ['id','previousID','resumeToken','pathEpoch'].every(k=>a[k]===b[k]);
  function closeTarget(){
    const r=pending.get('resumeDecision');
    if(r)return Object.freeze({previousID:r.previousID,id:r.id,resumeToken:r.resumeToken,pathEpoch:r.pathEpoch});
    return site?Object.freeze({webSession:site,closeViewing:true}):owner();
  }
  const hasCapability=name=>caps.includes(name);
  const owner=()=>Object.freeze(active?{id:active}:site?{webSession:site,documentID}:{});
  const state=()=>Object.freeze({stage,version:schema.version,capabilities:Object.freeze([...caps]),
    formats:Object.freeze([...formats]),releaseSuffix,owner:owner(),confirmed,transition,pathEpoch:path,fence});
  function owns(value){
    if(value.resumeToken)return sameResume(pending.get('resumeDecision'),value);
    if(value.closeViewing)return site>0 && site===value.webSession;
    return value.id!==undefined ? active>0&&value.id===active :
      site>0&&value.webSession===site&&value.documentID===documentID;
  }
  function resetMedia(id){active=id;lastPolicy=media=revision=-1;}
  function send(op,value){
    if(stage!=='active'||op==='ready')return 'state';
    return transmit(op,value);
  }
  function transmit(op,value){
    const message={v:schema.version,panel,seq:output+1,fence,op,value};
    const error=codec.inspect('commands',message,caps);
    if(error)return error;
    if(schema.bindings.owned.includes(op)&&!owns(value))return 'stale';
    if(schema.bindings.document.includes(op)&&
       (!site||value.webSession!==site||value.documentID!==documentID||value.pathEpoch!==path))return 'stale';
    if(op==='command'&&value.action==='restore'&&hiddenDocument)return 'stale';
    // An unacknowledged replacement may have left its predecessor running.
    // Delay a viewing close until ownership is known; never close a later intent.
    if(op==='stop' && transition && !value.resumeToken && !Object.hasOwn(value,'documentID')){
      if(!closing)closing=new Set();
      for(const candidate of offered)closing.add(candidate);
      if(identity(confirmed))closing.add(identity(confirmed));
      closing.add(identity(value));
      return '';
    }
    if(op==='stream'||op==='playLocal'){
      if(value.id<=highestID)return 'stale';
      if(value.resumeToken){
        if(active!==value.previousID)return 'stale';
        pending.set('resumeDecision',{...value});
      }else{pending.delete('resumeDecision');highestID=value.id;resetMedia(value.id);}
      offered.add(identity(value));
      site=0;
    }
    if(op==='open'||op==='policyOpen'){offered.add(identity(value));pending.delete('resumeDecision');site=value.webSession;documentID=0;resetMedia(0);}
    // A stop against a document can lose to a provisional navigation. Keep
    // receiving that session until the host reports the effect of the stop.
    if(op==='stop' && !Object.hasOwn(value,'documentID')){
      if(value.resumeToken)highestID=Math.max(highestID,value.id);
      site=0;resetMedia(0);pending.delete('resumeDecision');
    }
    if(schema.bindings.transitions.includes(op)){
      transition=message.seq;
      replacement=op==='stop'?'':identity(value);
    }
    const reply=schema.replies[op];
    if(reply)pending.set(reply,{id:value.id,path:value.pathEpoch,host:value.host});
    output++;
    write(message);
    return '';
  }
  function receive(m){
    const error=codec.inspect('events',m,panel?caps:schema.capabilities);
    if(error)return error;
    const {type,value:v}=m;
    if(!panel){
      if(type!=='hello'||m.seq!==1||m.fence!==0)return 'state';
      formats=(v.formats||[]).slice();releaseSuffix=v.releaseSuffix||'';
      caps=v.capabilities.slice();panel=m.panel;input=1;stage='stores';
      return transmit('ready',{capabilities:caps.slice()});
    }
    if(panel!==m.panel)return 'session';
    if(m.seq<=input)return 'sequence';
    if(type==='hello'||m.fence!==fence+(type==='cleared'?1:0))return 'stale';
    if(stage==='stores' && type!=='stores')return 'state';
    if(type==='stores' && stage!=='stores')return 'state';
    if(stage==='init' && !['archive','streamRecovered','init'].includes(type))return 'state';
    if((type==='streamRecovered'||type==='init') && stage!=='init')return 'state';
    if(type==='archive'&&v.rows?.some(row=>!formats.includes(row.ext)))return 'unsupported';
    if(type==='streamRecovered'){
      if(opening)return 'state';
      opening=true;
      highestID=v.request?.id||v.id;resetMedia(highestID);confirmed=owner();
    }
    if(type==='stores')stage='init';
    if(type==='init')stage='active';
    if(type==='cleared'){fence=m.fence;pending.clear();offered.clear();closing=null;replacement='';resetMedia(0);site=transition=0;confirmed=owner();}
    if(type==='ownership'){
      if(v.requestSeq!==transition)return 'stale';
      const next=v.owner,reported=identity(next);
      // Replacement intents supersede the old viewing immediately in the UI.
      // A retained predecessor cannot stay hidden if the latest intent failed.
      // Scope cleanup to known prior/offered owners, never an unknown or new one.
      const abandoned=replacement && reported && reported!==replacement &&
        (reported===identity(confirmed)||offered.has(reported));
      replacement='';
      const nextDocument=next.webSession===site?Math.max(documentID,next.documentID||0):next.documentID||0;
      transition=0;
      if(active!==(next.id||0))resetMedia(next.id||0);
      site=next.webSession||0;documentID=nextDocument;
      confirmed=owner();
      highestID=Math.max(highestID,active);
      const close=closing;closing=null;offered.clear();
      input=m.seq;
      if(abandoned||close?.has(identity(confirmed)))
        transmit('stop',site?{webSession:site,closeViewing:true}:confirmed);
      return '';
    }
    if(type==='resumeDecision'){
      const request=pending.get(type);
      if(!sameResume(request,v))return 'stale';
      pending.delete(type);
      if(v.accepted){highestID=v.id;resetMedia(v.id);confirmed=owner();}
    }
    if(schema.bindings.media.includes(type) && v.id!==active)return 'stale';
    if(schema.bindings.stream.includes(type) && v!==active)return 'stale';
    if(schema.bindings.site.includes(type) && (site!==m.webSession || (type==='sample' && site!==v.webSession)))return 'stale';
    if(schema.bindings.site.includes(type)&&m.documentID<documentID)return 'stale';
    if(type==='streamSample'){
      if(v.epoch<lastPolicy)return 'stale';
      lastPolicy=v.epoch;
    }
    if(type==='path'){
      if(v.pathEpoch<path||(v.pathEpoch===path&&v.meter.revision<meter))return 'stale';
      if(path!==v.pathEpoch)pending.delete('probeResult');
      meter=v.meter.revision;
      path=v.pathEpoch;
    }
    if(type==='sample' && v.pathEpoch!==path)return 'stale';
    if(type==='page'||type==='finish')hiddenDocument=typeof v!=='string';
    if(type==='sample'&&v.top)hiddenDocument=typeof v.url!=='string';
    if(type==='mediaTracks'){
      if(v.epoch<media || (v.epoch===media && v.revision<=revision))return 'stale';
      media=v.epoch;revision=v.revision;
    }
    if(Object.values(schema.replies).includes(type)){
      const request=pending.get(type);
      if(type==='probeResult' && (v.host!==request?.host||v.pathEpoch!==path))return 'stale';
      if(!request||v.id!==request.id||(v.pathEpoch!==undefined && request.path!==v.pathEpoch))return 'stale';
      pending.delete(type);
    }
    if(schema.bindings.site.includes(type)){
      documentID=m.documentID;
      if(confirmed.webSession===site)confirmed=owner();
    }
    input=m.seq;
    dispatch(m);
    return '';
  }
  return Object.freeze({send,receive,state,owner,closeTarget,hasCapability});
}
if(typeof module!=='undefined')module.exports.channel=createChannel;

'use strict';
// Run inside a loaded panel. The historical documents keep their original host.
// B3 validates every packet including the synthesized cold-start records.
module.exports=function connectMock({caps,android=false,strict=true}){
  if(!strict)return;
  const panel='12345678-ABCD-ABCD-ABCD-123456789ABC';
  const deliver=window.receive,wire=createProtocol(bridgeSchema);
  let seq=0,out=0,fence=0,site=0;
  const capabilities=caps||bridgeSchema.capabilities;
  window.packets=[];
  const postMessage=m=>{
    const error=wire.inspect('commands',m,capabilities);
    if(error||m.panel!==panel||m.seq!==++out||m.fence!==fence)throw Error('bad command '+m.op+' '+error);
    if(m.op==='open'||m.op==='policyOpen')site=m.value.webSession;
    packets.push(m);
    log.push({op:m.op,...m.value});
  };
  if(android){delete window.webkit;window.KadrHost={postMessage:s=>postMessage(JSON.parse(s))};}
  else window.webkit={messageHandlers:{controls:{postMessage}}};
  window.packet=deliver;
  window.receive=({type,value})=>{
    if(type==='stores')value={library:'',libraryCopy:'',libraryUnavailable:false,mirrored:false,traffic:'',
      updates:'',learning:'',learningUnavailable:false,playbackPosition:'',...value};
    if(type==='path')value={limited:false,loaded:false,networkSession:false,pathEpoch:1,
      meter:{mode:0,revision:0,remaining:0,viewing:false,canRequest:false,revokePending:false},...value};
    if(type==='cleared')fence++;
    const context=bridgeSchema.bindings.site.includes(type)?{webSession:site}:{};
    return deliver({...context,panel,v:1,type,value,seq:++seq,fence});
  };
  const error=receive({type:'hello',value:{capabilities}});
  if(error||packets[0]?.op!=='ready')throw Error('handshake '+error);
};

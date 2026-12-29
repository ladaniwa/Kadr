'use strict';
// Deterministic test-only VOD model. Tickets simulate a cancellable request.
// Only the three local files model a cache-permitted upstream. No HTTP no-store response is cached.
// There is no URL input, socket, app import or AVFoundation interception.
const fs=require('node:fs'),assert=require('node:assert/strict');
const files=[0,1,2].map(i=>__dirname+'/hls/video'+i+'.ts');
const playlist=fs.readFileSync(__dirname+'/hls/video.m3u8','utf8');
assert.match(playlist,/#EXT-X-PLAYLIST-TYPE:VOD/);
assert.match(playlist,/#EXT-X-ENDLIST\s*$/);
assert.doesNotMatch(playlist,/#EXT-X-(?:KEY|MAP|BYTERANGE)/);
assert.deepEqual(playlist.split('\n').filter(s=>s&&!s.startsWith('#')),['video0.ts','video1.ts','video2.ts']);
const sizes=files.map(f=>fs.statSync(f).size);
const cap=16*1024*1024;
function model(limit=cap){
  assert(Number.isSafeInteger(limit)&&limit>0&&limit<=cap);
  let wifi=false,stopped=false,playing=false,online=false,allowed=false,position=0,pending=null,used=0;
  const cache=new Map(),attempts=new Map();
  function cancel(){
    if(pending)pending.cancelled=true;
    pending=null;
  }
  function clear(){cancel();cache.clear();attempts.clear();used=0}
  function eligible(){return !stopped&&playing&&online&&allowed}
  return {
    state(run,connected,metered,consent){
      if(wifi!==(metered===false))cancel();
      wifi=metered===false;
      playing=run===true;online=connected===true;
      allowed=metered===false || (metered===true&&consent===true);
      if(!eligible())cancel();
    },
    seek(i){assert(Number.isInteger(i)&&i>=0&&i<files.length);clear();position=i},
    stop(){stopped=true;clear()},
    next(){
      if(!eligible()||pending)return null;
      // One demanded segment and at most one speculative Wi-Fi segment.
      for(let i=position;i<=Math.min(position+Number(wifi),files.length-1);i++){
        if(cache.has(i))continue;
        const n=attempts.get(i)||0;
        if(n>=2||sizes[i]>limit-used)return null;
        // Reserve the entire known length before issuing the sole ticket.
        attempts.set(i,n+1);
        return pending={index:i,cancelled:false};
      }
      return null;
    },
    finish(ticket,failed=false){
      if(!ticket||ticket!==pending||!eligible())return false;
      pending=null;
      if(failed)return false;
      const i=ticket.index,bytes=Buffer.alloc(sizes[i]);
      const fd=fs.openSync(files[i],'r');
      try{
        if(fs.readSync(fd,bytes)!==bytes.length||fs.fstatSync(fd).size!==bytes.length)return false;
      }finally{fs.closeSync(fd)}
      cache.set(i,bytes);used+=bytes.length;
      return true;
    },
    bytes:()=>used+(pending?sizes[pending.index]:0)
  };
}
const w=model();
for(const state of [[true,false,false,false],[false,true,false,false],[true,true,true,false],[true,true,undefined,false]]){
  w.state(...state);assert.equal(w.next(),null);
}
w.state(true,true,true,true);
const first=w.next();assert.equal(first.index,0);assert.equal(w.next(),null);
w.state(false,true,true,true);assert(first.cancelled);assert(!w.finish(first));assert.equal(w.next(),null);
w.state(true,true,false,false);const stale=w.next();w.seek(0);assert(stale.cancelled);
const retry=w.next();assert(!w.finish(stale));assert(!w.finish(retry,true));
w.state(true,true,true,false);assert.equal(w.next(),null);
w.state(true,true,true,true);assert(w.finish(w.next()));assert.equal(w.bytes(),sizes[0]);
assert.equal(w.next(),null); // Even with consent, cellular is demand-only.
w.state(true,true,false,false);
const second=w.next();assert.equal(second.index,1);
w.state(true,true,true,false);assert(second.cancelled);assert(!w.finish(second));
w.state(true,true,false,false);assert(w.finish(w.next()));assert.equal(w.next(),null);
assert.equal(w.bytes(),sizes[0]+sizes[1]);w.seek(2);assert.equal(w.bytes(),0);
const last=w.next();assert.equal(w.bytes(),sizes[2]);w.state(true,false,false,false);
assert(last.cancelled);assert.equal(w.bytes(),0);w.state(true,true,false,false);
assert(w.finish(w.next()));assert.equal(w.next(),null);
w.seek(0);const late=w.next();w.stop();assert(late.cancelled);assert(!w.finish(late));assert.equal(w.next(),null);
const small=model(sizes[0]);small.state(true,true,false,false);
assert(small.finish(small.next()));assert.equal(small.next(),null);assert.throws(()=>model(cap+1));
const errors=model();errors.state(true,true,false,false);
for(let i=0;i<2;i++){const t=errors.next();assert(t);assert(!errors.finish(t,true))}
assert.equal(errors.next(),null);
console.log('PASS local synthetic VOD, 16 MiB ceiling, one requested + one Wi-Fi lookahead, one retry, pause/path/seek/stop cancellation');
const revoked=model();revoked.state(true,true,true,true);
const demand=revoked.next();revoked.state(true,true,true,false);
assert(demand.cancelled);assert(!revoked.finish(demand));assert.equal(revoked.next(),null);
console.log('PASS revocation while on cellular');

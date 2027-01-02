'use strict';
// Exercise the actual asset from the APK, using deterministic DOM state and no network.
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const script=fs.readFileSync(path.join(__dirname,'../android/app/src/main/assets/remote-media-probe.js'),'utf8');
const page='https://video.example.org/watch', mp4='https://video.example.org/one.mp4';
const hls='https://cdn.example.org/two.m3u8?edition=1', HLS='application/vnd.apple.mpegurl', MP4='video/mp4';
function bounds(x=0,y=0,w=320,h=180){return {left:x,top:y,right:x+w,bottom:y+h,width:w,height:h};}
function element(o={}) {
  return Object.assign({isConnected:true, getBoundingClientRect:()=>bounds(), getAttribute(name){return this[name]??null;},
    hasAttribute(name){return this[name]!=null;}, children:[], clientLeft:0, clientTop:0,
    clientWidth:320,clientHeight:180,offsetWidth:320,offsetHeight:180},o);
}
function source(src,type){return element({localName:'source',src,type});}
function doc(videos=[],frames=[],url=page) {
  const loc=new URL(url), window={innerWidth:360,innerHeight:640,origin:loc.origin,location:loc,
    getComputedStyle:v=>Object.assign({display:'block',visibility:'visible',opacity:'1'},v.style)};
  window.self=window.top=window;
  const vv=videos.map(element), ff=frames.map(element);
  const select=q=>q==='video'?vv:q==='iframe'?ff:[];
  const document={defaultView:window, URL:url, baseURI:url, getElementsByTagName:select, querySelectorAll:select};
  window.document=document;
  for(const v of [...vv,...ff])v.ownerDocument=document;
  for(const f of ff)if(f.contentDocument)f.contentWindow=f.contentDocument.defaultView;
  return document;
}
function run(document) {
  const window=document.defaultView;
  const result=vm.runInNewContext(script,{document,window,location:window.location,URL,getComputedStyle:window.getComputedStyle});
  return JSON.parse(JSON.stringify(result));
}
function ready(urls,types){return {page,urls,types,reason:'ready'};}
function none(reason){return {page,urls:[],types:[],reason};}
test('uses actual visible currentSrc, deduplicates; normal CDN URL keeps its type aligned',()=>{
  assert.deepEqual(run(doc([{src:'ignore.mp4',currentSrc:mp4},{currentSrc:mp4},{currentSrc:hls}])),ready([mp4,hls],[MP4,HLS]));
});
test('empty page and delayed currentSrc have distinct reasons; a later probe re-reads the live media',()=>{
  assert.deepEqual(run(doc()),none('no_video'));
  const tree=doc([{src:mp4,currentSrc:''}]);
  assert.deepEqual(run(tree),none('waiting_source'));
  tree.getElementsByTagName('video')[0].currentSrc=mp4;
  assert.deepEqual(run(tree),ready([mp4],[MP4]));
});
test('visible same-origin nested frame contributes its browser-selected clear resource',()=>{
  const inside=doc([{currentSrc:hls}],[],page+'-frame2');
  const mid=doc([],[{contentDocument:inside}],page+'-frame1');
  assert.deepEqual(run(doc([],[{contentDocument:mid}])),ready([hls],[HLS]));
});
test('a foreign or inaccessible frame is reported without reading its videos or cross-origin location',()=>{
  const foreign=doc([{currentSrc:mp4}],[],'https://other.example.org/frame');
  foreign.getElementsByTagName=()=>{throw Error('must not visit foreign document');};
  const tree=doc([],[{contentDocument:foreign},{contentDocument:null}]);
  assert.deepEqual(run(tree),none('embedded_unavailable'));
});
test('hidden, offscreen and CSS-invisible videos or enclosing frames are not candidates',()=>{
  const invisible=[{hidden:true},{style:{display:'none'}},{style:{visibility:'hidden'}},{style:{opacity:'0'}},
    {getBoundingClientRect:()=>bounds(0,0,0,0)},{getBoundingClientRect:()=>bounds(2000,0)},{checkVisibility:()=>false}];
  assert.deepEqual(run(doc(invisible.map(v=>({currentSrc:mp4,...v})),
    invisible.map(v=>({contentDocument:doc([{currentSrc:hls}]),...v})))),none('no_video'));
});
test('does not read media bytes, guess URLs from markup or unwrap a blob, srcObject, unsafe scheme or unsupported codec/container',()=>{
  for(const v of [{currentSrc:'blob:'+page},{currentSrc:mp4,srcObject:{}},{currentSrc:page+'/index.mpd'},
    {currentSrc:'http://video.example.org/movie.mp4'},{currentSrc:'https://video.example.org/path.mp4#x'}])
    assert.deepEqual(run(doc([v])),none('unsupported_source'));
  assert.deepEqual(run(doc([{currentSrc:'',children:[source(mp4,MP4)]}])),none('waiting_source'));
});
test('visible protected video suppresses even earlier clear choices, including after 8 eligible results',()=>{
  for(const tag of ['mediaKeys','webkitKeys']){
    const v=Array.from({length:9},(_,i)=>({currentSrc:mp4+'?n='+i}));v.push({currentSrc:mp4,[tag]:{}});
    assert.deepEqual(run(doc(v)),{...none('protected_media'),protected:true});
  }
});
test('extensionless HTTPS source needs an exact selected direct source with a supported normalized declared MIME',()=>{
  const a='https://cdn.example.org/live/one',b='https://video.example.org/film/play';
  assert.deepEqual(run(doc([{currentSrc:a,children:[source(a,' application/x-mpegURL; codecs="avc1" ')]},
    {currentSrc:b,children:[source(b,'VIDEO/MP4')]}])),ready([a,b],[HLS,MP4]));
  for(const pair of [[a,[]],[a,[source(b,HLS)]],[a,[source(a,'text/html')]],
    [a+'?x=1',[source(a+'?x=1',HLS)]],[a+'.json',[source(a+'.json',HLS)]],
    [a,[source(a,HLS),source(a,MP4)]]])
    assert.deepEqual(run(doc([{currentSrc:pair[0],children:pair[1]}])),none('unsupported_source'));
  // video.src wins over child source selection; a matching ignored child cannot authorize an untyped URL.
  assert.deepEqual(run(doc([{src:a,currentSrc:a,children:[source(a,HLS)]}])),none('unsupported_source'));
});
test('invalid or oversized values and unselected nested source tags do not become choices',()=>{
  assert.deepEqual(run(doc([{currentSrc:mp4+'?q='+'x'.repeat(4200)},{currentSrc:'not a url'}])),none('unsupported_source'));
  const a='https://cdn.example.org/live',div=element({localName:'div',children:[source(a,HLS)]});
  assert.deepEqual(run(doc([{currentSrc:a,children:[div]}])),none('unsupported_source'));
});
test('bounded candidates and frame traversal; no accidental scan of hidden embeds',()=>{
  const values=Array.from({length:100},(_,i)=>({currentSrc:'https://video.example.org/'+i+'.mp4'}));
  assert.equal(run(doc(values)).urls.length,8);
  const nested=Array.from({length:10}).reduce(d=>doc([],[{contentDocument:d}]),doc([{currentSrc:mp4}]));
  assert.deepEqual(run(nested),none('embedded_unavailable'));
});
test('keeps the existing document-level protection guard for a key-backed hidden video',()=>{
  assert.deepEqual(run(doc([{currentSrc:mp4},{hidden:true,mediaKeys:{}}])),
    {...none('protected_media'),protected:true});
});
test('clipped or fully transparent ancestor suppresses candidates on WebViews without checkVisibility',()=>{
  const invisible=element({style:{opacity:'0'}});
  const clip=element({style:{overflowX:'hidden',overflowY:'hidden'},getBoundingClientRect:()=>bounds(20,20,0,0)});
  for(const parentElement of [invisible,clip])
    assert.deepEqual(run(doc([{currentSrc:mp4,parentElement}])),none('no_video'));
});
test('partially visible iframe clips its child; only the on-screen portion may contribute',()=>{
  const offscreen=doc([{currentSrc:mp4,getBoundingClientRect:()=>bounds(0,350,160,90)}]);
  const onsite=doc([{currentSrc:mp4,getBoundingClientRect:()=>bounds(0,5,160,45)}]);
  const frame={getBoundingClientRect:()=>bounds(0,590,320,180)};
  assert.deepEqual(run(doc([],[{...frame,contentDocument:offscreen}])),none('no_video'));
  assert.deepEqual(run(doc([],[{...frame,contentDocument:onsite}])),ready([mp4],[MP4]));
});
test('conflicting declared type cannot be relabelled using the suffix',()=>{
  for(const dubious of [source(mp4,'application/x-mpegurl'),source(mp4,'video/webm')])
    assert.deepEqual(run(doc([{currentSrc:mp4,children:[dubious]}])),none('unsupported_source'));
  assert.deepEqual(run(doc([{currentSrc:mp4,children:[source(mp4,'')]}])),ready([mp4],[MP4]));
  // A type belonging to a different <source> is irrelevant to the selected resource.
  assert.deepEqual(run(doc([{currentSrc:mp4,children:[source(hls,'video/webm'),source(mp4,MP4)]}])),ready([mp4],[MP4]));
});

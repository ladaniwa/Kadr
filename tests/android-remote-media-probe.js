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
test('uses actual visible currentSrc and deduplicates identical choices without guessing among distinct videos',()=>{
  assert.deepEqual(run(doc([{src:'ignore.mp4',currentSrc:mp4},{currentSrc:mp4}])),ready([mp4],[MP4]));
  assert.deepEqual(run(doc([{currentSrc:hls}])),ready([hls],[HLS]));
  assert.deepEqual(run(doc([{currentSrc:mp4},{currentSrc:hls}])),none('ambiguous_media'));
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
  assert.deepEqual(run(doc([{currentSrc:a,children:[source(a,' application/x-mpegURL; codecs="avc1" ')]}])),ready([a],[HLS]));
  assert.deepEqual(run(doc([{currentSrc:b,children:[source(b,'VIDEO/MP4')]}])),ready([b],[MP4]));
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
  assert.deepEqual(run(doc(values)),none('ambiguous_media'));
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

test('explicitly marked ads do not become URLs or override a delayed legitimate video',()=>{
  const ad='https://cdn.example.org/clip.mp4';
  for(const marker of [{id:'video-ad'},{class:'layout advertisement rounded'},{'data-ad':''},
    {'data-ad':'true'},{'data-ad-slot':'top'},{'aria-label':'Advertisement'}]){
    const adParent=element(marker);
    assert.deepEqual(run(doc([{currentSrc:ad,parentElement:adParent}])),none('ad_or_preview'));
    const legitimate=doc([{currentSrc:ad,parentElement:adParent},{currentSrc:''}]);
    assert.deepEqual(run(legitimate),none('waiting_source'));
    legitimate.getElementsByTagName('video')[1].currentSrc=mp4;
    assert.deepEqual(run(legitimate),ready([mp4],[MP4]));
  }
});
test('propagates an explicit visible ad container through its same-origin iframe',()=>{
  const inner=doc([{currentSrc:hls}],[],page+'-ad');
  const parentElement=element({class:'ad-slot'});
  assert.deepEqual(run(doc([],[{contentDocument:inner,parentElement}])),none('ad_or_preview'));
  assert.deepEqual(run(doc([{currentSrc:mp4}],[{contentDocument:inner,parentElement}])),ready([mp4],[MP4]));
});
test('filters only a muted autoplay without native controls, not short, muted or ordinary user-played clips',()=>{
  const preview={currentSrc:hls,autoplay:true,muted:true,controls:false,paused:false,duration:8};
  assert.deepEqual(run(doc([preview])),none('ad_or_preview'));
  assert.deepEqual(run(doc([preview,{currentSrc:mp4,duration:5,muted:true,controls:false,paused:false}])),ready([mp4],[MP4]));
  for(const legitimate of [{currentSrc:mp4,duration:5,muted:true,autoplay:false,controls:false},
    {currentSrc:mp4,autoplay:true,muted:true,controls:true},
    {currentSrc:mp4,autoplay:true,muted:false,controls:false},
    {currentSrc:mp4,duration:2,controls:true}])
    assert.deepEqual(run(doc([legitimate])),ready([mp4],[MP4]));
});
test('never guesses among distinct videos based on size, duration, DOM order or current play state',()=>{
  const v={currentSrc:hls,duration:100000,paused:false,controls:true,getBoundingClientRect:()=>bounds(0,0,350,350)};
  const w={currentSrc:mp4,duration:10,paused:true,controls:false,getBoundingClientRect:()=>bounds(0,400,20,20)};
  for(const options of [[v,w],[w,v]]) assert.deepEqual(run(doc(options)),none('ambiguous_media'));
});
test('a competing rendered waiting or unsupported video prevents an arbitrary selection',()=>{
  const candidate={currentSrc:mp4};
  for(const pending of [{currentSrc:''},{currentSrc:'blob:'+page},{currentSrc:hls,srcObject:{}}])
    assert.deepEqual(run(doc([candidate,pending])),none('ambiguous_media'));
  // No inference about content inside an opaque/foreign iframe. A normal unrelated
  // widget must not block an otherwise unambiguous visible video.
  assert.deepEqual(run(doc([candidate],[{contentDocument:null}])),ready([mp4],[MP4]));
});
test('semantic markers require exact values, not URL, class substring, or arbitrary text',()=>{
  const publicUrl='https://video.example.org/advertisement.mp4';
  const parent=element({id:'download',class:'head portrait-adaptive', 'data-ad':'false','aria-label':'Advertising documentary'});
  assert.deepEqual(run(doc([{currentSrc:publicUrl,parentElement:parent,duration:10}])),ready([publicUrl],[MP4]));
});
test('marked ads never weaken document-level key guard',()=>{
  const parentElement=element({class:'advertisement'});
  assert.deepEqual(run(doc([{currentSrc:mp4},{mediaKeys:{},currentSrc:hls,parentElement}])),
    {...none('protected_media'),protected:true});
  const inside=doc([{mediaKeys:{},currentSrc:hls}],[],page+'-ad');
  assert.deepEqual(run(doc([{currentSrc:mp4}],[{contentDocument:inside,parentElement}])),
    {...none('protected_media'),protected:true});
});
test('exhausted scan cannot produce a misleading single candidate from a partially inspected page',()=>{
  const first={currentSrc:mp4}, hidden=Array.from({length:31},()=>({hidden:true,currentSrc:mp4}));
  assert.deepEqual(run(doc([first,...hidden,{currentSrc:hls}])),none('ambiguous_media'));
});

'use strict';
// Node's built-in test module exercises the exact script packaged in the APK.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const scriptPath = path.join(__dirname, '../android/app/src/main/assets/remote-media-probe.js');
const page = 'https://video.example.org/watch';
const mp4 = 'https://video.example.org/one.mp4';
const hls = 'https://video.example.org/two.m3u8?edition=1';
function probe(videos) {
  const window = {}; window.top = window.self = window;
  const document = {querySelectorAll(q) { assert.equal(q, 'video'); return videos.map(v => ({
    getBoundingClientRect:()=>({width:640,height:360}), ...v
  })); }};
  return JSON.parse(JSON.stringify(vm.runInNewContext(fs.readFileSync(scriptPath, 'utf8'),
    {document, location: new URL(page), window, URL, getComputedStyle:v=>v.style||{display:'block',visibility:'visible',opacity:'1'}})));
}
test('uses actual top-document currentSrc, deduplicates and preserves user choice', () => {
  assert.deepEqual(probe([{src:'ignore.mp4',currentSrc:mp4}, {currentSrc:mp4}, {currentSrc:hls}]), {page,urls:[mp4,hls]});
});
test('does not guess markup links, unwrap blobs, or hand off a keys-backed element', () => {
  assert.deepEqual(probe([{src:mp4},{currentSrc:'blob:'+page},{currentSrc:mp4,mediaKeys:{}},
    {currentSrc:mp4,webkitKeys:{}},{currentSrc:mp4,srcObject:{}},{currentSrc:mp4,hidden:true},
    {currentSrc:mp4,style:{display:'none'}},{currentSrc:mp4,getBoundingClientRect:()=>({width:0,height:0})},{currentSrc:page+'/index.mpd'},
    {currentSrc:'http://video.example.org/movie.mp4'}]), {page,urls:[],protected:true});
});
test('limits work and result size; empty/oversized URLs do not become choices', () => {
  const values = Array.from({length:100},(_,i)=>({currentSrc:'https://video.example.org/'+i+'.mp4'}));
  assert.equal(probe(values).urls.length,8);
  assert.deepEqual(probe([{currentSrc:''},{currentSrc:mp4+'?q='+'x'.repeat(4200)}]).urls,[]);
});

test('returns a CDN candidate only from a visible real HTML5 video; native shows host before approval', () => {
  const cdn='https://cdn.example.net/movie.mp4';
  assert.deepEqual(probe([{currentSrc:cdn},{currentSrc:'https://127.0.0.1/v.mp4',hidden:true},
    {currentSrc:mp4,style:{display:'block',visibility:'hidden',opacity:'1'}},
    {currentSrc:mp4,style:{display:'block',visibility:'visible',opacity:'0'}}]),{page,urls:[cdn]});
});

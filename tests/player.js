'use strict';
// Clock and bridge fixtures only. Native gestures, VoiceOver and background sleep need iPhone tests.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const events=[],fields={ptMinutes:{setAttribute(){}},ptError:{}};
let now=Date.UTC(2026,10,1,12),writes=0;
class Clock extends Date{static now(){return now}}
const view={Date:Clock,prefs:{},mode:'playerTools',language:'en',opened:true,direct:{},streamID:1,
  requestedHeight:0,media:{pos:200,duration:3200,paused:false},
  post:(op,v)=>events.push({op,...v}),save:()=>writes++,refresh(){},render(){},
  show:name=>view.mode=name,$:id=>fields[id],document:{querySelector:()=>null},
  actualQuality:()=>'480p',clock:sec=>String(sec),t:k=>k,item:()=>'',row:()=>'',button:()=>''};
const p=vm.runInNewContext(fs.readFileSync('App/player.js','utf8')+';PlayerTools',view);
const last=op=>events.filter(e=>e.op===op).at(-1);
p.init({player:{rate:3,height:9000,step:-1,token:'private'}});
assert.deepEqual({...view.prefs.player},{step:10,rate:1,height:0});
p.start();
assert.equal(last('gestures').step,10);
p.action('pt-step-30');p.action('speed-1.25');p.quality(720);
assert.equal(last('gestures').step,30);assert.equal(last('speed').rate,1.25);
assert.match(p.render(),/ptRemaining">2400</);
view.media.paused=true;assert.match(p.render(),/ptFinish">—</);
p.action('pt-step-0');assert.equal(last('gestures').step,0);
const writesBefore=writes;
for(const n of [10,15,30,45,60,90]){
  p.action('pt-sleep-'+n);assert.equal(last('sleep').until,now+n*60000);
}
fields.ptMinutes.value='1441';p.action('pt-custom');assert(fields.ptError.textContent);
fields.ptMinutes.value='12';p.action('pt-custom');p.action('pt-extend');
const deadline=now+22*60000;
assert.equal(last('sleep').until,deadline);
now+=123456;view.streamID++;p.start();
assert.deepEqual(last('sleep'),{op:'sleep',id:2,until:deadline,end:false});
assert.equal(view.requestedHeight,720);
assert.equal(last('speed').rate,1.25);
p.action('pt-end');assert.equal(last('sleep').end,true);
view.media.pos=3000;
assert.match(p.render(),/Until video ends · 160/);
p.receive({id:1});assert.match(p.render(),/Until video ends/);
p.receive({id:2});assert.match(p.render(),/Playback stopped/);
p.action('pt-sleep-30');p.action('pt-cancel');assert.equal(last('sleep').until,0);
p.action('pt-sleep-15');events.length=0;view.direct={};view.streamID++;p.start();
assert(!last('sleep'));
p.sample({id:3,speed:1.5,sleepUntil:0,sleepEnd:false});
assert.match(p.render(),/ptRemaining">134</);
assert.equal(writes,writesBefore);
p.action('pt-reset');assert.equal(last('speed').rate,1);assert.equal(last('quality').height,0);
view.language='ru';p.action('pt-lock');
assert.equal(view.mode,'watch');assert.deepEqual(last('lock'),{op:'lock',id:3,ru:true});
p.stop();
console.log('PASS player preferences, sleep deadlines, seek and rate estimates, reset and lock messages');

// Check native gesture wiring. UIKit touch delivery needs an iOS device.
const playerControls=fs.readFileSync('App/PlayerControls.h','utf8');
const native=fs.readFileSync('App/main.m','utf8');
const gestures=playerControls+'\n'+native;
assert.match(playerControls,/skipTap\.numberOfTapsRequired\s*=\s*2/);
for(const gesture of ['skipTap','wideTap']){
  for(const property of ['cancelsTouchesInView','delaysTouchesBegan','delaysTouchesEnded']){
    assert.match(gestures,new RegExp(gesture+'\\.'+property+'\\s*=\\s*NO'));
  }
}
assert.match(gestures,/gestureRecognizer:[^{]+shouldReceiveTouch:[^{]+\{/);
assert.match(gestures,/isKindOfClass:\[UIControl class\]/);
assert.doesNotMatch(gestures,/shouldBeRequiredToFailByGestureRecognizer:/);
assert.match(native,/\[exitWide addTarget:self action:@selector\(leaveWide\) forControlEvents:UIControlEventTouchUpInside\]/);
// A fully transparent exit button passes its first tap through to the video.
const dimmed=native.match(/button\.alpha\s*=\s*visible\s*\?\s*1\s*:\s*([\d.]+)/);
assert(dimmed && Number(dimmed[1])>0.01);
assert.match(native,/numberOfTapsRequired\s*==\s*1/);
assert.match(playerControls,/finishSleep\s*\{[^]*?sleepEnded[^]*?\[self capturePosition\]/);
console.log('PASS native gesture wiring for one-tap controls and double-tap seeking');

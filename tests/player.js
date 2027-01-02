'use strict';
// Clock and bridge fixtures only. Native gestures, VoiceOver and background sleep need iPhone tests.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const events=[],fields={ptMinutes:{setAttribute(){}},ptError:{}};
let now=Date.UTC(2026,10,1,12),writes=0;
class Clock extends Date{static now(){return now}}
const view={supports:()=>true,Date:Clock,prefs:{},mode:'playerTools',language:'en',opened:true,direct:{},streamID:1,
  requestedHeight:0,media:{pos:200,duration:3200,paused:false},
  post:(op,v)=>events.push({op,...v}),save:()=>writes++,refresh(){},render(){},
  show:name=>view.mode=name,$:id=>fields[id],document:{querySelector:()=>null},
  actualQuality:()=>'480p',clock:sec=>String(sec),item:()=>'',row:()=>'',button:()=>''};
view.strings=require('../App/strings.json');
vm.runInNewContext(fs.readFileSync('App/i18n.js','utf8'),view);
const p=vm.runInNewContext(fs.readFileSync('App/player.js','utf8')+';PlayerTools',view);
const last=op=>events.filter(e=>e.op===op).at(-1);
p.init({player:{rate:3,height:9000,step:-1,token:'private'}});
assert.deepEqual({...view.prefs.player},{step:10,rate:1,height:0});
p.start();
assert.equal(last('gestures').step,10);
const defaults={brightness:true,volume:true,scrub:true,boost:true,pinch:true,autoHide:true,feedback:false};
assert.deepEqual({...view.prefs.gestures},defaults);
for(const [key,enabled] of Object.entries(defaults)){
  p.action('pt-toggle-'+key);
  assert.equal(last('gestures')[key],!enabled);
  assert.equal(last('gestures').id,view.streamID);
}
const persisted=JSON.parse(JSON.stringify(view.prefs));
p.init({...persisted,gestures:{...persisted.gestures,unknown:true}});
p.start();
assert.deepEqual({...view.prefs.gestures},persisted.gestures);
const count=events.length;
p.action('pt-toggle-unknown');
assert.equal(events.length,count);
p.init({gestures:{volume:'false',feedback:123}});p.start();
assert.deepEqual({...view.prefs.gestures},defaults);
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
view.supports=()=>false;
view.prefs.player.rate=1.5;view.prefs.player.height=720;
p.action('pt-reset');assert.equal(view.prefs.player.rate,1.5);assert.equal(view.prefs.player.height,720);
view.supports=()=>true;
p.action('pt-reset');assert.equal(last('speed').rate,1);assert.equal(last('quality').height,0);
view.language='ru';p.action('pt-lock');
assert.equal(view.mode,'watch');assert.deepEqual(last('lock'),{op:'lock',id:3,ru:true});
p.stop();
console.log('PASS player preferences, sleep deadlines, seek and rate estimates, reset and lock messages');

// Check native gesture wiring. UIKit touch delivery needs an iOS device.
const playerControls=fs.readFileSync('App/PlayerControls.h','utf8');
const native=['main.m','PlayerPresentation.h','SceneLifecycle.h','PanelCommands.h','KadrPlaybackSession.m','PlaybackSession.h','PlaybackTransport.h','PlaybackCheckpoint.h','KadrSiteData.h','KadrSiteSession.m','SiteBrowser.h','NetworkMonitor.h','SnapshotStore.h']
  .map(n=>fs.readFileSync('App/'+n,'utf8')).join('\n');
const gestures=playerControls+'\n'+native;
assert.match(native,/- \(UIStatusBarStyle\)preferredStatusBarStyle/);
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
// Hidden controls return on a video tap. Visible controls bypass stage gestures.
assert.match(native,/if\(finished && !visible && button\.alpha<0\.5\)button.alpha=lock.alpha=0;/);
assert.match(native,/if\(voice \|\| !autoHide\)visible=YES/);
assert.match(native,/exitWide\.alpha<0\.5/);
assert.match(playerControls,/gesture==revealTap\)return lockShield && touch\.view==lockShield/);
assert.match(playerControls,/endInteraction \{\s*\[playback endBoost\];\s*heldRate=0/);
assert.match(playerControls,/gesture.state==UIGestureRecognizerStateEnded\)\{\s*if\(dragMode==DragTime\)\{\s*\[playback seek:dragTarget\]/);
assert.match(playerControls,/if\(!pinch.enabled\)screen.videoGravity=AVLayerVideoGravityResizeAspect;/);
assert.match(playerControls,/if\(!brightnessEnabled\)\[self restoreBrightness\]/);
assert.match(native,/sceneWillResignActive:[^{]*\{[^}]+suspendGestures/);
// A temporary system sheet is not a hidden/background scene. Guard inactivity
// is immediate, while the app-switcher cover and final site teardown belong
// to the real background callback.
const sceneDelegate=fs.readFileSync('App/main.m','utf8').split('@implementation SceneDelegate')[1];
const resign=sceneDelegate.split('- (void)sceneWillResignActive:')[1].split('- (void)sceneDidEnterBackground:')[0];
const background=sceneDelegate.split('- (void)sceneDidEnterBackground:')[1].split('- (void)sceneDidBecomeActive:')[0];
assert.match(resign,/setSceneInactive:YES holdingFreeSite:YES/);
assert.doesNotMatch(resign,/privacyCover/);
assert.match(background,/setSceneInactive:YES/);
assert.match(background,/addSubview:self.privacyCover/);

assert.match(native,/numberOfTapsRequired\s*==\s*1/);
assert.match(playerControls,/finishSleep\s*\{[^]*?sleepEnded[^]*?\[self capturePosition\]/);
const plist=fs.readFileSync('App/Info.plist','utf8');
assert.match(plist,/UIApplicationSceneManifest[\s\S]*UISceneDelegateClassName<\/key>\s*<string>SceneDelegate/);
assert.match(native,/initWithWindowScene:/);
assert.match(native,/if \(item.status != 1 \|\| initialSeekPending\) return;[\s\S]*?emit:@"streamSample"/);
assert.match(native,/trafficReady=usage!=nil;/);
assert.match(native,/command==KadrOp_library\?libraryReady:trafficReady/);
assert.match(native,/metricsSeek\(&metrics\);\s*\[transport seekToTime:.*trackSeek:target/);
assert.match(native,/removeTimeObserver:streamObserver/);
assert.match(native,/addPeriodicTimeObserverForInterval:/);
assert.match(native,/if\(sceneInactive \|\| !ready\)return;\s*\[self emit:@"streamSample"/);
assert.match(native,/storageReady && libraryReady && !clearing && !sceneInactive && !\[snapshots pending:@"settings.json"\][\s\S]*?isEqualToString:acknowledgedCheckpoint/);
assert.doesNotMatch(fs.readFileSync('App/panel.js','utf8'),/post\('tick'/);
console.log('PASS native gesture wiring for one-tap controls and double-tap seeking');

const lockBody=playerControls.slice(playerControls.indexOf('- (void)lockTouches'),playerControls.indexOf('- (void)clearSeek'));
assert(!lockBody.includes('startBufferedVideo'));
assert.match(lockBody,/startButton.hidden=YES/);
assert.match(playerControls,/sender==startButton && !lockShield && !expanded/);
assert.match(playerControls,/unlockTouches \{[^}]*startButton.hidden=NO/);
assert.match(playerControls,/if\(timer==sleepTimer\)/);
assert.match(playerControls,/detachControls \{[^}]*cancelSleep[^}]*suspendGestures/);
assert.match(native,/if\(controller==screen\)\{\[self unlockTouches\];\[self suspendGestures\]/);
const restoreAVKit=fs.readFileSync('App/PlayerPresentation.h','utf8').split('restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:')[1].split('\n}')[0];
assert.match(restoreAVKit,/controller && controller==screen && \[surface current:generation\]/);
assert.match(restoreAVKit,/ready && negotiated && panelSession && !clearing/);
assert.match(restoreAVKit,/transport && controller\.player==transport/);
assert.match(restoreAVKit,/self\.view\.window && controller\.view\.window==self\.view\.window && panel\.window==self\.view\.window/);
assert.match(restoreAVKit,/if\(current\)\{\[self unlockTouches\];\[self emit:@"restore" value:@\(streamID\)\];\}\s*completion\(current\);/);
assert.equal(restoreAVKit.match(/completion\(/g).length,1);
const restoreLens=fs.readFileSync('App/LensPresentation.h','utf8').split('restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:')[1].split('\n}')[0];
assert.match(restoreLens,/controller && controller==lensPiP && \[surface current:generation\]/);
assert.match(restoreLens,/ready && negotiated && panelSession && !clearing/);
assert.match(restoreLens,/lens.video.player==transport/);
assert.match(restoreLens,/self\.view\.window && lens\.window==self\.view\.window && panel\.window==self\.view\.window/);
assert.match(restoreLens,/if\(current && !lensRestored\)/);
assert.equal(restoreLens.match(/completion\(/g).length,1);
assert.match(native,/owner->generation!=expectedGeneration/);
assert.match(native,/addPeriodicTimeObserverForInterval:[^}]+owner->generation==observerGeneration/);
assert.match(native,/toolbarOnly && !kadrPanelReceives/);
console.log('PASS static native guards for preload, lock, teardown, stale PiP, seek and timer');

// The run loop retains the forwarding target. A selector declared only on
// the session would compile, then crash on the first wall-clock tick.
for(const path of ['build-mac.sh','tests/simulator.sh','build.ps1']){
  const script=fs.readFileSync(path,'utf8');
  if(path==='build.ps1'){
    assert.doesNotMatch(script,/KADR_CROSS|Bindings\.h|objc-layout|legacy-abi|tools[\\/]link\.js/);
    assert.match(script,/node tools\/resources.js/);
    assert.doesNotMatch(script.replace("-Filter '*.ipa'",''),/package\.js|\.ipa/);
    assert.match(script,/Get-ChildItem -File -Filter '\*\.ipa'/);
    assert.match(script,/Test-Path -LiteralPath '\.build\/Payload\/Kadr.app\/Kadr'/);
    continue;
  }
  for(const unit of ['KadrStore','KadrNetworkGuard','KadrPathMonitor', 'KadrRequestClient', 'KadrSiteSession', 'KadrArchiveStore', 'KadrPlayerSurface', 'KadrPlaybackSession']){
    assert(script.includes('App/'+unit+'.m'),path+' missing '+unit);
  }
  assert(script.includes(path==='build-mac.sh'?'App/main.m':'"$source_file"'));
  assert.doesNotMatch(script,/KADR_CROSS|Bindings\.h/);
  if(path==='build-mac.sh'){
    assert.match(script,/xcrun --sdk iphoneos clang .* -include tools\/device-build.h/);
    assert.match(script,/node tools\/package.js "\$version" "\$device\/Kadr"/);
  }
  for(const flag of ['-Wall','-Werror=implicit-function-declaration','-Werror=incompatible-pointer-types'])
    assert(script.includes(flag),path+' missing '+flag);
}
for(const unit of ['main.m','KadrStore.h','KadrNetworkGuard.h','KadrPlaybackSession.h'])
  assert.doesNotMatch(fs.readFileSync('App/'+unit,'utf8'),/Bindings\.h/);
const service=fs.readFileSync('App/KadrPlaybackSession.m','utf8');
assert.doesNotMatch(service,/Cinema|KadrNetworkGuard|WKWebView/);
assert.match(service,/scheduledTimerWithTimeInterval:1 target:tick\s+selector:@selector\(tick:\)/);
assert.match(service,/@implementation KadrPlaybackTick\s+- \(void\)tick:\(NSTimer\*\)timer \{ \[self.owner streamTimerFired:timer\]/);
assert.match(service,/if\(timer==streamTimer\)\[self serviceStream\]/);
assert.match(service,/owner->generation==epoch && owner->transport.currentItem==item && owner->explicitSeekSerial==serial/);
assert.match(service,/owner->generation!=expectedGeneration \|\| owner->transport.currentItem!=item/);
assert.match(service,/delegate=nil;[^]*streamTimer invalidate[^]*removeTimeObserver:streamObserver[^]*replaceCurrentItemWithPlayerItem:nil/);
assert.match(native,/!lens && lensOrigin && !handoff && !replacingLens\)\[self returnLensGeometry\]/);
console.log('PASS independent session ownership, timer forwarding and stale completions');
for(const file of ['simulator','simulator-lens','simulator-media','simulator-archive']){
  const fixture=fs.readFileSync('tests/'+file+'.m','utf8');
  assert(fixture.includes('#import "../App/main.m"'));
  assert.doesNotMatch(fixture,/app->(?:streamStarted|streamTimer|streamObserver|pausePending|initialSeekPending|restoringVOD|interruptionToken)|\[app (?:trackSeek|containsPoint):/);
}
assert.match(service,/canControlPlayback \{\s*return generation && transport.currentItem && \[delegate currentPlaybackAllowed\]/);
assert.match(service,/play \{\s*if\(!\[self canControlPlayback\]\)return;\s*pausePending=NO/);
assert.match(service,/setSpeed:\(float\)rate \{\s*if\(!\[self canControlPlayback\]\)return;\s*\[self endBoost\];\s*transport.defaultRate=rate/);
assert.match(service,/beginBoost \{\s*if\(!\[self canControlPlayback\][^]*?priorRate=transport.rate;[^]*?transport.rate=2/);
assert.match(service,/boostGeneration==generation && boostItem && boostItem==transport.currentItem/);
const endBoost=service.slice(service.indexOf('- (void)endBoost {'),service.indexOf('- (void)seek:'));
assert.match(endBoost,/if\(!owns\)return;[^]*?if\(!\[self canControlPlayback\]\)\{pausePending=YES;\[transport pause\];return;\}\s*if\(!pausePending && transport.rate==2\)transport.rate=restore/);
assert.doesNotMatch(endBoost.split('if(![self canControlPlayback])')[0],/transport\.rate/);
assert.doesNotMatch(endBoost,/defaultRate\s*=|\[transport play\]/);

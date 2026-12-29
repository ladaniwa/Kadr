// Separate executable and clean container. AVKit smoke remains unchanged.
#define KADR_SIM_TEST 1
#import "../App/main.m"
#if !TARGET_OS_SIMULATOR
#error Simulator only
#endif
@implementation Cinema (LensSmoke)
+ (void)load {
    dispatch_async(dispatch_get_main_queue(), ^{
        __block int step=0;
        __block BOOL busy=NO;
        __block NSUInteger token=0;
        __block double position=0;
        __block AVPlayer *original=nil;
        [NSTimer scheduledTimerWithTimeInterval:0.4 repeats:YES block:^(NSTimer *timer){
            Cinema *app=((AppDelegate*)UIApplication.sharedApplication.delegate).controller;
            if(!app || busy || !app->ready || app->sceneInactive)return;
            void (^finish)(NSString*)=^(NSString *result){
                [timer invalidate];
                [result writeToURL:localURL(@"lens.txt") atomically:YES encoding:NSUTF8StringEncoding error:NULL];
            };
#define CHECK(c) do { if(!(c)){finish([NSString stringWithFormat:@"FAIL Lens step %d line %d",step,__LINE__]);return;} } while(0)
            if(step==0){
                if(!app->online || app->costly)return;
                busy=YES;
                [app->panel evaluateJavaScript:
                    @"(()=>{if(!net.allowed||!installation)return false;"
                     "if(mode==='intro')action('intro-skip');if(mode!=='library')return false;"
                     "action('settings');if(!prefs.lens)action('lens');"
                     "NativeStream.open('https://example.org/fixture.mp4',false);return direct?.lens===true})()"
                    completionHandler:^(id result,NSError *error){
                        if(error)finish(@"FAIL Lens JS startup");
                        if([result isEqual:@YES])step=1;
                        busy=NO;
                    }];
                return;
            }
            KadrLensView *surface=app->lens;
            if(step==1){
                if(!surface.window || !surface.video.readyForDisplay || CMTimeGetSeconds(app->transport.currentTime)<0.5)return;
                token=app->generation;original=app->transport;
                CHECK(original && !app->screen && surface.video.player==original && app->streamObserver && app->streamTimer);
                CHECK(![app->panel pointInside:CGPointMake(16,app->panel.bounds.size.height-12) withEvent:nil]);
                app->panel.alertHeight=84;
                CHECK([app->panel pointInside:CGPointMake(16,app->panel.bounds.size.height-12) withEvent:nil]);
                app->panel.alertHeight=0;
                CHECK(!app->lensPiP || [AVPictureInPictureController isPictureInPictureSupported]);
                CHECK(!app->lensPiP.pictureInPictureActive);
                [app updateLens];
                CHECK(surface.pipButton.hidden==!app->lensPiP);
                CHECK(!surface.pipButton.enabled || app->lensPiP.pictureInPicturePossible);
                [surface.playButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                CHECK(original.rate==0 && app->pausePending);
                app->costly=YES;app->permission=NO;
                [surface.playButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                CHECK(original.rate==0);
                app->costly=NO;[app updateLens];
                [surface.playButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                step=20;
            }else if(step==20 && original.rate>0){
                // Drive the actual panel and native command bridge on the local fixture.
                [app->panel evaluateJavaScript:
                    @"net.kind='wifi';prefs.usage.wifi={limits:[1,0,0],action:'ask'};"
                     "Usage.start();Usage.bytes(600000,true)" completionHandler:nil];
                step=21;
            }else if(step==21 && app->lensAlarm && app->panel.alertHeight>0){
                CHECK(app->pausePending && original.rate==0 && !surface.timeline.enabled);
                CHECK(!app->lensPiP.canStartPictureInPictureAutomaticallyFromInline);
                CHECK([app->panel pointInside:CGPointMake(30,app->panel.bounds.size.height-10) withEvent:nil]);
                [app lensAction:surface.playButton];
                [app lensSeek:surface.aheadButton];
                CHECK([app seekPosition:5 from:1]<0 && original.rate==0);
                [app->panel evaluateJavaScript:
                    @"post('resumeUsage',{id:streamID,ticket:0,manual:false});action('usage-dismiss')"
                    completionHandler:nil];
                step=22;
            }else if(step==22 && !app->panel.alertHeight){
                CHECK(app->lensAlarm && original.rate==0);
                [app lensAction:surface.playButton];
                CHECK(original.rate==0);
                step=23;
            }else if(step==23 && app->panel.alertHeight>0){
                [app updatePath:@"off" online:NO costly:NO limited:NO];
                CHECK(app->transport==original && app->lensAlarm && app->pausePending && !app->transport.rate);
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                CHECK(app->transport==original && app->lensAlarm && app->generation==token);
                position=CMTimeGetSeconds(original.currentTime);
                original.defaultRate=1.25;
                [app updatePath:@"cell" online:YES costly:YES limited:NO];
                CHECK(!app->transport && !original.currentItem && app->handoff && !app->permission);
                CHECK(!app->site && !app->probeSession && !app->imageSession);
                [app->panel evaluateJavaScript:@"post('permit',{kind:'cell',pathEpoch:net.pathEpoch-1})" completionHandler:nil];
                step=30;
            }else if(step==30){
                CHECK(!app->permission && !app->transport);
                [app->panel evaluateJavaScript:@"action('permit')" completionHandler:nil];
                step=31;
            }else if(step==31 && app->transport && !app->restoringVOD){
                CHECK(app->permission && app->permissiveAsset && app->lensAlarm && !app->handoff);
                CHECK(app->transport.rate==0 && app->transport.defaultRate==1.25 && !app->preloadGoal);
                CHECK(__builtin_fabs(CMTimeGetSeconds(app->transport.currentTime)-position)<0.2);
                [app updatePath:@"off" online:NO costly:NO limited:NO];
                CHECK(!app->transport && !app->permission && app->handoff);
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                step=32;
            }else if(step==32 && app->transport && !app->restoringVOD && app->panel.alertHeight>0){
                CHECK(!app->permissiveAsset && app->lensAlarm && app->transport.rate==0);
                CHECK(__builtin_fabs(CMTimeGetSeconds(app->transport.currentTime)-position)<0.2);
                original=app->transport;token=app->generation;
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                CHECK(original==app->transport && token==app->generation);
                [app->panel evaluateJavaScript:@"action('usage-resume')" completionHandler:nil];
                step=24;
            }else if(step==24 && !app->lensAlarm && original.rate>0){
                [app lensAction:surface.playButton];
                CHECK(original.rate==0);
                [app->panel evaluateJavaScript:
                    @"prefs.usage.wifi.action='pause';Usage.start();Usage.bytes(600000,true)"
                    completionHandler:nil];
                step=25;
            }else if(step==25 && app->lensAlarm && app->panel.alertHeight>0){
                [app lensAction:surface.playButton];CHECK(original.rate==0);
                [app->panel evaluateJavaScript:@"action('usage-dismiss')" completionHandler:nil];
                step=26;
            }else if(step==26 && !app->lensAlarm && !app->panel.alertHeight){
                CHECK(original.rate==0 && app->pausePending);
                [app lensAction:surface.playButton];
                step=2;
            }else if(step==2){
                if(original.rate<=0)return;
                [app interruptLens:token-1];
                CHECK(original.rate>0);
                [app interruptLens:token];
                CHECK(original.rate==0 && app->pausePending);
                [surface.lockButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                CHECK(app->lockShield && app->unlockButton && !surface.deck.userInteractionEnabled);
                [app->unlockButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                CHECK(!app->lockShield && surface.deck.userInteractionEnabled);
                [surface setChrome:NO];
                CHECK(!surface.topBar.userInteractionEnabled && surface.deck.accessibilityElementsHidden);
                [app showLens];
                CHECK(surface.topBar.userInteractionEnabled && !surface.deck.accessibilityElementsHidden);
                [surface.rotateButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                step=3;
            }else if(step==3){
                CHECK(surface && original==app->transport && app->generation==token);
                CHECK(surface.exitButton.bounds.size.width>=44 && surface.timeline.bounds.size.height>=44);
                CHECK(CGRectContainsRect(surface.bounds,surface.topBar.frame) && CGRectContainsRect(surface.bounds,surface.deck.frame));
                [surface.settingsButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                step=4;
            }else if(step==4 && app->expanded){
                [app->panel evaluateJavaScript:@"action('close')" completionHandler:nil];
                step=5;
            }else if(step==5 && !app->expanded){
                CHECK(original==app->transport && surface.video.player==original);
                [app->panel evaluateJavaScript:
                    @"prefs.usage.wifi.action='ask';Usage.start();Usage.bytes(600000,true)"
                    completionHandler:nil];
                step=27;
            }else if(step==27 && app->lensAlarm){
                [surface.exitButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                step=6;
            }else if(step==6 && !app->transport){
                CHECK(!app->screen && !app->lens && !app->lensPiP && !app->streamObserver && !app->streamTimer);
                CHECK(!app->interruptionToken && !app->panel.nativeBar && !original.currentItem);
                CHECK(!app->lensAlarm);
                [app->panel evaluateJavaScript:@"NativeStream.open('https://example.org/next.mp4',false)" completionHandler:nil];
                step=7;
            }else if(step==7 && surface && app->transport.rate>0){
                CHECK(!app->lensAlarm && app->generation!=token && app->transport!=original);
                if(CMTimeGetSeconds(app->transport.currentTime)<0.5)return;
                [app lensAction:surface.playButton];
                CHECK(app->pausePending && !app->transport.rate);
                [app updatePath:@"cell" online:YES costly:YES limited:NO];
                CHECK(app->handoff && ![app->handoff[@"run"] boolValue]);
                [app->panel evaluateJavaScript:@"action('permit')" completionHandler:nil];
                step=50;
            }else if(step==50 && surface && ![app startupLocked]){
                CHECK(app->permission && !app->transport.rate && app->pausePending);
                [app lensAction:surface.playButton];step=51;
            }else if(step==51 && app->transport.timeControlStatus==2){
                position=CMTimeGetSeconds(app->transport.currentTime);
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                CHECK([app->handoff[@"run"] boolValue] && __builtin_fabs([app->handoff[@"time"] doubleValue]-position)<0.2);
                step=52;
            }else if(step==52 && surface && app->transport.timeControlStatus==2){
                CHECK(!app->permissiveAsset && CMTimeGetSeconds(app->transport.currentTime)>=position-0.2);
                [surface.exitButton sendActionsForControlEvents:UIControlEventTouchUpInside];step=8;
            }else if(step==8 && !app->transport){
                // The same isolated container now takes the actual AVKit route.
                [app->panel evaluateJavaScript:
                    @"prefs.remember=false;prefs.lens=false;prefs.comfort.preload=0;"
                     "NativeStream.open('https://example.org/continuity.mp4',false)"
                    completionHandler:nil];
                step=40;
            }else if(step==40 && app->screen.readyForDisplay && app->transport.rate>0){
                original=app->transport;token=app->generation;
                if(![app containsPoint:2 item:original.currentItem duration:CMTimeGetSeconds(original.currentItem.duration)])return;
                [original pause];original.defaultRate=1.25;
                [app updatePath:@"off" online:NO costly:NO limited:NO];
                CHECK(app->transport==original && token==app->generation && !app->handoff);
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                CHECK(app->transport==original && !original.rate && !app->permissiveAsset);
                // Handoff in the same main-queue turn as an explicit, still-pending seek.
                [original seekToTime:CMTimeMakeWithSeconds(2,600) completionHandler:[app trackSeek:2]];
                [app updatePath:@"cell" online:YES costly:YES limited:NO];
                CHECK(app->handoff && !app->transport && !app->permission);
                CHECK([app->handoff[@"time"] doubleValue]==2 && ![app->handoff[@"run"] boolValue]);
                [app->panel evaluateJavaScript:@"action('permit')" completionHandler:nil];
                step=41;
            }else if(step==41 && app->screen && !app->restoringVOD){
                CHECK(app->screen.player==app->transport && app->screen.showsPlaybackControls);
                CHECK(app->transport!=original && !app->transport.rate && app->transport.defaultRate==1.25);
                CHECK(__builtin_fabs(CMTimeGetSeconds(app->transport.currentTime)-2)<0.2);
                CHECK(app->pausePending);
                [app->screen.player play]; // AVKit owns Play, no Lens or panel callback.
                step=53;
            }else if(step==53 && app->transport.timeControlStatus==2){
                position=CMTimeGetSeconds(app->transport.currentTime);
                CHECK(app->pausePending && position>=1.8);
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                CHECK([app->handoff[@"run"] boolValue] && __builtin_fabs([app->handoff[@"time"] doubleValue]-position)<0.2);
                step=54;
            }else if(step==54 && app->screen && app->transport.timeControlStatus==2){
                CHECK(!app->permissiveAsset && CMTimeGetSeconds(app->transport.currentTime)>=position-0.2);
                [app finishSleep];
                [app updatePath:@"cell" online:YES costly:YES limited:NO];
                CHECK(app->handoff && ![app->handoff[@"run"] boolValue]);
                [app->panel evaluateJavaScript:@"action('permit')" completionHandler:nil];
                step=55;
            }else if(step==55 && app->screen && ![app startupLocked]){
                CHECK(app->permission && !app->transport.rate);
                [app->panel evaluateJavaScript:@"post('revoke')" completionHandler:nil];
                step=42;
            }else if(step==42 && !app->permission && app->handoff){
                CHECK(!app->transport && !app->site);
                [app->panel evaluateJavaScript:@"action('cancel-recovery')" completionHandler:nil];
                step=43;
            }else if(step==43 && !app->handoff && !app->transport){
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                // A real AVKit controller must be inaccessible until the exact seek succeeds.
                NSDictionary *request=@{@"url":@"https://example.org/negative.mp4",@"host":@"example.org",
                    @"id":@900,@"time":@2,@"limit":@0,@"wifi":@"fast",@"pathEpoch":@((NSInteger)app->pathEpoch)};
                [app playStream:request];
                CHECK(app->screen && !app->screen.showsPlaybackControls && !app->screen.player);
                CHECK(!app->screen.allowsPictureInPicturePlayback && !app->screen.canStartPictureInPictureAutomaticallyFromInline);
                CHECK(!app->transport.rate && [app seekPosition:1 from:0]<0);
                [app updatePath:@"cell" online:YES costly:YES limited:NO];
                CHECK(app->handoff && !app->transport && [app->handoff[@"time"] doubleValue]==2);
                NSMutableDictionary *resume=[NSMutableDictionary dictionaryWithDictionary:request];
                resume[@"id"]=@901;resume[@"previousID"]=@900;resume[@"resumeToken"]=app->handoff[@"token"];
                resume[@"pathEpoch"]=@((NSInteger)app->pathEpoch);
                [app updatePath:@"off" online:NO costly:NO limited:NO];
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                [app playStream:resume];
                CHECK(!app->transport && app->handoff && app->streamID==900);
                resume[@"pathEpoch"]=@((NSInteger)app->pathEpoch);
                [app playStream:resume];
                CHECK(app->restoringVOD && app->screen && !app->screen.player && !app->screen.showsPlaybackControls);
                CHECK(!app->transport.rate && !app->screen.canStartPictureInPictureAutomaticallyFromInline);
                [app playerCommand:@{@"op":@"gestures",@"step":@10,@"boost":@YES,@"scrub":@YES}];
                CHECK(!app->skipTap.enabled && !app->hold.enabled && !app->swipe.enabled);
                // Simulate a changed VOD seek window before the new asset becomes ready.
                app->startPosition=3600;
                original=app->transport;step=44;
            }else if(step==44 && !app->transport){
                CHECK(!original.rate && !original.currentItem && !app->screen && !app->handoff);
                // A retained offline WKWebView must lose its queued commands, not its identity.
                WKWebView *view=[[WKWebView alloc] initWithFrame:app.view.bounds configuration:[WKWebViewConfiguration new]];
                app->site=view;app->webCommands=[NSMutableArray new];token=app->generation;
                [app updatePath:@"off" online:NO costly:NO limited:NO];
                CHECK(app->site==view && app->generation==token && !app->webCommands);
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                CHECK(app->site==view);
                [app updatePath:@"cell" online:YES costly:YES limited:NO];
                CHECK(!app->site && !app->permission);
                // Deliver old requests after a same-kind epoch flap, bypassing JS post's epoch stamping.
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                [app->panel evaluateJavaScript:
                    @"(()=>{const epoch=net.pathEpoch-2, receivePanel=window.receive;"
                     "window.rejected=[];window.receive=m=>{if(m.value?.id===991||m.value?.id===992){"
                     "if(m.value.pathEpoch===epoch && m.value.cancelled)rejected.push(m.type);return}receivePanel(m)};"
                     "for(const [id,op] of [[991,'checkUpdates'],[992,'poster']])"
                     "webkit.messageHandlers.controls.postMessage({op,id,wifiOnly:true,pathEpoch:epoch,"
                     "host:'example.org',url:'https://example.org/public/a.jpg'});})()"
                    completionHandler:nil];
                step=56;
            }else if(step==56){
                CHECK(!app->imageSession);
                busy=YES;
                [app->panel evaluateJavaScript:@"rejected.sort().join(',')==='posterResult,updateResult'"
                    completionHandler:^(id result,NSError *error){
                        if(error)finish(@"FAIL Lens stale command fixture");
                        if([result isEqual:@YES])step=57;
                        busy=NO;
                    }];
            }else if(step==57){
                finish(@"PASS Lens manual Play, AVKit manual Play, sleep, epoch cancellation, transport, Ask/Pause, new session, gate, interruption, controls, geometry, teardown, AVKit handoff, failed seek, offline, revoke, stale path, cancel, WK identity");
            }
#undef CHECK
        }];
    });
}
@end

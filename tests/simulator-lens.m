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
                [surface.exitButton sendActionsForControlEvents:UIControlEventTouchUpInside];step=8;
            }else if(step==8 && !app->transport){
                finish(@"PASS Lens transport, Ask/Pause, new session, gate, interruption, controls, geometry, teardown");
            }
#undef CHECK
        }];
    });
}
@end

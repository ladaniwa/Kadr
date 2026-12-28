// Compiled only for a disposable simulator. Exercise the real panel and native bridge.
#define KADR_SIM_TEST 1
#import "../App/main.m"
#if !TARGET_OS_SIMULATOR
#error Simulator only
#endif

#include <math.h>
// Atomic, fixture-only diagnostics survive until the shell copies them. No URLs, user data or cookies.
static void recordProbe(NSString *name, NSDictionary *fields) {
    NSData *json=[NSJSONSerialization dataWithJSONObject:fields options:0 error:nil];
    if(json)[json writeToURL:localURL(name) options:NSDataWritingAtomic error:nil];
}
#import "session-fixture.h"
@implementation Cinema (SimulatorChecks)
// Exercise only Kadr-owned views; keep every individual assertion in the diagnostic.
- (void)checkPlayerSurface:(void (^)(BOOL))done {
    NSMutableDictionary *c=[NSMutableDictionary dictionary];
    void (^finish)(void)=^{
        BOOL passed=![c.allValues containsObject:@NO];
        recordProbe(@"surface.json",@{@"pass":@(passed),@"checks":c});
        done(passed);
    };
    c[@"initialState"]=@(screen && !expanded && panel.toolbarOnly && !lockShield && !preloadGoal);
    if(![c[@"initialState"] boolValue]){finish();return;}
    CGFloat h=panel.bounds.size.height;
    CGPoint p=CGPointMake(24,h-72);
    c[@"videoPassThrough"]=@(![panel pointInside:p withEvent:nil]);
    panel.alertHeight=112;
    c[@"alertHit"]=@([panel pointInside:p withEvent:nil]);
    panel.alertHeight=0;
    c[@"alertReleased"]=@(![panel pointInside:p withEvent:nil]);
    c[@"toolbarHit"]=@([panel pointInside:CGPointMake(24,h-24) withEvent:nil]);
    preloadGoal=30;
    [self showPreload:2];[self.view layoutIfNeeded];
    c[@"preloadHeight"]=@(startButton && startButton.bounds.size.height>=44);
    c[@"preloadTitle"]=@([startButton titleColorForState:0]!=nil);
    c[@"preloadHit"]=@(startButton && [stage hitTest:startButton.center withEvent:nil]==startButton);
    [self lockTouches];[self.view layoutIfNeeded];
    [self playerViewControllerWillStartPictureInPicture:[AVPlayerViewController new]];
    c[@"lockedPreload"]=@(lockShield && startButton.hidden && preloadGoal==30);
    c[@"unlockHit"]=@(unlockButton && [stage hitTest:unlockPill.center withEvent:nil]==unlockButton);
    [self unlockTouches];
    c[@"restoredPreload"]=@(startButton && !startButton.hidden && preloadGoal==30);
    [self cancelPreload];
    [UIView performWithoutAnimation:^{[self showWide:YES];[self.view layoutIfNeeded];}];
    UIButton *exit=exitWide,*lock=wideLock;
    c[@"fullscreenControls"]=@(exit && lock);
    if(!exit || !lock){[self leaveWide];finish();return;}
    exit.backgroundColor=lock.backgroundColor=UIColor.clearColor;
    [self refreshPlayerPills];
    CGFloat alpha=UIAccessibilityIsReduceTransparencyEnabled()?1.0:0.85;
    c[@"sameExit"]=@(exit==exitWide);c[@"sameLock"]=@(lock==wideLock);
    c[@"exitStyle"]=@(fabs(CGColorGetAlpha(exit.backgroundColor.CGColor)-alpha)<0.01);
    c[@"lockStyle"]=@(fabs(CGColorGetAlpha(lock.backgroundColor.CGColor)-alpha)<0.01);
    c[@"wideBounds"]=@(stage.bounds.size.width>stage.bounds.size.height);
    c[@"exitInBounds"]=@(CGRectContainsRect(stage.bounds,exit.frame));
    c[@"lockInBounds"]=@(CGRectContainsRect(stage.bounds,lock.frame));
    c[@"exitTarget"]=@(exit.bounds.size.width>=44 && exit.bounds.size.height>=44);
    c[@"lockTarget"]=@(lock.bounds.size.width>=44 && lock.bounds.size.height>=44);
    BOOL (^hit)(UIButton *)=^BOOL(UIButton *button){return [stage hitTest:button.center withEvent:nil]==button;};
    c[@"exitHit"]=@(hit(exit));c[@"lockHit"]=@(hit(lock));
    BOOL expectHidden=!UIAccessibilityIsVoiceOverRunning() && autoHide;
    [self setExitVisible:NO];
    recordProbe(@"surface.json",@{@"stage":@"wait-hide-completion",@"expectHidden":@(expectHidden),@"checks":c});
    // Shipping controls deliberately keep alpha .02 and remain tappable during the fade.
    // The completion sets BOTH alphas to exactly zero. Observe that postcondition, not elapsed delay.
    double deadline=NSProcessInfo.processInfo.systemUptime+2;
    [NSTimer scheduledTimerWithTimeInterval:0.04 repeats:YES block:^(NSTimer *poll){
        BOOL settled=expectHidden?(exit.alpha==0 && lock.alpha==0):(exit.alpha==1 && lock.alpha==1);
        if(!settled && NSProcessInfo.processInfo.systemUptime<deadline)return;
        [poll invalidate];
        c[@"hideSettled"]=@(settled);
        c[@"exitHitAfterHide"]=@(hit(exit)==!expectHidden);
        c[@"lockHitAfterHide"]=@(hit(lock)==!expectHidden);
        [UIView performWithoutAnimation:^{[self setExitVisible:YES];}];
        c[@"exitHitRestored"]=@(hit(exit));c[@"lockHitRestored"]=@(hit(lock));
        [self leaveWide];finish();
    }];
}
+ (void)load {
    dispatch_async(dispatch_get_main_queue(), ^{
        static LocalSessionFixture *sessions;
        sessions=[LocalSessionFixture new];
        sessions.port=[NSString stringWithContentsOfURL:localURL(@"port.txt") encoding:NSUTF8StringEncoding error:NULL];
        sessions.relaunch=[[NSFileManager defaultManager] fileExistsAtPath:localURL(@"first-library.json").path];
        [sessions next];
        __block int step=0;
        __block BOOL busy=NO;
        __block double displayMs=0;
        __block NSString *jsStage=@"not-called";
        [NSTimer scheduledTimerWithTimeInterval:0.5 repeats:YES block:^(NSTimer *timer){
            Cinema *app=((AppDelegate *)UIApplication.sharedApplication.delegate).controller;
            NSString *phase=@[@"init-panel",@"playback",@"surface-check",@"panel-timing",@"teardown"][step];
            if(!app){recordProbe(@"player-stage.json",@{@"stage":@"wait-controller"});return;}
            AVPlayer *player=app->screen.player;
            double seconds=player?CMTimeGetSeconds(player.currentTime):NAN;
            recordProbe(@"player-stage.json",@{@"stage":phase,@"js":jsStage,@"busy":@(busy),
              @"panelReady":@(app->ready),@"panelAttached":@(app->panel.window!=nil),@"online":@(app->online),
              @"costly":@(app->costly),@"screenAttached":@(app->screen.view.window!=nil),
              @"readyForDisplay":@(app->screen.readyForDisplay),@"currentTime":isfinite(seconds)?@(seconds):NSNull.null,
              @"itemStatus":@(player.currentItem.status),@"timeControlStatus":@(player.timeControlStatus),
              @"timerActive":@(app->streamTimer!=nil),@"observerActive":@(app->streamObserver!=nil),
              @"trafficReady":@(app->trafficReady),@"storageReady":@(app->storageReady),@"pendingWrites":@(app->pendingWrites.count)});
            if(busy || !app->ready || !app->panel.window)return;
            if(step==0){
                if(!app->online || app->costly)return;
                busy=YES;
                [app->panel evaluateJavaScript:
                    @"(()=>{if(!net.allowed)return 'network';if(!installation)return 'installation';"
                     "if(!installation.existing){if(mode!=='intro')return 'intro';action('intro-skip');}"
                     "if(mode!=='library'||!net.allowed||document.querySelectorAll('#tabs button').length!==4)return 'tabs';"
                     "save();post('library',{data:JSON.stringify({v:1,history:[],favorites:[],later:[]})});"
                     "post('traffic',{data:'{}'});NativeStream.open('https://example.org/fixture.mp4',false);return 'opened'})()"
                    completionHandler:^(id value,NSError *error){
                        jsStage=error?@"init-js-error":value?:@"no-init-result";
                        if([value isEqual:@"opened"])step=1;
                        busy=NO;
                    }];
            }else if(step==1){
                if(!app->screen.view.window || !app->screen.readyForDisplay)return;
                if(!displayMs)displayMs=[app milliseconds]-app->streamStarted;
                if(!(seconds>=1))return;
                step=2;busy=YES;
                [app checkPlayerSurface:^(BOOL ok){
                    if(!ok){
                        recordProbe(@"smoke-failure.json",@{@"failed":@"checkPlayerSurface",@"details":@"surface.json"});
                        [timer invalidate];
                    }else step=3;
                    busy=NO;
                }];
            }else if(step==3){
                busy=YES;
                [app->panel evaluateJavaScript:
                    @"(()=>{if(!(media?.pos>0))return 'wait-position';if(!(media.timing?.firstFrame>=0))return 'wait-first-frame';"
                     "if(!(media.timing?.start>=0))return 'wait-start';NativeStream.returnToSite();return direct?'still-open':'closed'})()"
                    completionHandler:^(id value,NSError *error){
                        jsStage=error?@"close-js-error":value?:@"no-close-result";
                        if([value isEqual:@"closed"])step=4;
                        busy=NO;
                    }];
            }else if(step==4 && !app->screen && !app->streamTimer && !app->streamObserver &&
                     !app->trafficReady && app->storageReady && !app->pendingWrites.count){
                [timer invalidate];
                NSString *result=[NSString stringWithFormat:@"PASS local AVPlayer readyForDisplay observed after %.0f ms (500 ms polling)",displayMs];
                [result writeToURL:localURL(@"smoke.txt") atomically:YES encoding:NSUTF8StringEncoding error:NULL];
            }
        }];
    });
}
@end

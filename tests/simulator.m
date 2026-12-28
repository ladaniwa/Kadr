// Compiled only for a disposable simulator. Exercise the real panel and native bridge.
#define KADR_SIM_TEST 1
#import "../App/main.m"
#if !TARGET_OS_SIMULATOR
#error Simulator only
#endif

@implementation Cinema (SimulatorChecks)
// Exercise only Kadr-owned views, never AVKit's private control hierarchy.
- (BOOL)checkPlayerSurface {
    if(!screen || expanded || !panel.toolbarOnly || lockShield || preloadGoal)return NO;
    CGFloat h=panel.bounds.size.height;
    CGPoint p=CGPointMake(24,h-72);
    if([panel pointInside:p withEvent:nil])return NO;
    panel.alertHeight=112;
    BOOL catchesAlert=[panel pointInside:p withEvent:nil];
    panel.alertHeight=0;
    if(!catchesAlert || [panel pointInside:p withEvent:nil] ||
       ![panel pointInside:CGPointMake(24,h-24) withEvent:nil])return NO;
    // Fixture-only pending preload. Lock and unlock must leave it pending.
    preloadGoal=30;
    [self showPreload:2];
    [self.view layoutIfNeeded];
    BOOL playHit=[stage hitTest:startButton.center withEvent:nil]==startButton;
    [self lockTouches];
    [self.view layoutIfNeeded];
    [self playerViewControllerWillStartPictureInPicture:[AVPlayerViewController new]];
    BOOL locked=lockShield && startButton.hidden && preloadGoal==30;
    BOOL unlockHit=unlockButton && [stage hitTest:unlockPill.center withEvent:nil]==unlockButton;
    [self unlockTouches];
    BOOL restored=startButton && !startButton.hidden && preloadGoal==30;
    [self cancelPreload];
    return playHit && locked && unlockHit && restored;
}
+ (void)load {
    dispatch_async(dispatch_get_main_queue(), ^{
        __block int step=0;
        __block BOOL busy=NO;
        __block double displayMs=0;
        [NSTimer scheduledTimerWithTimeInterval:0.5 repeats:YES block:^(NSTimer *timer){
            Cinema *app=((AppDelegate *)UIApplication.sharedApplication.delegate).controller;
            if(busy || !app || !app->ready || !app->panel.window)return;
            if(step==0){
                if(!app->online || app->costly)return;
                busy=YES;
                [app->panel evaluateJavaScript:
                    @"(()=>{if(!net.allowed || !installation)return false;"
                     "if(!installation.existing){if(mode!=='intro')return false;action('intro-skip');}"
                     "if(mode!=='library'||!net.allowed||document.querySelectorAll('#tabs button').length!==4)return false;"
                     "save();post('library',{data:JSON.stringify({v:1,history:[],favorites:[],later:[]})});"
                     "post('traffic',{data:'{}'});NativeStream.open('https://example.org/fixture.mp4',false);return true})()"
                    completionHandler:^(id value,NSError *error){
                        if(error)NSLog(@"Panel error: %@",error);
                        if([value boolValue])step=1;
                        busy=NO;
                    }];
            }else if(step==1){
                if(!app->screen.view.window || !app->screen.readyForDisplay)return;
                if(!displayMs)displayMs=[app milliseconds]-app->streamStarted;
                if(!(CMTimeGetSeconds(app->screen.player.currentTime)>=1))return;
                if(![app checkPlayerSurface]){
                    NSLog(@"FAIL toolbar region, preload or unlock hit testing");
                    [timer invalidate];return;
                }
                busy=YES;
                [app->panel evaluateJavaScript:@"if(media?.pos>0 && media.timing?.firstFrame>=0 && media.timing.start>=0)NativeStream.returnToSite(); !direct"
                    completionHandler:^(id value,NSError *error){
                        if([value boolValue])step=2;
                        busy=NO;
                    }];
            }else if(!app->screen && !app->streamTimer && !app->streamObserver &&
                     !app->trafficReady && app->storageReady && !app->pendingWrites.count){
                [timer invalidate];
                NSString *result=[NSString stringWithFormat:@"PASS local AVPlayer readyForDisplay observed after %.0f ms (500 ms polling)",displayMs];
                [result writeToURL:localURL(@"smoke.txt") atomically:YES encoding:NSUTF8StringEncoding error:NULL];
            }
        }];
    });
}
@end

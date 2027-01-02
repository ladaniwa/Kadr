// Separate executable and clean container. AVKit smoke remains unchanged.
#define KADR_SIM_TEST 1
#define KADR_SITE_FIXTURE 1
@class NSString;
static NSString *kadrSiteFixture(void);
#include <math.h>
#import "../App/main.m"
#if !TARGET_OS_SIMULATOR
#error Simulator only
#endif
static BOOL loginFixture=NO;
static NSString *kadrSiteFixture(void) {
    if(loginFixture)return @"<!doctype html><meta name=viewport content='width=device-width'>"
        "<form><input autocomplete='username'><input type='password' autocomplete='current-password'></form>";
    NSURL *file=[[NSBundle mainBundle] URLForResource:@"fixture" withExtension:@"mp4"];
    NSString *data=[[NSData dataWithContentsOfURL:file] base64EncodedStringWithOptions:0];
    return [NSString stringWithFormat:@"<!doctype html><meta name=viewport content='width=device-width'>"
        "<iframe width=300 height=190 srcdoc=\"<video autoplay muted playsinline width=280 src='data:video/mp4;base64,%@'></video>\"></iframe>"
        "<script>window.clip=()=>frames[0].document.querySelector('video')</script>",data];
}

// A rotation can update UIWindowScene and model frames before UIKit completes
// the transition. Wait on geometry, never on the desired hit-test result.
static BOOL lensProbeRectNear(CGRect a,CGRect b) {
    return fabs(a.origin.x-b.origin.x)<0.5 && fabs(a.origin.y-b.origin.y)<0.5 &&
        fabs(a.size.width-b.size.width)<0.5 && fabs(a.size.height-b.size.height)<0.5;
}
// Inspect the real output rectangle, not just the containing view frame.
// The 320x180 circle and edge guide must fit without cropping or distortion.
static BOOL lensProbeOriginalFrame(AVPlayerLayer *video) {
    CGRect b=video.bounds, actual=video.videoRect;
    double scale=fmin(b.size.width/320.,b.size.height/180.);
    return video.readyForDisplay && scale>0 && [video.videoGravity isEqual:AVLayerVideoGravityResizeAspect] &&
        fabs(CGRectGetMidX(actual)-CGRectGetMidX(b))<=1 && fabs(CGRectGetMidY(actual)-CGRectGetMidY(b))<=1 &&
        fabs(actual.size.width-scale*320)<=1 && fabs(actual.size.height-scale*180)<=1;
}
static BOOL lensProbeTransformNear(CATransform3D a,CATransform3D b) {
    const CGFloat x[]={a.m11,a.m12,a.m13,a.m14,a.m21,a.m22,a.m23,a.m24,
        a.m31,a.m32,a.m33,a.m34,a.m41,a.m42,a.m43,a.m44};
    const CGFloat y[]={b.m11,b.m12,b.m13,b.m14,b.m21,b.m22,b.m23,b.m24,
        b.m31,b.m32,b.m33,b.m34,b.m41,b.m42,b.m43,b.m44};
    for(NSUInteger i=0;i<16;i++)if(!(fabs(x[i]-y[i])<0.02))return NO;
    return YES;
}
static BOOL lensProbeLayerSettled(UIView *view,UIWindow *window) {
    CALayer *model=view.layer,*shown=model.presentationLayer;
    if(!window || (view!=window && view.window!=window))return NO;
    if(!shown)return model.animationKeys.count==0;
    return lensProbeRectNear(model.bounds,shown.bounds) &&
        fabs(model.position.x-shown.position.x)<0.5 && fabs(model.position.y-shown.position.y)<0.5 &&
        lensProbeTransformNear(model.transform,shown.transform);
}
static BOOL lensProbeLayerVisible(UIView *view) {
    if(!view.window || view.hidden || view.alpha<0.99)return NO;
    CALayer *model=view.layer,*shown=model.presentationLayer;
    return shown?shown.opacity>=0.99:model.animationKeys.count==0 && model.opacity>=0.99;
}
static BOOL lensProbeContains(UIView *root,UIView *target) {
    return root && target && (target==root || [target isDescendantOfView:root]);
}
static NSString *lensProbeView(UIView *view) {
    if(!view)return @"nil";
    CALayer *model=view.layer,*shown=model.presentationLayer;
    return [NSString stringWithFormat:@"%@ frame=%@ bounds=%@ pos=%@ shownFrame=%@ shownBounds=%@ shownPos=%@ alpha=%.3f/%.3f hidden=%d interact=%d",
        NSStringFromClass(view.class),NSStringFromCGRect(view.frame),NSStringFromCGRect(model.bounds),
        NSStringFromCGPoint(model.position),shown?NSStringFromCGRect(shown.frame):@"nil",
        shown?NSStringFromCGRect(shown.bounds):@"nil",shown?NSStringFromCGPoint(shown.position):@"nil",
        view.alpha,shown?shown.opacity:-1.,view.hidden,view.userInteractionEnabled];
}

@interface KadrPlaybackSession (LensProbe)
- (void (^)(BOOL))trackSeek:(double)target;
@end

@implementation Cinema (LensSmoke)
+ (void)load {
    dispatch_async(dispatch_get_main_queue(), ^{
        __block int step=0,lastStep=-1,abandonment=0;
        __block KadrPlaybackSession *previous=nil;
        __block void (^lateSeek)(BOOL)=nil;
        __block void (^currentSeek)(BOOL)=nil;
        __block BOOL busy=NO;
        __block BOOL checkedInterruptedBoost=NO;
        __block NSUInteger token=0;
        __block id<KadrPlayerSurface> previousSurface=nil;
        __block KadrLensView *oldLens=nil;
        __block UITapGestureRecognizer *oldTap=nil;
        __block NSArray<UIControl*> *oldControls=nil;
        __block KadrPlaybackSession *previousPlayback=nil;
        __block AVPlayerViewController *previousScreen=nil;
        __block double position=0;
        __block AVPlayer *original=nil;
        __block AVPlayerLayer *videoLayer=nil;
        __block WKWebView *page=nil;
        __block AVPlayerItem *originalItem=nil;
        __block NSInteger origin=0;
        __block NSUInteger rotationStable=0;
        __block BOOL rotationBaseSettled=NO, rotationRevealed=NO;
        __block double rotationDeadline=0,fromPageDeadline=0,returnDeadline=0;
        __block NSDictionary *returnProbe=nil;
        __block NSInteger fromPageID=0;
        __block NSArray<NSValue*> *rotationPrevious=nil;
        [NSTimer scheduledTimerWithTimeInterval:0.4 repeats:YES block:^(NSTimer *timer){
            if(lastStep!=step){
                lastStep=step;
                [[NSString stringWithFormat:@"Lens step %d\n",step] writeToURL:KadrStoreURL(@"lens-step.txt")
                    atomically:YES encoding:NSUTF8StringEncoding error:NULL];
            }
            Cinema *app=((AppDelegate*)UIApplication.sharedApplication.delegate).controller;
            if(!app || busy || !app->ready || app->sceneInactive)return;
            void (^finish)(NSString*)=^(NSString *result){
                [timer invalidate];
                [result writeToURL:KadrStoreURL(@"lens.txt") atomically:YES encoding:NSUTF8StringEncoding error:NULL];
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
                if(app->transport.timeControlStatus==AVPlayerTimeControlStatusWaitingToPlayAtSpecifiedRate){
                    CHECK(![app->playback beginBoost]);
                    return;
                }
                if(!surface.window || !surface.video.readyForDisplay || CMTimeGetSeconds(app->transport.currentTime)<0.5)return;
                if(app->transport.timeControlStatus!=2)return;
                token=app->generation;original=app->transport;
                AVPlayerItem *boosted=original.currentItem;
                [app->playback setSpeed:1.25];
                if(!checkedInterruptedBoost){
                    // Deterministically reproduce a zero reported rate while
                    // the session still owns 2x. This is not a real network stall.
                    CHECK([app->playback beginBoost] && original.rate==2);
                    [original pause];
                    CHECK(!original.rate && !app->playback.pausePending);
                    [app updatePath:@"off" online:NO costly:NO limited:NO];
                    CHECK(app->generation==token && app->transport==original && original.currentItem==boosted);
                    CHECK(app->playback.pausePending && !original.rate && original.defaultRate==1.25);
                    [app->playback endBoost];
                    [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                    CHECK(app->playback.pausePending && !original.rate && original.defaultRate==1.25);
                    checkedInterruptedBoost=YES;
                    [app->playback play];return;
                }
                CHECK([app->playback beginBoost] && original.rate==2);
                [app->playback endBoost];
                CHECK(original.rate==1.25 && [app->playback beginBoost]);
                [app updatePath:@"off" online:NO costly:NO limited:NO];
                CHECK(app->transport==original && original.currentItem==boosted && !original.rate && original.defaultRate==1.25);
                [app->playback setSpeed:1.75];[app->playback play];
                CHECK(![app->playback beginBoost] && !original.rate && original.defaultRate==1.25);
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                CHECK(app->generation==token && original.currentItem==boosted && !original.rate && original.defaultRate==1.25);
                [app->playback setSpeed:1];[app->playback play];
                CHECK(app->stage==surface && ![surface.layer isKindOfClass:[AVPlayerLayer class]]);
                CHECK([surface.video isKindOfClass:[AVPlayerLayer class]] && surface.video==surface.videoSurface.layer);
                CHECK(surface.subviews.firstObject==surface.videoSurface && surface.videoSurface.superview==surface);
                CHECK(!surface.videoSurface.userInteractionEnabled && surface.videoSurface.accessibilityElementsHidden);
                CHECK(surface.topBar.superview==surface && surface.deck.superview==surface);
                CHECK(CGRectEqualToRect(surface.bounds,surface.videoSurface.frame));
                CHECK(lensProbeOriginalFrame(surface.video));
                CHECK(!app->lensPiP || app->lensPiP.playerLayer==surface.video);
                CHECK(original && !app->screen && surface.video.player==original && app->playback.observingTime && app->playback.timerActive);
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
                CHECK(original.rate==0 && app->playback.pausePending);
                CHECK(![app->playback beginBoost] && original.rate==0);
                // Inject variant metadata, keeping the actual paused fixture item.
                NSArray *priorSizes=app->resolutions;
                double mark=CMTimeGetSeconds(original.currentTime);
                app->resolutions=@[@{@"width":@640,@"height":@360},@{@"width":@960,@"height":@720},
                    @{@"width":@1280,@"height":@720},@{@"width":@64,@"height":@36}];
                [app prepareLensQuality];
                CHECK(surface.qualityHeights.count==2 && !surface.qualityButton.hidden && surface.qualityButton.enabled);
                [surface.qualityButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                CHECK(surface.qualityOpen && surface.trackRows.count==4 && !app->expanded);
                UIButton *limit=(UIButton*)surface.trackRows[2];
                CHECK(limit.tag==720);
                surface.qualityEpoch++;
                [limit sendActionsForControlEvents:UIControlEventTouchUpInside];
                CHECK(!app->quality.height && surface.qualityOpen);
                surface.qualityEpoch=token;
                [limit sendActionsForControlEvents:UIControlEventTouchUpInside];
                CHECK(!surface.trackOverlay && boosted.preferredMaximumResolution.width==1280 &&
                    boosted.preferredMaximumResolution.height==720 && app->generation==token);
                [surface.qualityButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                UIButton *automatic=(UIButton*)surface.trackRows[1];
                [automatic sendActionsForControlEvents:UIControlEventTouchUpInside];
                [app lensTrackChoice:limit];
                CHECK(!app->quality.height && !boosted.preferredMaximumResolution.height && !surface.trackOverlay);
                CHECK(app->transport==original && original.currentItem==boosted && !original.rate &&
                    __builtin_fabs(CMTimeGetSeconds(original.currentTime)-mark)<0.1);
                app->resolutions=priorSizes;[app prepareLensQuality];
                app->costly=YES;[app->guard end];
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
                CHECK(app->playback.pausePending && original.rate==0 && !surface.timeline.enabled);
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
                CHECK(app->transport==original && app->lensAlarm && app->playback.pausePending && !app->transport.rate);
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                CHECK(app->transport==original && app->lensAlarm && app->generation==token);
                position=CMTimeGetSeconds(original.currentTime);
                original.defaultRate=1.25;
                [app updatePath:@"cell" online:YES costly:YES limited:NO];
                CHECK(!app->transport && !original.currentItem && app->handoff && !app->guard.permitted);
                CHECK(!app->browser.site && !app->requests.probing && !app->requests.loadingImage);
                [app->panel evaluateJavaScript:@"post('permit',{kind:'cell',pathEpoch:net.pathEpoch-1})" completionHandler:nil];
                step=30;
            }else if(step==30){
                CHECK(!app->guard.permitted && !app->transport);
                [app->panel evaluateJavaScript:@"action('permit')" completionHandler:nil];
                step=31;
            }else if(step==31 && app->transport && !app->playback.restoringVOD){
                CHECK(app->guard.permitted && app->permissiveAsset && app->lensAlarm && !app->handoff);
                CHECK(app->transport.rate==0 && app->transport.defaultRate==1.25 && !app->playback.preloadGoal);
                CHECK(__builtin_fabs(CMTimeGetSeconds(app->transport.currentTime)-position)<0.2);
                [app updatePath:@"off" online:NO costly:NO limited:NO];
                CHECK(!app->transport && !app->guard.permitted && app->handoff);
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                step=32;
            }else if(step==32 && app->transport && !app->playback.restoringVOD && app->panel.alertHeight>0){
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
                CHECK(original.rate==0 && app->playback.pausePending);
                [app lensAction:surface.playButton];
                step=2;
            }else if(step==2){
                if(original.rate<=0)return;
                [app interruptLens:token-1];
                CHECK(original.rate>0);
                [app interruptLens:token];
                CHECK(original.rate==0 && app->playback.pausePending);
                [surface.lockButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                CHECK(app->lockShield && app->unlockButton && !surface.deck.userInteractionEnabled);
                [app->unlockButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                CHECK(!app->lockShield && surface.deck.userInteractionEnabled);
                [surface setChrome:NO];
                CHECK(!surface.topBar.userInteractionEnabled && surface.deck.accessibilityElementsHidden);
                [app showLens];
                CHECK(surface.topBar.userInteractionEnabled && !surface.deck.accessibilityElementsHidden);
                videoLayer=surface.video;
                [surface.rotateButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                step=3;
            }else if(step==3){
                CHECK(surface && original==app->transport && app->generation==token);
                CHECK(videoLayer==surface.video && videoLayer.player==original);
                CHECK(surface.exitButton.bounds.size.width>=44 && surface.timeline.bounds.size.height>=44);
                CHECK(CGRectContainsRect(surface.bounds,surface.topBar.frame) && CGRectContainsRect(surface.bounds,surface.deck.frame));
                CHECK(CGRectGetMinX(surface.rotateButton.frame)>=CGRectGetMaxX(surface.aheadButton.frame)-0.01 &&
                    CGRectGetMaxX(surface.settingsButton.frame)<=CGRectGetMinX(surface.backButton.frame)+0.01);
                // Exercise actual UIKit frames independently from the decoder, including
                // both optional controls, compact insets and a dynamically hidden PiP/quality.
                KadrLensView *compact=[[KadrLensView alloc] initWithFrame:CGRectMake(0,0,300,480)];
                [compact buildChrome:NO];
                compact.qualityButton.hidden=NO;
                compact.pipButton.hidden=NO;
                UIEdgeInsets inset=UIEdgeInsetsMake(12,10,12,10);
                [compact layoutChrome:inset];
                CGFloat twoRows=compact.topBar.bounds.size.height;
                CHECK(twoRows>54 && compact.rotateButton.currentImage &&
                    [compact.rotateButton.accessibilityLabel isEqualToString:@"Full screen"]);
                CHECK(CGRectContainsRect(UIEdgeInsetsInsetRect(compact.bounds,inset),compact.topBar.frame));
                NSArray *targets=@[compact.exitButton,compact.lockButton,compact.tracksButton,
                    compact.pipButton,compact.qualityButton,compact.route];
                for(NSUInteger i=0;i<targets.count;i++){
                    UIView *a=targets[i];
                    CHECK(a.bounds.size.width>=44 && a.bounds.size.height>=44);
                    CHECK(CGRectContainsRect(compact.topBar.bounds,a.frame));
                    for(NSUInteger j=0;j<i;j++){
                        UIView *b=targets[j];
                        CHECK(!CGRectIntersectsRect(a.frame,b.frame));
                    }
                }
                compact.pipButton.hidden=compact.qualityButton.hidden=YES;
                [compact layoutChrome:inset];
                CHECK(compact.topBar.bounds.size.height<twoRows);
                compact.frame=CGRectMake(0,0,640,320);
                [compact layoutChrome:UIEdgeInsetsMake(0,24,0,24)];
                CHECK(compact.rotateButton.currentImage &&
                    [compact.rotateButton.accessibilityLabel isEqualToString:@"Exit full screen"]);
                CHECK(CGRectGetMidX(compact.rotateButton.frame)>CGRectGetMidX(compact.aheadButton.frame));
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
                previousSurface=app->surface;
                previousPlayback=app->playback;
                CHECK([previousSurface current:app->generation] && previousSurface.lens==surface);
                surface.video.videoGravity=AVLayerVideoGravityResizeAspectFill;
                oldLens=surface;oldTap=surface.tap;
                CHECK(oldTap && oldTap.delegate==app && oldTap.view==surface);
                // Retain controls independently of their popup, including a replaced row.
                [surface openTrackPopup:app local:YES];
                NSArray *choices=@[@{@"choice":@3,@"label":@"A",@"identifier":@"test-track"}];
                [surface renderTrackRows:choices target:app];
                UIControl *firstRow=surface.trackRows.firstObject;
                CHECK([firstRow.allTargets containsObject:app]);
                [surface renderTrackRows:choices target:app];
                CHECK(![firstRow.allTargets containsObject:app]);
                oldControls=@[surface.exitButton,surface.lockButton,surface.rotateButton,surface.pipButton,
                    surface.playButton,surface.settingsButton,surface.tracksButton,surface.qualityButton,surface.backButton,
                    surface.aheadButton,surface.timeline,surface.trackDismiss,surface.trackClose,
                    surface.trackInfo,surface.trackRows.firstObject];
                for(UIControl *control in oldControls){ CHECK([control.allTargets containsObject:app]); }
                [surface closeTrackPopup];
                [surface.exitButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                step=6;
            }else if(step==6 && !app->transport){
                CHECK(!app->screen && !app->lens && !app->lensPiP && !app->playback.observingTime && !app->playback.timerActive);
                CHECK(!videoLayer.player);videoLayer=nil;
                [previousSurface detachStartingPiP:NO];
                CHECK(!previousSurface.stage && !previousSurface.pip && ![previousSurface current:token]);
                CHECK(!previousPlayback.observingTime && !previousPlayback.observingInterruptions && !previousPlayback.timerActive);
                previousPlayback=nil;previousSurface=nil;
                CHECK(!app->playback.observingInterruptions && !app->panel.nativeBar && !original.currentItem);
                CHECK(!app->lensAlarm);
                [app->panel evaluateJavaScript:@"NativeStream.open('https://example.org/next.mp4',false)" completionHandler:nil];
                step=7;
            }else if(step==7 && surface && app->transport.rate>0){
                CHECK(!app->lensAlarm && app->generation!=token && app->transport!=original);
                if(CMTimeGetSeconds(app->transport.currentTime)<0.5)return;
                CHECK(oldLens && surface!=oldLens && !oldLens.tap && !oldTap.view && !oldTap.delegate);
                CHECK(surface.tap.delegate==app && surface.tap.view==surface);
                CHECK([surface.video.videoGravity isEqual:AVLayerVideoGravityResizeAspect]);
                // Exercise the delegate without starting system PiP. The simulator may not provide a controller.
                if(app->lensPiP){
                    AVPictureInPictureController *controller=app->lensPiP;
                    __block NSInteger completions=0;
                    __block BOOL accepted=YES;
                    void (^onRestore)(BOOL)=^(BOOL ok){completions++;accepted=ok;};
                    NSUInteger beforeRestore=app->eventSequence;
                    BOOL restored=app->lensRestored;
                    app->lensRestored=NO;
                    BOOL negotiated=app->negotiated;
                    app->negotiated=NO;
                    [app pictureInPictureController:controller restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:onRestore];
                    app->negotiated=negotiated;
                    CHECK(completions==1 && !accepted && !app->lensRestored && app->eventSequence==beforeRestore);
                    CHECK(surface.window && surface.window==app->panel.window);
                    [surface removeFromSuperview];
                    [app pictureInPictureController:controller restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:onRestore];
                    [app.view insertSubview:surface belowSubview:app->panelBackdrop];
                    CHECK(completions==2 && !accepted && !app->lensRestored && app->eventSequence==beforeRestore);
                    [app pictureInPictureController:controller restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:onRestore];
                    CHECK(completions==3 && accepted && app->lensRestored && app->eventSequence==beforeRestore+1);
                    [app pictureInPictureController:controller restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:onRestore];
                    CHECK(completions==4 && accepted && app->eventSequence==beforeRestore+1);
                    app->lensRestored=restored;
                }
                [surface openTrackPopup:app local:NO];
                UIView *popup=surface.trackOverlay;
                AVPlayer *active=app->transport;
                AVPictureInPictureController *pip=app->lensPiP;
                NSUInteger activeGeneration=app->generation;
                BOOL visible=surface.visible,diagnostic=app->trackDiagnosticVisible;
                for(UIControl *control in oldControls){
                    CHECK(![control.allTargets containsObject:app]);
                    [control sendActionsForControlEvents:control==oldLens.timeline?
                        UIControlEventValueChanged:UIControlEventTouchUpInside];
                }
                CHECK(popup && surface.trackOverlay==popup && surface.visible==visible);
                CHECK(diagnostic==app->trackDiagnosticVisible && app->generation==activeGeneration);
                CHECK(app->transport==active && active.rate>0 && surface.video.player==active && pip==app->lensPiP);
                [surface.trackClose sendActionsForControlEvents:UIControlEventTouchUpInside];
                CHECK(!surface.trackOverlay);
                oldControls=nil;oldTap=nil;oldLens=nil;
                [surface.playButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                CHECK(app->playback.pausePending && !app->transport.rate);
                [app updatePath:@"cell" online:YES costly:YES limited:NO];
                CHECK(app->handoff && ![app->handoff[@"run"] boolValue]);
                [app->panel evaluateJavaScript:@"action('permit')" completionHandler:nil];
                step=50;
            }else if(step==50 && surface && ![app startupLocked]){
                CHECK(app->guard.permitted && !app->transport.rate && app->playback.pausePending);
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
                CHECK([app->screen.videoGravity isEqual:AVLayerVideoGravityResizeAspect]);
                if(![app->playback containsPoint:2 item:original.currentItem duration:CMTimeGetSeconds(original.currentItem.duration)])return;
                [original pause];original.defaultRate=1.25;
                [app updatePath:@"off" online:NO costly:NO limited:NO];
                CHECK(app->transport==original && token==app->generation && !app->handoff);
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                CHECK(app->transport==original && !original.rate && !app->permissiveAsset);
                // Handoff in the same main-queue turn as an explicit, still-pending seek.
                previousScreen=app->screen;
                previousSurface=app->surface;
                [app->playback seek:2];
                [app updatePath:@"cell" online:YES costly:YES limited:NO];
                CHECK(app->handoff && !app->transport && !app->guard.permitted);
                CHECK([app->handoff[@"time"] doubleValue]==2 && ![app->handoff[@"run"] boolValue]);
                [app->panel evaluateJavaScript:@"action('permit')" completionHandler:nil];
                step=41;
            }else if(step==41 && app->screen && !app->playback.restoringVOD){
                CHECK(previousSurface && previousScreen && previousScreen!=app->screen && !previousScreen.player);
                CHECK(!previousSurface.stage && !previousSurface.screen && !previousScreen.delegate);
                [previousSurface detachStartingPiP:NO];
                __block NSInteger completions=0;
                __block BOOL accepted=YES;
                [app playerViewController:previousScreen restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:^(BOOL ok){
                    completions++;accepted=ok;
                }];
                CHECK(completions==1 && !accepted && [app->surface current:app->generation]);
                // The scene owner can outlive both the panel and its window.
                // Exercise the delegate directly without starting system PiP.
                NSUInteger beforeRestore=app->eventSequence;
                void (^onRestore)(BOOL)=^(BOOL ok){completions++;accepted=ok;};
                app->ready=NO;
                [app playerViewController:app->screen restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:onRestore];
                app->ready=YES;
                CHECK(completions==2 && !accepted && app->eventSequence==beforeRestore);
                CHECK(app->stage.window && app->screen.view.window==app->panel.window);
                [app->stage removeFromSuperview];
                [app playerViewController:app->screen restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:onRestore];
                [app.view insertSubview:app->stage belowSubview:app->panelBackdrop];
                CHECK(completions==3 && !accepted && app->eventSequence==beforeRestore);
                [app playerViewController:app->screen restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:onRestore];
                CHECK(completions==4 && accepted && app->eventSequence==beforeRestore+1);
                previousScreen=nil;previousSurface=nil;
                CHECK(app->screen.player==app->transport && app->screen.showsPlaybackControls);
                CHECK(app->transport!=original && !app->transport.rate && app->transport.defaultRate==1.25);
                CHECK(__builtin_fabs(CMTimeGetSeconds(app->transport.currentTime)-2)<0.2);
                CHECK(app->playback.pausePending);
                [app->screen.player play]; // AVKit owns Play, no Lens or panel callback.
                step=53;
            }else if(step==53 && app->transport.timeControlStatus==2){
                position=CMTimeGetSeconds(app->transport.currentTime);
                CHECK(app->playback.pausePending && position>=1.8);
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
                CHECK(app->guard.permitted && !app->transport.rate);
                [app->panel evaluateJavaScript:@"post('revoke')" completionHandler:nil];
                step=42;
            }else if(step==42 && !app->guard.permitted && app->handoff){
                CHECK(!app->transport && !app->browser.site);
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
                CHECK(app->playback.restoringVOD && app->screen && !app->screen.player && !app->screen.showsPlaybackControls);
                CHECK(!app->transport.rate && !app->screen.canStartPictureInPictureAutomaticallyFromInline);
                [app playerCommand:@{@"op":@"gestures",@"step":@10,@"boost":@YES,@"scrub":@YES}];
                CHECK(!app->skipTap.enabled && !app->hold.enabled && !app->swipe.enabled);
                // Simulate a changed VOD seek window before the new asset becomes ready.
                [app->playback setValue:@3600 forKey:@"startPosition"];
                original=app->transport;step=44;
            }else if(step==44 && !app->transport){
                CHECK(!original.rate && !original.currentItem && !app->screen && !app->handoff);
                CHECK(app->highestPlayerID==901); // The prior synthetic native resume consumed 901.
                KadrSiteSession *queue=[[KadrSiteSession alloc] initWithHost:app];
                NSDictionary *frame=@{@"id":@"frame"};
                for(int i=0;i<34;i++)
                    [queue enqueue:@{@"id":@"frame",@"pathEpoch":@4,@"webSession":@0,@"documentID":@0,@"index":@(i)}
                        generation:7 now:100];
                NSArray *batch=[queue commandsFor:frame top:YES guard:app->guard generation:7 epoch:4 now:101];
                CHECK(batch.count==32);
                for(int i=0;i<32;i++){ CHECK([batch[i][@"index"] intValue]==i+2); }
                CHECK(![queue commandsFor:frame top:YES guard:app->guard generation:7 epoch:4 now:101].count);
                for(int i=0;i<5;i++)
                    [queue enqueue:@{@"id":@"frame",@"pathEpoch":@(i==1?3:4),@"webSession":@(i==2?1:0),@"documentID":@(i==4?1:0)}
                        generation:(i==0?6:7) now:(i==3?94:100)];
                CHECK(![queue commandsFor:frame top:YES guard:app->guard generation:7 epoch:4 now:101].count);
                // A retained offline WKWebView must lose its queued commands, not its identity.
                WKWebView *view=[[WKWebView alloc] initWithFrame:app.view.bounds configuration:[WKWebViewConfiguration new]];
                [app->browser installFixtureView:view];token=app->generation;
                [app updatePath:@"off" online:NO costly:NO limited:NO];
                CHECK(app->browser.site==view && app->generation==token && !app->browser.hasCommands);
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                CHECK(app->browser.site==view);
                [app updatePath:@"cell" online:YES costly:YES limited:NO];
                CHECK(!app->browser.site && !app->guard.permitted);
                // Deliver old requests after a same-kind epoch flap, bypassing JS post's epoch stamping.
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                [app->panel evaluateJavaScript:
                    @"(()=>{const epoch=net.pathEpoch-2, receivePanel=window.receive;"
                     "window.rejected=[];window.receive=m=>{if(m.value?.id===991||m.value?.id===992){"
                     "if(m.value.pathEpoch===epoch && m.value.cancelled)rejected.push(m.type);return}receivePanel(m)};"
                     "for(const [id,op] of [[991,'checkUpdates'],[992,'poster']])"
                     "channel.send(op,{id,wifiOnly:true,pathEpoch:epoch,...(op==='poster'?"
                     "{host:'example.org',url:'https://example.org/public/a.jpg'}:{})});})()"
                    completionHandler:nil];
                step=56;
            }else if(step==56){
                CHECK(!app->requests.loadingImage);
                busy=YES;
                [app->panel evaluateJavaScript:@"rejected.sort().join(',')==='posterResult,updateResult'"
                    completionHandler:^(id result,NSError *error){
                        if(error)finish(@"FAIL Lens stale command fixture");
                        if([result isEqual:@YES])step=57;
                        busy=NO;
                    }];
            }else if(step==57){
                // Start in portrait after the earlier rotation smoke. A real site
                // open, From Page stream and Back must use the bundled panel bridge.
                if(app.view.window.windowScene.interfaceOrientation!=1){
                    [app.view.window.windowScene requestGeometryUpdateWithPreferences:
                        [[UIWindowSceneGeometryPreferencesIOS alloc] initWithInterfaceOrientations:UIInterfaceOrientationMaskPortrait]
                        errorHandler:^(NSError *e){finish(@"FAIL Lens initial portrait request");}];
                }
                step=58;
            }else if(step==58 && app.view.window.windowScene.interfaceOrientation==1){
                origin=app.view.window.windowScene.interfaceOrientation;
                // Step 43 deliberately bypassed the panel to exercise native IDs
                // 900/901 and a failed seek. Reserve those IDs in this disposable
                // panel allocator before returning to genuine bridge commands.
                // Never reset the host's production monotonic watermark.
                NSInteger floor=app->highestPlayerID;
                NSString *setup=[NSString stringWithFormat:
                    @"streamID=Math.max(streamID,%ld);Usage.reset();prefs.host='example.org';prefs.hosts=[prefs.host];prefs.block=false;prefs.lens=true;"
                     "openPage('https://example.org/rc2.html?ep=2');streamID>=%ld", (long)floor,(long)floor];
                busy=YES;
                [app->panel evaluateJavaScript:setup completionHandler:^(id ok,NSError *error){
                    if(error || ![ok isEqual:@YES]){finish(@"FAIL Lens fixture player ID reservation");return;}
                    step=59;busy=NO;
                }];
            }else if(step==59 && app->browser.site && allowed(app->browser.site.URL,app->browser.domain)){
                page=app->browser.site;token=app->generation;
                busy=YES;
                [page evaluateJavaScript:@"typeof clip==='function' && !!clip() && !clip().paused && clip().currentTime>0 && "
                     "!!(window.before=clip()) && !!(window.firstTime=clip().currentTime)" completionHandler:^(id ok,NSError *error){
                    if([ok isEqual:@YES]){
                        // Keep the real iframe playing. Inject only the provisional callbacks.
                        [app webView:page didStartProvisionalNavigation:nil];
                        [app webView:page didFailProvisionalNavigation:nil
                            withError:[NSError errorWithDomain:NSURLErrorDomain code:NSURLErrorCancelled userInfo:nil]];
                        step=159;
                    }
                    busy=NO;
                }];
            }else if(step==159 || step==160){
                busy=YES;
                NSString *probe=[NSString stringWithFormat:
                    @"channel.owner().documentID===%lu && committed && !loading && !!media?.video",
                    (unsigned long)app->browser.documentID];
                [app->panel evaluateJavaScript:probe completionHandler:^(id ok,NSError *error){
                    if([ok isEqual:@YES]){
                        if(step==159){
                            [app webView:page didStartProvisionalNavigation:nil];
                            [app webView:page didFailProvisionalNavigation:nil
                                withError:[NSError errorWithDomain:NSURLErrorDomain code:NSURLErrorTimedOut userInfo:nil]];
                            step=160;
                        }else{
                            [app->panel evaluateJavaScript:@"show('settings');action('allow-network');show('watch')" completionHandler:nil];
                            step=60;
                        }
                    }
                    busy=NO;
                }];
            }else if(step==60 && app->guard.session){
                [app updatePath:@"cell" online:YES costly:YES limited:NO];
                CHECK(app->guard.permitted && app->browser.site==page && token==app->generation && ![app canLoadResource:NO]);
                step=61;
            }else if(step==61){
                [app updatePath:@"off" online:NO costly:NO limited:NO];
                CHECK(app->browser.site==page && !app->guard.permitted);
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                CHECK(app->browser.site==page && token==app->generation);
                busy=YES;
                [page evaluateJavaScript:@"clip()===before && !before.paused && before.currentTime>firstTime"
                    completionHandler:^(id ok,NSError *error){
                        if(![ok isEqual:@YES]){finish(@"FAIL Lens lost live iframe");return;}
                        NSInteger floor=app->highestPlayerID;
                        [app->panel evaluateJavaScript:
                            @"(()=>{media={pos:0,id:'inline'};NativeStream.open('https://example.org/fixture.mp4',true);"
                             "return {id:streamID,owner:channel.owner().id||0,opened,failed:!!direct?.failed,allowed:net.allowed,lens:!!direct?.lens,path:net.pathEpoch}})()"
                            completionHandler:^(id state,NSError *error){
                                if(error || ![state isKindOfClass:[NSDictionary class]]){finish(@"FAIL Lens step 62 panel launch evaluation");return;}
                                fromPageID=[state[@"id"] integerValue];
                                if(fromPageID<=floor || [state[@"owner"] integerValue]!=fromPageID ||
                                   ![state[@"opened"] boolValue] || [state[@"failed"] boolValue] || ![state[@"allowed"] boolValue] ||
                                   ![state[@"lens"] boolValue]){
                                    finish([NSString stringWithFormat:@"FAIL Lens step 62 invalid panel launch floor=%ld state=%@",(long)floor,state]);return;
                                }
                                fromPageDeadline=playbackClock()+25;step=62;busy=NO;
                            }];
                    }];
            }else if(step==62){
                if(app->streamID!=fromPageID || !surface.video.readyForDisplay || !(app->transport.rate>0)){
                    if(playbackClock()>=fromPageDeadline)finish([NSString stringWithFormat:
                        @"FAIL Lens step 62 From Page owner/ready timeout expected=%ld native=%ld highest=%ld transport=%d lens=%d ready=%d rate=%.2f status=%ld path=%lu permitted=%d session=%d",
                        (long)fromPageID,(long)app->streamID,(long)app->highestPlayerID,app->transport!=nil,surface!=nil,
                        surface.video.readyForDisplay,app->transport.rate,(long)app->transport.currentItem.status,(unsigned long)app->pathEpoch,app->guard.permitted,app->guard.session]);
                    return;
                }
                CHECK(app->highestPlayerID==fromPageID);
                CHECK(app->guard.session && app->cellularAsset && app->permissiveAsset);
                CHECK([app->guard.page isEqual:@"https://example.org/rc2.html?ep=2"]);
                CHECK([app->streamRequest[@"pageURL"] isEqual:app->guard.page] && !app->checkpointEntry);
                original=app->transport;originalItem=original.currentItem;token=app->generation;
                position=CMTimeGetSeconds(original.currentTime);
                [app updatePath:@"cell" online:YES costly:YES limited:NO];
                CHECK(app->guard.permitted && app->transport==original && original.currentItem==originalItem);
                step=63;
            }else if(step==63 && CMTimeGetSeconds(original.currentTime)>position){
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                CHECK(app->generation==token && original==app->transport && original.currentItem==originalItem && original.rate>0);
                videoLayer=surface.video;
                // Model an explicit fill before the orientation change.
                surface.video.videoGravity=AVLayerVideoGravityResizeAspectFill;
                rotationPrevious=nil;rotationStable=0;rotationBaseSettled=NO;rotationRevealed=NO;rotationDeadline=playbackClock()+8;
                [surface.rotateButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                step=64;
            }else if(step==64){
                CHECK(surface && app->lensOrigin==origin);
                CHECK(app->generation==token && surface.video==videoLayer && videoLayer.player==original &&
                      original.currentItem==originalItem);
                CHECK(!app->lensPiP || app->lensPiP.playerLayer==videoLayer);
                UIWindow *window=surface.window;
                NSInteger orientation=app.view.window.windowScene.interfaceOrientation;
                BOOL transitioning=app.transitionCoordinator!=nil;
                BOOL landscape=app.view.bounds.size.width>app.view.bounds.size.height && orientation>=3;
                BOOL shown=surface.visible && lensProbeLayerVisible(surface.deck) &&
                    lensProbeLayerVisible(surface.topBar);
                // Rotation settling and chrome visibility are different contracts.
                // The four-second automatic hide must not reset rotation progress.
                NSArray<UIView*> *views=window?(rotationBaseSettled?
                    @[window,app.view,surface,surface.videoSurface,surface.topBar,surface.deck,
                      surface.playButton,surface.exitButton]:
                    @[window,app.view,surface,surface.videoSurface]):@[];
                BOOL geometry=window && landscape && !transitioning &&
                    lensProbeRectNear(surface.frame,app.view.bounds) &&
                    lensProbeRectNear(surface.bounds,surface.videoSurface.frame);
                NSMutableArray<NSString*> *unsettled=[NSMutableArray new];
                NSMutableArray<NSValue*> *sample=[NSMutableArray new];
                for(NSUInteger i=0;i<views.count;i++){
                    UIView *v=views[i];
                    if(!lensProbeLayerSettled(v,window)){
                        geometry=NO;
                        [unsettled addObject:[NSString stringWithFormat:@"%lu:%@",(unsigned long)i,lensProbeView(v)]];
                    }
                    [sample addObject:[NSValue valueWithCGRect:[v convertRect:v.bounds toView:window]]];
                }
                BOOL eligible=geometry && (!rotationBaseSettled || shown);
                BOOL same=eligible && rotationPrevious && rotationPrevious.count==sample.count;
                if(same)for(NSUInteger i=0;i<sample.count;i++)
                    if(!lensProbeRectNear(rotationPrevious[i].CGRectValue,sample[i].CGRectValue)){same=NO;break;}
                rotationStable=eligible?(same?rotationStable+1:1):0;
                rotationPrevious=eligible?[sample copy]:nil;
                BOOL clean=!app->lensAlarm && app->panel.alertHeight==0 && !app->lockShield &&
                    !surface.trackOverlay && !app->expanded && !app->sceneInactive && app->panel.nativeBar && app->panel.toolbarOnly;
                // Diagnostics are emitted only on failure, with fixture view
                // types and geometry; no media, cookies, URLs or account data.
                NSString *(^probe)(void)=^NSString*{
                    return [NSString stringWithFormat:@"orientation=%ld transition=%d phase=%d stable=%lu geometry=%d visible=%d unsettled=%@ clean=%d expanded=%d alertHeight=%.2f lensAlarm=%d lock=%d tracks=%d toolbarOnly=%d nativeBar=%d sceneInactive=%d online=%d costly=%d permission=%d startupLocked=%d window={%@} app={%@} stage={%@} video={%@} panel={%@} top={%@} deck={%@}",
                        (long)orientation,transitioning,rotationBaseSettled,(unsigned long)rotationStable,geometry,shown,unsettled,clean,
                        app->expanded,app->panel.alertHeight,app->lensAlarm!=nil,app->lockShield!=nil,
                        surface.trackOverlay!=nil,app->panel.toolbarOnly,app->panel.nativeBar,app->sceneInactive,
                        app->online,app->costly,app->guard.permitted,[app startupLocked],
                        lensProbeView(window),lensProbeView(app.view),lensProbeView(surface),lensProbeView(surface.videoSurface),
                        lensProbeView(app->panel),lensProbeView(surface.topBar),lensProbeView(surface.deck)];
                };
                if(rotationBaseSettled && !surface.visible && !rotationRevealed && landscape && !transitioning){
                    // A slow runner may hide chrome before or after the first
                    // settled rotation sample. Reveal normally once, never poll it open.
                    CHECK(clean && app->autoHide && !UIAccessibilityIsVoiceOverRunning());
                    CHECK(!surface.topBar.userInteractionEnabled && !surface.deck.userInteractionEnabled);
                    CHECK(surface.topBar.accessibilityElementsHidden && surface.deck.accessibilityElementsHidden);
                    CGPoint center=[surface convertPoint:CGPointMake(CGRectGetMidX(surface.bounds),CGRectGetMidY(surface.bounds)) toView:window];
                    UIView *target=[window hitTest:center withEvent:nil];
                    CHECK(lensProbeContains(surface,target) && !lensProbeContains(surface.topBar,target) &&
                          !lensProbeContains(surface.deck,target) && surface.tap.enabled && surface.tap.view==surface &&
                          surface.tap.delegate==app);
                    for(UIView *v=target;v && v!=surface;v=v.superview)CHECK(![v isKindOfClass:UIControl.class]);
                    // Same handler as the stage tap, not a fabricated OS touch.
                    [app toggleLens];
                    CHECK(surface.visible && surface.topBar.userInteractionEnabled && surface.deck.userInteractionEnabled);
                    rotationRevealed=YES;rotationStable=0;rotationPrevious=nil;
                    rotationDeadline=playbackClock()+4;
                    return;
                }
                if(rotationStable<2){
                    if(playbackClock()>=rotationDeadline)finish([@"FAIL Lens step 64 unsettled rotation/chrome " stringByAppendingString:probe()]);
                    return;
                }
                CHECK(CGRectEqualToRect(surface.bounds,surface.videoSurface.frame));
                if(!clean){finish([@"FAIL Lens step 64 fixture not isolated " stringByAppendingString:probe()]);return;}
                if(!rotationBaseSettled){
                    rotationBaseSettled=YES;rotationPrevious=nil;rotationStable=0;
                    rotationDeadline=playbackClock()+4;
                    return;
                }
                // Do not poll for a good hit. After the independent settled
                // geometry gate, both controls must be enabled and hittable.
                for(UIButton *button in @[surface.playButton,surface.exitButton]){
                    CGPoint point=[button.superview convertPoint:button.center toView:button.window];
                    UIView *target=[button.window hitTest:point withEvent:nil];
                    if(!(lensProbeContains(button,target) && button.enabled)){
                        NSString *kind=lensProbeContains(app->panel,target)?@"panel":
                            lensProbeContains(surface.trackOverlay,target)?@"trackOverlay":
                            lensProbeContains(app->lockShield,target)?@"lockShield":
                            lensProbeContains(surface.deck,target)?@"deck":lensProbeContains(surface.topBar,target)?@"topBar":
                            lensProbeContains(surface,target)?@"stage":target==window?@"window":target?@"other":@"nil";
                        finish([NSString stringWithFormat:@"FAIL Lens step 64 hit button=%@ enabled=%d point=%@ targetType=%@ targetKind=%@ target={%@} button={%@} %@",
                            button==surface.playButton?@"play":@"back",button.enabled,NSStringFromCGPoint(point),
                            target?NSStringFromClass(target.class):@"nil",kind,lensProbeView(target),lensProbeView(button),probe()]);
                        return;
                    }
                }
                CHECK(lensProbeOriginalFrame(videoLayer));
                if(original.rate>0)[surface.playButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                CHECK(!original.rate);
                position=CMTimeGetSeconds(original.currentTime);
                [surface.settingsButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                rotationDeadline=playbackClock()+6;step=640;
            }else if(step==640){
                if(playbackClock()>=rotationDeadline){finish(@"FAIL Lens landscape settings open");return;}
                if(!app->expanded)return;
                [app.view layoutIfNeeded];
                UIView *backdrop=app->panelBackdrop;
                CHECK(backdrop && !backdrop.hidden && backdrop.opaque && backdrop.alpha==1 &&
                      CGColorGetAlpha(backdrop.backgroundColor.CGColor)==1);
                CHECK(app.view.bounds.size.width>app.view.bounds.size.height);
                CHECK(lensProbeRectNear(backdrop.frame,app.view.bounds));
                CHECK(lensProbeRectNear(app->panel.frame,UIEdgeInsetsInsetRect(app.view.bounds,app.view.safeAreaInsets)));
                NSArray *stack=app.view.subviews;
                CHECK([stack indexOfObject:surface]<[stack indexOfObject:backdrop] &&
                      [stack indexOfObject:backdrop]<[stack indexOfObject:app->panel]);
                CGPoint edge=CGPointMake(1,CGRectGetMidY(app.view.bounds));
                if(app.view.safeAreaInsets.left>1)CHECK([app.view hitTest:edge withEvent:nil]==backdrop);
                [app->panel evaluateJavaScript:@"document.getElementById('close').click()" completionHandler:nil];
                rotationDeadline=playbackClock()+6;step=641;
            }else if(step==641){
                if(playbackClock()>=rotationDeadline){finish(@"FAIL Lens landscape settings return");return;}
                if(app->expanded)return;
                [app.view layoutIfNeeded];
                CHECK(app->panelBackdrop.hidden && app->panel.toolbarOnly && !surface.accessibilityElementsHidden);
                CHECK(app->generation==token && app->transport==original && original.currentItem==originalItem &&
                      surface.video==videoLayer && videoLayer.player==original && !original.rate);
                CHECK(fabs(CMTimeGetSeconds(original.currentTime)-position)<0.2);
                CHECK(app->lensOrigin==origin && app.view.bounds.size.width>app.view.bounds.size.height);
                [surface.exitButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                returnDeadline=playbackClock()+25;returnProbe=nil;step=65;
            }else if(step==65){
                // URL can be non-nil while the fresh view is still provisional.
                // A stale-document stop must test a real committed replacement.
                WKWebView *current=app->browser.site;
                NSUInteger doc=app->browser.documentID;
                NSInteger session=app->browser.webSession;
                BOOL portrait=current && app.view.window.windowScene.interfaceOrientation==origin &&
                    current.bounds.size.width<current.bounds.size.height && !app->lensOrigin;
                BOOL matching=current.URL && [current.URL.absoluteString isEqual:app->guard.page];
                if(playbackClock()>=returnDeadline){
                    finish([NSString stringWithFormat:@"FAIL Lens step 65 returned document timeout newView=%d player=%d portrait=%d matching=%d session=%ld doc=%lu grant=%d panel=%@",
                        current!=nil && current!=page,app->transport!=nil,portrait,matching,(long)session,(unsigned long)doc,app->guard.session,returnProbe?:@{}]);
                    return;
                }
                if(!current || current==page || app->transport || !portrait || !matching || !app->guard.session || !session || !doc)return;
                busy=YES;
                NSString *probe=[NSString stringWithFormat:
                    @"(()=>{const o=channel.owner(),s=channel.state(),c=s.confirmed;return {ready:o.webSession===%ld&&o.documentID===%lu&&c.webSession===o.webSession&&c.documentID===o.documentID&&s.transition===0&&opened&&committed&&!loading,session:o.webSession||0,doc:o.documentID||0,confirmed:c.documentID||0,transition:s.transition,opened,committed,loading}})()",
                    (long)session,(unsigned long)doc];
                [app->panel evaluateJavaScript:probe completionHandler:^(id state,NSError *error){
                    if(error || ![state isKindOfClass:[NSDictionary class]]){finish(@"FAIL Lens step 65 committed owner probe");return;}
                    returnProbe=state;
                    if(![state[@"ready"] boolValue] || app->browser.site!=current ||
                       app->browser.webSession!=session || app->browser.documentID!=doc){busy=NO;return;}
                    NSDictionary *obsolete=@{@"webSession":@(session),@"documentID":@(doc-1)};
                    [app applyPanelPacket:@{@"op":@"stop",@"value":obsolete}];
                    CHECK(app->browser.site==current && app->browser.documentID==doc && app->guard.session);
                    [app->panel evaluateJavaScript:@"closeViewing()===''" completionHandler:^(id ok,NSError *closeError){
                        if(closeError || ![ok isEqual:@YES]){finish(@"FAIL Lens step 65 scoped close request");return;}
                        returnDeadline=playbackClock()+15;returnProbe=nil;step=66;busy=NO;
                    }];
                }];
            }else if(step==66){
                if(playbackClock()>=returnDeadline){
                    finish([NSString stringWithFormat:@"FAIL Lens step 66 close ACK timeout site=%d transport=%d session=%d permitted=%d panel=%@",
                        app->browser.site!=nil,app->transport!=nil,app->guard.session,app->guard.permitted,returnProbe?:@{}]);
                    return;
                }
                if(app->browser.site || app->transport || app->guard.session || app->guard.permitted)return;
                busy=YES;
                [app->panel evaluateJavaScript:@"(()=>{const s=channel.state();return {ready:!Object.keys(s.owner).length&&!Object.keys(s.confirmed).length&&s.transition===0,owner:s.owner,confirmed:s.confirmed,transition:s.transition}})()"
                    completionHandler:^(id state,NSError *error){
                        if(error || ![state isKindOfClass:[NSDictionary class]]){finish(@"FAIL Lens step 66 close ACK probe");return;}
                        returnProbe=state;
                        if([state[@"ready"] boolValue])step=166;
                        busy=NO;
                    }];
            }else if(step==166){
                CHECK(!app->browser.site && !app->guard.session && !app->guard.permitted && !app->transport);
                // Force A -> B on the same turn, before the obsolete completion drains.
                NSDictionary *first=@{@"id":@1800,@"url":@"https://example.org/a.mp4",
                    @"host":@"example.org",@"pathEpoch":@(app->pathEpoch),@"lens":@YES};
                [app playStream:first];
                previous=app->playback;
                CHECK(previous.timerActive && previous.observingTime && previous.observingInterruptions);
                token=previous.generation;
                lateSeek=[previous trackSeek:1];
                original=previous.player;
                NSMutableDictionary *second=[first mutableCopy];second[@"id"]=@1801;
                [app playStream:second];
                CHECK(!previous.timerActive && !previous.observingTime && !previous.observingInterruptions && !previous.player && !original.currentItem);
                [previous stop];[previous stop];
                CHECK(!previous.timerActive && !previous.observingTime && !previous.observingInterruptions && !previous.player && !original.currentItem);
                CHECK(app->playback && app->playback.player!=original && app->playback.generation!=token);
                [app->playback pause];
                // A direct session command must respect the same gate as the UI.
                BOOL up=app->online;
                app->online=NO;
                float before=app->transport.defaultRate;
                [app->playback setSpeed:1.75];CHECK(![app->playback beginBoost]);[app->playback play];
                CHECK(app->playback.pausePending && app->transport.defaultRate==before && !app->transport.rate);
                app->online=up;
                void (^superseded)(BOOL)=[app->playback trackSeek:2];
                currentSeek=[app->playback trackSeek:3];
                lateSeek(YES);superseded(NO);
                step=67;
            }else if(step==67){
                CHECK(app->playback.explicitSeekPending && app->playback.explicitSeekTarget==3);
                CHECK(!app->transport.rate && app->playback.pausePending && !previous.explicitSeekPending);
                currentSeek(YES);lateSeek=nil;currentSeek=nil;previous=nil;
                step=68;
            }else if(step==68){
                CHECK(!app->playback.explicitSeekPending && !app->transport.rate);
                [app discard];
                step=69;
            }else if(step==69){
                CHECK(app->online && !app->costly && !app->lensOrigin);
                NSDictionary *policy=@{@"mode":@3,@"revision":@(app->guard.revision)};
                CHECK([app->guard change:policy]);
                NSDictionary *request=@{@"id":@(1900+abandonment*2),@"url":@"https://example.org/a.mp4",
                    @"host":@"example.org",@"pathEpoch":@(app->pathEpoch),@"lens":@YES};
                [app playStream:request];
                [app->guard beginHost:@"example.org" page:@"https://example.org/movie" episode:@"episode" costly:NO];
                CHECK(app->guard.host && app->lens);
                step=70;
            }else if(step==70 && surface.video.readyForDisplay && CMTimeGetSeconds(app->transport.currentTime)>0.4){
                [app->playback pause];
                [app rotateLens];
                step=71;
            }else if(step==71 && UIInterfaceOrientationIsLandscape(app.view.window.windowScene.interfaceOrientation)){
                CHECK(app->lensOrigin==origin);
                [app setSceneInactive:YES];
                CHECK(!app->transport && !app->lens && app->guard.suspended && app->handoff && app->lensOrigin==origin);
                CHECK(![app->handoff[@"run"] boolValue]);
                if(abandonment==0)[app expireViewing:@(app->generation)];
                if(abandonment==1){
                    [app setSceneInactive:NO];
                    NSDictionary *ask=@{@"mode":@0,@"revision":@(app->guard.revision)};
                    CHECK([app->guard change:ask]);
                    [app endPolicyViewing];
                }
                if(abandonment==2){
                    [app setSceneInactive:NO];
                    CHECK([app->guard resumeGeneration:app->generation costly:NO]);
                    NSMutableDictionary *reject=[app->handoff[@"request"] mutableCopy];
                    reject[@"resumeToken"]=@(app->generation);reject[@"pathEpoch"]=@(app->pathEpoch);
                    reject[@"previousID"]=@(app->streamID);reject[@"id"]=@(app->streamID+1);
                    reject[@"episode"]=@"different";
                    [app playStream:reject];
                }
                CHECK(!app->handoff && !app->transport && app->lensOrigin==origin);
                [app setSceneInactive:NO];
                step=72;
            }else if(step==72 && !app->lensOrigin && app.view.window.windowScene.interfaceOrientation==origin){
                CHECK(!app->transport && !app->playback && !app->lens && UIInterfaceOrientationIsPortrait(origin));
                [app discard];
                if(++abandonment<3){step=69;return;}
                [app->guard clear];
                CHECK(app->online && !app->costly && !app->guard.session && !app->guard.suspended && !app->handoff && !app->transport);
                // Exercise actual native ownership and discard after an accepted
                // resume has itself been parked by a second route transition.
                NSDictionary *request=@{@"id":@2000,@"url":@"https://example.org/a.mp4",
                    @"host":@"example.org",@"time":@5,@"pathEpoch":@(app->pathEpoch),@"lens":@NO};
                [app playStream:request];
                CHECK(app->transport);
                [app suspendForPath];
                CHECK(app->handoff && !app->transport && [app->handoff[@"valid"] boolValue]);
                NSUInteger issued=app->generation;
                NSMutableDictionary *resume=[app->handoff[@"request"] mutableCopy];
                resume[@"id"]=@2001;resume[@"previousID"]=@2000;
                resume[@"resumeToken"]=@(issued);resume[@"pathEpoch"]=@(app->pathEpoch);
                [app playStream:resume];
                CHECK(app->transport && app->streamID==2001);
                [app suspendForPath];
                CHECK(!app->transport && app->handoff && app->generation>issued+1);
                NSDictionary *cancel=@{@"id":@2001,@"previousID":@2000,
                    @"resumeToken":@(issued),@"pathEpoch":resume[@"pathEpoch"]};
                NSMutableDictionary *wrong=[cancel mutableCopy];wrong[@"pathEpoch"]=@([resume[@"pathEpoch"] integerValue]+1);
                [app applyPanelPacket:@{@"op":@"stop",@"value":wrong}];
                CHECK(app->handoff);
                [app applyPanelPacket:@{@"op":@"stop",@"value":cancel}];
                CHECK(!app->handoff && !app->transport && !app->guard.session);
                loginFixture=YES;
                // A saved metered policy can create a foreground host grant
                // while the route is ordinary free Wi-Fi. Use a synthetic
                // login form without a real password manager or network.
                NSDictionary *loginConsent=@{@"mode":@3,@"revision":@(app->guard.revision)};
                CHECK([app->guard change:loginConsent]);
                step=73;
            }else if(step==73 || step==75){
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                app->meterLaunching=YES;
                [app open:@{@"url":@"https://example.org/auth-fixture",@"host":@"example.org",
                    @"block":@NO,@"privateMode":@NO,@"webSession":@(app->browser.webSession+1),@"requireGesture":@YES}];
                app->meterLaunching=NO;
                CHECK(app->browser.site && app->guard.host && app->guard.session && !app->guard.permitted);
                step++;
            }else if((step==74 || step==76) && app->browser.hasCommittedDocument){
                WKWebView *auth=app->browser.site;
                UIWindowScene *scene=app.view.window.windowScene;
                SceneDelegate *delegate=(SceneDelegate*)scene.delegate;
                CHECK(auth && scene && delegate.window==app.view.window);
                NSInteger session=app->browser.webSession;
                NSUInteger doc=app->browser.documentID;
                busy=YES;
                [auth evaluateJavaScript:@"window.authFixtureMarker=(document.querySelector('input')!==null);authFixtureMarker"
                    completionHandler:^(id ok,NSError *error){
                        CHECK(!error && [ok isEqual:@YES]);
                        [delegate sceneWillResignActive:scene];
                        CHECK(app->sceneInactive && !app->guard.permitted && app->guard.session &&
                            app->browser.site==auth && app->browser.webSession==session &&
                            app->browser.documentID==doc && !delegate.privacyCover);
                        [app->guard permitPath];
                        CHECK(!app->guard.permitted && ![app canLoadResource:NO]);
                        if(step==76){
                            // A paid transition while the system sheet is up
                            // MUST still tear down the web view immediately.
                            [app updatePath:@"cell" online:YES costly:YES limited:NO];
                            CHECK(app->sceneInactive && !app->guard.permitted &&
                                !app->guard.session && !app->browser.site);
                            [delegate sceneDidEnterBackground:scene];
                            CHECK(delegate.privacyCover);
                            [delegate sceneDidBecomeActive:scene];
                            CHECK(!delegate.privacyCover && !app->sceneInactive);
                            [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                            [app discard];
                            finish(@"PASS Lens parked successor cancellation, stale seek, repeat teardown, parked expiry/revoke/reject geometry, live iframe, both permitted network directions, landscape Back to portrait site, manual Play, AVKit manual Play, sleep, epoch cancellation, transport, Ask/Pause, new session, gate, interruption, controls, geometry, teardown, AVKit handoff, failed seek, offline, revoke, stale path, cancel, WK identity and free Wi-Fi transient login continuity");
                            return;
                        }
                        [delegate sceneDidBecomeActive:scene];
                        CHECK(!app->sceneInactive && !delegate.privacyCover && app->browser.site==auth);
                        [auth evaluateJavaScript:@"window.authFixtureMarker===true"
                            completionHandler:^(id retained,NSError *failure){
                                CHECK(!failure && [retained isEqual:@YES] && app->browser.site==auth);
                                [delegate sceneWillResignActive:scene];
                                CHECK(app->browser.site==auth && !app->guard.permitted);
                                // Real background still invalidates the guarded
                                // document and protects the switcher snapshot.
                                [delegate sceneDidEnterBackground:scene];
                                CHECK(app->sceneInactive && !app->browser.site &&
                                    !app->guard.session && !app->guard.permitted && delegate.privacyCover);
                                [delegate sceneDidBecomeActive:scene];
                                CHECK(!app->sceneInactive && !delegate.privacyCover);
                                step=75;busy=NO;
                            }];
                    }];
            }
#undef CHECK
        }];
    });
}
@end

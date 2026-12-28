#ifdef KADR_CROSS
#import "../tools/Bindings.h"
#else
#import <UIKit/UIKit.h>
#import <QuartzCore/QuartzCore.h>
#import <WebKit/WebKit.h>
#import <Network/Network.h>
#import <AVFoundation/AVFoundation.h>
#import <AVFAudio/AVFAudio.h>
#import <AVKit/AVKit.h>
#import <Security/Security.h>
#include <ifaddrs.h>
#include <net/if.h>
#include <string.h>
#endif

static NSString *resource(NSString *name, NSString *ext) {
    NSString *path = [[NSBundle mainBundle] pathForResource:name ofType:ext];
    return [NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:0];
}
static UIColor *ink(void) {
    return [UIColor colorWithRed:0.047 green:0.059 blue:0.082 alpha:1];
}
static double positive(double n) {
    return __builtin_isfinite(n) && n > 0 ? n : 0;
}
static BOOL allowed(NSURL *url, NSString *host) {
    return [url.scheme.lowercaseString isEqualToString:@"https"] && !url.user && !url.password &&
        (!url.port || url.port.integerValue == 443) && host.length && host.length<=150 &&
        url.absoluteString.length<=8192 &&
        [url.host.lowercaseString isEqualToString:host];
}

#import "LocalSettings.h"
#import "Bridge.h"
#import "GestureMath.h"
static CGRect playerPill(KadrStageArea area,double width,double fraction) {
    KadrStageArea box=kadrPill(area,width,fraction);
    return (CGRect){{box.left,box.top},{box.width,box.height}};
}

#import "Diagnostics.h"
#import "PlaybackMetrics.h"
static double playbackClock(void) {
    return CMTimeGetSeconds(CMClockGetTime(CMClockGetHostTimeClock()));
}
#import "RuleStore.h"

static NSString *const KadrLatest=@"https://api.github.com/repos/ladaniwa/Kadr/releases/latest";

// Keep a single viewport. In playback mode the transparent region must pass
// touches to AVKit or the website, while the toolbar remains interactive.
@interface KadrPanel : WKWebView
@property(nonatomic) BOOL toolbarOnly;
@property(nonatomic) double alertHeight;
@end
@implementation KadrPanel
- (BOOL)pointInside:(CGPoint)point withEvent:(UIEvent*)event {
    if(self.toolbarOnly && !kadrPanelReceives(point.y,self.bounds.size.height,self.alertHeight))return NO;
    return [super pointInside:point withEvent:event];
}
@end

@interface Cinema : UIViewController <NSURLSessionDataDelegate, UIGestureRecognizerDelegate, WKNavigationDelegate, WKScriptMessageHandler, WKScriptMessageHandlerWithReply, AVPlayerViewControllerDelegate> {
    WKWebView *site;
    KadrPanel *panel;
    NSURLSession *imageSession,*probeSession;
    NSURL *imageURL,*probeURL;
    NSNumber *imageID,*probeID;
    NSMutableData *imageBody;
    BOOL imageWiFi;
    NSURLSession *releaseSession;
    NSMutableData *releaseBody;
    BOOL updatesWiFi;
    AVPlayerViewController *screen;
    UIView *stage;
    UIButton *exitWide;
    UITapGestureRecognizer *wideTap,*skipTap;
    UIView *lockShield;
    UIVisualEffectView *unlockPill;
    UITapGestureRecognizer *revealTap;
    UIPanGestureRecognizer *swipe;
    UILongPressGestureRecognizer *hold;
    UIPinchGestureRecognizer *pinch;
    BOOL brightnessEnabled,volumeEnabled,scrubEnabled,autoHide,feedback,brightnessChanged;
    double originalBrightness,lastBrightness,dragBase,skipOrigin;
    float heldRate;
    DragMode dragMode;
    UIButton *networkNotice;
    UIButton *unlockButton,*wideLock,*seekIndicator;
    NSTimer *sleepTimer;
    NSTimer *streamTimer;
    id streamObserver;
    NSDictionary *streamRequest, *failedStreamRequest;
    double lastNativeSample, streamStarted, seekStarted, checkpointPosition;
    BOOL sceneInactive, initialSeekPending;
    NSDictionary *checkpointEntry;
    NSString *acknowledgedCheckpoint;
    double sleepUntil,seekTarget,seekMoment;
    NSInteger seekStep;
    BOOL sleepEnd,playerRU,pausePending;
    BOOL zoomAllowed, privateMode, playingWide, updatesReady, learningReady;
    NSMutableDictionary *pendingWrites;
    BOOL waitingForUnlock;
    NSOperationQueue *writer;
    NSMutableDictionary *activeWrites;
    double manualGoal,bufferGoal,adaptiveCap,preloadGoal,undoTime;
    KadrPreload preloadState;
    NSInteger policyEpoch;
    BOOL policyPaused;
    double policyBytes;
    BOOL dataSaver;
    UIButton *startButton,*undoButton;
    NSURL *preferencesFile;
    BOOL wideActive, pipAutomatic, clearing, audioActive, storageReady, trafficReady;
    NSArray *resolutions;
    CGSize quality;
    double startPosition, cellularLimit;
    NSInteger streamID;
    StreamTraffic traffic;
    PlaybackMetrics metrics;
    NSUInteger logTicks;
    NSURL *waitingURL;
    BOOL preparingRules;
    nw_path_monitor_t monitor;
    BOOL expanded, ready, online, costly, permission, limited, slowWiFi;
    NSString *link, *domain;
    NSMutableArray *webCommands;
    WKContentRuleList *filter, *hostFilter;
    BOOL blocking, episodeAdapter, loginHints;
    NSUInteger generation;
}
- (void)configurePlayer;
- (void)invalidatePolicy;
- (void)capturePosition;
- (void)sampleStream;
- (void)serviceStream;
- (void)setSceneInactive:(BOOL)inactive;
- (BOOL)storeSnapshot:(NSString*)data file:(NSString*)name;
- (void)finishClearWhenIdle;
- (void)clearPlaybackCheckpoint;
@end
@implementation Cinema
- (UIStatusBarStyle)preferredStatusBarStyle { return 1; }
- (BOOL)prefersStatusBarHidden { return wideActive; }
- (BOOL)prefersHomeIndicatorAutoHidden { return wideActive; }
#import "PlayerControls.h"
- (void)layoutPlayer {
    [self.view setNeedsLayout];
    if(UIAccessibilityIsReduceMotionEnabled()) { [self.view layoutIfNeeded]; return; }
    [UIView animateWithDuration:0.32 delay:0 options:UIViewAnimationOptionBeginFromCurrentState|UIViewAnimationOptionAllowUserInteraction
        animations:^{ [self.view layoutIfNeeded]; } completion:nil];
}
// AVKit on iOS does not expose the visibility of its built-in controls.
// Mirror video taps and playback state without inspecting AVKit subviews.
- (void)setExitVisible:(BOOL)visible {
    [UIButton cancelPreviousPerformRequestsWithTarget:self selector:@selector(hideExit) object:nil];
    if(!wideActive || !exitWide)return;
    BOOL voice=UIAccessibilityIsVoiceOverRunning();
    if(voice || !autoHide)visible=YES;
    if(lockShield)visible=NO;
    UIButton *button=exitWide,*lock=wideLock;
    [UIView animateWithDuration:UIAccessibilityIsReduceMotionEnabled()?0:0.19 delay:0
        options:UIViewAnimationOptionAllowUserInteraction|UIViewAnimationOptionBeginFromCurrentState
        animations:^{ button.alpha=lock.alpha=visible?1:0.02; }
        completion:^(BOOL finished){
            // Keep a fading button tappable until the animation actually ends.
            if(finished && !visible && button.alpha<0.5)button.alpha=lock.alpha=0;
        }];
    if(visible && autoHide && !voice && playingWide)
        [self performSelector:@selector(hideExit) withObject:nil afterDelay:3.0];
}
- (void)hideExit {
    if(screen.player.timeControlStatus==2)[self setExitVisible:NO];
}
- (void)toggleExit {
    [self setExitVisible:exitWide.alpha<0.5 || screen.player.timeControlStatus!=2];
}
- (BOOL)gestureRecognizer:(UIGestureRecognizer*)a shouldRecognizeSimultaneouslyWithGestureRecognizer:(UIGestureRecognizer*)b {
    if(a==wideTap || b==wideTap)return YES;
    UIGestureRecognizer *other=a==skipTap?b:a;
    return (a==skipTap || b==skipTap) && [other isKindOfClass:[UITapGestureRecognizer class]] &&
           ((UITapGestureRecognizer*)other).numberOfTapsRequired==1;
}
- (void)leaveWide {
    [UIButton cancelPreviousPerformRequestsWithTarget:self selector:@selector(hideExit) object:nil];
    if(wideTap) [stage removeGestureRecognizer:wideTap];
    wideTap=nil;
    [wideLock removeFromSuperview];wideLock=nil;
    [self endInteraction];[self clearUndo];
    wideActive=NO;
    [exitWide removeFromSuperview];
    exitWide=nil;
    [self layoutPlayer];
    [self setNeedsStatusBarAppearanceUpdate];
    [self setNeedsUpdateOfHomeIndicatorAutoHidden];
}
- (void)showWide:(BOOL)russian {
    if (!screen || wideActive) return;
    wideActive=YES;
    expanded=NO;
    exitWide=[UIButton buttonWithType:0];
    [exitWide setImage:[UIImage systemImageNamed:@"xmark"] forState:0];
    [self stylePlayerPill:exitWide];
    wideTap=[[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(toggleExit)];
    wideTap.cancelsTouchesInView=NO;
    wideTap.delaysTouchesBegan=NO;wideTap.delaysTouchesEnded=NO;
    wideTap.delegate=self;
    [wideTap requireGestureRecognizerToFail:skipTap];
    [stage addGestureRecognizer:wideTap];
    playerRU=russian;
    wideLock=[UIButton buttonWithType:0];
    [wideLock setImage:[UIImage systemImageNamed:@"lock"] forState:0];
    [self stylePlayerPill:wideLock];
    wideLock.accessibilityLabel=russian?@"Блокировка касаний":@"Lock touches";
    [wideLock addTarget:self action:@selector(lockTouches) forControlEvents:UIControlEventTouchUpInside];
    [stage addSubview:wideLock];
    playingWide=screen.player.timeControlStatus==2;
    [self setExitVisible:YES];
    [exitWide setTitleColor:[UIColor colorWithRed:1 green:1 blue:1 alpha:1] forState:0];
    exitWide.accessibilityLabel=russian?@"Выйти из полноэкранного режима":@"Exit full screen";
    [exitWide addTarget:self action:@selector(leaveWide) forControlEvents:UIControlEventTouchUpInside];
    [stage addSubview:exitWide];
    [self.view bringSubviewToFront:stage];
    [self layoutPlayer];
    [self setNeedsStatusBarAppearanceUpdate];
    [self setNeedsUpdateOfHomeIndicatorAutoHidden];
}
- (void)playerViewControllerWillStartPictureInPicture:(AVPlayerViewController*)controller {
    if(controller==screen){[self unlockTouches];[self suspendGestures];if(wideActive)[self leaveWide];}
}
- (void)playerViewController:(AVPlayerViewController*)controller
    restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:(void(^)(BOOL))completion {
    if (controller==screen) { [self unlockTouches];[self emit:@"restore" value:@(streamID)]; }
    completion(controller==screen);
}
- (void)emit:(NSString*)event value:(id)value {
    if (!ready) return;
    NSDictionary *payload=@{@"type":event,@"value":value ?: @""};
    if(![NSJSONSerialization isValidJSONObject:payload])return;
    NSData *data = [NSJSONSerialization dataWithJSONObject:payload options:0 error:0];
    if (!data) return;
    NSString *s = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    [panel evaluateJavaScript:[NSString stringWithFormat:@"window.receive(%@)",s] completionHandler:0];
}
#import "SourceRequests.h"
#import "ReleaseClient.h"
#import "NetworkMonitor.h"
- (void)discard {
    generation++;
    waitingURL=nil;
    [self stopPlayback];
    [self closeSite];
}
#import "PlaybackSession.h"
- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = ink();
    expanded = YES;
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.websiteDataStore=[WKWebsiteDataStore nonPersistentDataStore];
    [config.userContentController addScriptMessageHandler:self name:@"controls"];
    panel = [[KadrPanel alloc] initWithFrame:self.view.bounds configuration:config];
    panel.backgroundColor = [UIColor colorWithRed:0 green:0 blue:0 alpha:0];
    panel.scrollView.backgroundColor=panel.backgroundColor;
    panel.scrollView.bounces=NO;
    panel.scrollView.contentInsetAdjustmentBehavior=UIScrollViewContentInsetAdjustmentNever;
    panel.scrollView.pinchGestureRecognizer.enabled=NO;
    panel.opaque = NO;
    panel.navigationDelegate = self;
    [self.view addSubview:panel];
    [panel loadHTMLString:resource(@"Panel",@"html") baseURL:nil];

    [self startNetworkMonitor];
}
- (void)viewDidLayoutSubviews {
    [super viewDidLayoutSubviews];
    UIEdgeInsets s = self.view.safeAreaInsets;
    CGSize b = self.view.bounds.size;
    double w = b.width-s.left-s.right, h = b.height-s.top-s.bottom;
    if (h < 60 || w < 1) return;
    site.frame = (CGRect){{s.left,s.top},{w,h-56}};
    if (screen) {
        // Rotate the player surface independently of the system orientation lock.
        BOOL turn=wideActive && b.height>b.width;
        CGSize size=wideActive?(turn?(CGSize){b.height,b.width}:b):(CGSize){w,h-56};
        if(stage.bounds.size.width!=size.width || stage.bounds.size.height!=size.height){
            [self endInteraction];[self clearUndo];
            if(lockShield)[self revealUnlock];
            else if(wideActive)[self setExitVisible:YES];
        }
        stage.transform=turn?(CGAffineTransform){0,1,-1,0,0,0}:(CGAffineTransform){1,0,0,1,0,0};
        [stage setBounds:(CGRect){{0,0},size}];
        stage.center=wideActive?(CGPoint){b.width/2,b.height/2}:(CGPoint){s.left+w/2,s.top+(h-56)/2};
        screen.view.frame=stage.bounds;
        // Reserve the trailing AVKit audio control and respect rotated insets.
        KadrStageArea area=kadrStageArea(size.width,size.height,wideActive,turn,s.left,s.top,s.right,s.bottom);
        double edge=area.left+area.width;
        exitWide.frame=(CGRect){{edge-112,area.top+16},{44,44}};
        wideLock.frame=(CGRect){{edge-162,area.top+16},{44,44}};
        networkNotice.frame=(CGRect){{area.left,area.top+68},{area.width,42}};
        startButton.frame=playerPill(area,254,0.69);
        undoButton.frame=playerPill(area,208,0.62);
        lockShield.frame=stage.bounds;
        unlockPill.frame=playerPill(area,224,0.83);
        unlockButton.frame=unlockPill.bounds;
        seekIndicator.frame=playerPill(area,254,0.28);
        if (!wideActive) [self.view bringSubviewToFront:panel];
    }
    panel.frame=(CGRect){{s.left,s.top},{w,h}};
    panel.toolbarOnly=!expanded;
    [self normalizePanel];
}
- (void)normalizePanel {
    panel.scrollView.pinchGestureRecognizer.enabled=NO;
    if(panel.pageZoom!=1)panel.pageZoom=1;
    if(panel.scrollView.zoomScale!=1)[panel.scrollView setZoomScale:1 animated:NO];
}
// Main-thread only. Keep at most one validated snapshot per store.
#import "SnapshotStore.h"
- (void)capturePosition {
    if(screen && startPosition<1 && screen.player.currentItem.status==1)[self sampleStream];
}
- (void)foreground {
    [self refreshPlayerPills];
    [self flushPendingWrites];
    [self capturePosition];
    [self normalizePanel];
    [self applyPageZoom];
    if(sleepUntil>0 && sleepUntil<=[self milliseconds])[self finishSleep];
    if(lockShield)[self revealUnlock];
    if(wideActive)[self setExitVisible:YES];
    if(ready)[self reportNetwork];
}
#import "SiteBrowser.h"
// The controls bridge exists only in the bundled, non-navigable panel.
- (void)userContentController:(WKUserContentController*)uc didReceiveScriptMessage:(WKScriptMessage*)m {
    if (m.webView != panel || ![m.name isEqualToString:@"controls"] || !m.frameInfo.isMainFrame || ![m.body isKindOfClass:[NSDictionary class]]) return;
    NSDictionary *msg = m.body;
    NSString *op = msg[@"op"];
    if(!textValue(op,24))return;
    KadrPhase phase=kadrPhase(clearing,screen!=nil,site!=nil,waitingURL!=nil);
    KadrCommand command=panelCommand(op,phase);
    if(command==KadrUnknown)return;
    if ((command==KadrOp_stream || command==KadrOp_open) &&
        (!textValue(msg[@"url"],8192) || !textValue(msg[@"host"],150))) return;
    if (command==KadrOp_open && (!numberValue(msg[@"block"]) || !numberValue(msg[@"privateMode"]))) return;
    if (command==KadrOp_stream && (!numberValue(msg[@"id"]) || !numberValue(msg[@"time"]) ||
        !numberValue(msg[@"limit"]) || !textValue(msg[@"wifi"],8))) return;
    if (command==KadrOp_ready) {
        [self initializePanel];
    } else if (command==KadrOp_poster || command==KadrOp_probe) {
        [self requestResource:msg image:command==KadrOp_poster];
    } else if (command==KadrOp_cancelPoster) {
        [self finishResource:imageSession status:0];
    } else if (command==KadrOp_checkUpdates && numberValue(msg[@"wifiOnly"])) {
        [self checkUpdates:[msg[@"wifiOnly"] boolValue]];
    } else if (command==KadrOp_releaseLink && numberValue(msg[@"download"])) {
        [self releaseLink:msg[@"tag"] download:[msg[@"download"] boolValue]];
    } else if (command==KadrOp_learning) {
        if(!learningReady){[self emit:@"storageError" value:nil];return;}
        NSArray *scores=msg[@"scores"];
        if(![scores isKindOfClass:[NSArray class]] || (scores.count && scores.count!=5))return;
        unsigned values[5]={0};
        for(NSUInteger i=0;i<scores.count;i++){
            if(!numberValue(scores[i]))return;
            double n=[scores[i] doubleValue];
            if(!(n>=0 && n<=101) || (unsigned)n!=n)return;
            values[i]=(unsigned)n;
        }
        NSString *snapshot=scores.count?[NSString stringWithFormat:@"[1,%u,%u,%u,%u,%u]",
            values[0],values[1],values[2],values[3],values[4]]:@"";
        if(![self storeSnapshot:snapshot file:@"learning.json"])[self emit:@"storageError" value:nil];
    } else if (command==KadrOp_updates) {
        if(!updatesReady || !textValue(msg[@"data"],48000) || ![self storeSnapshot:msg[@"data"] file:@"updates.json"])
            [self emit:@"storageError" value:nil];
    } else if (command==KadrOp_haptic) {
        [[UISelectionFeedbackGenerator new] selectionChanged];
    } else if (command==KadrOp_resetZoom && site) {
        site.pageZoom=1;
        [site.scrollView setZoomScale:site.scrollView.minimumZoomScale animated:!UIAccessibilityIsReduceMotionEnabled()];
    } else if (command==KadrOp_library || command==KadrOp_traffic) {
        NSString *file=command==KadrOp_library?@"library.json":@"traffic.json";
        if(!(command==KadrOp_library?storageReady:trafficReady) || !textValue(msg[@"data"],command==KadrOp_library?1000000:512000) ||
           ![self storeSnapshot:msg[@"data"] file:file]) [self emit:@"storageError" value:nil];
    } else if (command==KadrOp_zoom && numberValue(msg[@"enabled"])) {
        zoomAllowed=[msg[@"enabled"] boolValue];
        [self applyPageZoom];
    } else if (command==KadrOp_alertArea && numberValue(msg[@"height"])) {
        double height=positive([msg[@"height"] doubleValue]);
        panel.alertHeight=height<=230?height:230;
        [networkNotice removeFromSuperview];networkNotice=nil;
        if(height && (wideActive || lockShield) && textValue(msg[@"text"],160)){
            networkNotice=[UIButton buttonWithType:0];
            networkNotice.userInteractionEnabled=NO;
            networkNotice.backgroundColor=[UIColor colorWithRed:0.13 green:0.12 blue:0.09 alpha:0.88];
            [networkNotice setTitle:msg[@"text"] forState:0];[stage addSubview:networkNotice];
            [self.view setNeedsLayout];
        }
    } else if (command==KadrOp_pauseUsage) {
        pausePending=YES;[self cancelPreload];
        [screen.player pause];[site pauseAllMediaPlaybackWithCompletionHandler:nil];
        [self unlockTouches];
        if(wideActive)[self leaveWide];
    } else if (command==KadrOp_resumeUsage && screen && online && (!costly || permission)) {
        pausePending=NO;[screen.player play];
    } else if ((command==KadrOp_gestures || command==KadrOp_lock || command==KadrOp_sleep) &&
               screen && numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        [self playerCommand:msg];
    } else if (command==KadrOp_buffer && screen && numberValue(msg[@"seconds"]) &&
               numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        double goal=positive([msg[@"seconds"] doubleValue]);
        BOOL current=numberValue(msg[@"epoch"]) && [msg[@"epoch"] doubleValue]==policyEpoch;
        if(goal<=120 && (current || (!goal && !msg[@"epoch"]))){
            double cap=numberValue(msg[@"cap"])?positive([msg[@"cap"] doubleValue]):0;
            adaptiveCap=current && !sceneInactive && !policyPaused && !quality.height &&
                cap>=250000 && cap<=100000000?cap:0;
            double manual=numberValue(msg[@"manual"])?[msg[@"manual"] doubleValue]:0;
            if(current)manualGoal=manual>=10 && manual<=90 && manual==(int)manual?manual:0;
            bufferGoal=goal;[self configurePlayer];
        }
    } else if (command==KadrOp_speed && screen && numberValue(msg[@"rate"]) &&
               numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        double speed=[msg[@"rate"] doubleValue];
        if(speed>=0.5 && speed<=2){
            if(screen.player.defaultRate!=(float)speed)[self invalidatePolicy];
            screen.player.defaultRate=(float)speed;
            if(screen.player.rate>0)screen.player.rate=(float)speed;
        }
    } else if (command==KadrOp_save) {
        NSString *s = msg[@"data"];
        if (!storageReady || !textValue(s,64000) || ![self storeSnapshot:s file:@"settings.json"]) [self emit:@"storageError" value:nil];
    } else if (command==KadrOp_backup && numberValue(msg[@"enabled"])) {
        BOOL enabled=[msg[@"enabled"] boolValue];
        if(enabled && !textValue(msg[@"data"],64000))return;
        [self storeSnapshot:enabled?msg[@"data"]:@"" file:@"keychain"];
    } else if (command==KadrOp_clear) {
        [self clearLocalData];
    } else if (command==KadrOp_wide && screen && numberValue(msg[@"ru"])) {
        [self showWide:[msg[@"ru"] boolValue]];
    } else if (command==KadrOp_pip && numberValue(msg[@"auto"])) {
        pipAutomatic=[msg[@"auto"] boolValue];
        if (screen) screen.canStartPictureInPictureAutomaticallyFromInline=pipAutomatic;
    } else if (command==KadrOp_quality && screen && numberValue(msg[@"height"]) &&
               numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        [self applyHeight:[msg[@"height"] integerValue]];
    } else if (command==KadrOp_panel) {
        if (!numberValue(msg[@"full"])) return;
        expanded = [msg[@"full"] boolValue];
        panel.toolbarOnly=!expanded;
        [self normalizePanel];
        if(expanded)[self suspendGestures];
        if (expanded && wideActive) [self leaveWide];
        [self.view setNeedsLayout];
    } else if (command==KadrOp_stream) {
        [self playStream:msg];
    } else if (command==KadrOp_checkpointConsumed) {
        if(textValue(msg[@"snapshot"],4096) && [msg[@"snapshot"] length] &&
           [[self playbackCheckpoint] isEqualToString:msg[@"snapshot"]]){
            acknowledgedCheckpoint=msg[@"snapshot"];
            [self consumeAcknowledgedPosition];
        }
    } else if (command==KadrOp_checkpointOn && screen && numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        [self setPlaybackCheckpointEntry:msg[@"checkpoint"]];
        if(checkpointEntry){
            NSMutableDictionary *request=[NSMutableDictionary dictionaryWithDictionary:streamRequest];
            [request removeObjectForKey:@"noProgress"];
            streamRequest=request;
        }
    } else if (command==KadrOp_checkpointOff && numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        checkpointEntry=nil;
        if(streamRequest){
            NSMutableDictionary *request=[NSMutableDictionary dictionaryWithDictionary:streamRequest];
            [request removeObjectForKey:@"checkpoint"];
            request[@"noProgress"]=@YES;
            streamRequest=request;
        }
        [self clearPlaybackCheckpoint];
    } else if (command==KadrOp_stop) {
        [self discard];
    } else if (command==KadrOp_limit && screen && numberValue(msg[@"limit"])) {
        cellularLimit = positive([msg[@"limit"] doubleValue]);
        [self configurePlayer];
    } else if (command==KadrOp_wifi && textValue(msg[@"wifi"],8)) {
        slowWiFi = [msg[@"wifi"] isEqualToString:@"adsl"];
        dataSaver=[msg[@"wifi"] isEqualToString:@"save"];
        if (screen) [self invalidatePolicy];
    } else if (command==KadrOp_counters && (site || screen) && online &&
               ([link isEqualToString:@"cell"] || [link isEqualToString:@"wifi"])) {
        NSDictionary *stats = readCounters([link isEqualToString:@"cell"]);
        if (stats) [self emit:@"counters" value:@{@"kind":link,@"stats":stats}];
    } else if (command==KadrOp_permit && textValue(msg[@"kind"],12)) {
        if (online && costly && [msg[@"kind"] isEqualToString:link]) permission = YES;
        [self reportNetwork];
    } else if (command==KadrOp_revoke) {
        permission = NO;
        if (costly) [self discard];
        [self reportNetwork];
    } else if (command==KadrOp_open) [self open:msg];
    else if (command==KadrOp_back && site.canGoBack) [site goBack];
    else if (command==KadrOp_command && site && textValue(msg[@"id"],48)) {
        BOOL seek=[msg[@"action"] isEqual:@"seek"] && numberValue(msg[@"time"]) && positive([msg[@"time"] doubleValue])>0;
        BOOL fill=[msg[@"action"] isEqual:@"fill"] && ([msg[@"target"] isEqual:@10] || [msg[@"target"] isEqual:@25]);
        if(!seek && !fill)return;
        if(!webCommands)webCommands=[NSMutableArray new];
        if(webCommands.count>=32)[webCommands removeObjectAtIndex:0];
        [webCommands addObject:@{@"command":msg,@"expires":@([self milliseconds]+5000)}];
    }
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView*)view {
    if (view == site) [self emit:@"error" value:@{@"code":@0L}];
    if (view == panel) {
        ready = NO;
        waitingForUnlock=NO;
        [self cancelResources];
        [self finishUpdate:0];
        if(!screen)[self discard];
        expanded = screen==nil;
        [self.view setNeedsLayout];
        [panel loadHTMLString:resource(@"Panel",@"html") baseURL:nil];
    }
}
@end

// Keep the one playback controller across scene disconnects, including PiP.
@interface AppDelegate : UIResponder <UIApplicationDelegate>
@property(strong,nonatomic) Cinema *controller;
@end
@implementation AppDelegate
- (void)applicationProtectedDataDidBecomeAvailable:(UIApplication*)app {
    [self.controller flushPendingWrites];
}
@end

@interface SceneDelegate : UIResponder <UIWindowSceneDelegate>
@property(strong,nonatomic) UIWindow *window;
@property(strong,nonatomic) UIView *privacyCover;
@end
@implementation SceneDelegate
- (void)scene:(UIScene*)scene willConnectToSession:(UISceneSession*)session options:(UISceneConnectionOptions*)options {
    if(![scene isKindOfClass:[UIWindowScene class]])return;
    AppDelegate *owner=(AppDelegate*)[UIApplication sharedApplication].delegate;
    if(!owner.controller)owner.controller=[Cinema new];
    self.window=[[UIWindow alloc] initWithWindowScene:(UIWindowScene*)scene];
    self.window.rootViewController=owner.controller;
    [self.window makeKeyAndVisible];
}
- (void)sceneWillResignActive:(UIScene*)scene {
    Cinema *controller=(Cinema*)self.window.rootViewController;
    [controller unlockTouches];[controller suspendGestures];
    [controller setSceneInactive:YES];
    if(!self.window || self.privacyCover)return;
    self.privacyCover=[[UIView alloc] initWithFrame:self.window.bounds];
    self.privacyCover.backgroundColor=ink();
    [self.window addSubview:self.privacyCover];
}
- (void)sceneDidEnterBackground:(UIScene*)scene {
    [(Cinema*)self.window.rootViewController capturePosition];
}
- (void)sceneDidBecomeActive:(UIScene*)scene {
    Cinema *controller=(Cinema*)self.window.rootViewController;
    [controller setSceneInactive:NO];
    [controller foreground];
    [self.privacyCover removeFromSuperview];
    self.privacyCover=nil;
}
- (void)sceneDidDisconnect:(UIScene*)scene {
    [self sceneWillResignActive:scene];
    self.window.rootViewController=nil;
    self.privacyCover=nil;
    self.window=nil;
}
@end
int main(int argc,char **argv) {
    @autoreleasepool { return UIApplicationMain(argc,argv,nil,@"AppDelegate"); }
}

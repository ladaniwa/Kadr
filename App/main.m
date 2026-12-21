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
#import "GestureMath.h"

#import "Diagnostics.h"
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
    if(self.toolbarOnly && point.y<self.bounds.size.height-(self.alertHeight>56?self.alertHeight:56))return NO;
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
    double lastNativeSample, streamStarted, checkpointPosition;
    BOOL sceneInactive, checkpointRemovalPending, initialSeekPending;
    NSDictionary *checkpointEntry;
    NSString *pendingCheckpoint;
    double sleepUntil,seekTarget,seekMoment;
    NSInteger seekStep;
    BOOL sleepEnd,playerRU,pausePending;
    BOOL zoomAllowed, privateMode, playingWide, updatesReady;
    NSMutableDictionary *pendingWrites;
    BOOL waitingForUnlock, backupPending;
    NSString *pendingBackup;
    double bufferGoal,adaptiveCap,preloadGoal,preloadSince,undoTime;
    BOOL dataSaver;
    UIButton *startButton,*undoButton;
    NSURL *preferencesFile;
    BOOL wide, pipAutomatic, clearing, audioActive, storageReady;
    NSArray *resolutions;
    CGSize quality;
    double startPosition, cellularLimit;
    NSInteger streamID;
    StreamTraffic traffic;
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
- (void)capturePosition;
- (void)sampleStream;
- (void)serviceStream;
- (void)setSceneInactive:(BOOL)inactive;
- (void)flushPlaybackCheckpoint;
- (void)clearPlaybackCheckpoint;
@end
@implementation Cinema
- (NSInteger)preferredStatusBarStyle { return 1; }
- (BOOL)prefersStatusBarHidden { return wide; }
- (BOOL)prefersHomeIndicatorAutoHidden { return wide; }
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
    if(!wide || !exitWide)return;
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
    [self endInteraction];
    wide=NO;
    [exitWide removeFromSuperview];
    exitWide=nil;
    [self layoutPlayer];
    [self setNeedsStatusBarAppearanceUpdate];
    [self setNeedsUpdateOfHomeIndicatorAutoHidden];
}
- (void)showWide:(BOOL)russian {
    if (!screen || wide) return;
    wide=YES;
    expanded=NO;
    exitWide=[UIButton buttonWithType:0];
    [exitWide setImage:[UIImage systemImageNamed:@"xmark"] forState:0];
    exitWide.tintColor=[UIColor colorWithRed:1 green:1 blue:1 alpha:1];
    wideTap=[[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(toggleExit)];
    wideTap.cancelsTouchesInView=NO;
    wideTap.delaysTouchesBegan=NO;wideTap.delaysTouchesEnded=NO;
    wideTap.delegate=self;
    [wideTap requireGestureRecognizerToFail:skipTap];
    [stage addGestureRecognizer:wideTap];
    playerRU=russian;
    wideLock=[UIButton buttonWithType:0];
    [wideLock setImage:[UIImage systemImageNamed:@"lock"] forState:0];
    wideLock.tintColor=exitWide.tintColor;
    wideLock.accessibilityLabel=russian?@"Блокировка касаний":@"Lock touches";
    [wideLock addTarget:self action:@selector(lockTouches) forControlEvents:UIControlEventTouchUpInside];
    [stage addSubview:wideLock];
    playingWide=screen.player.timeControlStatus==2;
    [self setExitVisible:YES];
    [exitWide setTitleColor:[UIColor colorWithRed:1 green:1 blue:1 alpha:1] forState:0];
    exitWide.accessibilityLabel=russian?@"Выйти из полноэкранного режима":@"Exit landscape";
    [exitWide addTarget:self action:@selector(leaveWide) forControlEvents:UIControlEventTouchUpInside];
    [stage addSubview:exitWide];
    [self.view bringSubviewToFront:stage];
    [self layoutPlayer];
    [self setNeedsStatusBarAppearanceUpdate];
    [self setNeedsUpdateOfHomeIndicatorAutoHidden];
}
- (void)playerViewControllerWillStartPictureInPicture:(AVPlayerViewController*)controller {
    if(controller==screen){[self unlockTouches];[self suspendGestures];}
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
- (void)reportNetwork {
    if(imageSession && ![self canLoadResource:imageWiFi])[self finishResource:imageSession status:0];
    if(probeSession && ![self canLoadResource:NO])[self finishResource:probeSession status:0];
    if(releaseSession && ![self canCheck])[self finishUpdate:0];
    [self emit:@"path" value:@{@"kind":link ?: @"wait", @"limited":@(limited), @"costly":@(costly),
          @"allowed":@(online && (!costly || permission)), @"loaded":@(site != nil || screen != nil)}];
}
- (void)discard {
    generation++;
    waitingURL=nil;
    [streamTimer invalidate];
    streamTimer=nil;
    if(streamObserver){
        [screen.player removeTimeObserver:streamObserver];
        streamObserver=nil;
    }
    streamRequest=failedStreamRequest=nil;
    checkpointEntry=nil;
    initialSeekPending=NO;
    lastNativeSample=streamStarted=0;
    logTicks=0;bufferGoal=adaptiveCap=0;
    [networkNotice removeFromSuperview];networkNotice=nil;
    [self detachControls];
    if (wide) [self leaveWide];
    webCommands = nil;
    [site pauseAllMediaPlaybackWithCompletionHandler:0];
    [site.configuration.userContentController removeScriptMessageHandlerForName:@"sensor" contentWorld:[WKContentWorld defaultClientWorld]];
    [site stopLoading];
    site.navigationDelegate = nil;
    [site removeFromSuperview];
    site = nil;
    if (screen) {
        screen.delegate=nil;
        [screen.player pause];
        [screen.player replaceCurrentItemWithPlayerItem:nil];
        screen.player = nil;
        [screen willMoveToParentViewController:nil];
        [screen.view removeFromSuperview];
        [screen removeFromParentViewController];
        screen = nil;
        [stage removeFromSuperview];
        stage=nil;
        quality=(CGSize){0,0};
        resolutions=nil;
        if (audioActive) {
            [[AVAudioSession sharedInstance] setActive:NO withOptions:1 error:0];
            audioActive=NO;
        }
    }
}
- (void)inspectVariants:(AVURLAsset*)asset {
    NSUInteger token=generation;
    // AVFoundation owns the playlist and its credentials. Only dimensions reach the UI.
    [asset loadValuesAsynchronouslyForKeys:@[@"variants"] completionHandler:^{
        dispatch_async(dispatch_get_main_queue(), ^{
            if (token!=self->generation || !self->screen) return;
            NSMutableArray *sizes=[NSMutableArray new];
            if ([asset statusOfValueForKey:@"variants" error:0]==AVKeyValueStatusLoaded) {
                NSArray *variants=asset.variants;
                for (NSUInteger i=0;i<variants.count && i<256;i++) {
                    AVAssetVariant *variant=variants[i];
                    if (!variant.videoAttributes) continue;
                    CGSize size=variant.videoAttributes.presentationSize;
                    if (!(size.width>=16 && size.height>=16 && size.width<=16384 && size.height<=16384)) continue;
                    [sizes addObject:@{@"width":@((NSInteger)size.width),@"height":@((NSInteger)size.height)}];
                }
            }
            self->resolutions=sizes;
            [self emit:@"variants" value:@{@"id":@(self->streamID),@"sizes":sizes}];
        });
    }];
}
- (void)applyHeight:(NSInteger)height {
    CGSize best={0,0};
    for (NSUInteger i=0;i<resolutions.count;i++) {
        NSDictionary *v=resolutions[i];
        if ([v[@"height"] integerValue]==height && [v[@"width"] doubleValue]>best.width) {
            best=(CGSize){[v[@"width"] doubleValue],(double)height};
        }
    }
    if (height!=0 && best.height==0) return;
    quality=best;
    [self configurePlayer];
}
- (void)configurePlayer {
    AVPlayerItem *item = screen.player.currentItem;
    // A value of zero delegates the buffer duration to AVPlayer.
    item.preferredForwardBufferDuration = costly || limited ? 8 :
        ([link isEqualToString:@"wifi"] ? (bufferGoal>0?bufferGoal:(slowWiFi?45:0)) : 0);
    BOOL wifi=!costly && !limited && [link isEqualToString:@"wifi"];
    if(wifi && preloadGoal>item.preferredForwardBufferDuration)item.preferredForwardBufferDuration=preloadGoal;
    double cap=wifi?adaptiveCap:0;
    if(wifi && dataSaver && (!cap || cap>1500000))cap=1500000;
    item.preferredPeakBitRate=costly?cellularLimit:cap;
    item.preferredMaximumResolution=quality;
    item.preferredMaximumResolutionForExpensiveNetworks=quality;
}
- (void)playStream:(NSDictionary*)msg {
    if (!online || (costly && !permission)) { [self reportNetwork]; return; }
    NSURL *url = [NSURL URLWithString:msg[@"url"]];
    if (!allowed(url,msg[@"host"]) || url.absoluteString.length>8192) {
        [self emit:@"streamError" value:msg[@"id"]]; return;
    }
    [self discard];
    streamID = [msg[@"id"] integerValue];
    streamRequest=msg;
    streamStarted=[self milliseconds];
    checkpointPosition=-1;
    [self clearPlaybackCheckpoint];
    [self setPlaybackCheckpointEntry:msg[@"checkpoint"]];
    startPosition = positive([msg[@"time"] doubleValue]);
    slowWiFi = [msg[@"wifi"] isEqualToString:@"adsl"];
    dataSaver=[msg[@"wifi"] isEqualToString:@"save"];
    double requested=numberValue(msg[@"preload"])?[msg[@"preload"] doubleValue]:0;
    if(!costly && !limited && !dataSaver && [link isEqualToString:@"wifi"] &&
       (requested==15 || requested==30 || requested==60 || requested==90))preloadGoal=requested;
    cellularLimit = positive([msg[@"limit"] doubleValue]);
    AVURLAsset *asset = [AVURLAsset URLAssetWithURL:url options:@{
        AVURLAssetAllowsCellularAccessKey:@(permission && [link isEqualToString:@"cell"]),
        AVURLAssetAllowsExpensiveNetworkAccessKey:@(permission && costly)
    }];
    AVPlayerItem *item = [AVPlayerItem playerItemWithAsset:asset];
    AVAudioSession *session=[AVAudioSession sharedInstance];
    audioActive=[session setCategory:AVAudioSessionCategoryPlayback mode:AVAudioSessionModeMoviePlayback
                  options:0 error:0] && [session setActive:YES withOptions:0 error:0];
    screen = [AVPlayerViewController new];
    screen.delegate=self;
    screen.allowsPictureInPicturePlayback=YES;
    screen.canStartPictureInPictureAutomaticallyFromInline=pipAutomatic;
    screen.player = [AVPlayer playerWithPlayerItem:item];
    [self configurePlayer];
    [self addChildViewController:screen];
    stage=[[UIView alloc] initWithFrame:self.view.bounds];
    [self.view insertSubview:stage belowSubview:panel];
    [stage addSubview:screen.view];
    [self attachControls:item];
    [screen didMoveToParentViewController:self];
    [self.view setNeedsLayout];
    [self emit:@"pipSupport" value:@(audioActive && [AVPictureInPictureController isPictureInPictureSupported])];
    [self inspectVariants:asset];
    __weak Cinema *weakSelf=self;
    streamObserver=[screen.player addPeriodicTimeObserverForInterval:CMTimeMakeWithSeconds(1,600)
        queue:nil usingBlock:^(CMTime time){
        [weakSelf serviceStream];
    }];
    // The playback clock cannot advance during startup, pause or a stall.
    streamTimer=[NSTimer scheduledTimerWithTimeInterval:1 target:self
        selector:@selector(streamTimerFired:) userInfo:nil repeats:YES];
    if (startPosition < 1 && !preloadGoal) [screen.player play];
}
- (void)streamTimerFired:(NSTimer*)timer {
    if(timer==streamTimer)[self serviceStream];
}
- (void)serviceStream {
    const double now=[self milliseconds];
    if(!screen || now-lastNativeSample<850)return;
    lastNativeSample=now;
    [self sampleStream];
}
- (void)setPlaybackCheckpointEntry:(id)entry {
    if(![entry isKindOfClass:[NSDictionary class]])return;
    NSString *kind=entry[@"kind"], *address=entry[@"url"], *episodeID=entry[@"episode"];
    if(![kind isKindOfClass:[NSString class]] || !textValue(episodeID,48))return;
    NSURL *target=textValue(address,2048)?[NSURL URLWithString:address]:nil;
    if(!allowed(target,target.host) || target.query)return;
    if([kind isEqualToString:@"video"]){
        if(![address isEqualToString:streamRequest[@"url"]])return;
    }else if(![kind isEqualToString:@"site"] || ![target.host isEqualToString:streamRequest[@"siteHost"]])return;
    checkpointEntry=@{@"kind":kind,@"url":address,@"episode":episodeID};
    checkpointPosition=-1;
}
- (NSString*)playbackCheckpoint {
    NSString *snapshot=pendingCheckpoint ?: (checkpointRemovalPending?@"":readStore(@"playback-position.json"));
    return snapshot.length<=4096?snapshot:nil;
}
- (void)reportPlaybackCheckpoint {
    NSString *snapshot=[self playbackCheckpoint];
    if(snapshot.length)[self emit:@"playbackPosition" value:snapshot];
}
- (void)flushPlaybackCheckpoint {
    if(![UIApplication sharedApplication].protectedDataAvailable)return;
    if(checkpointRemovalPending){
        NSURL *file=localURL(@"playback-position.json");
        NSFileManager *manager=[NSFileManager defaultManager];
        if(!file || ([manager fileExistsAtPath:file.path] && ![manager removeItemAtURL:file error:0]))return;
        checkpointRemovalPending=NO;
    }
    if(pendingCheckpoint && persist(localURL(@"playback-position.json"),pendingCheckpoint))pendingCheckpoint=nil;
}
- (void)clearPlaybackCheckpoint {
    pendingCheckpoint=nil;
    checkpointRemovalPending=YES;
    [self flushPlaybackCheckpoint];
}
- (void)savePlaybackCheckpoint:(double)position duration:(double)duration {
    if(!checkpointEntry || position<1 || duration<position || __builtin_fabs(checkpointPosition-position)<5)return;
    NSMutableDictionary *snapshot=[NSMutableDictionary dictionaryWithDictionary:checkpointEntry];
    snapshot[@"pos"]=@(position);
    snapshot[@"duration"]=@(duration);
    snapshot[@"time"]=@([self milliseconds]);
    NSData *data=[NSJSONSerialization dataWithJSONObject:snapshot options:0 error:0];
    if(!data)return;
    pendingCheckpoint=[[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    checkpointPosition=position;
    [self flushPlaybackCheckpoint];
}
- (void)setSceneInactive:(BOOL)inactive {
    sceneInactive=inactive;
    if(inactive)[self capturePosition];
}
- (void)sampleStream {
    AVPlayer *p = screen.player;
    AVPlayerItem *item = p.currentItem;
    if (!item) return;
    if(UIAccessibilityIsVoiceOverRunning()){
        if(lockShield && unlockPill.alpha<1)[self revealUnlock];
        if(wide && !lockShield && exitWide.alpha<1)[self setExitVisible:YES];
    }
    if(wide && playingWide!=(p.timeControlStatus==2)){
        playingWide=p.timeControlStatus==2;
        [self setExitVisible:YES];
    }
    if (item.status == 2 || ((item.status!=1 || initialSeekPending) && [self milliseconds]-streamStarted>=45000)) {
        NSDictionary *failed=streamRequest;
        [self discard];
        if(ready)[self emit:@"streamError" value:@(streamID)];
        else failedStreamRequest=failed;
        return;
    }
    if (item.status != 1 || initialSeekPending) return;
    double duration = positive(CMTimeGetSeconds(item.duration));
    if (startPosition >= 1) {
        const double target=startPosition;
        startPosition=0;
        if(duration>target+1){
            initialSeekPending=YES;
            __weak Cinema *weakSelf=self;
            const NSUInteger expectedGeneration=generation;
            [p seekToTime:CMTimeMakeWithSeconds(target,600)
                toleranceBefore:CMTimeMakeWithSeconds(0,600) toleranceAfter:CMTimeMakeWithSeconds(0,600) completionHandler:^(BOOL finished){
                dispatch_async(dispatch_get_main_queue(), ^{
                    Cinema *owner=weakSelf;
                    if(!owner || owner->generation!=expectedGeneration)return;
                    owner->initialSeekPending=NO;
                    if(!owner->pausePending && !owner->preloadGoal)[owner->screen.player play];
                    [owner serviceStream];
                });
            }];
            return;
        }
        if(!pausePending && !preloadGoal)[p play];
    }
    double pos = positive(CMTimeGetSeconds(p.currentTime)), buffer = 0;
    NSArray *ranges = item.loadedTimeRanges;
    for (NSUInteger i=0; i<ranges.count; i++) {
        CMTimeRange r = [(NSValue*)ranges[i] CMTimeRangeValue];
        double begin = CMTimeGetSeconds(r.start), end = begin+CMTimeGetSeconds(r.duration);
        if (begin<=pos+0.05 && end>pos) { buffer = end-pos; break; }
    }
    if(preloadGoal){
        if(!preloadSince)preloadSince=[self milliseconds];
        if(p.timeControlStatus!=0 || pausePending || costly || limited || ![link isEqualToString:@"wifi"] ||
           duration<=0 || buffer>=preloadGoal || buffer+pos>=duration-0.5 || [self milliseconds]-preloadSince>=30000)
            [self startBufferedVideo];
        else [self showPreload:buffer];
    }
    if(sceneInactive || !ready)[self savePlaybackCheckpoint:pos duration:duration];
    // Keep time and buffer live, sample the full AVFoundation log every five ticks.
    if (logTicks==0) traffic=readTraffic(item);
    logTicks=(logTicks+1)%5;
    if(sceneInactive || !ready)return;
    [self emit:@"streamSample" value:@{@"id":@(streamID),@"buffer":@(positive(buffer)),
        @"pos":@(pos),@"duration":@(duration),@"height":@(positive(item.presentationSize.height)),
        @"paused":@(p.timeControlStatus==0),@"stalled":@(p.timeControlStatus==1),
        @"bytes":@(traffic.bytes),@"stalls":@(traffic.stalls),@"rate":@(traffic.rate),@"peak":@(traffic.peak),
        @"sleepUntil":@(sleepUntil),@"sleepEnd":@(sleepEnd),@"speed":@((double)p.defaultRate),
        @"quality":@(quality.height)}];
}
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

    monitor = nw_path_monitor_create();
    nw_path_monitor_set_queue(monitor, dispatch_get_main_queue());
    nw_path_monitor_set_update_handler(monitor, ^(nw_path_t path) {
        BOOL up = nw_path_get_status(path) == nw_path_status_satisfied;
        BOOL cell = nw_path_uses_interface_type(path,nw_interface_type_cellular);
        BOOL wifi = nw_path_uses_interface_type(path,nw_interface_type_wifi);
        NSString *kind = !up ? @"off" : cell ? @"cell" : wifi ? @"wifi" : @"other";
        BOOL paid = up && (cell || nw_path_is_expensive(path));
        if (!paid || ![kind isEqualToString:self->link]) self->permission = NO;
        self->online = up;
        self->link = kind;
        self->costly = paid;
        self->limited = nw_path_is_constrained(path);
        if ((paid && !self->permission) || (!up && self->waitingURL)) [self discard];
        if (self->screen) [self configurePlayer];
        [self reportNetwork];
    });
    nw_path_monitor_start(monitor);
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
        BOOL turn=wide && b.height>b.width;
        CGSize size=wide?(turn?(CGSize){b.height,b.width}:b):(CGSize){w,h-56};
        stage.transform=turn?(CGAffineTransform){0,1,-1,0,0,0}:(CGAffineTransform){1,0,0,1,0,0};
        [stage setBounds:(CGRect){{0,0},size}];
        stage.center=wide?(CGPoint){b.width/2,b.height/2}:(CGPoint){s.left+w/2,s.top+(h-56)/2};
        screen.view.frame=stage.bounds;
        // Reserve the trailing AVKit audio control and respect rotated insets.
        double right=turn?s.bottom:s.right;
        exitWide.frame=(CGRect){{size.width-right-112,(turn?s.left:s.top)+16},{44,44}};
        wideLock.frame=(CGRect){{size.width-right-162,(turn?s.left:s.top)+16},{44,44}};
        networkNotice.frame=(CGRect){{0,68},{size.width,42}};
        startButton.frame=(CGRect){{size.width/2-125,size.height*0.65},{250,46}};
        undoButton.frame=(CGRect){{size.width/2-102,size.height*0.64},{204,46}};
        lockShield.frame=stage.bounds;
        double bottom=wide?(turn?s.right:s.bottom):0;
        unlockPill.frame=(CGRect){{size.width/2-104,size.height-bottom-76},{208,48}};
        unlockButton.frame=unlockPill.bounds;
        seekIndicator.frame=(CGRect){{size.width/2-88,size.height*0.32-23},{176,46}};
        if (!wide) [self.view bringSubviewToFront:panel];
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
- (BOOL)storeSnapshot:(NSString*)data file:(NSString*)name {
    if(!pendingWrites)pendingWrites=[NSMutableDictionary new];
    pendingWrites[name]=data;
    if(![UIApplication sharedApplication].protectedDataAvailable)return YES;
    if(!persist(localURL(name),data))return NO;
    // Never advance the recovery copy before the protected primary write succeeds.
    if([name isEqualToString:@"library.json"] && !persist(localURL(@"library-copy.json"),data))return NO;
    if([name isEqualToString:@"settings.json"])
        [[NSUserDefaults standardUserDefaults] removeObjectForKey:@"preferences"];
    [pendingWrites removeObjectForKey:name];
    return YES;
}
- (void)initializePanel {
    if(![UIApplication sharedApplication].protectedDataAvailable){
        waitingForUnlock=YES;
        return;
    }
    waitingForUnlock=NO;
    if (ready) return;
    ready = YES;
    if (clearing) { [self emit:@"init" value:@""]; return; }
    preferencesFile=settingsURL();
    NSUserDefaults *defaults=[NSUserDefaults standardUserDefaults];
    BOOL exists=pendingWrites[@"settings.json"]!=nil || (preferencesFile && [[NSFileManager defaultManager] fileExistsAtPath:preferencesFile.path]);
    NSString *legacy=[defaults stringForKey:@"preferences"];
    NSString *saved=pendingWrites[@"settings.json"] ?: (exists?[NSString stringWithContentsOfURL:preferencesFile encoding:NSUTF8StringEncoding error:0]:legacy);
    storageReady=preferencesFile && (!exists || saved!=nil);
    BOOL restored=NO;
    if(storageReady && !exists && !legacy){
        saved=readBackup();
        if(saved.length){restored=YES;storageReady=persist(preferencesFile,saved);}
    }
    if (storageReady && legacy && !pendingWrites[@"settings.json"] && (exists || persist(preferencesFile,legacy))) {
        [defaults removeObjectForKey:@"preferences"];
    }
    NSString *library=pendingWrites[@"library.json"] ?: readStore(@"library.json"), *usage=pendingWrites[@"traffic.json"] ?: readStore(@"traffic.json");
    NSString *playbackPosition=[self playbackCheckpoint];
    NSString *libraryCopy=readStore(@"library-copy.json");
    BOOL mirrored=library.length && [library isEqualToString:libraryCopy];
    NSString *updatePrefs=pendingWrites[@"updates.json"] ?: readStore(@"updates.json");
    updatesReady=updatePrefs!=nil;
    if(!library || !usage)storageReady=NO;
    [self emit:@"stores" value:@{@"library":library?:@"",@"mirrored":@(mirrored),@"playbackPosition":playbackPosition?:@"",
      @"libraryCopy":mirrored?@"":(libraryCopy?:@""),@"libraryUnavailable":@(!library || (!library.length && !libraryCopy)),@"traffic":usage?:@"",@"updates":updatePrefs?:@"{\"v\":1,\"auto\":false}"}];
    if((screen && streamRequest) || failedStreamRequest){
        NSMutableDictionary *state=[NSMutableDictionary dictionaryWithDictionary:streamRequest ?: failedStreamRequest];
        if(checkpointEntry)state[@"checkpoint"]=checkpointEntry;
        if(screen && startPosition<1 && !initialSeekPending)state[@"time"]=@(positive(CMTimeGetSeconds(screen.player.currentTime)));
        state[@"bytes"]=@(traffic.bytes);
        state[@"quality"]=@(quality.height);
        [self emit:@"streamRecovered" value:state];
    }
    [self emit:@"init" value:saved];
    if(failedStreamRequest){
        [self emit:@"streamError" value:failedStreamRequest[@"id"]];
        failedStreamRequest=nil;
    }
    if(screen){
        if(resolutions)[self emit:@"variants" value:@{@"id":@(streamID),@"sizes":resolutions}];
        [self emit:@"pipSupport" value:@(audioActive && [AVPictureInPictureController isPictureInPictureSupported])];
        [self sampleStream];
    }
    [self emit:@"installation" value:@{@"bundle":[NSBundle mainBundle].bundleIdentifier,
        @"restored":@(restored),@"existing":@(exists || legacy!=nil)}];
    if (!storageReady || !updatesReady) [self emit:@"storageError" value:nil];
    [self reportNetwork];
}
- (void)flushBackup {
    if(!backupPending || ![UIApplication sharedApplication].protectedDataAvailable)return;
    BOOL ok=writeBackup(pendingBackup);
    if(ok){pendingBackup=nil;backupPending=NO;}
    [self emit:@"backupResult" value:@(ok)];
}
- (void)flushPendingWrites {
    if(clearing || ![UIApplication sharedApplication].protectedDataAvailable)return;
    NSArray *stores=@[@"settings.json",@"library.json",@"traffic.json",@"updates.json"];
    for(NSUInteger i=0;i<stores.count;i++){
        NSString *name=stores[i], *data=pendingWrites[name];
        if(data && ![self storeSnapshot:data file:name])[self emit:@"storageError" value:nil];
    }
    [self flushBackup];
    [self flushPlaybackCheckpoint];
    if(waitingForUnlock)[self initializePanel];
    else if(!sceneInactive)[self reportPlaybackCheckpoint];
}
- (void)capturePosition {
    if(screen && startPosition<1 && screen.player.currentItem.status==1)[self sampleStream];
}
- (void)foreground {
    [self flushPendingWrites];
    [self capturePosition];
    [self normalizePanel];
    [self applyPageZoom];
    if(sleepUntil>0 && sleepUntil<=[self milliseconds])[self finishSleep];
    if(lockShield)[self revealUnlock];
    if(wide)[self setExitVisible:YES];
    if(ready)[self reportNetwork];
}
- (void)applyPageZoom {
    if(!site)return;
    site.scrollView.pinchGestureRecognizer.enabled=zoomAllowed;
    if(!zoomAllowed && site.scrollView.minimumZoomScale>0 && site.scrollView.zoomScale>site.scrollView.minimumZoomScale)
        [site.scrollView setZoomScale:site.scrollView.minimumZoomScale animated:NO];
    // Suppress double-tap zoom without replacing the website's viewport layout.
    NSString *code=zoomAllowed?@"document.getElementById('kadr-zoom-policy')?.remove()":
        @"(()=>{if(!document.documentElement||document.getElementById('kadr-zoom-policy'))return;const s=document.createElement('style');s.id='kadr-zoom-policy';s.textContent='html, body {touch-action:manipulation!important}';document.documentElement.appendChild(s)})()";
    [site evaluateJavaScript:code completionHandler:0];
}
- (void)presentURL:(NSURL*)url {
    if (!online || (costly && !permission)) { [self reportNetwork]; return; }
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.allowsInlineMediaPlayback = YES;
    config.websiteDataStore=privateMode?[WKWebsiteDataStore nonPersistentDataStore]:[WKWebsiteDataStore defaultDataStore];
    config.allowsPictureInPictureMediaPlayback=YES;
    WKUserContentController *uc = config.userContentController;
    WKContentWorld *world = [WKContentWorld defaultClientWorld];
    [uc addScriptMessageHandlerWithReply:self contentWorld:world name:@"sensor"];
    if (blocking) {
        if (filter) [uc addContentRuleList:filter];
        if (hostFilter) [uc addContentRuleList:hostFilter];
        [uc addUserScript:[[WKUserScript alloc] initWithSource:resource(@"ads",@"js")
            injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:NO inContentWorld:world]];
    }
    NSString *source=resource(@"sensor",@"js");
    if(loginHints){
        NSData *json=[NSJSONSerialization dataWithJSONObject:@[domain] options:0 error:0];
        NSString *hosts=[[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
        if(hosts)source=[NSString stringWithFormat:@"globalThis.kadrLoginHost=%@[0];%@",hosts,source];
    }
    if(episodeAdapter)source=[NSString stringWithFormat:@"globalThis.kadrEpisodes=true;%@",source];
    [uc addUserScript:[[WKUserScript alloc] initWithSource:source
        injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:NO inContentWorld:world]];
    [self emit:@"filter" value:@{@"core":@(blocking && filter!=nil),@"hosts":@(blocking && hostFilter!=nil)}];
    site = [[WKWebView alloc] initWithFrame:self.view.bounds configuration:config];
    site.navigationDelegate = self;
    site.scrollView.pinchGestureRecognizer.enabled=zoomAllowed;
    site.allowsBackForwardNavigationGestures = YES;
    [self.view insertSubview:site belowSubview:panel];
    [self.view setNeedsLayout];
    [site loadRequest:[NSURLRequest requestWithURL:url]];
}
- (void)didReceiveMemoryWarning {
    [super didReceiveMemoryWarning];
    // Active web views own their attached lists independently.
    if (!preparingRules) { filter=nil; hostFilter=nil; }
}
- (void)finishRules {
    preparingRules=NO;
    NSURL *url=waitingURL;
    waitingURL=nil;
    if (url) [self presentURL:url];
}
- (void)prepareHosts {
    if (hostFilter || !waitingURL) { [self finishRules]; return; }
    loadRules(@"hosts",@"KadrHostsDigest",^(WKContentRuleList *list){
        self->hostFilter=list;
        [self finishRules];
    });
}
- (void)open:(NSDictionary*)msg {
    NSURL *url = [NSURL URLWithString:msg[@"url"]];
    if (!allowed(url,msg[@"host"]) || !online || (costly && !permission)) {
        [self reportNetwork]; return;
    }
    [self discard];
    domain = msg[@"host"];
    privateMode = [msg[@"privateMode"] boolValue];
    blocking = [msg[@"block"] boolValue];
    loginHints=numberValue(msg[@"loginHints"]) && [msg[@"loginHints"] boolValue];
    episodeAdapter=textValue(msg[@"adapter"],24) && [msg[@"adapter"] isEqualToString:@"episodes"];
    if (!blocking) { [self presentURL:url]; return; }
    // Coalesce reloads. Only the most recent non-cancelled page may open.
    waitingURL=url;
    if (preparingRules) return;
    preparingRules=YES;
    if (filter) { [self prepareHosts]; return; }
    loadRules(@"rules",@"KadrCoreDigest",^(WKContentRuleList *list){
        self->filter=list;
        [self prepareHosts];
    });
}
- (void)clearLocalData {
    if (clearing) return;
    if(![UIApplication sharedApplication].protectedDataAvailable){ [self emit:@"clearUnavailable" value:nil]; return; }
    clearing=YES;
    [pendingWrites removeAllObjects];
    pendingBackup=nil;backupPending=NO;
    [self clearPlaybackCheckpoint];
    [self cancelResources];
    [self finishUpdate:0];
    [self discard];
    permission=NO;
    NSFileManager *fm=[NSFileManager defaultManager];
    if (!preferencesFile) preferencesFile=settingsURL();
    BOOL removed=preferencesFile && (![fm fileExistsAtPath:preferencesFile.path] ||
        [fm removeItemAtURL:preferencesFile error:0]);
    [[NSUserDefaults standardUserDefaults] removeObjectForKey:@"preferences"];
    privateMode=zoomAllowed=NO;
    NSURL *library=localURL(@"library.json"),*trafficFile=localURL(@"traffic.json");
    if(!library || ([fm fileExistsAtPath:library.path] && ![fm removeItemAtURL:library error:0]))removed=NO;
    NSURL *copyFile=localURL(@"library-copy.json");
    if(!copyFile || ([fm fileExistsAtPath:copyFile.path] && ![fm removeItemAtURL:copyFile error:0]))removed=NO;
    if(!trafficFile || ([fm fileExistsAtPath:trafficFile.path] && ![fm removeItemAtURL:trafficFile error:0]))removed=NO;
    NSURL *updatesFile=localURL(@"updates.json");
    if(!updatesFile || ([fm fileExistsAtPath:updatesFile.path] && ![fm removeItemAtURL:updatesFile error:0]))removed=NO;
    BOOL backupRemoved=writeBackup(nil);
    if(checkpointRemovalPending)removed=NO;
    [[WKWebsiteDataStore defaultDataStore] removeDataOfTypes:[WKWebsiteDataStore allWebsiteDataTypes]
      modifiedSince:[NSDate distantPast] completionHandler:^{
        self->clearing=NO;
        self->storageReady=removed;
        self->updatesReady=removed;
        [self emit:@"cleared" value:@(removed && backupRemoved)];
        [self reportNetwork];
    }];
}
// The controls bridge exists only in the bundled, non-navigable panel.
- (void)userContentController:(WKUserContentController*)uc didReceiveScriptMessage:(WKScriptMessage*)m {
    if (m.webView != panel || ![m.name isEqualToString:@"controls"] || !m.frameInfo.isMainFrame || ![m.body isKindOfClass:[NSDictionary class]]) return;
    NSDictionary *msg = m.body;
    NSString *op = msg[@"op"];
    if (!textValue(op,24) || (clearing && ![op isEqualToString:@"ready"])) return;
    if (([op isEqualToString:@"stream"] || [op isEqualToString:@"open"]) &&
        (!textValue(msg[@"url"],8192) || !textValue(msg[@"host"],150))) return;
    if ([op isEqualToString:@"open"] && (!numberValue(msg[@"block"]) || !numberValue(msg[@"privateMode"]))) return;
    if ([op isEqualToString:@"stream"] && (!numberValue(msg[@"id"]) || !numberValue(msg[@"time"]) ||
        !numberValue(msg[@"limit"]) || !textValue(msg[@"wifi"],8))) return;
    if ([op isEqualToString:@"ready"]) {
        [self initializePanel];
    } else if ([op isEqualToString:@"poster"] || [op isEqualToString:@"probe"]) {
        [self requestResource:msg image:[op isEqualToString:@"poster"]];
    } else if ([op isEqualToString:@"cancelPoster"]) {
        [self finishResource:imageSession status:0];
    } else if ([op isEqualToString:@"checkUpdates"] && numberValue(msg[@"wifiOnly"])) {
        [self checkUpdates:[msg[@"wifiOnly"] boolValue]];
    } else if ([op isEqualToString:@"releaseLink"] && numberValue(msg[@"download"])) {
        [self releaseLink:msg[@"tag"] download:[msg[@"download"] boolValue]];
    } else if ([op isEqualToString:@"updates"]) {
        if(!updatesReady || !textValue(msg[@"data"],48000) || ![self storeSnapshot:msg[@"data"] file:@"updates.json"])
            [self emit:@"storageError" value:nil];
    } else if ([op isEqualToString:@"haptic"]) {
        [[UISelectionFeedbackGenerator new] selectionChanged];
    } else if ([op isEqualToString:@"resetZoom"] && site) {
        site.pageZoom=1;
        [site.scrollView setZoomScale:site.scrollView.minimumZoomScale animated:!UIAccessibilityIsReduceMotionEnabled()];
    } else if ([op isEqualToString:@"library"] || [op isEqualToString:@"traffic"]) {
        NSString *file=[op isEqualToString:@"library"]?@"library.json":@"traffic.json";
        if(!storageReady || !textValue(msg[@"data"],[op isEqualToString:@"library"]?1000000:512000) ||
           ![self storeSnapshot:msg[@"data"] file:file]) [self emit:@"storageError" value:nil];
    } else if ([op isEqualToString:@"zoom"] && numberValue(msg[@"enabled"])) {
        zoomAllowed=[msg[@"enabled"] boolValue];
        [self applyPageZoom];
    } else if ([op isEqualToString:@"alertArea"] && numberValue(msg[@"height"])) {
        double height=positive([msg[@"height"] doubleValue]);
        panel.alertHeight=height<=230?height:230;
        [networkNotice removeFromSuperview];networkNotice=nil;
        if(height && (wide || lockShield) && textValue(msg[@"text"],160)){
            networkNotice=[UIButton buttonWithType:0];
            networkNotice.userInteractionEnabled=NO;
            networkNotice.backgroundColor=[UIColor colorWithRed:0.13 green:0.12 blue:0.09 alpha:0.88];
            [networkNotice setTitle:msg[@"text"] forState:0];[stage addSubview:networkNotice];
            [self.view setNeedsLayout];
        }
    } else if ([op isEqualToString:@"pauseUsage"]) {
        pausePending=YES;[self cancelPreload];
        [screen.player pause];[site pauseAllMediaPlaybackWithCompletionHandler:nil];
        [self unlockTouches];
        if(wide)[self leaveWide];
    } else if ([op isEqualToString:@"resumeUsage"] && screen && online && (!costly || permission)) {
        pausePending=NO;[screen.player play];
    } else if (([op isEqualToString:@"gestures"] || [op isEqualToString:@"lock"] || [op isEqualToString:@"sleep"]) &&
               screen && numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        [self playerCommand:msg];
    } else if ([op isEqualToString:@"buffer"] && screen && numberValue(msg[@"seconds"]) &&
               numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        double goal=positive([msg[@"seconds"] doubleValue]);
        if(goal<=120){
            double cap=numberValue(msg[@"cap"])?positive([msg[@"cap"] doubleValue]):0;
            adaptiveCap=cap>=250000 && cap<=100000000?cap:0;
            bufferGoal=goal;[self configurePlayer];
        }
    } else if ([op isEqualToString:@"speed"] && screen && numberValue(msg[@"rate"]) &&
               numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        double speed=[msg[@"rate"] doubleValue];
        if(speed>=0.5 && speed<=2){
            screen.player.defaultRate=(float)speed;
            if(screen.player.rate>0)screen.player.rate=(float)speed;
        }
    } else if ([op isEqualToString:@"save"]) {
        NSString *s = msg[@"data"];
        if (!storageReady || !textValue(s,64000) || ![self storeSnapshot:s file:@"settings.json"]) [self emit:@"storageError" value:nil];
    } else if ([op isEqualToString:@"backup"] && numberValue(msg[@"enabled"])) {
        BOOL enabled=[msg[@"enabled"] boolValue];
        if(enabled && !textValue(msg[@"data"],64000))return;
        pendingBackup=enabled?msg[@"data"]:nil;
        backupPending=YES;
        [self flushBackup];
    } else if ([op isEqualToString:@"clear"]) {
        [self clearLocalData];
    } else if ([op isEqualToString:@"wide"] && screen && numberValue(msg[@"ru"])) {
        [self showWide:[msg[@"ru"] boolValue]];
    } else if ([op isEqualToString:@"pip"] && numberValue(msg[@"auto"])) {
        pipAutomatic=[msg[@"auto"] boolValue];
        if (screen) screen.canStartPictureInPictureAutomaticallyFromInline=pipAutomatic;
    } else if ([op isEqualToString:@"quality"] && screen && numberValue(msg[@"height"]) &&
               numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        [self applyHeight:[msg[@"height"] integerValue]];
    } else if ([op isEqualToString:@"panel"]) {
        if (!numberValue(msg[@"full"])) return;
        expanded = [msg[@"full"] boolValue];
        panel.toolbarOnly=!expanded;
        [self normalizePanel];
        if(expanded)[self suspendGestures];
        if (expanded && wide) [self leaveWide];
        [self.view setNeedsLayout];
    } else if ([op isEqualToString:@"stream"]) {
        [self playStream:msg];
    } else if ([op isEqualToString:@"checkpointConsumed"]) {
        if(storageReady && !sceneInactive && !pendingWrites[@"settings.json"] && !pendingWrites[@"library.json"] &&
           textValue(msg[@"snapshot"],4096) && [[self playbackCheckpoint] isEqualToString:msg[@"snapshot"]]){
            [self clearPlaybackCheckpoint];
            checkpointPosition=-1;
        }
    } else if ([op isEqualToString:@"checkpointOn"] && screen && numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        [self setPlaybackCheckpointEntry:msg[@"checkpoint"]];
        if(checkpointEntry){
            NSMutableDictionary *request=[NSMutableDictionary dictionaryWithDictionary:streamRequest];
            [request removeObjectForKey:@"noProgress"];
            streamRequest=request;
        }
    } else if ([op isEqualToString:@"checkpointOff"] && numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        checkpointEntry=nil;
        if(streamRequest){
            NSMutableDictionary *request=[NSMutableDictionary dictionaryWithDictionary:streamRequest];
            [request removeObjectForKey:@"checkpoint"];
            request[@"noProgress"]=@YES;
            streamRequest=request;
        }
        [self clearPlaybackCheckpoint];
    } else if ([op isEqualToString:@"stop"]) {
        [self discard];
    } else if ([op isEqualToString:@"limit"] && screen && numberValue(msg[@"limit"])) {
        cellularLimit = positive([msg[@"limit"] doubleValue]);
        [self configurePlayer];
    } else if ([op isEqualToString:@"wifi"] && textValue(msg[@"wifi"],8)) {
        slowWiFi = [msg[@"wifi"] isEqualToString:@"adsl"];
        dataSaver=[msg[@"wifi"] isEqualToString:@"save"];
        if (screen) [self configurePlayer];
    } else if ([op isEqualToString:@"counters"] && (site || screen) && online &&
               ([link isEqualToString:@"cell"] || [link isEqualToString:@"wifi"])) {
        NSDictionary *stats = readCounters([link isEqualToString:@"cell"]);
        if (stats) [self emit:@"counters" value:@{@"kind":link,@"stats":stats}];
    } else if ([op isEqualToString:@"permit"] && textValue(msg[@"kind"],12)) {
        if (online && costly && [msg[@"kind"] isEqualToString:link]) permission = YES;
        [self reportNetwork];
    } else if ([op isEqualToString:@"revoke"]) {
        permission = NO;
        if (costly) [self discard];
        [self reportNetwork];
    } else if ([op isEqualToString:@"open"]) [self open:msg];
    else if ([op isEqualToString:@"back"] && site.canGoBack) [site goBack];
    else if ([op isEqualToString:@"command"] && site && textValue(msg[@"id"],48)) {
        BOOL seek=[msg[@"action"] isEqual:@"seek"] && numberValue(msg[@"time"]) && positive([msg[@"time"] doubleValue])>0;
        BOOL fill=[msg[@"action"] isEqual:@"fill"] && ([msg[@"target"] isEqual:@10] || [msg[@"target"] isEqual:@25]);
        if(!seek && !fill)return;
        if(!webCommands)webCommands=[NSMutableArray new];
        if(webCommands.count>=32)[webCommands removeObjectAtIndex:0];
        [webCommands addObject:@{@"command":msg,@"expires":@([self milliseconds]+5000)}];
    }
}
// A separate isolated world sees only the one-shot commands for its own player.
- (void)userContentController:(WKUserContentController*)uc didReceiveScriptMessage:(WKScriptMessage*)m
    replyHandler:(void (^)(id,NSString*))reply {
    if (!site || m.webView != site || ![m.name isEqualToString:@"sensor"] || ![m.body isKindOfClass:[NSDictionary class]] ||
        !textValue(m.body[@"id"],48) || (m.body[@"direct"] && !textValue(m.body[@"direct"],8192))) {
        reply(@{@"op":@""},nil); return;
    }
    NSDictionary *v = m.body;
    [self emit:@"sample" value:@{@"frame":v,@"top":@(m.frameInfo.isMainFrame),@"url":site.URL.absoluteString ?: @""}];
    // Preserve FIFO order per player. Never deliver a stale seek to a different frame.
    NSMutableArray *batch=nil;
    double now=[self milliseconds];
    for(NSUInteger i=0;i<webCommands.count;){
        NSDictionary *row=webCommands[i], *command=row[@"command"];
        if([row[@"expires"] doubleValue]<now){
            [webCommands removeObjectAtIndex:i];
        }else if([command[@"id"] isEqualToString:v[@"id"]]){
            if(!batch)batch=[NSMutableArray new];
            [batch addObject:command];
            [webCommands removeObjectAtIndex:i];
        }else i++;
    }
    if(batch)reply(@{@"id":v[@"id"],@"commands":batch},nil);
    else reply(@{@"op":@""},nil);
}
- (void)webView:(WKWebView*)view decidePolicyForNavigationAction:(WKNavigationAction*)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))decide {
    NSURL *url = action.request.URL;
    BOOL ok = NO;
    if (view == panel) ok = [url.absoluteString isEqualToString:@"about:blank"];
    else if (site && view == site) {
        if (!action.targetFrame) {
            if (blocking) [self emit:@"popup" value:nil];
            else if (action.navigationType == 0 && allowed(url,domain)) [view loadRequest:action.request];
        } else if (!action.targetFrame.isMainFrame) {
            ok = [url.scheme.lowercaseString isEqualToString:@"https"] || [url.scheme.lowercaseString isEqualToString:@"about"] ||
                 [url.scheme.lowercaseString isEqualToString:@"blob"] || [url.scheme.lowercaseString isEqualToString:@"data"];
        } else {
            ok = allowed(url,domain);
            if (!ok) [self emit:@"blocked" value:url.host ?: @""];
        }
    }
    decide(ok ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView*)view decidePolicyForNavigationResponse:(WKNavigationResponse*)r
    decisionHandler:(void (^)(WKNavigationResponsePolicy))decide {
    if (view != site && view != panel) { decide(WKNavigationResponsePolicyCancel); return; }
    if (view == site && r.isForMainFrame && !allowed(r.response.URL,domain)) {
        [self emit:@"blocked" value:r.response.URL.host ?: @""];
        decide(WKNavigationResponsePolicyCancel);
        return;
    }
    if (view == site && r.isForMainFrame && [r.response isKindOfClass:[NSHTTPURLResponse class]]) {
        [self emit:@"http" value:@(((NSHTTPURLResponse*)r.response).statusCode)];
    }
    decide(WKNavigationResponsePolicyAllow);
}
- (void)webView:(WKWebView*)view didStartProvisionalNavigation:(WKNavigation*)n {
    if (view == site) { webCommands = nil; [self emit:@"start" value:nil]; }
}
- (void)webView:(WKWebView*)view didCommitNavigation:(WKNavigation*)n {
    if (view == site) { [self applyPageZoom]; [self emit:@"page" value:view.URL.absoluteString]; }
}
- (void)webView:(WKWebView*)view didFinishNavigation:(WKNavigation*)n {
    if (view == panel) [self normalizePanel];
    if (view == site) {
        [self applyPageZoom];
        [self emit:@"finish" value:view.URL.absoluteString];
    }
}
- (void)webView:(WKWebView*)view didFailProvisionalNavigation:(WKNavigation*)n withError:(NSError*)e {
    if (view == site && e.code != -999 && e.code != 102)
        [self emit:@"error" value:@{@"code":@(e.code),@"message":e.localizedDescription}];
}
- (void)webView:(WKWebView*)view didFailNavigation:(WKNavigation*)n withError:(NSError*)e {
    [self webView:view didFailProvisionalNavigation:n withError:e];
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
    [controller suspendGestures];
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

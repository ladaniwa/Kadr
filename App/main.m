#if defined(KADR_CROSS) && __has_include(<UIKit/UIKit.h>)
#error Use the iOS SDK when available
#endif
#ifdef KADR_CROSS
#import "../tools/Bindings.h"
#else
#import <UIKit/UIKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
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

#include <mach/mach_time.h>

// Validate the ABI used by diagnostics and AVPlayer against both SDK and fallback.
#define KADR_OFFSET(type, field, offset) _Static_assert(__builtin_offsetof(type, field)==offset, #field)
KADR_OFFSET(struct ifaddrs, ifa_data, 48);
KADR_OFFSET(struct if_data, ifi_ibytes, 40);
KADR_OFFSET(struct if_data, ifi_obytes, 44);
KADR_OFFSET(struct if_data, ifi_iqdrops, 56);
KADR_OFFSET(CMTime, epoch, 16);
_Static_assert(sizeof(CMTime)==24 && sizeof(CMTimeRange)==48, "CoreMedia time ABI");
#undef KADR_OFFSET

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

#import "KadrStore.h"
static BOOL textValue(id v, NSUInteger max) {
    return [v isKindOfClass:[NSString class]] && [v length]<=max;
}
static BOOL numberValue(id v) {
    return [v isKindOfClass:[NSNumber class]];
}
#import "Bridge.h"
#import "GestureMath.h"
static CGRect playerPill(KadrStageArea area,double width,double fraction) {
    KadrStageArea box=kadrPill(area,width,fraction);
    return (CGRect){{box.left,box.top},{box.width,box.height}};
}

#import "Diagnostics.h"
#import "PlaybackMetrics.h"
// Consent includes device sleep, unlike media presentation clocks.
static double meterClock(void) {
    mach_timebase_info_data_t scale={0};
    if(mach_timebase_info(&scale)!=0 || !scale.denom || !scale.numer)return -1;
    return (double)mach_continuous_time()*(double)scale.numer/(double)scale.denom/1e9;
}
static double playbackClock(void) {
    return CMTimeGetSeconds(CMClockGetTime(CMClockGetHostTimeClock()));
}
#import "RuleStore.h"

static NSString *const KadrLatest=@"https://api.github.com/repos/ladaniwa/Kadr/releases/latest";

// Keep a single viewport. In playback mode the transparent region must pass
// touches to AVKit or the website, while the toolbar remains interactive.
@interface KadrPanel : WKWebView
@property(nonatomic) BOOL toolbarOnly, nativeBar;
@property(nonatomic) double alertHeight;
@end
@implementation KadrPanel
- (BOOL)pointInside:(CGPoint)point withEvent:(UIEvent*)event {
    if(self.toolbarOnly && self.nativeBar)return self.alertHeight>0 && point.y>=self.bounds.size.height-self.alertHeight;
    if(self.toolbarOnly && !kadrPanelReceives(point.y,self.bounds.size.height,self.alertHeight))return NO;
    return [super pointInside:point withEvent:event];
}
@end

#import "LensView.h"
#import "ArchiveRules.h"
#import "TrackNames.h"
#import "MeteredPolicy.h"
@interface Cinema : UIViewController <UIDocumentPickerDelegate, NSURLSessionDataDelegate, UIGestureRecognizerDelegate, WKNavigationDelegate, WKScriptMessageHandler, WKScriptMessageHandlerWithReply, AVPlayerViewControllerDelegate, AVPictureInPictureControllerDelegate> {
    KadrSourceKind sourceKind;
    NSMutableDictionary *movies,*movieTimes,*movieLabels,*movieInfo;
    AVAssetImageGenerator *movieThumbGenerator;
    NSOperationQueue *movieThumbWork;
    AVURLAsset *movieThumbAsset;
    NSString *movieThumbKey;
    NSUInteger movieThumbSerial;
    NSString *movieKey;
    UIDocumentPickerViewController *moviePicker;
    NSFileCoordinator *movieCoordinator;
    NSOperationQueue *movieQueue;
    AVURLAsset *movieAsset;
    NSURL *movieStage;
    NSUInteger movieSerial;
    BOOL movieBusy;
    WKWebView *site;
    KadrPanel *panel;
    NSURLSession *imageSession,*probeSession;
    NSURL *imageURL,*probeURL;
    NSNumber *imageID,*probeID,*probeEpoch,*imageEpoch,*releaseID,*releaseEpoch;
    NSMutableData *imageBody;
    BOOL imageWiFi;
    NSURLSession *releaseSession;
    NSMutableData *releaseBody;
    BOOL updatesWiFi;
    AVPlayer *transport;
    __weak AVPlayerItem *mediaItem;
    AVMediaSelectionGroup *mediaGroups[2];
    NSArray *mediaOptions[2], *mediaNames[2];
    id mediaObserver;
    NSInteger mediaRevision;
    NSOperationQueue *trackNameWork;
    NSDictionary *localTrackNamesByID;
    NSMutableDictionary *localTrackIDsByOption;
    NSInteger localTrackTarget;
    unsigned localTrackBeforeID,localTrackCandidate;
    double localTrackDeadline,localTrackCandidateAt;
    BOOL localTrackInitial,localTrackUnsafe;
    TrackReadStatus localTrackReadStatus;
    NSArray *localTrackEvidence;
    BOOL trackDiagnosticEnabled,trackDiagnosticVisible;
    NSMutableDictionary *trackDiagnosticSelections;
    BOOL mediaAlarm;
    AVPlayerViewController *screen;
    KadrLensView *lens;
    AVPictureInPictureController *lensPiP;
    BOOL lensRestored, lensStarting;
    double lensDeadline;
    __weak UIWindowScene *lensScene;
    NSUInteger lensOrigin, lensRestoreSerial;
    BOOL returnToTracks, replacingLens, networkSession, cellularAsset, carryingNetwork;
    id interruptionToken;
    NSDictionary *lensAlarm; // In-memory stream id, threshold ticket and action only.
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
    BOOL wideActive, pipAutomatic, clearing, audioActive, storageReady, libraryReady, trafficReady;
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
    NSUInteger pathEpoch;
    NSDictionary *handoff, *deferredGestures;
    NSUInteger explicitSeekSerial;
    BOOL explicitSeekPending, paidSite;
    double explicitSeekTarget, recoveryOrigin, deferredRate;
    BOOL permissiveAsset, restoringVOD, requireWebGesture;
    NSString *grantPage, *grantEpisode, *policyViewingHost;
    MeterPolicy meterPolicy; NSUInteger meterRevision; BOOL meterLaunching, meterRevokePending;
    double episodeDeadline;
    NSUInteger episodePath;
    NSInteger webSession;
    NSUInteger presenceRevision;
    double resumeTarget, resumeDuration;
}
@property(atomic) BOOL cancelMovie;
- (void)configurePlayer;
- (BOOL)canLensTracks;
- (void)openLensTracks;
- (void)closeLensTracks;
- (void)refreshLensTracks;
- (void)loadOwnedTrackNames:(AVURLAsset*)asset item:(AVPlayerItem*)item;
- (void)observeLocalTrackSelection;
- (void)toggleLensTrackDiagnostic;
- (void)lensTrackChoice:(UIButton*)sender;
- (void)captureMovie:(BOOL)force;
- (void)reportMovies:(NSString*)status;
- (void)cancelMovieImport;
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
- (BOOL)currentPlaybackAllowed {
    return kadrCanPlay(sourceKind,online,costly,permission);
}
#import "PlayerControls.h"
#import "LensPresentation.h"
#import "PlayerPresentation.h"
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
#import "MeteredSettings.h"
#import "NetworkMonitor.h"
- (void)discard {
    episodeDeadline=0;
    deferredRate=0;deferredGestures=nil;explicitSeekPending=paidSite=NO;recoveryOrigin=0;
    handoff=nil;permissiveAsset=restoringVOD=NO;resumeDuration=resumeTarget=0;
    generation++;
    waitingURL=nil;
    if(!lens && lensOrigin && !replacingLens)[self returnLensGeometry];
    [self stopPlayback];
    [self closeSite];
    if(!carryingNetwork){grantPage=grantEpisode=policyViewingHost=nil;}
    if(networkSession && !carryingNetwork){
        networkSession=permission=NO;
        pathEpoch++;
        if(!clearing && !meterLaunching)[self reportNetwork];
    }
}
#import "MediaSelection.h"
#import "ArchiveStore.h"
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
    if (lens) {
        if(stage.bounds.size.width!=b.width || stage.bounds.size.height!=b.height){
            [self endInteraction];[self clearUndo];
            [lens.timeline cancelTrackingWithEvent:nil];
            if(lockShield)[self revealUnlock];else [self restoreLensChrome];
        }
        stage.frame=self.view.bounds;
        [lens layoutChrome:s];
        KadrStageArea area={s.left,s.top,w,h};
        networkNotice.frame=(CGRect){{s.left,s.top+60},{w,44}};
        startButton.frame=playerPill(area,254,0.48);
        undoButton.frame=playerPill(area,208,0.55);
        seekIndicator.frame=playerPill(area,254,0.32);
        lockShield.frame=stage.bounds;
        unlockPill.frame=playerPill(area,224,0.72);
        unlockButton.frame=unlockPill.bounds;
    } else if (screen) {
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
#import "SceneLifecycle.h"
#import "SiteBrowser.h"
#import "PanelCommands.h"
- (void)webViewWebContentProcessDidTerminate:(WKWebView*)view {
    if (view == site) [self emit:@"error" value:@{@"code":@0L}];
    if (view == panel) {
        ready = NO;webSession=0;
        if(lens)panel.alertHeight=0;
        waitingForUnlock=NO;
        [self cancelResources];
        [self finishUpdate:0];
        if(!transport)[self discard];
        expanded = transport==nil;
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

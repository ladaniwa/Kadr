#ifndef KADR_CROSS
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

#import "KadrStore.h"
#import "KadrValues.h"
#import "KadrPathMonitor.h"
#import "KadrRequestClient.h"
#import "Bridge.h"
#import "GestureMath.h"
static CGRect playerPill(KadrStageArea area,double width,double fraction) {
    KadrStageArea box=kadrPill(area,width,fraction);
    return (CGRect){{box.left,box.top},{box.width,box.height}};
}

#import "Diagnostics.h"
#import "KadrPlaybackSession.h"
static double playbackClock(void) {
    return CMTimeGetSeconds(CMClockGetTime(CMClockGetHostTimeClock()));
}
#import "KadrSiteSession.h"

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

#import "KadrPlayerSurface.h"
#import "KadrArchiveStore.h"
#import "ArchiveRules.h"
#import "PreferenceFileIO.h"
#import "TrackNames.h"
#import "KadrNetworkGuard.h"
@interface Cinema : UIViewController <KadrStoreDelegate, KadrPlaybackDelegate, KadrArchiveHost, UIDocumentPickerDelegate, KadrPathSink, KadrRequestPolicy, UIGestureRecognizerDelegate, KadrSiteHost, KadrSurfaceHost> {
    KadrSourceKind sourceKind;
    KadrArchiveStore *archive;
    NSString *movieKey;
    UIDocumentPickerViewController *moviePicker;
#ifndef KADR_CROSS
    UIDocumentPickerViewController *settingsPicker;
    NSHashTable<UIDocumentPickerViewController*> *retiredSettingsPickers;
    NSDictionary *settingsCandidate;
    NSString *settingsCandidateToken,*settingsCandidateBase,*settingsCandidatePanel;
    NSUInteger settingsCandidateFence;
#endif
    KadrSiteSession *browser;
    KadrPanel *panel;
    UIView *panelBackdrop;
    KadrRequestClient *requests;
    KadrPlaybackSession *playback;
    __weak AVPlayer *transport; // Non-owning rendering and telemetry alias.
    __weak AVPlayerItem *mediaItem;
    AVMediaSelectionGroup *mediaGroups[2];
    NSArray *mediaOptions[2], *mediaNames[2];
    id mediaObserver;
    NSInteger mediaRevision;
    NSOperationQueue *trackNameWork;
    NSDictionary *localTrackNamesByID;
    AVURLAsset *localDiagnosticAsset;
    TrackReadStatus localTrackReadStatus;
    NSArray *localTrackEvidence;
    BOOL trackDiagnosticEnabled,trackDiagnosticVisible;
    NSMutableDictionary *trackDiagnosticSelections;
    BOOL mediaAlarm;
    id<KadrPlayerSurface> surface;
    // Non-owning UI aliases used by controls and accessibility.
    __weak AVPlayerViewController *screen;
    __weak KadrLensView *lens;
    __weak AVPictureInPictureController *lensPiP;
    BOOL lensRestored, lensStarting;
    double lensDeadline;
    __weak UIWindowScene *lensScene;
    NSUInteger lensOrigin, lensRestoreSerial;
    BOOL returnToTracks, replacingLens, cellularAsset, carryingNetwork;
    NSDictionary *lensAlarm; // In-memory stream id, threshold ticket and action only.
    __weak UIView *stage;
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
    NSDictionary *streamRequest, *failedStreamRequest;
    double checkpointPosition;
    BOOL sceneInactive, transientFreeSiteHeld;
    NSDictionary *checkpointEntry;
    NSString *acknowledgedCheckpoint;
    double sleepUntil,seekTarget,seekMoment;
    NSInteger seekStep;
    BOOL sleepEnd,playerRU;
    BOOL zoomAllowed, playingWide, updatesReady, learningReady;
    KadrStore *snapshots;
    BOOL waitingForUnlock;
    double manualGoal,bufferGoal,adaptiveCap,undoTime;
    NSInteger policyEpoch;
    BOOL policyPaused;
    double policyBytes;
    BOOL dataSaver;
    UIButton *startButton,*undoButton;
    BOOL wideActive, pipAutomatic, clearing, storageReady, libraryReady, trafficReady;
    NSArray *resolutions;
    CGSize quality;
    double cellularLimit;
    NSInteger streamID, highestPlayerID;
    StreamTraffic traffic;
    NSUInteger logTicks;
    KadrPathMonitor *paths;
    BOOL expanded, ready, online, costly, limited, slowWiFi;
    NSString *link;
    NSUInteger generation;
    NSString *panelSession;
    NSUInteger commandSequence,eventSequence,clearFence;
    BOOL negotiated;
    NSUInteger pathEpoch;
    NSDictionary *handoff, *deferredGestures;
    BOOL paidSite;
    double recoveryOrigin, deferredRate;
    BOOL permissiveAsset;
    KadrNetworkGuard *guard;
    BOOL meterLaunching;
    double episodeDeadline;
    NSUInteger episodePath;
}
- (void)configurePlayer;
- (BOOL)canLensTracks;
- (void)openLensTracks;
- (void)closeLensTracks;
- (void)refreshLensTracks;
- (void)loadOwnedTrackNames:(AVURLAsset*)asset item:(AVPlayerItem*)item;
- (void)captureLocalTrackDiagnostic;
- (void)toggleLensTrackDiagnostic;
- (void)lensTrackChoice:(UIButton*)sender;
- (void)captureMovie:(BOOL)force;
- (void)reportMovies:(NSString*)status;
- (void)invalidatePolicy;
- (void)capturePosition;
- (void)sampleStream;
- (void)setSceneInactive:(BOOL)inactive;
- (void)setSceneInactive:(BOOL)inactive holdingFreeSite:(BOOL)transient;
- (BOOL)storeSnapshot:(NSString*)data file:(NSString*)name;
- (void)finishClearWhenIdle;
- (void)clearPlaybackCheckpoint;
@end
@implementation Cinema
- (UIStatusBarStyle)preferredStatusBarStyle { return 1; }
- (BOOL)prefersStatusBarHidden { return wideActive; }
- (BOOL)prefersHomeIndicatorAutoHidden { return wideActive; }
- (BOOL)currentPlaybackAllowed {
    return kadrCanPlay(sourceKind,online,costly,guard.permitted);
}
#import "PlayerControls.h"
#import "LensPresentation.h"
#import "PlayerPresentation.h"
- (void)emit:(NSString*)event value:(id)value {
    BOOL hello=[event isEqual:@"hello"];
    if(!panelSession || (!hello && (!negotiated || !ready)))return;
    if([event isEqual:@"lensUsage"])event=@"controlsUsage";
    else if([event isEqual:@"lensSettings"])event=@"controlsSettings";
    else if([event isEqual:@"lensExit"])event=@"controlsExit";
    else if([event isEqual:@"streamRecovered"]){
        NSMutableDictionary *state=[NSMutableDictionary dictionaryWithDictionary:value];
        if(state[@"lens"]){state[@"customControls"]=state[@"lens"];[state removeObjectForKey:@"lens"];}
        if(state[@"ru"]){state[@"lang"]=[state[@"ru"] boolValue]?@"ru":@"en";[state removeObjectForKey:@"ru"];}
        [state removeObjectForKey:@"op"];
        if(state[@"localID"])value=state;
        else {
            NSNumber *bytes=state[@"bytes"],*qualityValue=state[@"quality"];
            [state removeObjectForKey:@"bytes"];[state removeObjectForKey:@"quality"];
            value=@{@"request":state,@"bytes":bytes,@"quality":qualityValue};
        }
    }
    if([event isEqual:@"cleared"])clearFence++;
    NSDictionary *payload=@{@"v":bridgeSchema()[@"version"],@"panel":panelSession,
        @"seq":@((NSInteger)(eventSequence+1)),@"fence":@((NSInteger)clearFence),
        @"type":event,@"value":value ?: @""};
    if([bridgeSchema()[@"bindings"][@"site"] containsObject:event]){
        NSMutableDictionary *bound=[NSMutableDictionary dictionaryWithDictionary:payload];
        bound[@"webSession"]=@(browser.webSession);
        bound[@"documentID"]=@((NSInteger)browser.documentID);payload=bound;
    }
    if(!bridgePacket(payload,@"type",panelSession,eventSequence,clearFence,bridgeCapabilities()))return;
    if(![NSJSONSerialization isValidJSONObject:payload])return;
    NSData *data = [NSJSONSerialization dataWithJSONObject:payload options:0 error:0];
    if (!data) return;
    NSString *s = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    eventSequence++;
    [panel evaluateJavaScript:[NSString stringWithFormat:@"window.receive(%@)",s] completionHandler:0];
}
- (void)releaseLink:(NSString*)tag download:(BOOL)download {
    // Do not accept a URL, even from the local panel.
    if(!textValue(tag,48)||tag.length<12||[tag characterAtIndex:0]!='v')return;
    NSArray *parts=[tag componentsSeparatedByString:@"-build."];
    if(parts.count!=2)return;
    NSString *version=[parts[0] substringFromIndex:1], *build=parts[1];
    NSArray *numbers=[version componentsSeparatedByString:@"."];
    if(numbers.count<2||numbers.count>3)return;
    for(NSUInteger i=0;i<=numbers.count;i++){
        NSString *n=i==numbers.count?build:numbers[i];
        if(!n.length || n.length>(i==numbers.count?9:6) || (i==numbers.count && [n characterAtIndex:0]=='0') || (n.length>1 && [n characterAtIndex:0]=='0'))return;
        for(NSUInteger j=0;j<n.length;j++){
            unsigned short c=[n characterAtIndex:j];
            if(c<'0'||c>'9')return;
        }
    }
    NSString *address=download?
      [NSString stringWithFormat:@"https://github.com/ladaniwa/Kadr/releases/download/%@/Kadr-%@-build%ld-unsigned.ipa",tag,version,(long)build.integerValue]:
      [NSString stringWithFormat:@"https://github.com/ladaniwa/Kadr/releases/tag/%@",tag];
    [[UIApplication sharedApplication] openURL:[NSURL URLWithString:address] options:[NSDictionary new] completionHandler:nil];
}

- (BOOL)canLoadResource:(BOOL)wifiOnly {
    return !clearing && !sceneInactive && !guard.suspended && online && (!costly || (guard.permitted && !guard.session)) &&
        (!wifiOnly || (!costly && [link isEqualToString:@"wifi"]));
}
- (BOOL)requestCellular { return guard.permitted && [link isEqualToString:@"cell"]; }
- (BOOL)requestExpensive { return guard.permitted && costly; }
- (NSUInteger)requestEpoch { return pathEpoch; }
- (BOOL)requestClearing { return clearing; }
- (void)dealloc {
    [paths stop];
    [requests invalidate];
}
#import "MeteredSettings.h"
#import "NetworkMonitor.h"
- (void)discard {
    transientFreeSiteHeld=NO;
    episodeDeadline=0;
    deferredRate=0;deferredGestures=nil;paidSite=NO;recoveryOrigin=0;
    handoff=nil;permissiveAsset=NO;
    generation++;
    if(!lens && lensOrigin && !replacingLens)[self returnLensGeometry];
    [self stopPlayback];
    [browser closeSite];
    if(guard.session && !carryingNetwork){
        [guard end];
        pathEpoch++;
        if(!clearing && !meterLaunching)[self reportNetwork];
    }
}
#import "MediaSelection.h"
#import "DiagnosticExport.h"
#import "PreferenceFile.h"
#import "ArchivePresentation.h"
#import "PlaybackSession.h"
- (void)viewDidLoad {
    [super viewDidLoad];
    snapshots=[[KadrStore alloc] initWithDelegate:self];
    archive=[[KadrArchiveStore alloc] initWithStore:snapshots host:self];
    guard=[KadrNetworkGuard new];
    self.view.backgroundColor = ink();
    expanded = YES;
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.websiteDataStore=[WKWebsiteDataStore nonPersistentDataStore];
    browser=[[KadrSiteSession alloc] initWithHost:self];
    [browser registerPanel:config.userContentController];
    panel = [[KadrPanel alloc] initWithFrame:self.view.bounds configuration:config];
    panel.backgroundColor = [UIColor colorWithRed:0 green:0 blue:0 alpha:0];
    panel.scrollView.backgroundColor=panel.backgroundColor;
    panel.scrollView.bounces=NO;
    panel.scrollView.contentInsetAdjustmentBehavior=UIScrollViewContentInsetAdjustmentNever;
    panel.scrollView.pinchGestureRecognizer.enabled=NO;
    panel.opaque = NO;
    panel.navigationDelegate = self;
    // The web viewport stays safe-area sized. Cover the full player behind
    // an expanded sheet, including the notch and home-indicator margins.
    panelBackdrop=[[UIView alloc] initWithFrame:self.view.bounds];
    panelBackdrop.backgroundColor=ink();
    panelBackdrop.opaque=YES;
    panelBackdrop.hidden=YES;
    panelBackdrop.accessibilityElementsHidden=YES;
    [self.view addSubview:panelBackdrop];
    [self.view addSubview:panel];
    [panel loadHTMLString:resource(@"Panel",@"html") baseURL:nil];

    requests=[[KadrRequestClient alloc] initWithPolicy:self];
    paths=[KadrPathMonitor new];
    [paths start:self];
}
- (void)viewDidLayoutSubviews {
    [super viewDidLayoutSubviews];
    UIEdgeInsets s = self.view.safeAreaInsets;
    CGSize b = self.view.bounds.size;
    panelBackdrop.frame=self.view.bounds;
    double w = b.width-s.left-s.right, h = b.height-s.top-s.bottom;
    if (h < 60 || w < 1) return;
    browser.site.frame = (CGRect){{s.left,s.top},{w,h-56}};
    if (lens) {
        if(stage.bounds.size.width!=b.width || stage.bounds.size.height!=b.height){
            [self endInteraction];[self clearUndo];
            if(kadrViewportTurn(stage.bounds.size.width,stage.bounds.size.height,b.width,b.height))
                lens.video.videoGravity=AVLayerVideoGravityResizeAspect;
            [lens.timeline cancelTrackingWithEvent:nil];
            if(lockShield)[self revealUnlock];else [self restoreLensChrome];
        }
        [surface layout:(KadrSurfaceLayout){.bounds=self.view.bounds,.insets=s}];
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
            if(kadrViewportTurn(stage.bounds.size.width,stage.bounds.size.height,size.width,size.height))
                screen.videoGravity=AVLayerVideoGravityResizeAspect;
            if(lockShield)[self revealUnlock];
            else if(wideActive)[self setExitVisible:YES];
        }
        CGPoint center=wideActive?(CGPoint){b.width/2,b.height/2}:(CGPoint){s.left+w/2,s.top+(h-56)/2};
        [surface layout:(KadrSurfaceLayout){.size=size,.center=center,.turn=turn}];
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
    panelBackdrop.hidden=!expanded || !stage || wideActive;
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
    if (view == browser.site) [self emit:@"error" value:@{@"reason":@"closed",@"code":@0L}];
    if (view == panel) {
#ifndef KADR_CROSS
        [self invalidateSettingsTransfer];
#endif
        ready = negotiated = NO;panelSession=nil;[browser resetIdentity];
        if(lens)panel.alertHeight=0;
        waitingForUnlock=NO;
        [requests cancelResources];
        [requests finishUpdate:0];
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
- (void)applicationProtectedDataWillBecomeUnavailable:(UIApplication*)app {
    [self.controller lockMeterPolicy];
}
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
    // A system Passwords sheet is inactive, but not necessarily background.
    [controller setSceneInactive:YES holdingFreeSite:YES];
}
- (void)sceneDidEnterBackground:(UIScene*)scene {
    Cinema *controller=(Cinema*)self.window.rootViewController;
    // UIKit captures the scene shortly after this callback returns.
    [controller setSceneInactive:YES];
    [controller capturePosition];
    if(!self.window || self.privacyCover)return;
    self.privacyCover=[[UIView alloc] initWithFrame:self.window.bounds];
    self.privacyCover.backgroundColor=ink();
    [self.window addSubview:self.privacyCover];
}
- (void)sceneDidBecomeActive:(UIScene*)scene {
    Cinema *controller=(Cinema*)self.window.rootViewController;
    [controller setSceneInactive:NO];
    [controller foreground];
    [self.privacyCover removeFromSuperview];
    self.privacyCover=nil;
}
- (void)sceneDidDisconnect:(UIScene*)scene {
    Cinema *controller=(Cinema*)self.window.rootViewController;
    [controller unlockTouches];[controller suspendGestures];
    [controller setSceneInactive:YES];
    self.window.rootViewController=nil;
    self.privacyCover=nil;
    self.window=nil;
}
@end
int main(int argc,char **argv) {
    @autoreleasepool { return UIApplicationMain(argc,argv,nil,@"AppDelegate"); }
}

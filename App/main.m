#ifdef KADR_CROSS
#import "../tools/Bindings.h"
#else
#import <UIKit/UIKit.h>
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

// The directory exclusion survives atomic replacement of the settings file.
static NSURL *settingsURL(void) {
    NSFileManager *fm=[NSFileManager defaultManager];
    NSURL *support=[fm URLForDirectory:NSApplicationSupportDirectory inDomain:NSUserDomainMask
                     appropriateForURL:nil create:YES error:0];
    if (!support) return nil;
    NSURL *folder=[support URLByAppendingPathComponent:@"KadrLocal"];
    if (![fm createDirectoryAtURL:folder withIntermediateDirectories:YES attributes:nil error:0] ||
        ![folder setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:0]) return nil;
    return [folder URLByAppendingPathComponent:@"settings.json"];
}
static BOOL persist(NSURL *file, NSString *json) {
    if (!file || ![json isKindOfClass:[NSString class]] || json.length>64000) return NO;
    return [[json dataUsingEncoding:NSUTF8StringEncoding] writeToURL:file
            options:NSDataWritingAtomic|NSDataWritingFileProtectionComplete error:0];
}
static BOOL textValue(id v, NSUInteger max) {
    return [v isKindOfClass:[NSString class]] && [v length]<=max;
}
static BOOL numberValue(id v) {
    return [v isKindOfClass:[NSNumber class]];
}

// Optional device-only backup of Kadr preferences. WebKit sessions remain in WebKit.
static NSDictionary *backupKey(void) {
    return @{(__bridge id)kSecClass:(__bridge id)kSecClassGenericPassword,
             (__bridge id)kSecAttrService:[NSBundle mainBundle].bundleIdentifier,
             (__bridge id)kSecAttrAccount:@"kadr.settings.v1"};
}
static BOOL writeBackup(NSString *json) {
    NSDictionary *key=backupKey();
    if (!json) {
        int code=SecItemDelete((__bridge CFDictionaryRef)key);
        return code==0 || code==errSecItemNotFound;
    }
    if(!textValue(json,64000))return NO;
    NSDictionary *values=@{(__bridge id)kSecValueData:[json dataUsingEncoding:NSUTF8StringEncoding],
        (__bridge id)kSecAttrAccessible:(__bridge id)kSecAttrAccessibleWhenUnlockedThisDeviceOnly};
    int code=SecItemUpdate((__bridge CFDictionaryRef)key,(__bridge CFDictionaryRef)values);
    if (code==errSecItemNotFound) {
        NSMutableDictionary *add=[NSMutableDictionary dictionaryWithDictionary:key];
        [add addEntriesFromDictionary:values];
        code=SecItemAdd((__bridge CFDictionaryRef)add,0);
    }
    return code==0;
}
static NSString *readBackup(void) {
    NSMutableDictionary *q=[NSMutableDictionary dictionaryWithDictionary:backupKey()];
    [q setObject:@YES forKey:(__bridge id)kSecReturnData];
    CFTypeRef value=0;
    if(SecItemCopyMatching((__bridge CFDictionaryRef)q,&value)!=0 || !value)return nil;
    NSData *data=(__bridge_transfer NSData*)value;
    return [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
}

// Local interface counters only. No addresses, packet contents or active probes.
static NSDictionary *readCounters(BOOL cellular) {
    struct ifaddrs *head = 0;
    if (getifaddrs(&head) != 0) return nil;
    unsigned int rx=0,tx=0,in=0,out=0,errors=0,drops=0,found=0;
    for (struct ifaddrs *p=head; p; p=p->ifa_next) {
        if (!p->ifa_addr || !p->ifa_data || !p->ifa_name || p->ifa_addr->sa_family!=AF_LINK) continue;
        if (cellular ? strncmp(p->ifa_name,"pdp_ip",6) : strcmp(p->ifa_name,"en0")) continue;
        const struct if_data *d=p->ifa_data;
        found++;
        rx+=d->ifi_ibytes; tx+=d->ifi_obytes;
        in+=d->ifi_ipackets; out+=d->ifi_opackets;
        errors+=d->ifi_ierrors+d->ifi_oerrors; drops+=d->ifi_iqdrops;
    }
    freeifaddrs(head);
    return found ? @{@"rx":@(rx),@"tx":@(tx),@"in":@(in),@"out":@(out),
                     @"errors":@(errors),@"drops":@(drops),@"found":@(found)} : nil;
}

@interface Cinema : UIViewController <WKNavigationDelegate, WKScriptMessageHandler, WKScriptMessageHandlerWithReply, AVPlayerViewControllerDelegate> {
    WKWebView *panel, *site;
    AVPlayerViewController *screen;
    UIView *stage;
    UIButton *exitWide;
    NSURL *preferencesFile;
    BOOL wide, pipAutomatic, clearing, audioActive, storageReady;
    NSArray *resolutions;
    CGSize quality;
    double startPosition, cellularLimit;
    NSInteger streamID;
    nw_path_monitor_t monitor;
    BOOL expanded, ready, online, costly, permission, limited, slowWiFi;
    NSString *link, *domain;
    NSDictionary *pending;
    WKContentRuleList *filter, *hostFilter;
    BOOL blocking;
    NSUInteger generation;
}
@end
@implementation Cinema
- (NSInteger)preferredStatusBarStyle { return 1; }
- (BOOL)prefersStatusBarHidden { return wide; }
- (BOOL)prefersHomeIndicatorAutoHidden { return wide; }
- (void)leaveWide {
    wide=NO;
    [exitWide removeFromSuperview];
    exitWide=nil;
    [self.view setNeedsLayout];
    [self setNeedsStatusBarAppearanceUpdate];
    [self setNeedsUpdateOfHomeIndicatorAutoHidden];
}
- (void)showWide:(BOOL)russian {
    if (!screen || wide) return;
    wide=YES;
    expanded=NO;
    exitWide=[UIButton buttonWithType:0];
    [exitWide setTitle:@"✕" forState:0];
    [exitWide setTitleColor:[UIColor colorWithRed:1 green:1 blue:1 alpha:1] forState:0];
    exitWide.accessibilityLabel=russian?@"Выйти из полноэкранного режима":@"Exit landscape";
    exitWide.backgroundColor=[UIColor colorWithRed:0 green:0 blue:0 alpha:0.35];
    [exitWide addTarget:self action:@selector(leaveWide) forControlEvents:UIControlEventTouchUpInside];
    [stage addSubview:exitWide];
    [self.view bringSubviewToFront:stage];
    [self.view setNeedsLayout];
    [self setNeedsStatusBarAppearanceUpdate];
    [self setNeedsUpdateOfHomeIndicatorAutoHidden];
}
- (void)playerViewController:(AVPlayerViewController*)controller
    restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:(void(^)(BOOL))completion {
    if (controller==screen) [self emit:@"restore" value:@(streamID)];
    completion(controller==screen);
}
- (void)emit:(NSString*)event value:(id)value {
    if (!ready) return;
    NSData *data = [NSJSONSerialization dataWithJSONObject:@{@"type":event,@"value":value ?: @""} options:0 error:0];
    if (!data) return;
    NSString *s = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    [panel evaluateJavaScript:[NSString stringWithFormat:@"window.receive(%@)",s] completionHandler:0];
}
- (void)reportNetwork {
    [self emit:@"path" value:@{@"kind":link ?: @"wait", @"limited":@(limited), @"costly":@(costly),
          @"allowed":@(online && (!costly || permission)), @"loaded":@(site != nil || screen != nil)}];
}
- (void)discard {
    generation++;
    if (wide) [self leaveWide];
    pending = nil;
    [site pauseAllMediaPlaybackWithCompletionHandler:0];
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
        (slowWiFi && [link isEqualToString:@"wifi"] ? 35 : 0);
    item.preferredPeakBitRate = costly ? cellularLimit : 0;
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
    startPosition = positive([msg[@"time"] doubleValue]);
    slowWiFi = [msg[@"wifi"] isEqualToString:@"adsl"];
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
    [screen didMoveToParentViewController:self];
    [self.view setNeedsLayout];
    [self emit:@"pipSupport" value:@(audioActive && [AVPictureInPictureController isPictureInPictureSupported])];
    [self inspectVariants:asset];
    if (startPosition < 1) [screen.player play];
}
- (void)sampleStream {
    AVPlayer *p = screen.player;
    AVPlayerItem *item = p.currentItem;
    if (!item) return;
    if (item.status == 2) {
        [self discard];
        [self emit:@"streamError" value:@(streamID)];
        return;
    }
    if (item.status != 1) return;
    double duration = positive(CMTimeGetSeconds(item.duration));
    if (startPosition >= 1) {
        if (duration > startPosition + 1) [p seekToTime:CMTimeMakeWithSeconds(startPosition,600)];
        startPosition = 0;
        [p play];
    }
    double pos = positive(CMTimeGetSeconds(p.currentTime)), buffer = 0;
    NSArray *ranges = item.loadedTimeRanges;
    for (NSUInteger i=0; i<ranges.count; i++) {
        CMTimeRange r = [(NSValue*)ranges[i] CMTimeRangeValue];
        double begin = CMTimeGetSeconds(r.start), end = begin+CMTimeGetSeconds(r.duration);
        if (begin<=pos+0.05 && end>pos) { buffer = end-pos; break; }
    }
    NSArray *events = item.accessLog.events;
    double bytes = 0, stalls = 0, rate = 0, peak = 0;
    for (NSUInteger i=0; i<events.count; i++) {
        AVPlayerItemAccessLogEvent *e = events[i];
        bytes += positive(e.numberOfBytesTransferred);
        stalls += positive(e.numberOfStalls);
        rate = positive(e.observedBitrate);
        peak = positive(e.indicatedBitrate);
    }
    [self emit:@"streamSample" value:@{@"id":@(streamID),@"buffer":@(positive(buffer)),
        @"pos":@(pos),@"duration":@(duration),@"height":@(positive(item.presentationSize.height)),
        @"paused":@(p.timeControlStatus==0),@"stalled":@(p.timeControlStatus==1),
        @"bytes":@(bytes),@"stalls":@(stalls),@"rate":@(rate),@"peak":@(peak),
        @"quality":@(quality.height)}];
}
- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = ink();
    expanded = YES;
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.websiteDataStore=[WKWebsiteDataStore nonPersistentDataStore];
    [config.userContentController addScriptMessageHandler:self name:@"controls"];
    panel = [[WKWebView alloc] initWithFrame:self.view.bounds configuration:config];
    panel.backgroundColor = ink();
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
        if (paid && !self->permission) [self discard];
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
        exitWide.frame=(CGRect){{size.width/2-22,4},{44,44}};
        if (!wide) [self.view bringSubviewToFront:panel];
    }
    panel.frame = expanded ? (CGRect){{s.left,s.top},{w,h}} :
        (CGRect){{s.left,s.top+h-56},{w,56}};
}
- (void)presentURL:(NSURL*)url {
    if (!online || (costly && !permission)) { [self reportNetwork]; return; }
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.allowsInlineMediaPlayback = YES;
    config.websiteDataStore=[WKWebsiteDataStore defaultDataStore];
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
    [uc addUserScript:[[WKUserScript alloc] initWithSource:resource(@"sensor",@"js")
        injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:NO inContentWorld:world]];
    [self emit:@"filter" value:@{@"core":@(blocking && filter!=nil),@"hosts":@(blocking && hostFilter!=nil)}];
    site = [[WKWebView alloc] initWithFrame:self.view.bounds configuration:config];
    site.navigationDelegate = self;
    site.allowsBackForwardNavigationGestures = YES;
    [self.view insertSubview:site belowSubview:panel];
    [self.view setNeedsLayout];
    [site loadRequest:[NSURLRequest requestWithURL:url]];
}
- (void)prepareHosts:(NSURL*)url {
    if (hostFilter) { [self presentURL:url]; return; }
    NSUInteger token=generation;
    [[WKContentRuleListStore defaultStore] compileContentRuleListForIdentifier:@"Kadr-hosts-b7"
        encodedContentRuleList:resource(@"hosts",@"json") completionHandler:^(WKContentRuleList *list,NSError *error){
        if (token!=self->generation) return;
        self->hostFilter=list;
        [self presentURL:url];
    }];
}
- (void)open:(NSDictionary*)msg {
    NSURL *url = [NSURL URLWithString:msg[@"url"]];
    if (!allowed(url,msg[@"host"]) || !online || (costly && !permission)) {
        [self reportNetwork]; return;
    }
    [self discard];
    domain = msg[@"host"];
    blocking = [msg[@"block"] boolValue];
    if (!blocking) { [self presentURL:url]; return; }
    if (filter) { [self prepareHosts:url]; return; }
    NSUInteger token = generation;
    [[WKContentRuleListStore defaultStore] compileContentRuleListForIdentifier:@"Kadr-core-b7"
        encodedContentRuleList:resource(@"rules",@"json") completionHandler:^(WKContentRuleList *list,NSError *error){
        if (token != self->generation) return;
        self->filter = list;
        [self prepareHosts:url];
    }];
}
- (void)clearLocalData {
    if (clearing) return;
    clearing=YES;
    [self discard];
    permission=NO;
    NSFileManager *fm=[NSFileManager defaultManager];
    if (!preferencesFile) preferencesFile=settingsURL();
    BOOL removed=preferencesFile && (![fm fileExistsAtPath:preferencesFile.path] ||
        [fm removeItemAtURL:preferencesFile error:0]);
    [[NSUserDefaults standardUserDefaults] removeObjectForKey:@"preferences"];
    BOOL backupRemoved=writeBackup(nil);
    [[WKWebsiteDataStore defaultDataStore] removeDataOfTypes:[WKWebsiteDataStore allWebsiteDataTypes]
      modifiedSince:[NSDate distantPast] completionHandler:^{
        self->clearing=NO;
        self->storageReady=removed;
        [self emit:@"cleared" value:@(removed && backupRemoved)];
        [self reportNetwork];
    }];
}
// The controls bridge exists only in the bundled, non-navigable panel.
- (void)userContentController:(WKUserContentController*)uc didReceiveScriptMessage:(WKScriptMessage*)m {
    if (m.webView != panel || !m.frameInfo.isMainFrame || ![m.body isKindOfClass:[NSDictionary class]]) return;
    NSDictionary *msg = m.body;
    NSString *op = msg[@"op"];
    if (!textValue(op,24) || (clearing && ![op isEqualToString:@"ready"])) return;
    if (([op isEqualToString:@"stream"] || [op isEqualToString:@"open"]) &&
        (!textValue(msg[@"url"],8192) || !textValue(msg[@"host"],150))) return;
    if ([op isEqualToString:@"open"] && !numberValue(msg[@"block"])) return;
    if ([op isEqualToString:@"stream"] && (!numberValue(msg[@"id"]) || !numberValue(msg[@"time"]) ||
        !numberValue(msg[@"limit"]) || !textValue(msg[@"wifi"],8))) return;
    if ([op isEqualToString:@"ready"]) {
        if (ready) return;
        ready = YES;
        if (clearing) { [self emit:@"init" value:@""]; return; }
        preferencesFile=settingsURL();
        NSUserDefaults *defaults=[NSUserDefaults standardUserDefaults];
        BOOL exists=preferencesFile && [[NSFileManager defaultManager] fileExistsAtPath:preferencesFile.path];
        NSString *legacy=[defaults stringForKey:@"preferences"];
        NSString *saved=exists?[NSString stringWithContentsOfURL:preferencesFile encoding:NSUTF8StringEncoding error:0]:legacy;
        storageReady=preferencesFile && (!exists || saved!=nil);
        BOOL restored=NO;
        if(storageReady && !exists && !legacy){
            saved=readBackup();
            if(saved.length){restored=YES;storageReady=persist(preferencesFile,saved);}
        }
        if (storageReady && legacy && (exists || persist(preferencesFile,legacy))) {
            [defaults removeObjectForKey:@"preferences"];
        }
        [self emit:@"init" value:saved];
        [self emit:@"installation" value:@{@"bundle":[NSBundle mainBundle].bundleIdentifier,
            @"restored":@(restored),@"existing":@(exists || legacy!=nil)}];
        if (!storageReady) [self emit:@"storageError" value:nil];
        [self reportNetwork];
    } else if ([op isEqualToString:@"save"]) {
        NSString *s = msg[@"data"];
        if (!storageReady || !persist(preferencesFile,s)) [self emit:@"storageError" value:nil];
        else [[NSUserDefaults standardUserDefaults] removeObjectForKey:@"preferences"];
    } else if ([op isEqualToString:@"backup"] && numberValue(msg[@"enabled"])) {
        BOOL enabled=[msg[@"enabled"] boolValue];
        BOOL ok=(!enabled||textValue(msg[@"data"],64000))&&writeBackup(enabled?msg[@"data"]:nil);
        [self emit:@"backupResult" value:@(ok)];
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
        if (expanded && wide) [self leaveWide];
        [self.view setNeedsLayout];
    } else if ([op isEqualToString:@"stream"]) {
        [self playStream:msg];
    } else if ([op isEqualToString:@"stop"]) {
        [self discard];
    } else if ([op isEqualToString:@"tick"] && screen) {
        [self sampleStream];
    } else if ([op isEqualToString:@"limit"] && screen && numberValue(msg[@"limit"])) {
        cellularLimit = positive([msg[@"limit"] doubleValue]);
        [self configurePlayer];
    } else if ([op isEqualToString:@"wifi"] && textValue(msg[@"wifi"],8)) {
        slowWiFi = [msg[@"wifi"] isEqualToString:@"adsl"];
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
    else if ([op isEqualToString:@"command"] && site && textValue(msg[@"id"],48)) pending = msg;
}
// A separate isolated world sees only the one-shot commands for its own player.
- (void)userContentController:(WKUserContentController*)uc didReceiveScriptMessage:(WKScriptMessage*)m
    replyHandler:(void (^)(id,NSString*))reply {
    if (!site || m.webView != site || ![m.body isKindOfClass:[NSDictionary class]] ||
        !textValue(m.body[@"id"],48) || (m.body[@"direct"] && !textValue(m.body[@"direct"],8192))) {
        reply(@{@"op":@""},nil); return;
    }
    NSDictionary *v = m.body;
    [self emit:@"sample" value:@{@"frame":v,@"top":@(m.frameInfo.isMainFrame),@"url":site.URL.absoluteString ?: @""}];
    if (pending && [pending[@"id"] isEqualToString:v[@"id"]]) { reply(pending,nil); pending = nil; }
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
            ok = [url.scheme isEqualToString:@"https"] || [url.scheme isEqualToString:@"about"] ||
                 [url.scheme isEqualToString:@"blob"] || [url.scheme isEqualToString:@"data"];
        } else {
            ok = allowed(url,domain);
            if (!ok) [self emit:@"blocked" value:url.host ?: @""];
        }
    }
    decide(ok ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView*)view decidePolicyForNavigationResponse:(WKNavigationResponse*)r
    decisionHandler:(void (^)(WKNavigationResponsePolicy))decide {
    if (view == site && r.isForMainFrame && [r.response isKindOfClass:[NSHTTPURLResponse class]]) {
        [self emit:@"http" value:@(((NSHTTPURLResponse*)r.response).statusCode)];
    }
    decide(WKNavigationResponsePolicyAllow);
}
- (void)webView:(WKWebView*)view didStartProvisionalNavigation:(WKNavigation*)n {
    if (view == site) { pending = nil; [self emit:@"start" value:nil]; }
}
- (void)webView:(WKWebView*)view didCommitNavigation:(WKNavigation*)n {
    if (view == site) [self emit:@"page" value:view.URL.absoluteString];
}
- (void)webView:(WKWebView*)view didFinishNavigation:(WKNavigation*)n {
    if (view == site) [self emit:@"finish" value:view.URL.absoluteString];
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
        [self discard];
        expanded = YES;
        [self.view setNeedsLayout];
        [panel loadHTMLString:resource(@"Panel",@"html") baseURL:nil];
    }
}
@end

@interface AppDelegate : UIResponder <UIApplicationDelegate>
@property(strong,nonatomic) UIWindow *window;
@property(strong,nonatomic) UIView *privacyCover;
@end
@implementation AppDelegate
- (void)applicationWillResignActive:(UIApplication*)app {
    if (self.privacyCover) return;
    self.privacyCover=[[UIView alloc] initWithFrame:self.window.bounds];
    self.privacyCover.backgroundColor=ink();
    [self.window addSubview:self.privacyCover];
}
- (void)applicationDidBecomeActive:(UIApplication*)app {
    [self.privacyCover removeFromSuperview];
    self.privacyCover=nil;
}
- (BOOL)application:(UIApplication*)app didFinishLaunchingWithOptions:(NSDictionary*)opts {
    self.window = [[UIWindow alloc] initWithFrame:[UIScreen mainScreen].bounds];
    self.window.rootViewController = [Cinema new];
    [self.window makeKeyAndVisible];
    return YES;
}
@end
int main(int argc,char **argv) {
    @autoreleasepool { return UIApplicationMain(argc,argv,nil,@"AppDelegate"); }
}

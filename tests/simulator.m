// Compiled only for a disposable simulator. Exercise the real panel and native bridge.
#define KADR_SIM_TEST 1
#import "../App/main.m"
#if !TARGET_OS_SIMULATOR
#error Simulator only
#endif

#include <math.h>
#include <net/if_dl.h>
// Atomic, fixture-only diagnostics survive until the shell copies them. No URLs, user data or cookies.
static void recordProbe(NSString *name, NSDictionary *fields) {
    NSData *json=[NSJSONSerialization dataWithJSONObject:fields options:0 error:NULL];
    if(json)[json writeToURL:KadrStoreURL(name) options:NSDataWritingAtomic error:NULL];
}
// Only a fresh test identity in the disposable simulator. Never read backup
// contents or touch the app's real backup key. Numeric statuses only.
static BOOL checkFixtureKeychain(void) {
    NSDictionary *key=@{(__bridge id)kSecClass:(__bridge id)kSecClassGenericPassword,
        (__bridge id)kSecAttrService:@"kadr.simulator.access-check",
        (__bridge id)kSecAttrAccount:NSUUID.UUID.UUIDString};
    NSMutableDictionary *result=[NSMutableDictionary dictionary];
    NSMutableDictionary *item=[key mutableCopy];
    NSData *sentinel=[@"fixture" dataUsingEncoding:NSUTF8StringEncoding];
    item[(__bridge id)kSecValueData]=sentinel;
    item[(__bridge id)kSecAttrAccessible]=(__bridge id)kSecAttrAccessibleWhenUnlockedThisDeviceOnly;
    OSStatus before=SecItemCopyMatching((__bridge CFDictionaryRef)key,NULL);
    result[@"before"]=@(before);
    BOOL ok=NO;
    if(before==errSecItemNotFound){
        OSStatus add=SecItemAdd((__bridge CFDictionaryRef)item,NULL);result[@"add"]=@(add);
        if(add==errSecSuccess){
            NSMutableDictionary *query=[key mutableCopy];
            query[(__bridge id)kSecReturnData]=@YES;
            CFTypeRef payload=NULL;
            OSStatus read=SecItemCopyMatching((__bridge CFDictionaryRef)query,&payload);
            id received=CFBridgingRelease(payload);
            BOOL matches=[sentinel isEqual:received];
            OSStatus remove=SecItemDelete((__bridge CFDictionaryRef)key);
            OSStatus after=SecItemCopyMatching((__bridge CFDictionaryRef)key,NULL);
            result[@"read"]=@(read);result[@"matches"]=@(matches);result[@"remove"]=@(remove);result[@"after"]=@(after);
            ok=read==errSecSuccess && matches && remove==errSecSuccess && after==errSecItemNotFound;
        }
    }
    result[@"backupReadStatus"]=KadrStoreLastBackupReadStatus ?: NSNull.null;
    result[@"pass"]=@(ok);
    recordProbe(@"keychain-probe.json",result);
    return ok;
}
#import "session-fixture.h"
static BOOL checkPanelProtocol(WKWebView *panel){
    NSArray *caps=bridgeCapabilities();
    NSData *data=[resource(@"bridge-vectors",@"json") dataUsingEncoding:NSUTF8StringEncoding];
    NSArray *vectors=data?[NSJSONSerialization JSONObjectWithData:data options:0 error:NULL]:nil;
    NSData *sequence=[resource(@"bridge-lifecycle",@"json") dataUsingEncoding:NSUTF8StringEncoding];
    NSArray *steps=sequence?[NSJSONSerialization JSONObjectWithData:sequence options:0 error:NULL]:nil;
    if(!panel || steps.count!=20 || vectors.count<843){
        recordProbe(@"bridge-probe.json",@{@"stage":@"load",@"steps":@(steps.count),@"vectors":@(vectors.count)});
        return NO;
    }
    recordProbe(@"bridge-probe.json",@{@"stage":@"lifecycle"});
    NSUInteger inSeq=0,outSeq=0,fence=0;
    NSInteger player=0,pauses=0;
    BOOL negotiated=NO,active=NO,clearing=NO;
    NSString *identityKey=steps[0][@"packet"][@"panel"];
    for(NSUInteger index=0;index<steps.count;index++){
        NSDictionary *step=steps[index];
        if(step[@"intent"])continue; // JS-only rejection has no wire sequence.
        NSDictionary *m=step[@"packet"];
        NSString *op=m[@"op"],*type=m[@"type"];
        BOOL advance=[type isEqual:@"cleared"];
        BOOL valid=op?bridgeIngress(m,identityKey,&inSeq,fence,caps,negotiated,active,clearing):
            bridgePacket(m,@"type",identityKey,outSeq,fence+advance,caps);
        if(([step[@"expect"] isEqual:@"sequence"] && valid) || (op && [step[@"expect"] isEqual:@"stale"] && !valid)){
            recordProbe(@"bridge-probe.json",@{@"stage":@"ingress",@"index":@(index),@"name":op?:type,@"valid":@(valid)});
            return NO;
        }
        if(valid && op && [bridgeSchema()[@"bindings"][@"owned"] containsObject:op])
            valid=bridgeOwns(m[@"value"],player,0,0,0,nil,nil);
        if(!!valid!=[step[@"expect"] isEqual:@""]){
            recordProbe(@"bridge-probe.json",@{@"stage":@"lifecycle",@"index":@(index),@"name":op?:type,@"valid":@(valid)});
            return NO;
        }
        if(!valid)continue;
        if(!op)outSeq=[m[@"seq"] unsignedIntegerValue];
        if([op isEqual:@"pauseUsage"]){if(player!=3)return NO;pauses++;}
        if([op isEqual:@"stop"])player=0;
        if([op isEqual:@"ready"])negotiated=YES;
        if([type isEqual:@"init"])active=YES;
        if([op isEqual:@"stream"])player=[m[@"value"][@"id"] integerValue];
        if([op isEqual:@"clear"])clearing=YES;
        if(advance){fence++;player=0;clearing=NO;}
    }
    if(pauses!=1 || inSeq!=9)return NO;
    recordProbe(@"bridge-probe.json",@{@"stage":@"ownership"});
    NSDictionary *cancel=@{@"id":@4,@"previousID":@3,@"resumeToken":@11,@"pathEpoch":@7};
    NSDictionary *issued=@{@"id":@3,@"token":@11};
    NSDictionary *parked=@{@"id":@4,@"token":@13,@"request":cancel};
    if(!bridgeOwns(cancel,3,0,0,11,nil,issued) || bridgeOwns(cancel,3,0,0,11,nil,nil) ||
       !bridgeOwns(cancel,4,0,0,12,cancel,nil) ||
       !bridgeOwns(cancel,4,0,0,13,parked[@"request"],parked) ||
       bridgeOwns(cancel,4,0,0,13,nil,parked) || bridgeOwns(cancel,4,0,0,12,nil,nil) ||
       bridgeOwns(cancel,5,0,0,13,cancel,parked))return NO;
    NSDictionary *close=@{@"webSession":@1,@"closeViewing":@YES};
    if(!bridgeOwns(close,0,1,2,0,nil,nil) || bridgeOwns(close,0,2,2,0,nil,nil) ||
       bridgeOwns(@{@"webSession":@1,@"documentID":@1},0,1,2,0,nil,nil))return NO;
    for(NSUInteger index=0;index<vectors.count;index++){
        NSArray *row=vectors[index];
        BOOL extension=[row[1] isEqual:@"appTraffic"];
        // This hypothetical offer exercises the shared extension decoder, not iOS support.
        if(extension && bridgeValid(row[0],row[1],row[2],caps))return NO;
        BOOL valid=bridgeValid(row[0],row[1],row[2],extension?@[@"core",@"appTrafficV1"]:caps);
        if(!!valid!=[row[3] boolValue]){
            recordProbe(@"bridge-probe.json",@{@"stage":@"vector",@"index":@(index),@"direction":row[0],@"name":row[1],@"valid":@(valid),@"expected":row[3]});
            return NO;
        }
    }
    recordProbe(@"bridge-probe.json",@{@"stage":@"source-and-packet"});
    if(!bridgeSource(panel,panel,YES,@"controls",@"about:blank") ||
        bridgeSource(panel,panel,NO,@"controls",@"about:blank") ||
        bridgeSource(panel,nil,YES,@"controls",@"about:blank") ||
        bridgeSource(panel,panel,YES,@"sensor",@"about:blank") ||
        bridgeSource(panel,panel,YES,@"controls",@"https://example.org/"))return NO;
    NSString *session=[NSUUID UUID].UUIDString;
    NSDictionary *packet=@{@"v":@2,@"panel":session,@"seq":@2,@"fence":@0,
        @"op":@"pip",@"value":@{@"auto":@YES}};
    NSURL *signedPage=[NSURL URLWithString:@"https://example.org/watch?token=PRIVATE"];
    id identity=bridgeDocument(signedPage,@"example.org");
    if(![identity isEqual:@{@"resumable":@NO}] || bridgeDocument(signedPage,@"other.org") ||
       !bridgeValid(@"events",@"page",identity,caps) || !bridgeValid(@"events",@"finish",identity,caps) ||
       bridgeValid(@"events",@"page",signedPage.absoluteString,caps))return NO;
    NSString *safe=@"https://example.org/series?ep=2";
    if(![bridgeDocument([NSURL URLWithString:safe],@"example.org") isEqual:safe])return NO;
    NSDictionary *local=@{@"id":@3,@"localID":session,@"time":@0,@"customControls":@YES,
        @"lang":@"en",@"bytes":@0,@"quality":@0};
    if(bridgeValid(@"events",@"streamRecovered",local,@[@"core",@"playback"]) ||
       bridgeValid(@"events",@"streamRecovered",local,@[@"core",@"localMedia"]) ||
       !bridgeValid(@"events",@"streamRecovered",local,caps))return NO;
    return bridgePacket(packet,@"op",session,1,0,caps) &&
        !bridgePacket(packet,@"op",session,2,0,caps) && !bridgePacket(packet,@"op",session,1,1,caps) &&
        !bridgePacket(packet,@"op",[NSUUID UUID].UUIDString,1,0,caps) &&
        !bridgePacket(packet,@"op",session,1,0,@[@"core"]);
}
// Deterministic Darwin AF_LINK rows through the same collector/emitter as a poll.
@interface CounterSampleProbe : Cinema
@property(nonatomic,strong) NSMutableArray *readings;
- (BOOL)check;
@end
@implementation CounterSampleProbe
- (void)emit:(NSString*)event value:(id)value {
    if([event isEqual:@"counters"])[self.readings addObject:value];
}
- (BOOL)check {
    self.readings=[NSMutableArray new];link=@"cell";
    struct sockaddr_dl a={.sdl_len=sizeof(a),.sdl_family=AF_LINK,.sdl_index=3};
    struct sockaddr_dl b={.sdl_len=sizeof(b),.sdl_family=AF_LINK,.sdl_index=8};
    struct if_data x={.ifi_ibytes=0xfffffffeU}, y={.ifi_ibytes=5};
    struct ifaddrs second={.ifa_name="pdp_ip1",.ifa_addr=(struct sockaddr*)&b,.ifa_data=&y};
    struct ifaddrs first={.ifa_name="pdp_ip0",.ifa_addr=(struct sockaddr*)&a,.ifa_data=&x,.ifa_next=&second};
    [self publishInterfaceCounters:&first];
    // Reordering the same devices is not a discontinuity.
    first.ifa_next=NULL;second.ifa_next=&first;
    [self publishInterfaceCounters:&second];
    // Same number of links, different kernel index: baseline must be fenced.
    b.sdl_index=9;
    [self publishInterfaceCounters:&second];
    [self publishInterfaceCounters:NULL];
    [self publishInterfaceCounters:&first];
    NSMutableArray *found=[NSMutableArray new];
    for(NSDictionary *reading in self.readings){
        if(!bridgeValid(@"events",@"counters",reading,bridgeCapabilities()))return NO;
        [found addObject:reading[@"stats"][@"found"]];
    }
    return [found isEqual:@[@2,@2,@0,@2,@0,@1]] &&
        [self.readings[0][@"stats"][@"rx"] isEqual:@3] &&
        [self.readings.lastObject[@"stats"][@"rx"] isEqual:@(0xfffffffeU)];
}
@end
// Capture exactly the event produced for one real, never-started bundled item.
// No access-log fixture needs to implement AVFoundation's private initializers.
@interface DiagnosticSampleProbe : Cinema
@property(nonatomic,copy) NSDictionary *sample;
- (BOOL)check;
@end
@implementation DiagnosticSampleProbe
- (void)emit:(NSString*)event value:(id)value {
    if([event isEqual:@"streamSample"])self.sample=value;
}
- (BOOL)check {
    NSURL *url=[[NSBundle mainBundle] URLForResource:@"fixture" withExtension:@"mp4"];
    if(!url)return NO;
    streamID=1;ready=policyPaused=YES;link=@"wifi";sourceKind=RemoteHTTPS;manualGoal=bufferGoal=45;
    playback=[[KadrPlaybackSession alloc] initWithAsset:[AVURLAsset URLAssetWithURL:url options:nil]
        delegate:self position:0 restoring:NO duration:0 preload:90 paused:YES];
    transport=playback.player;
    [self configurePlayer];
    traffic=readTraffic(nil);logTicks=1;policyBytes=-1;
    [self publishPosition:0 duration:24 buffer:0];
    NSDictionary *empty=self.sample;
    BOOL ok=transport.currentItem.preferredForwardBufferDuration==90 && [empty[@"targetSeconds"] isEqual:@90] &&
        bridgeValid(@"events",@"streamSample",empty,bridgeCapabilities());
    for(NSString *field in @[@"bytes",@"stalls",@"rate",@"peak"])ok=ok && empty[field]==NSNull.null;
    [playback cancelPreload];[self configurePlayer];
    kadrAppendTraffic(&traffic,0,0,0,0);
    [self publishPosition:0 duration:24 buffer:0];
    ok=ok && transport.currentItem.preferredForwardBufferDuration==45 && [self.sample[@"targetSeconds"] isEqual:@45];
    for(NSString *field in @[@"bytes",@"stalls",@"rate",@"peak"])ok=ok && [self.sample[field] isEqual:@0];
    [self invalidatePolicy];[self publishPosition:0 duration:24 buffer:0];
    ok=ok && [self.sample[@"bytes"] isEqual:@0] && self.sample[@"rate"]==NSNull.null && self.sample[@"peak"]==NSNull.null;
    [playback stop];
    return ok;
}
@end
@implementation Cinema (SimulatorChecks)
// No purge, file writes or view loading. Exercise the real preconditions for
// both orders of clear completion and WebContent replacement.
+ (BOOL)checkClearHandshake {
    Cinema *race=[Cinema new];
    race->clearing=YES;
    race->ready=race->negotiated=NO;
    race->panelSession=nil;
    race->clearing=NO; // completion before the new hello
    [race initializePanel];
    if(race->ready || race->waitingForUnlock)return NO;
    race->panelSession=NSUUID.UUID.UUIDString;
    [race initializePanel]; // hello without ready
    if(race->ready || race->waitingForUnlock)return NO;
    race->negotiated=YES;
    race->clearing=YES; // ready before completion
    [race initializePanel];
    return !race->ready && !race->waitingForUnlock && !race.isViewLoaded;
}
// Exercise only Kadr-owned views; keep every individual assertion in the diagnostic.
- (void)checkPlayerSurface:(void (^)(BOOL))done {
    NSMutableDictionary *c=[NSMutableDictionary dictionary];
    NSMutableDictionary *diagnostics=[NSMutableDictionary dictionary];
    void (^finish)(void)=^{
        BOOL passed=![c.allValues containsObject:@NO];
        recordProbe(@"surface.json",@{@"pass":@(passed),@"checks":c,@"diagnostics":diagnostics});
        done(passed);
    };
    c[@"initialState"]=@(screen && !expanded && panel.toolbarOnly && !lockShield && !playback.preloadGoal);
    if(![c[@"initialState"] boolValue]){finish();return;}
    CGFloat h=panel.bounds.size.height;
    CGPoint p=CGPointMake(24,h-72);
    c[@"videoPassThrough"]=@(![panel pointInside:p withEvent:nil]);
    panel.alertHeight=112;
    c[@"alertHit"]=@([panel pointInside:p withEvent:nil]);
    panel.alertHeight=0;
    c[@"alertReleased"]=@(![panel pointInside:p withEvent:nil]);
    c[@"toolbarHit"]=@([panel pointInside:CGPointMake(24,h-24) withEvent:nil]);
    [playback setValue:@30 forKey:@"preloadGoal"];
    [self showPreload:2];[self.view layoutIfNeeded];
    c[@"preloadHeight"]=@(startButton && startButton.bounds.size.height>=44);
    c[@"preloadTitle"]=@([startButton titleColorForState:0]!=nil);
    c[@"preloadHit"]=@(startButton && [stage hitTest:startButton.center withEvent:nil]==startButton);
    [self lockTouches];[self.view layoutIfNeeded];
    [self playerViewControllerWillStartPictureInPicture:[AVPlayerViewController new]];
    c[@"lockedPreload"]=@(lockShield && startButton.hidden && playback.preloadGoal==30);
    c[@"unlockHit"]=@(unlockButton && [stage hitTest:unlockPill.center withEvent:nil]==unlockButton);
    [self unlockTouches];
    c[@"restoredPreload"]=@(startButton && !startButton.hidden && playback.preloadGoal==30);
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
    NSDictionary *(^snapshot)(void)=^NSDictionary *{
        AVPlayer *player=screen.player;
        double position=player?CMTimeGetSeconds(player.currentTime):NAN;
        CALayer *exitPresentation=exit.layer.presentationLayer,*lockPresentation=lock.layer.presentationLayer;
        return @{@"position":isfinite(position)?@(position):NSNull.null,
            @"timeControlStatus":@(player.timeControlStatus),@"rate":@(player.rate),
            @"pausePending":@(playback.pausePending),@"playingWide":@(playingWide),
            @"wideActive":@(wideActive),@"locked":@(lockShield!=nil),@"autoHide":@(autoHide),
            @"voiceOver":@(UIAccessibilityIsVoiceOverRunning()),@"reduceMotion":@(UIAccessibilityIsReduceMotionEnabled()),
            @"exitAlpha":@(exit.alpha),@"lockAlpha":@(lock.alpha),
            @"exitPresentationOpacity":exitPresentation?@(exitPresentation.opacity):NSNull.null,
            @"lockPresentationOpacity":lockPresentation?@(lockPresentation.opacity):NSNull.null,
            @"exitHit":@(hit(exit)),@"lockHit":@(hit(lock))};
    };
    BOOL (^pausedSurface)(void)=^BOOL{
        return screen.player && screen.player.timeControlStatus==AVPlayerTimeControlStatusPaused &&
            screen.player.rate==0 && playback.pausePending && !playingWide;
    };
    diagnostics[@"expectHidden"]=@(expectHidden);
    c[@"pausedAtHideRequest"]=@(pausedSurface());
    diagnostics[@"beforeHide"]=snapshot();
    [self setExitVisible:NO];
    diagnostics[@"afterHideRequest"]=snapshot();
    recordProbe(@"surface.json",@{@"stage":@"wait-hide-completion",@"expectHidden":@(expectHidden),@"checks":c,@"diagnostics":diagnostics});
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
        diagnostics[@"afterHideWait"]=snapshot();
        // A new playback-state transition during this explicit-hide check is
        // a fixture failure, not a reason to ignore the existing fade checks.
        c[@"pausedAtHideCompletion"]=@(pausedSurface());
        [UIView performWithoutAnimation:^{[self setExitVisible:YES];}];
        c[@"exitHitRestored"]=@(hit(exit));c[@"lockHitRestored"]=@(hit(lock));
        diagnostics[@"afterRestore"]=snapshot();
        [self leaveWide];finish();
    }];
}
+ (void)load {
    dispatch_async(dispatch_get_main_queue(), ^{
        static LocalSessionFixture *sessions;
        sessions=[LocalSessionFixture new];
        sessions.port=[NSString stringWithContentsOfURL:KadrStoreURL(@"port.txt") encoding:NSUTF8StringEncoding error:NULL];
        sessions.relaunch=[[NSFileManager defaultManager] fileExistsAtPath:KadrStoreURL(@"first-library.json").path];
        [sessions next];
        __block int step=0;
        __block BOOL busy=NO, keychainChecked=NO;
        __block double displayMs=0;
        __block KadrPlaybackSession *previous=nil;
        __block AVPlayer *oldPlayer=nil;
        __block AVPlayerItem *surfaceItem=nil;
        __block NSDictionary *launchTrace=nil,*ownerTrace=nil;
        __block BOOL launchConfirmed=NO;
        __block NSString *jsStage=@"not-called";
        [NSTimer scheduledTimerWithTimeInterval:0.5 repeats:YES block:^(NSTimer *timer){
            Cinema *app=((AppDelegate *)UIApplication.sharedApplication.delegate).controller;
            NSString *phase=@[@"init-panel",@"playback",@"surface-check",@"panel-timing",@"teardown"][step];
            if(!app){recordProbe(@"player-stage.json",@{@"stage":@"wait-controller"});return;}
            AVPlayer *player=app->screen.player;
            double seconds=player?CMTimeGetSeconds(player.currentTime):NAN;
            NSDictionary *nativeTiming=[app->playback timing];
            UIWindowScene *scene=app->panel.window.windowScene;
            BOOL foreground=scene && scene.activationState==UISceneActivationStateForegroundActive &&
                UIApplication.sharedApplication.applicationState==UIApplicationStateActive;
            recordProbe(@"player-stage.json",@{@"stage":phase,@"js":jsStage,@"busy":@(busy),
              @"foreground":@(foreground),@"sceneInactive":@(app->sceneInactive),@"pathEpoch":@(app->pathEpoch),
              @"guardSession":@(app->guard.session),@"guardPermitted":@(app->guard.permitted),
              @"guardSuspended":@(app->guard.suspended),@"guardRevision":@(app->guard.revision),
              @"nativeStreamID":@(app->streamID),@"highestPlayerID":@(app->highestPlayerID),
              @"generation":@(app->generation),@"commandSequence":@(app->commandSequence),
              @"transport":@(app->transport!=nil),@"handoff":@(app->handoff!=nil),
              @"failedStreamRequest":@(app->failedStreamRequest!=nil),
              @"launch":launchTrace?:NSNull.null,@"owner":ownerTrace?:NSNull.null,
              @"panelReady":@(app->ready),@"panelAttached":@(app->panel.window!=nil),@"online":@(app->online),
              @"costly":@(app->costly),@"screenAttached":@(app->screen.view.window!=nil),
              @"readyForDisplay":@(app->screen.readyForDisplay),@"currentTime":isfinite(seconds)?@(seconds):NSNull.null,
              @"itemStatus":@(player.currentItem.status),@"timeControlStatus":@(player.timeControlStatus),@"rate":@(player.rate),
              @"pausePending":@(app->playback.pausePending),
              @"nativeFirstFrame":nativeTiming[@"firstFrame"]?:NSNull.null,@"nativeStart":nativeTiming[@"start"]?:NSNull.null,
              @"timerActive":@(app->playback.timerActive),@"observerActive":@(app->playback.observingTime),
              @"trafficReady":@(app->trafficReady),@"storageReady":@(app->storageReady),
              @"libraryReady":@(app->libraryReady),@"learningReady":@(app->learningReady),@"updatesReady":@(app->updatesReady),
              @"backupReadStatus":KadrStoreLastBackupReadStatus ?: NSNull.null,
              @"protectedData":@(UIApplication.sharedApplication.protectedDataAvailable),
              @"pendingWrites":@(app->snapshots.pendingWrites.count),@"relaunch":@(sessions.relaunch)});
            if(busy || !app->ready || !app->panel.window)return;
            if(step==0){
                if(!keychainChecked){
                    keychainChecked=YES;
                    if(!app->panelSession || !app->negotiated || ![Cinema checkClearHandshake] || !checkPanelProtocol(app->panel)){
                        recordProbe(@"smoke-failure.json",@{@"failed":@"bridge contract"});
                        [timer invalidate];return;
                    }
                    if(![[CounterSampleProbe new] check]){
                        recordProbe(@"smoke-failure.json",@{@"failed":@"native interface counter continuity"});
                        [timer invalidate];return;
                    }
                    if(![[DiagnosticSampleProbe new] check]){
                        recordProbe(@"smoke-failure.json",@{@"failed":@"native access log and forward-buffer sample"});
                        [timer invalidate];return;
                    }
                    if(!checkFixtureKeychain()){
                        recordProbe(@"smoke-failure.json",@{@"failed":@"simulator Keychain preflight",@"details":@"keychain-probe.json"});
                        [timer invalidate];return;
                    }
                }
                // The corrupted traffic fixture is intentionally unavailable; the absent
                // preference/library/learning/update files on a clean install are not.
                if(!UIApplication.sharedApplication.protectedDataAvailable || !app->storageReady || !app->libraryReady || !app->learningReady || !app->updatesReady || app->trafficReady){
                    recordProbe(@"smoke-failure.json",@{@"failed":@"initial storage classification",@"details":@"player-stage.json"});
                    [timer invalidate];return;
                }
                // Do not consume the sole playback attempt while the scene or
                // network state is still being established on cold launch.
                if(!foreground || app->sceneInactive){jsStage=@"wait-foreground";return;}
                if(!app->online || app->costly || app->guard.suspended || !app->pathEpoch){
                    jsStage=@"wait-free-path";return;
                }
                if(sessions.relaunch){
                    if(app->snapshots.pendingWrites[@"library.json"] || app->snapshots.activeWrites[@"library.json"])return;
                    NSString *before=KadrStoreRead(@"first-library.json"),*primary=KadrStoreRead(@"library.json"),*mirror=KadrStoreRead(@"library-copy.json");
                    // Prove real mirror restoration BEFORE the explicit library post below.
                    if(!before.length || ![mirror isEqual:before]){
                        recordProbe(@"smoke-failure.json",@{@"failed":@"invalid preserved library mirror",@"details":@"player-stage.json"});
                        [timer invalidate];return;
                    }
                    // JS init and its native post are asynchronous. Don't race them
                    // or let our explicit test write mask missing recovery. Timeout
                    // remains a failure and includes this distinct stage.
                    if(![primary isEqual:before]){jsStage=@"wait-library-mirror";return;}
                }
                busy=YES;
                NSString *launchScript=[NSString stringWithFormat:
                    @"(()=>{const nativePath=%llu,h=hostState();"
                     "if(!net.allowed||net.pathEpoch!==nativePath||h.pathEpoch!==nativePath||h.stage!=='active')"
                     "return {phase:'wait-path',nativePath,netPath:net.pathEpoch??null,channelPath:h.pathEpoch,allowed:!!net.allowed,channelStage:h.stage};"
                     "if(!installation)return 'installation';"
                     "const relaunch=%@;if(!!installation.existing!==relaunch)return 'installation-state';"
                     "if(relaunch&&libraryNotice!=='libraryRecovered')return 'library-recovery';"
                     "if(!relaunch){if(mode!=='intro')return 'intro';action('intro-skip');}"
                     "if(mode!=='library'||!net.allowed||document.querySelectorAll('#tabs button').length!==4)return 'tabs';"
                     "save();post('library',{data:JSON.stringify({v:1,history:[],favorites:[],later:[]})});"
                     "post('traffic',{data:'{}'});"
                     "let stream=null;const send=sendPanelCommand;"
                     "sendPanelCommand=m=>{const error=send(m);if(m.op==='stream')"
                     "stream={id:m.id,pathEpoch:m.pathEpoch??null,error:error??null};return error;};"
                     "try{NativeStream.open('https://example.org/fixture.mp4',false)}finally{sendPanelCommand=send;}"
                     "const state=hostState();return {phase:stream?.error===''&&state.owner.id===stream.id&&state.transition>0?'posted':'stream-rejected',"
                     "stream,transition:state.transition,claimed:state.owner.id??0,confirmed:state.confirmed.id??0}})()",
                     (unsigned long long)app->pathEpoch,sessions.relaunch?@"true":@"false"];
                [app->panel evaluateJavaScript:launchScript
                    completionHandler:^(id value,NSError *error){
                        launchTrace=[value isKindOfClass:[NSDictionary class]]?value:nil;
                        jsStage=error?@"init-js-error":(launchTrace?launchTrace[@"phase"]:value)?:@"no-init-result";
                        if([jsStage isEqual:@"posted"] && !error)step=1;
                        else if(error || (![jsStage isEqual:@"wait-path"] && ![jsStage isEqual:@"installation"])){
                            recordProbe(@"smoke-failure.json",@{@"failed":@"panel launch",@"stage":jsStage,
                                @"launch":launchTrace?:NSNull.null,@"errorCode":@(error.code)});
                            [timer invalidate];
                        }
                        busy=NO;
                    }];
            }else if(step==1){
                // Keep the original 500 ms ready-for-display observation even
                // while waiting for the separate bridge acknowledgment.
                if(!displayMs && app->screen.view.window && app->screen.readyForDisplay)
                    displayMs=[app milliseconds]-app->playback.streamStarted;
                if(!launchConfirmed){
                    // A returned JS value or provisional owner is not native
                    // acceptance. Observe the real ownership event; never
                    // resubmit a rejected or unacknowledged stream.
                    busy=YES;
                    [app->panel evaluateJavaScript:
                        @"(()=>{const h=hostState();return {transition:h.transition,claimed:h.owner.id??0,"
                         "confirmed:h.confirmed.id??0,channelStage:h.stage,failed:!!direct?.failed,mode}})()"
                        completionHandler:^(id value,NSError *error){
                            ownerTrace=[value isKindOfClass:[NSDictionary class]]?value:nil;
                            NSUInteger expected=[launchTrace[@"stream"][@"id"] unsignedIntegerValue];
                            NSUInteger sequence=[ownerTrace[@"transition"] unsignedIntegerValue];
                            BOOL matching=[ownerTrace[@"channelStage"] isEqual:@"active"];
                            launchConfirmed=!error && ownerTrace && matching && !sequence && expected>0 &&
                                [ownerTrace[@"confirmed"] unsignedIntegerValue]==expected && ![ownerTrace[@"failed"] boolValue];
                            if(!launchConfirmed && (error || !ownerTrace || !matching ||
                               sequence!=[launchTrace[@"transition"] unsignedIntegerValue] ||
                               [ownerTrace[@"failed"] boolValue])){
                                recordProbe(@"smoke-failure.json",@{@"failed":@"stream ownership rejected or replaced",
                                    @"launch":launchTrace?:NSNull.null,@"owner":ownerTrace?:NSNull.null,
                                    @"errorCode":@(error.code)});
                                [timer invalidate];
                            }
                            jsStage=launchConfirmed?@"stream-owned":@"wait-stream-ownership";
                            busy=NO;
                        }];
                    return;
                }
                if(!previous){
                    if(!app->screen.view.window || !app->screen.readyForDisplay)return;
                    if(!displayMs)displayMs=[app milliseconds]-app->playback.streamStarted;
                    if(!(seconds>=1))return;
                    KadrPlaybackSession *live=app->playback;
                    if(!live.timerActive || !live.observingTime || live.player!=player || !player.currentItem){
                        recordProbe(@"smoke-failure.json",@{@"failed":@"missing live observer or item"});
                        [timer invalidate];return;
                    }
                    // Pausing before the native sampler has measured playback
                    // could prevent the unchanged JS timing gates below from
                    // ever succeeding. Preserve those genuine observations.
                    if(!nativeTiming[@"firstFrame"] || !nativeTiming[@"start"] ||
                       [nativeTiming[@"firstFrame"] doubleValue]<0 || [nativeTiming[@"start"] doubleValue]<0){
                        jsStage=@"wait-native-timing";return;
                    }
                    previous=live;oldPlayer=player;surfaceItem=player.currentItem;
                    // The short fixture can reach EOF during the fade and
                    // sampleStream legitimately re-shows wide controls on
                    // playing -> paused. Isolate explicit hiding from playback
                    // transitions: pause once, then await the real player state.
                    [previous pause];
                    jsStage=@"wait-surface-pause";return;
                }
                if(app->playback!=previous || player!=oldPlayer || player.currentItem!=surfaceItem || !surfaceItem ||
                   !previous.timerActive || !previous.observingTime){
                    recordProbe(@"smoke-failure.json",@{@"failed":@"lost live observer or item while pausing"});
                    [timer invalidate];return;
                }
                if(player.timeControlStatus!=AVPlayerTimeControlStatusPaused || player.rate!=0 || !previous.pausePending)return;
                surfaceItem=nil;
                jsStage=@"surface-check-paused";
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
            }else if(step==4 && !app->screen && !app->playback && previous && oldPlayer &&
                     !previous.timerActive && !previous.observingTime && !previous.observingInterruptions &&
                     !previous.player && !oldPlayer.currentItem &&
                     !app->trafficReady && app->storageReady && app->libraryReady && !app->snapshots.pendingWrites.count){
                [timer invalidate];
                NSString *result=[NSString stringWithFormat:@"PASS local AVPlayer readyForDisplay observed after %.0f ms (500 ms polling)",displayMs];
                [result writeToURL:KadrStoreURL(@"smoke.txt") atomically:YES encoding:NSUTF8StringEncoding error:NULL];
            }
        }];
    });
}
@end

// Presentation and policy adapter for one native session.
- (void)stopPlayback {
    [self captureMovie:YES];
    sourceKind=RemoteHTTPS;movieKey=nil;
    [self clearMediaSelection];
    streamRequest=failedStreamRequest=nil;
    checkpointEntry=nil;
    logTicks=0;manualGoal=bufferGoal=adaptiveCap=0;
    [networkNotice removeFromSuperview];networkNotice=nil;
    [self detachControls];
    if (wideActive) [self leaveWide];
    if (transport) {
        [[NSNotificationCenter defaultCenter] removeObserver:self name:UIAccessibilityVoiceOverStatusDidChangeNotification object:nil];
        [[NSNotificationCenter defaultCenter] removeObserver:self name:UIAccessibilityReduceTransparencyStatusDidChangeNotification object:nil];
        BOOL wasLens=lens!=nil;
        [surface detachStartingPiP:lensStarting];
        surface=nil;stage=nil;screen=nil;lens=nil;lensPiP=nil;
        if(wasLens)[self unmountLens];
        [playback stop];playback=nil;
        transport=nil;
        quality=(CGSize){0,0};
        resolutions=nil;
    }
}
#import "PlaybackTransport.h"
- (void)answerResume:(NSDictionary*)msg accepted:(BOOL)accepted {
    // A stale ACK must never terminate another viewing or a newer path.
    if(!accepted && !lens && lensOrigin && !transport && !guard.suspended &&
       mediaNumber(msg[@"resumeToken"],generation) && mediaNumber(msg[@"previousID"],streamID) &&
       mediaNumber(msg[@"id"],streamID+1) && mediaNumber(msg[@"pathEpoch"],pathEpoch)){
        handoff=nil;
        [self returnLensGeometry];
    }
    [self emit:@"resumeDecision" value:@{@"id":msg[@"id"],@"previousID":msg[@"previousID"] ?: @0,
        @"resumeToken":msg[@"resumeToken"],@"pathEpoch":msg[@"pathEpoch"] ?: @0,@"accepted":@(accepted)}];
}
- (void)playStream:(NSDictionary*)msg {
    // A stale request is terminal. Never downgrade a recovery to a fresh start.
    if(msg[@"resumeToken"]){
        if(guard.suspended || !mediaNumber(msg[@"resumeToken"],generation) ||
           !mediaNumber(msg[@"previousID"],streamID) || !mediaNumber(msg[@"id"],streamID+1) ||
           !mediaNumber(msg[@"pathEpoch"],pathEpoch) || !online || (costly && !guard.permitted)){
            [self answerResume:msg accepted:NO];return;
        }
    }else if (guard.suspended || !online || (costly && !guard.permitted) ||
              !mediaNumber(msg[@"pathEpoch"],pathEpoch)) {
        [self reportNetwork];[self emit:@"streamError" value:msg[@"id"]];return;
    }
    NSURL *url = [NSURL URLWithString:msg[@"url"]];
    if (!allowed(url,msg[@"host"]) || url.absoluteString.length>8192) {
        if(msg[@"resumeToken"])[self answerResume:msg accepted:NO];
        else [self emit:@"streamError" value:msg[@"id"]];
        return;
    }
    // Keep alternative sources only in the live request used for panel recovery.
    NSArray *choices=msg[@"choices"];
    if(msg[@"resumeToken"] && choices && ![(id)choices isEqual:handoff[@"request"][@"choices"]]){
        [self answerResume:msg accepted:NO];return;
    }
    if(choices){
        if(![choices isKindOfClass:[NSArray class]] || choices.count>12)return;
        for(NSUInteger i=0;i<choices.count;i++){
            NSDictionary *option=choices[i];
            if(![option isKindOfClass:[NSDictionary class]] || !textValue(option[@"url"],2048) ||
               !allowed([NSURL URLWithString:option[@"url"]],msg[@"host"]) || !numberValue(option[@"height"]))return;
            double h=[option[@"height"] doubleValue];
            if(!(h>=144 && h<=4320) || h!=(NSInteger)h)return;
        }
    }
    NSDictionary *saved=msg[@"resumeToken"]?[self takeHandoff:msg]:nil;
    if(msg[@"resumeToken"] && (!saved || ![saved[@"valid"] boolValue])){
        [self answerResume:msg accepted:NO];return;
    }
    replacingLens=[msg[@"lens"] boolValue];
    carryingNetwork=guard.session && (saved || (browser.site && [msg[@"fromPage"] isEqual:@YES] &&
        mediaNumber(msg[@"sourceSession"],browser.webSession) && [browser.domain isEqual:msg[@"siteHost"]] &&
        [guard.page isEqual:browser.site.URL.absoluteString] && [guard.page isEqual:msg[@"pageURL"]] &&
        [guard.episode isEqual:msg[@"episode"]] && allowed(browser.site.URL,browser.domain)));
    [self discard];
    carryingNetwork=NO;
    replacingLens=NO;
    if(costly && !guard.permitted)return; // Unrelated new stream now waits at the gate.
    [self beginAsset:[self streamAsset:url] request:msg saved:saved];
}
- (void)playLocal:(NSDictionary*)input {
    NSString *key=input[@"key"];
    NSNumber *request=input[@"id"];
    if(!numberValue(request) || [request integerValue]<=0)return;
    if(archive.busy || sceneInactive || clearing || !expanded ||
       !numberValue(input[@"lens"]) || !numberValue(input[@"ru"])){
        [self emit:@"streamError" value:request];return;
    }
    AVURLAsset *asset=[archive playbackAsset:key];
    if(!asset){[self emit:@"streamError" value:request];return;}
    [self discard];
    sourceKind=LocalImported;movieKey=key;
    NSNumber *time=[input[@"restart"] isEqual:@YES]?@0:[archive positionFor:key];
    NSDictionary *msg=@{@"id":request,@"localID":key,@"time":time,
        @"lens":@([input[@"lens"] boolValue]),@"ru":@([input[@"ru"] boolValue])};
    [self beginAsset:asset request:msg saved:nil];
}
- (void)beginAsset:(AVURLAsset*)asset request:(NSDictionary*)msg saved:(NSDictionary*)saved {
    recoveryOrigin=[saved[@"captured"] doubleValue];
    permissiveAsset=guard.session || (costly && guard.permitted);
    cellularAsset=guard.session || (guard.permitted && [link isEqualToString:@"cell"]);
    streamID = [msg[@"id"] integerValue];
    highestPlayerID=streamID;
    if(saved)[self answerResume:msg accepted:YES];
    policyEpoch++;policyPaused=NO;
    traffic=(StreamTraffic){0};policyBytes=-1;
    streamRequest=msg;
    checkpointPosition=-1;
    // Preserve a pending recovery until both dependent snapshots commit.
    if(sourceKind==RemoteHTTPS && libraryReady && storageReady && !acknowledgedCheckpoint)[self clearPlaybackCheckpoint];
    [self setPlaybackCheckpointEntry:msg[@"checkpoint"]];
    slowWiFi = [msg[@"wifi"] isEqualToString:@"adsl"];
    dataSaver=[msg[@"wifi"] isEqualToString:@"save"];
    double requested=numberValue(msg[@"preload"])?[msg[@"preload"] doubleValue]:0;
    double goal=0;
    if(!saved && !costly && !limited && !dataSaver && [link isEqualToString:@"wifi"] &&
       (requested==15 || requested==30 || requested==60 || requested==90))goal=requested;
    cellularLimit = positive([msg[@"limit"] doubleValue]);
    if(sourceKind==LocalImported)permissiveAsset=cellularAsset=NO;
    playback=[[KadrPlaybackSession alloc] initWithAsset:asset delegate:self
        position:saved?[saved[@"time"] doubleValue]:positive([msg[@"time"] doubleValue])
        restoring:saved!=nil duration:[saved[@"duration"] doubleValue] preload:goal
        paused:saved && (![saved[@"run"] boolValue] || sceneInactive)];
    transport=playback.player;
    AVPlayerItem *item=transport.currentItem;
    if(saved){
        [playback setSpeed:[saved[@"rate"] doubleValue]];
        quality=(CGSize){[saved[@"width"] doubleValue],[saved[@"height"] doubleValue]};
    }
    [self configurePlayer];
    playerRU=numberValue(msg[@"ru"]) && [msg[@"ru"] boolValue];
    BOOL useLens=numberValue(msg[@"lens"]) && [msg[@"lens"] boolValue];
    surface=KadrMakeSurface(useLens);
    if(![surface mount:self below:panelBackdrop player:transport generation:generation russian:playerRU
                 audio:playback.audioActive locked:[self startupLocked]]){
        [surface detachStartingPiP:NO];
        surface=useLens?KadrMakeSurface(NO):nil;
        if(![surface mount:self below:panelBackdrop player:transport generation:generation russian:playerRU
                     audio:playback.audioActive locked:[self startupLocked]]){
            [self stopPlayback];
            [self emit:@"streamError" value:msg[@"id"]];
            return;
        }
    }
    stage=surface.stage;lens=surface.lens;screen=surface.screen;lensPiP=surface.pip;
    if(lens)[self bindLensControls];
    [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(playerAppearanceChanged:)
        name:UIAccessibilityReduceTransparencyStatusDidChangeNotification object:nil];
    [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(playerAppearanceChanged:) name:UIAccessibilityVoiceOverStatusDidChangeNotification object:nil];
    [self attachControls];
    [self updatePlaybackAccess];
    if(saved){
        NSDictionary *alarm=saved[@"alarm"];
        if(lens && alarm[@"ticket"]){
            lensAlarm=@{@"id":@(streamID),@"ticket":alarm[@"ticket"],@"ask":alarm[@"ask"]};
            [self updatePlaybackAccess];
            [self emit:@"lensUsage" value:lensAlarm];
        }
        if([saved[@"deadline"] doubleValue]>0 || [saved[@"end"] boolValue])
            [self playerCommand:@{@"op":@"sleep",@"until":saved[@"deadline"],@"end":saved[@"end"]}];
    }
    if(lens)[lens.tap requireGestureRecognizerToFail:skipTap];
    [self.view setNeedsLayout];
    [self emit:@"pipSupport" value:@((BOOL)(playback.audioActive && [AVPictureInPictureController isPictureInPictureSupported]))];
    if(sourceKind==RemoteHTTPS)[self inspectVariants:asset];
    [self loadMediaSelection:asset item:item];
    [playback start];
}
#import "PlaybackCheckpoint.h"
// Hard background teardown remains the same for the paid/foreground-only
// guard. A retained transient site is closed here on actual background entry.
- (void)finishInactiveBrowserAccess {
    if(sourceKind==LocalImported || (guard.session && !guard.host))return;
    pathEpoch++;[browser invalidateCommands];
    if(guard.host){
        BOOL web=browser.site && !episodeDeadline && [guard freshFrame] &&
            allowed(browser.site.URL,guard.host) && [browser.site.URL.absoluteString isEqual:guard.page];
        if(web){
            // WKWebView has no general network-freeze API. Stop the old
            // document. The panel retains only an in-memory VOD point.
            [browser closeSite];generation++;
        }
        if(web || handoff){
            [guard parkGeneration:generation webSession:web?browser.webSession:0];
            [self performSelector:@selector(expireViewing:) withObject:@((NSInteger)generation) afterDelay:120];
        }else if(!episodeDeadline && storageReady && browser.site && !guard.frame && !guard.episode.length &&
                 [guard idleHome:browser.site.URL.absoluteString settings:KadrStoreRead(@"settings.json")
                         pending:[snapshots pending:@"settings.json"]]){
            // Closing an already loaded home is not a rejected open.
            // Revoke access now. The foreground panel can only request
            // its configured home again after the saved-policy checks.
            [self discard];
        }else [self endPolicyViewing];
    }else if(transport && (costly || permissiveAsset))[self suspendForPath];
    else if((browser.site || browser.waitingURL) && costly)[self discard];
}

// Existing callers (including disconnect and fixtures) use hard inactivity.
- (void)setSceneInactive:(BOOL)inactive {
    [self setSceneInactive:inactive holdingFreeSite:NO];
}
- (void)setSceneInactive:(BOOL)inactive holdingFreeSite:(BOOL)transient {
    if(transport && sceneInactive!=inactive){
        [playback resetTiming];
        [self invalidatePolicy];
    }
    if(sceneInactive==inactive){
        if(inactive && !transient && transientFreeSiteHeld){
            transientFreeSiteHeld=NO;
            [self finishInactiveBrowserAccess];
        }
        return;
    }
    [guard setInactive:inactive];
    transientFreeSiteHeld=NO;
    if(inactive){
        [self closeLensTracks];
        [self capturePosition];
        // Save play intent before sceneInactive inhibits playback. A saved
        // foreground preference never grants background AVURLAsset access.
        if(guard.host && transport && sourceKind==RemoteHTTPS)[self suspendForPath];
        sceneInactive=YES;
        [requests cancelResources];[requests finishUpdate:0];
        // Password autofill can deactivate an otherwise visible free Wi-Fi
        // site. Preserve only its already committed standard idle document;
        // no paid access, new opens, commands, or stream launches are enabled.
        // A paid path callback still discards it in updatePath: while inactive.
        if([guard canHoldFreeSite:transient online:online costly:costly wifi:[link isEqualToString:@"wifi"]] &&
            sourceKind!=LocalImported && browser.site && browser.hasCommittedDocument && !browser.privateMode &&
            !browser.waitingURL && !transport && !handoff && !episodeDeadline && !clearing &&
            !guard.frame && !guard.episode.length && allowed(browser.site.URL,guard.host) &&
            [browser.site.URL.absoluteString isEqual:guard.page]){
            pathEpoch++;[browser invalidateCommands];
            transientFreeSiteHeld=YES;
            return;
        }
        [self finishInactiveBrowserAccess];
    }else{
        sceneInactive=NO;
        if(!lens && lensOrigin && !handoff && !replacingLens)[self returnLensGeometry];
        if(guard.suspended)pathEpoch++;
    }
}
- (void)unlockStartup {
    [self updatePlaybackAccess];
    if(deferredRate){[playback setSpeed:(float)deferredRate];deferredRate=0;}
    if(deferredGestures){[self playerCommand:deferredGestures];deferredGestures=nil;}
    if(lens)[self updateLens];
    if(!playback.pausePending && !playback.preloadGoal && !lensAlarm && !mediaAlarm && !sceneInactive &&
       [self currentPlaybackAllowed] && (!sleepUntil || sleepUntil>[self milliseconds]))[playback play];
}
- (void)failResume {
    [playback pause];
    NSDictionary *failed=streamRequest;
    [self discard];
    if(ready)[self emit:@"resumeFailed" value:@(streamID)];
    else failedStreamRequest=failed;
}
- (void)failStream {
    NSDictionary *failed=streamRequest;
    [self discard];
    if(ready)[self emit:@"streamError" value:@(streamID)];
    else failedStreamRequest=failed;
}
- (void)sampleStream {
    AVPlayer *p = transport;
    AVPlayerItem *item = p.currentItem;
    if(!item)return;
    if(sourceKind==RemoteHTTPS && !online){
        // Only refresh local controls. No seek, network policy update or new load.
        if(lens && !sceneInactive)[self updateLens];
        return;
    }
    if(![self currentPlaybackAllowed])return;
    if(lens)[self updateLens];
    if(UIAccessibilityIsVoiceOverRunning()){
        if(lockShield && unlockPill.alpha<1)[self revealUnlock];
        if(wideActive && !lockShield && exitWide.alpha<1)[self setExitVisible:YES];
    }
    if(wideActive && playingWide!=(p.timeControlStatus==2)){
        playingWide=p.timeControlStatus==2;
        [self setExitVisible:YES];
    }
    [playback sampleInactive:sceneInactive display:surface.readyForDisplay
        allowPreload:online && !costly && !limited && !dataSaver && [link isEqualToString:@"wifi"]];
}
- (void)publishPosition:(double)pos duration:(double)duration buffer:(double)buffer {
    AVPlayer *p=transport;
    AVPlayerItem *item=p.currentItem;
    if(policyPaused!=(p.timeControlStatus==0)){
        policyPaused=p.timeControlStatus==0;
        [self invalidatePolicy];
    }
    if(sceneInactive || !ready)[self savePlaybackCheckpoint:pos duration:duration];
    // Keep time and buffer live, sample the full AVFoundation log every five ticks.
    if(sourceKind==LocalImported)[self captureMovie:NO];
    else if (logTicks==0) traffic=readTraffic(item);
    logTicks=(logTicks+1)%5;
    if(sceneInactive || !ready)return;
    [self emit:@"streamSample" value:@{@"id":@(streamID),@"buffer":@(positive(buffer)),@"epoch":@(policyEpoch),
        @"pos":@(pos),@"duration":@(duration),@"height":@(positive(item.presentationSize.height)),
        @"paused":@((BOOL)(p.timeControlStatus==0)),@"stalled":@((BOOL)(p.timeControlStatus==1)),
        @"bytes":measuredLogValue(traffic.hasEvent && !traffic.missingBytes,traffic.bytes),
        @"stalls":measuredLogValue(traffic.hasEvent && !traffic.missingStalls,traffic.stalls),
        @"rate":measuredLogValue(kadrCurrentRates(traffic,policyBytes),traffic.rate),
        @"peak":measuredLogValue(kadrCurrentRates(traffic,policyBytes),traffic.peak),
        @"targetSeconds":measuredLogValue(sourceKind==RemoteHTTPS && item!=nil,item.preferredForwardBufferDuration),
        @"sleepUntil":@(sleepUntil),@"sleepEnd":@(sleepEnd),@"speed":@((double)p.defaultRate),
        @"timing":[playback timing],
        @"quality":@(quality.height)}];
}

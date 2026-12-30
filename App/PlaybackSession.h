// Native playback, observers, quality and progress share a single lifetime.
- (void)stopPlayback {
    [self captureMovie:YES];
    sourceKind=RemoteHTTPS;movieKey=nil;
    [self clearMediaSelection];
    if(transport)[[NSNotificationCenter defaultCenter] removeObserver:self
        name:AVPlayerItemTimeJumpedNotification object:transport.currentItem];
    [streamTimer invalidate];
    streamTimer=nil;
    if(streamObserver){
        [transport removeTimeObserver:streamObserver];
        streamObserver=nil;
    }
    streamRequest=failedStreamRequest=nil;
    checkpointEntry=nil;
    initialSeekPending=NO;
    lastNativeSample=streamStarted=0;
    logTicks=0;manualGoal=bufferGoal=adaptiveCap=0;
    [networkNotice removeFromSuperview];networkNotice=nil;
    [self detachControls];
    if (wideActive) [self leaveWide];
    if (transport) {
        [[NSNotificationCenter defaultCenter] removeObserver:self name:UIAccessibilityVoiceOverStatusDidChangeNotification object:nil];
        [[NSNotificationCenter defaultCenter] removeObserver:self name:UIAccessibilityReduceTransparencyStatusDidChangeNotification object:nil];
        if(lens)[self unmountLens];
        screen.delegate=nil;
        [transport pause];
        [transport replaceCurrentItemWithPlayerItem:nil];
        screen.player = nil;
        transport=nil;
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
#import "PlaybackTransport.h"
- (void)answerResume:(NSDictionary*)msg accepted:(BOOL)accepted {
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
    carryingNetwork=guard.session && (saved || (site && [msg[@"fromPage"] isEqual:@YES] &&
        mediaNumber(msg[@"sourceSession"],webSession) && [domain isEqual:msg[@"siteHost"]] &&
        [guard.page isEqual:site.URL.absoluteString] && [guard.page isEqual:msg[@"pageURL"]] &&
        [guard.episode isEqual:msg[@"episode"]] && allowed(site.URL,domain)));
    [self discard];
    carryingNetwork=NO;
    replacingLens=NO;
    if(costly && !guard.permitted)return; // Unrelated new stream now waits at the gate.
    [self beginAsset:[self streamAsset:url] request:msg saved:saved];
}
- (void)playLocal:(NSDictionary*)input {
    NSString *key=input[@"key"];
    NSURL *file=validMovieID(key)?movies[key]:nil;
    NSNumber *request=input[@"id"];
    if(!numberValue(request) || [request integerValue]<=0)return;
    if(!file || movieBytes(file)<=0 || movieBusy || sceneInactive || clearing || !expanded ||
       !numberValue(input[@"lens"]) || !numberValue(input[@"ru"])){
        [self emit:@"streamError" value:request];return;
    }
    AVURLAsset *asset=ownedMovie(file);
    if(!asset){[self emit:@"streamError" value:request];return;}
    [self discard];
    sourceKind=LocalImported;movieKey=key;
    NSNumber *time=[input[@"restart"] isEqual:@YES]?@0:(movieTimes[key]?:@0);
    NSDictionary *msg=@{@"id":request,@"localID":key,@"time":time,
        @"lens":@([input[@"lens"] boolValue]),@"ru":@([input[@"ru"] boolValue])};
    [self beginAsset:asset request:msg saved:nil];
}
- (void)beginAsset:(AVURLAsset*)asset request:(NSDictionary*)msg saved:(NSDictionary*)saved {
    restoringVOD=saved!=nil;
    recoveryOrigin=[saved[@"captured"] doubleValue];
    permissiveAsset=guard.session || (costly && guard.permitted);
    cellularAsset=guard.session || (guard.permitted && [link isEqualToString:@"cell"]);
    streamID = [msg[@"id"] integerValue];
    if(saved)[self answerResume:msg accepted:YES];
    policyEpoch++;policyPaused=NO;
    traffic=(StreamTraffic){0};policyBytes=0;
    streamRequest=msg;
    streamStarted=[self milliseconds];
    metrics=beginMetrics(playbackClock());
    checkpointPosition=-1;
    // Preserve a pending recovery until both dependent snapshots commit.
    if(sourceKind==RemoteHTTPS && libraryReady && storageReady && !acknowledgedCheckpoint)[self clearPlaybackCheckpoint];
    [self setPlaybackCheckpointEntry:msg[@"checkpoint"]];
    startPosition = saved?[saved[@"time"] doubleValue]:positive([msg[@"time"] doubleValue]);
    resumeDuration=[saved[@"duration"] doubleValue];
    slowWiFi = [msg[@"wifi"] isEqualToString:@"adsl"];
    dataSaver=[msg[@"wifi"] isEqualToString:@"save"];
    double requested=numberValue(msg[@"preload"])?[msg[@"preload"] doubleValue]:0;
    if(!saved && !costly && !limited && !dataSaver && [link isEqualToString:@"wifi"] &&
       (requested==15 || requested==30 || requested==60 || requested==90))preloadGoal=requested;
    cellularLimit = positive([msg[@"limit"] doubleValue]);
    if(sourceKind==LocalImported)permissiveAsset=cellularAsset=NO;
    AVPlayerItem *item = [AVPlayerItem playerItemWithAsset:asset];
    AVAudioSession *session=[AVAudioSession sharedInstance];
    audioActive=[session setCategory:AVAudioSessionCategoryPlayback mode:AVAudioSessionModeMoviePlayback
                  options:0 error:0] && [session setActive:YES withOptions:0 error:0];
    transport=[AVPlayer playerWithPlayerItem:item];
    if(saved){
        transport.defaultRate=[saved[@"rate"] doubleValue];
        quality=(CGSize){[saved[@"width"] doubleValue],[saved[@"height"] doubleValue]};
    }
    [self configurePlayer];
    playerRU=numberValue(msg[@"ru"]) && [msg[@"ru"] boolValue];
    if(numberValue(msg[@"lens"]) && [msg[@"lens"] boolValue]){
        [self mountLens];
    }else{
        screen=[AVPlayerViewController new];
        screen.delegate=self;
        [self updatePlaybackAccess];
        if(![self startupLocked])screen.player=transport;
        [self addChildViewController:screen];
        stage=[[UIView alloc] initWithFrame:self.view.bounds];
        [self.view insertSubview:stage belowSubview:panel];
        [stage addSubview:screen.view];
    }
    [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(playerAppearanceChanged:)
        name:UIAccessibilityReduceTransparencyStatusDidChangeNotification object:nil];
    [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(playerAppearanceChanged:) name:UIAccessibilityVoiceOverStatusDidChangeNotification object:nil];
    [self attachControls:item];
    [self updatePlaybackAccess];
    if(saved){
        pausePending=![saved[@"run"] boolValue] || sceneInactive;
        NSDictionary *alarm=saved[@"alarm"];
        if(lens && alarm[@"ticket"]){
            lensAlarm=@{@"id":@(streamID),@"ticket":alarm[@"ticket"],@"ask":alarm[@"ask"]};
            lensPiP.canStartPictureInPictureAutomaticallyFromInline=NO;
            [self emit:@"lensUsage" value:lensAlarm];
        }
        if([saved[@"deadline"] doubleValue]>0 || [saved[@"end"] boolValue])
            [self playerCommand:@{@"op":@"sleep",@"until":saved[@"deadline"],@"end":saved[@"end"]}];
    }
    if(lens)[lens.tap requireGestureRecognizerToFail:skipTap];
    [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(playbackJumped:)
        name:AVPlayerItemTimeJumpedNotification object:item];
    [screen didMoveToParentViewController:self];
    [self.view setNeedsLayout];
    [self emit:@"pipSupport" value:@(audioActive && [AVPictureInPictureController isPictureInPictureSupported])];
    if(sourceKind==RemoteHTTPS)[self inspectVariants:asset];
    [self loadMediaSelection:asset item:item];
    __weak Cinema *weakSelf=self;
    const NSUInteger observerGeneration=generation;
    streamObserver=[transport addPeriodicTimeObserverForInterval:CMTimeMakeWithSeconds(1,600)
        queue:nil usingBlock:^(CMTime time){
        // A queued tick must not service a replacement item.
        Cinema *owner=weakSelf;
        if(owner && owner->generation==observerGeneration)[owner serviceStream];
    }];
    // The playback clock cannot advance during startup, pause or a stall.
    streamTimer=[NSTimer scheduledTimerWithTimeInterval:1 target:self
        selector:@selector(streamTimerFired:) userInfo:nil repeats:YES];
    if (!restoringVOD && startPosition < 1 && !preloadGoal) {
        [transport play];
        metricsSample(&metrics,playbackClock(),CMTimeGetSeconds(transport.currentTime),
                      transport.rate,transport.timeControlStatus,0,0,0,0);
    }
}
- (void)playbackJumped:(NSNotification*)note {
    // AVKit scrubbing also changes time. Notifications can arrive off the main thread.
    AVPlayerItem *item=note.object;
    dispatch_async(dispatch_get_main_queue(), ^{
        if(item && item==self->transport.currentItem){
            metricsSeek(&self->metrics);
            [self invalidatePolicy];
        }
    });
}
- (void)streamTimerFired:(NSTimer*)timer {
    if(timer==streamTimer)[self serviceStream];
}
- (void)serviceStream {
    const double now=playbackClock()*1000;
    if(!transport || now-lastNativeSample<850)return;
    lastNativeSample=now;
    [self sampleStream];
}
#import "PlaybackCheckpoint.h"
- (void)setSceneInactive:(BOOL)inactive {
    if(transport && sceneInactive!=inactive){
        metricsSeek(&metrics);
        [self invalidatePolicy];
    }
    if(sceneInactive==inactive)return;
    [guard setInactive:inactive];
    if(inactive){
        [self closeLensTracks];
        [self capturePosition];
        // Save play intent before sceneInactive inhibits playback. A saved
        // foreground preference never grants background AVURLAsset access.
        if(guard.host && transport && sourceKind==RemoteHTTPS)[self suspendForPath];
        sceneInactive=YES;
        [self cancelResources];[self finishUpdate:0];
        if(sourceKind==LocalImported || (guard.session && !guard.host))return;
        pathEpoch++;webCommands=nil;
        if(guard.host){
            BOOL web=site && !episodeDeadline && [guard freshFrame] &&
                allowed(site.URL,guard.host) && [site.URL.absoluteString isEqual:guard.page];
            if(web){
                // WKWebView has no general network-freeze API. Stop the old
                // document. The panel retains only an in-memory VOD point.
                [self closeSite];generation++;
            }
            if(web || handoff){
                [guard parkGeneration:generation webSession:web?webSession:0];
                [self performSelector:@selector(expireViewing:) withObject:@((NSInteger)generation) afterDelay:120];
            }else [self endPolicyViewing];
        }else if(transport && (costly || permissiveAsset))[self suspendForPath];
        else if((site || waitingURL) && costly)[self discard];
    }else{
        sceneInactive=NO;
        if(guard.suspended)pathEpoch++;
    }
}
- (void)unlockStartup {
    restoringVOD=NO;
    [self updatePlaybackAccess];
    if(screen && !screen.player)screen.player=transport;
    if(deferredRate){transport.defaultRate=(float)deferredRate;deferredRate=0;}
    if(deferredGestures){[self playerCommand:deferredGestures];deferredGestures=nil;}
    if(lens)[self updateLens];
    if(!pausePending && !preloadGoal && !lensAlarm && !mediaAlarm && !sceneInactive &&
       [self currentPlaybackAllowed] && (!sleepUntil || sleepUntil>[self milliseconds]))[transport play];
}
- (void)failResume {
    [transport pause];
    NSDictionary *failed=streamRequest;
    [self discard];
    if(ready)[self emit:@"resumeFailed" value:@(streamID)];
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
    if(sourceKind==LocalImported)[self observeLocalTrackSelection];
    if([self startupLocked] && p.rate!=0)[p pause];
    if(lens)[self updateLens];
    if(UIAccessibilityIsVoiceOverRunning()){
        if(lockShield && unlockPill.alpha<1)[self revealUnlock];
        if(wideActive && !lockShield && exitWide.alpha<1)[self setExitVisible:YES];
    }
    if(wideActive && playingWide!=(p.timeControlStatus==2)){
        playingWide=p.timeControlStatus==2;
        [self setExitVisible:YES];
    }
    if (item.status == 2 || kadrStartupExpired(item.status==1,initialSeekPending,[self milliseconds],streamStarted,seekStarted)) {
        NSDictionary *failed=streamRequest;
        [self discard];
        if(ready)[self emit:@"streamError" value:@(streamID)];
        else failedStreamRequest=failed;
        return;
    }
    // Observe a pending play request without publishing incomplete item data.
    if(item.status==0 && !restoringVOD && !initialSeekPending && startPosition<1 && !preloadGoal && !sceneInactive)
        metricsSample(&metrics,playbackClock(),CMTimeGetSeconds(p.currentTime),p.rate,
                      p.timeControlStatus,0,0,0,0);
    if (item.status != 1 || initialSeekPending) return;
    double duration = positive(CMTimeGetSeconds(item.duration));
    if (restoringVOD || startPosition >= 1) {
        const double target=startPosition;
        startPosition=0;
        if(restoringVOD && (!(duration>target) ||
            (resumeDuration>0 && __builtin_fabs(duration-resumeDuration)>0.5))){
            [self failResume];return;
        }
        if(restoringVOD && target>0 && ![self containsPoint:target item:item duration:duration]){
            // Ranges can arrive after readyToPlay. Do not play from zero while waiting.
            if(!item.seekableTimeRanges.count && [self milliseconds]-streamStarted<45000){
                startPosition=target;return;
            }
            [self failResume];return;
        }
        if((restoringVOD && target>0) || (!restoringVOD && duration>target+1)){
            resumeTarget=target;
            seekStarted=[self milliseconds];
            metricsSeek(&metrics);
            initialSeekPending=YES;
            __weak Cinema *weakSelf=self;
            const NSUInteger expectedGeneration=generation;
            [p seekToTime:CMTimeMakeWithSeconds(target,600)
                toleranceBefore:CMTimeMakeWithSeconds(0,600) toleranceAfter:CMTimeMakeWithSeconds(0,600) completionHandler:^(BOOL finished){
                dispatch_async(dispatch_get_main_queue(), ^{
                    Cinema *owner=weakSelf;
                    if(!owner || owner->generation!=expectedGeneration)return;
                    owner->initialSeekPending=NO;
                    double actual=CMTimeGetSeconds(owner->transport.currentTime);
                    if(!finished || !__builtin_isfinite(actual) || __builtin_fabs(actual-target)>0.5){
                        [owner failResume];return;
                    }
                    if(![owner currentPlaybackAllowed]){
                        owner->startPosition=target;return;
                    }
                    [owner unlockStartup];
                    [owner serviceStream];
                });
            }];
            return;
        }
        if(!restoringVOD){[self failResume];return;}
        [self unlockStartup];
    }
    double pos = CMTimeGetSeconds(p.currentTime), buffer = 0;
    if(!__builtin_isfinite(pos) || pos<0)return;
    NSArray *ranges = item.loadedTimeRanges;
    for (NSUInteger i=0; i<ranges.count; i++) {
        CMTimeRange r = [(NSValue*)ranges[i] CMTimeRangeValue];
        double begin = CMTimeGetSeconds(r.start), end = begin+CMTimeGetSeconds(r.duration);
        if (begin<=pos+0.05 && end>pos) { buffer = end-pos; break; }
    }
    if(preloadGoal){
        if(p.timeControlStatus!=0 || pausePending || !online || costly || limited || dataSaver ||
           ![link isEqualToString:@"wifi"] ||
           kadrPreloadDone(&preloadState,playbackClock(),buffer,preloadGoal,duration-pos))
            [self startBufferedVideo];
        else [self showPreload:buffer];
    }
    if(policyPaused!=(p.timeControlStatus==0)){
        policyPaused=p.timeControlStatus==0;
        [self invalidatePolicy];
    }
    if(!sceneInactive)metricsSample(&metrics,playbackClock(),pos,p.rate,p.timeControlStatus,lens?lens.video.readyForDisplay:screen.readyForDisplay,
                  preloadGoal>0,duration,(unsigned)positive(item.presentationSize.height));
    if(sceneInactive || !ready)[self savePlaybackCheckpoint:pos duration:duration];
    // Keep time and buffer live, sample the full AVFoundation log every five ticks.
    if(sourceKind==LocalImported)[self captureMovie:NO];
    else if (logTicks==0) traffic=readTraffic(item);
    logTicks=(logTicks+1)%5;
    if(sceneInactive || !ready)return;
    [self emit:@"streamSample" value:@{@"id":@(streamID),@"buffer":@(positive(buffer)),@"epoch":@(policyEpoch),
        @"pos":@(pos),@"duration":@(duration),@"height":@(positive(item.presentationSize.height)),
        @"paused":@(p.timeControlStatus==0),@"stalled":@(p.timeControlStatus==1),
        @"bytes":@(traffic.bytes),@"stalls":@(traffic.stalls),@"rate":@(traffic.bytes>policyBytes?traffic.rate:0),
        @"peak":@(traffic.bytes>policyBytes?traffic.peak:0),
        @"sleepUntil":@(sleepUntil),@"sleepEnd":@(sleepEnd),@"speed":@((double)p.defaultRate),
        @"timing":@{@"firstFrame":@(metrics.firstFrame),@"start":@(metrics.start),
            @"firstMovement":@(metrics.firstMovement),@"startupWait":@(metrics.startupWait),
            @"preload":@(metrics.preload),@"played":@(metrics.played),@"wait":@(metrics.wait),
            @"stops":@(metrics.stops),@"recovery":@(metrics.lastRecovery),
            @"networkRecovery":@(metrics.networkRecovery),@"changes":@(metrics.changes),
            @"missing":@(metrics.missing)},
        @"quality":@(quality.height)}];
}

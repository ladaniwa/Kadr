// Native playback, observers, quality and progress share a single lifetime.
- (void)stopPlayback {
    if(screen)[[NSNotificationCenter defaultCenter] removeObserver:self
        name:AVPlayerItemTimeJumpedNotification object:screen.player.currentItem];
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
    logTicks=0;manualGoal=bufferGoal=adaptiveCap=0;
    [networkNotice removeFromSuperview];networkNotice=nil;
    [self detachControls];
    if (wideActive) [self leaveWide];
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
- (void)invalidatePolicy {
    policyEpoch++;
    adaptiveCap=0;
    bufferGoal=manualGoal;
    policyBytes=traffic.bytes;
    [self configurePlayer];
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
    [self invalidatePolicy];
}
- (void)configurePlayer {
    AVPlayerItem *item = screen.player.currentItem;
    // A value of zero delegates the buffer duration to AVPlayer.
    item.preferredForwardBufferDuration = costly || limited ? 8 :
        ([link isEqualToString:@"wifi"] ? (bufferGoal>0?bufferGoal:(slowWiFi?45:0)) : 0);
    BOOL wifi=!costly && !limited && [link isEqualToString:@"wifi"];
    if(wifi && preloadGoal>item.preferredForwardBufferDuration)item.preferredForwardBufferDuration=preloadGoal;
    double cap=wifi && quality.height==0?adaptiveCap:0;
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
    // Keep alternative sources only in the live request used for panel recovery.
    NSArray *choices=msg[@"choices"];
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
    [self discard];
    streamID = [msg[@"id"] integerValue];
    policyEpoch++;policyPaused=NO;
    traffic=(StreamTraffic){0};policyBytes=0;
    streamRequest=msg;
    streamStarted=[self milliseconds];
    metrics=beginMetrics(playbackClock());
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
#ifdef KADR_SIM_TEST
    url=[[NSBundle mainBundle] URLForResource:@"fixture" withExtension:@"mp4"];
#endif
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
    [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(playbackJumped:)
        name:AVPlayerItemTimeJumpedNotification object:item];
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
- (void)playbackJumped:(NSNotification*)note {
    // AVKit scrubbing also changes time. Notifications can arrive off the main thread.
    AVPlayerItem *item=note.object;
    dispatch_async(dispatch_get_main_queue(), ^{
        if(item && item==self->screen.player.currentItem){
            metricsSeek(&self->metrics);
            [self invalidatePolicy];
        }
    });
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
    NSString *snapshot=pendingWrites[@"playback-position.json"] ?: readStore(@"playback-position.json");
    return snapshot.length<=4096?snapshot:nil;
}
- (void)reportPlaybackCheckpoint {
    NSString *snapshot=[self playbackCheckpoint];
    if(snapshot.length)[self emit:@"playbackPosition" value:snapshot];
}
- (void)clearPlaybackCheckpoint {
    acknowledgedCheckpoint=nil;
    [self storeSnapshot:@"" file:@"playback-position.json"];
}
- (void)savePlaybackCheckpoint:(double)position duration:(double)duration {
    if(!checkpointEntry || duration<=0 || duration<position)return;
    if(position==0 ? checkpointPosition==0 : __builtin_fabs(checkpointPosition-position)<5)return;
    NSMutableDictionary *snapshot=[NSMutableDictionary dictionaryWithDictionary:checkpointEntry];
    snapshot[@"pos"]=@(position);
    snapshot[@"duration"]=@(duration);
    snapshot[@"time"]=@([self milliseconds]);
    NSData *data=[NSJSONSerialization dataWithJSONObject:snapshot options:0 error:0];
    if(!data)return;
    acknowledgedCheckpoint=nil;
    NSString *snapshotJSON=[[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    if(snapshotJSON && [self storeSnapshot:snapshotJSON file:@"playback-position.json"])checkpointPosition=position;
}
- (void)setSceneInactive:(BOOL)inactive {
    if(screen && sceneInactive!=inactive)[self invalidatePolicy];
    sceneInactive=inactive;
    if(inactive)[self capturePosition];
}
- (void)sampleStream {
    AVPlayer *p = screen.player;
    AVPlayerItem *item = p.currentItem;
    if (!item) return;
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
    if (item.status != 1 || initialSeekPending) return;
    double duration = positive(CMTimeGetSeconds(item.duration));
    if (startPosition >= 1) {
        const double target=startPosition;
        startPosition=0;
        if(duration>target+1){
            seekStarted=[self milliseconds];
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
    metricsSample(&metrics,playbackClock(),pos,p.rate,p.timeControlStatus,screen.readyForDisplay,
                  preloadGoal>0,duration,(unsigned)positive(item.presentationSize.height));
    if(sceneInactive || !ready)[self savePlaybackCheckpoint:pos duration:duration];
    // Keep time and buffer live, sample the full AVFoundation log every five ticks.
    if (logTicks==0) traffic=readTraffic(item);
    logTicks=(logTicks+1)%5;
    if(sceneInactive || !ready)return;
    [self emit:@"streamSample" value:@{@"id":@(streamID),@"buffer":@(positive(buffer)),@"epoch":@(policyEpoch),
        @"pos":@(pos),@"duration":@(duration),@"height":@(positive(item.presentationSize.height)),
        @"paused":@(p.timeControlStatus==0),@"stalled":@(p.timeControlStatus==1),
        @"bytes":@(traffic.bytes),@"stalls":@(traffic.stalls),@"rate":@(traffic.bytes>policyBytes?traffic.rate:0),
        @"peak":@(traffic.bytes>policyBytes?traffic.peak:0),
        @"sleepUntil":@(sleepUntil),@"sleepEnd":@(sleepEnd),@"speed":@((double)p.defaultRate),
        @"timing":@{@"firstFrame":@(metrics.firstFrame),@"start":@(metrics.start),
            @"preload":@(metrics.preload),@"played":@(metrics.played),@"wait":@(metrics.wait),
            @"stops":@(metrics.stops),@"recovery":@(metrics.lastRecovery),
            @"networkRecovery":@(metrics.networkRecovery),@"changes":@(metrics.changes),
            @"missing":@(metrics.missing)},
        @"quality":@(quality.height)}];
}

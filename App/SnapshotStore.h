// Initial reads keep the synchronous startup path. Subsequent writes run off the main thread.
- (void)consumeAcknowledgedPosition {
    if(storageReady && libraryReady && !clearing && !sceneInactive && !pendingWrites[@"settings.json"] && !pendingWrites[@"library.json"] &&
       acknowledgedCheckpoint && [[self playbackCheckpoint] isEqualToString:acknowledgedCheckpoint]){
        [self clearPlaybackCheckpoint];
        checkpointPosition=-1;
    }
}
- (NSOperationQueue*)snapshotWriter {
    if(!writer){
        writer=[NSOperationQueue new];
        writer.maxConcurrentOperationCount=1;
    }
    return writer;
}
// Main queue only. Keep the newest snapshot until its own write succeeds.
- (void)drainSnapshot:(NSString*)name {
    NSString *data=pendingWrites[name];
    if(clearing || !data || activeWrites[name] || ![UIApplication sharedApplication].protectedDataAvailable)return;
    if(!activeWrites)activeWrites=[NSMutableDictionary new];
    activeWrites[name]=data;
    [[self snapshotWriter] addOperationWithBlock:^{
        BOOL saved=writeSnapshot(name,data);
        dispatch_async(dispatch_get_main_queue(),^{
            [self->activeWrites removeObjectForKey:name];
            BOOL latest=[data isEqualToString:self->pendingWrites[name]];
            switch(kadrWriteResult(self->clearing,latest,saved)){
                case WriteDiscard: [self finishClearWhenIdle];return;
                case WriteNext: [self drainSnapshot:name];return;
                case WriteComplete:
                    [self->pendingWrites removeObjectForKey:name];
                    [self consumeAcknowledgedPosition];
                    break;
                case WriteRetryLater:
                    if(![UIApplication sharedApplication].protectedDataAvailable)return;
                    if(![name isEqualToString:@"keychain"])[self emit:@"storageError" value:nil];
                    break;
            }
            if([name isEqualToString:@"keychain"])[self emit:@"backupResult" value:@(saved)];
        });
    }];
}
- (BOOL)storeSnapshot:(NSString*)data file:(NSString*)name {
    if(clearing || !data)return NO;
    if(!pendingWrites)pendingWrites=[NSMutableDictionary new];
    pendingWrites[name]=data;
    [self drainSnapshot:name];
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
    if(clearing){ready=NO;return;}
    [self loadMeterPolicy];
    preferencesFile=settingsURL();
    NSUserDefaults *defaults=[NSUserDefaults standardUserDefaults];
    BOOL exists=pendingWrites[@"settings.json"]!=nil || (preferencesFile && [[NSFileManager defaultManager] fileExistsAtPath:preferencesFile.path]);
    NSString *legacy=[defaults stringForKey:@"preferences"];
    NSString *saved=pendingWrites[@"settings.json"] ?: (exists?readStore(@"settings.json"):legacy);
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
    NSString *learning=pendingWrites[@"learning.json"] ?: readStore(@"learning.json");
    NSString *updatePrefs=pendingWrites[@"updates.json"] ?: readStore(@"updates.json");
    learningReady=kadrLearningReady(learning!=nil,learning.length);
    updatesReady=updatePrefs!=nil;
    libraryReady=library!=nil && libraryCopy!=nil;
    for(int i=0;i<2;i++){
        NSString *raw=i?libraryCopy:library;
        if(!raw.length)continue;
        id root=[NSJSONSerialization JSONObjectWithData:[raw dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL];
        if(![root isKindOfClass:[NSDictionary class]] || !mediaNumber(root[@"v"],1))libraryReady=NO;
    }
    trafficReady=usage!=nil;
    [self emit:@"stores" value:@{@"library":library?:@"",@"mirrored":@(mirrored),@"playbackPosition":playbackPosition?:@"",
      @"libraryCopy":mirrored?@"":(libraryCopy?:@""),@"libraryUnavailable":(libraryReady ? @NO : @YES),@"learningUnavailable":@(!learningReady),@"learning":learningReady?learning:@"",@"traffic":usage?:@"",@"updates":updatePrefs?:@"{\"v\":1,\"auto\":false}"}];
    if((transport && streamRequest) || failedStreamRequest){
        NSMutableDictionary *state=[NSMutableDictionary dictionaryWithDictionary:streamRequest ?: failedStreamRequest];
        if(checkpointEntry)state[@"checkpoint"]=checkpointEntry;
        if(transport && startPosition<1 && !initialSeekPending){
            double current=CMTimeGetSeconds(transport.currentTime);
            if(__builtin_isfinite(current) && current>=0)state[@"time"]=@(current);
        }
        state[@"bytes"]=@(traffic.bytes);
        state[@"quality"]=@(quality.height);
        [self emit:@"streamRecovered" value:state];
    }
    [self reportMovies:@""];
    [self emit:@"init" value:saved];
    if(lensAlarm)[self emit:@"lensUsage" value:lensAlarm];
    if(failedStreamRequest){
        [self emit:@"streamError" value:failedStreamRequest[@"id"]];
        failedStreamRequest=nil;
    }
    if(transport){
        [self reportMediaSelection];
        if(resolutions)[self emit:@"variants" value:@{@"id":@(streamID),@"sizes":resolutions}];
        [self emit:@"pipSupport" value:@(audioActive && [AVPictureInPictureController isPictureInPictureSupported])];
        [self sampleStream];
    }
    [self emit:@"installation" value:@{@"bundle":[NSBundle mainBundle].bundleIdentifier,
        @"restored":@(restored),@"existing":@(exists || legacy!=nil)}];
    if (!storageReady || !trafficReady || !updatesReady || !learningReady) [self emit:@"storageError" value:nil];
    [self reportNetwork];
}
- (void)flushPendingWrites {
    if(clearing || ![UIApplication sharedApplication].protectedDataAvailable)return;
    [self retryMeterRevocation];
    NSArray *stores=@[@"settings.json",@"library.json",@"traffic.json",@"learning.json",@"updates.json",@"archive-times.json",@"archive-labels.json",@"archive-info.json",@"keychain",@"playback-position.json"];
    for(NSUInteger i=0;i<stores.count;i++)[self drainSnapshot:stores[i]];
    if(ready && !movieBusy && (!movieTimes || !movieLabels))[self reportMovies:@""];
    if(waitingForUnlock)[self initializePanel];
    else if(!sceneInactive){[self consumeAcknowledgedPosition];[self reportPlaybackCheckpoint];}
}
- (void)clearLocalData {
    if (clearing) return;
    if(![UIApplication sharedApplication].protectedDataAvailable){ [self emit:@"clearUnavailable" value:nil]; return; }
    clearing=YES;
    moviePicker.delegate=nil;moviePicker=nil;
    if(movieBusy){self.cancelMovie=YES;[movieCoordinator cancel];}
    [self stopMovieThumb];
    movies=movieTimes=movieLabels=movieInfo=nil;
    [pendingWrites removeAllObjects];
    acknowledgedCheckpoint=nil;
    [self cancelResources];
    [self finishUpdate:0];
    [self discard];
    networkSession=permission=NO;meterPolicy=(MeterPolicy){0};meterRevision++;policyViewingHost=nil;pathEpoch++;
    privateMode=zoomAllowed=NO;
    if(movieAsset)[self cancelMovieImport];else [self finishClearWhenIdle];
}
// Only the last outstanding completion can start deletion. No writes enter while clearing.
// Only the confirmed reset and the disposable simulator fixture call this primitive.
+ (void)purgeWebsiteData:(void (^)(void))done {
    [[WKWebsiteDataStore defaultDataStore] removeDataOfTypes:[WKWebsiteDataStore allWebsiteDataTypes]
        modifiedSince:[NSDate distantPast] completionHandler:done];
}
- (void)finishClearWhenIdle {
    if(movieBusy)return;
    if(!clearing || activeWrites.count)return;
    [[self snapshotWriter] addOperationWithBlock:^{
        NSArray *files=@[@"settings.json",@"library.json",@"library-copy.json",@"traffic.json",@"learning.json",@"updates.json",@"playback-position.json",@"archive-times.json",@"archive-labels.json",@"archive-info.json",@"metered-policy.json",@"ArchiveThumbs-v1",@"Archive-v1"];
        BOOL removed=YES;
        for(NSUInteger i=0;i<files.count;i++)if(!removeStore(files[i]))removed=NO;
        [[NSUserDefaults standardUserDefaults] removeObjectForKey:@"preferences"];
        BOOL backupRemoved=writeBackup(nil);
        dispatch_async(dispatch_get_main_queue(),^{
            [Cinema purgeWebsiteData:^{
                self->clearing=NO;
                self->libraryReady=removed;
                self->storageReady=removed;
                self->trafficReady=removed;
                self->updatesReady=removed;
                self->learningReady=removed;
                if(!self->ready){[self initializePanel];return;}
                [self emit:@"cleared" value:@(removed && backupRemoved)];
                [self reportMovies:@""];
                [self reportNetwork];
            }];
        });
    }];
}

// Initial reads keep the synchronous startup path. Subsequent writes run off the main thread.
- (void)consumeAcknowledgedPosition {
    if(storageReady && libraryReady && !clearing && !sceneInactive && ![snapshots pending:@"settings.json"] && ![snapshots pending:@"library.json"] &&
       acknowledgedCheckpoint && [[self playbackCheckpoint] isEqualToString:acknowledgedCheckpoint]){
        [self clearPlaybackCheckpoint];
        checkpointPosition=-1;
    }
}
- (BOOL)storeSnapshot:(NSString*)data file:(NSString*)name {
    return [snapshots storeSnapshot:data file:name];
}
- (void)initializePanel {
    // A clear completion or unlock can race the new document's handshake.
    if(!panelSession || !negotiated || clearing || ready)return;
    if(![UIApplication sharedApplication].protectedDataAvailable){
        waitingForUnlock=YES;
        return;
    }
    waitingForUnlock=NO;
    ready = YES;
    [self loadMeterPolicy];
    KadrStorePreferences preferences;
    NSString *saved=KadrStoreLoadPreferences([snapshots pending:@"settings.json"],&preferences);
    storageReady=preferences.ready;
    NSString *library=[snapshots pending:@"library.json"] ?: KadrStoreRead(@"library.json"), *usage=[snapshots pending:@"traffic.json"] ?: KadrStoreRead(@"traffic.json");
    NSString *playbackPosition=[self playbackCheckpoint];
    NSString *libraryCopy=KadrStoreRead(@"library-copy.json");
    BOOL mirrored=library.length && [library isEqualToString:libraryCopy];
    NSString *learning=[snapshots pending:@"learning.json"] ?: KadrStoreRead(@"learning.json");
    NSString *updatePrefs=[snapshots pending:@"updates.json"] ?: KadrStoreRead(@"updates.json");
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
      @"libraryCopy":mirrored?@"":(libraryCopy?:@""),@"libraryUnavailable":(libraryReady ? @NO : @YES),@"learningUnavailable":@((BOOL)(!learningReady)),@"learning":learningReady?learning:@"",@"traffic":usage?:@"",@"updates":updatePrefs?:@"{\"v\":1,\"auto\":false}"}];
    if((transport && streamRequest) || failedStreamRequest){
        NSMutableDictionary *state=[NSMutableDictionary dictionaryWithDictionary:streamRequest ?: failedStreamRequest];
        if(checkpointEntry)state[@"checkpoint"]=checkpointEntry;
        if(transport && playback.startPosition<1 && !playback.initialSeekPending){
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
        [self emit:@"pipSupport" value:@((BOOL)(playback.audioActive && [AVPictureInPictureController isPictureInPictureSupported]))];
        [self sampleStream];
    }
    [self emit:@"installation" value:@{@"officialInstall":@([[NSBundle mainBundle].bundleIdentifier isEqualToString:@"app.ladaniwa.kadr"]),
        @"settingsIssue":@((NSInteger)preferences.issue),@"restored":@(preferences.restored),@"existing":@(preferences.existing)}];
    if (!storageReady || !trafficReady || !updatesReady || !learningReady) [self emit:@"storageError" value:nil];
    [self reportNetwork];
}
- (void)flushPendingWrites {
    if(clearing || ![UIApplication sharedApplication].protectedDataAvailable)return;
    [self retryMeterRevocation];
    [snapshots flush];
    if(ready && !archive.busy && archive.needsReload)[self reportMovies:@""];
    if(waitingForUnlock)[self initializePanel];
    else if(!sceneInactive){[self consumeAcknowledgedPosition];[self reportPlaybackCheckpoint];}
}
- (void)clearLocalData {
    if (clearing) return;
    if(![UIApplication sharedApplication].protectedDataAvailable){ [self emit:@"clearUnavailable" value:nil]; return; }
    clearing=YES;
    moviePicker.delegate=nil;moviePicker=nil;
#ifndef KADR_CROSS
    [self invalidateSettingsTransfer];
#endif
    [snapshots beginClear];
    acknowledgedCheckpoint=nil;
    [requests cancelResources];
    [requests finishUpdate:0];
    [self discard];
    [guard clear];pathEpoch++;
    [browser forgetPrivateMode];zoomAllowed=NO;
    [archive beginClear];
    [self finishClearWhenIdle];
}
// Only the last outstanding completion can start deletion. No writes enter while clearing.
// Only the confirmed reset and the disposable simulator fixture call this primitive.
+ (void)purgeWebsiteData:(void (^)(void))done {
    [[WKWebsiteDataStore defaultDataStore] removeDataOfTypes:[WKWebsiteDataStore allWebsiteDataTypes]
        modifiedSince:[NSDate distantPast] completionHandler:done];
}
- (void)finishClearWhenIdle {
    if(archive.busy)return;
    if(!clearing)return;
    [snapshots deleteWhenIdle:^(BOOL removed,BOOL backupRemoved){
            [Cinema purgeWebsiteData:^{
                [self->archive endClear];
                [self->snapshots endClear];
                self->clearing=NO;
                [self retryMeterRevocation];
                self->libraryReady=removed;
                self->storageReady=removed;
                self->trafficReady=removed;
                self->updatesReady=removed;
                self->learningReady=removed;
                if(!self->ready){[self initializePanel];return;}
                [self emit:@"cleared" value:@((BOOL)(removed && backupRemoved && ![self->guard.status[@"revokePending"] boolValue]))];
                [self reportMovies:@""];
                [self reportNetwork];
            }];
    }];
}

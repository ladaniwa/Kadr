- (void)loadOwnedTrackNames:(AVURLAsset*)asset item:(AVPlayerItem*)item {
    if(sourceKind!=LocalImported || trackNameWork || localTrackReadStatus!=TrackReadIdle)return;
    NSURL *file=[archive ownedURL:movieKey],*root=KadrStoreURL(@"Archive-v1");
    localTrackReadStatus=TrackReadRegistry;
    if(!file || !root)return;
    localTrackReadStatus=TrackReadURL;
    // Compare canonical paths inside the own archive; URL spellings may differ
    // (e.g. percent-escaping or /var vs /private/var).
    if(!asset.URL.isFileURL || ![asset.URL.URLByResolvingSymlinksInPath.path
        isEqualToString:file.URLByResolvingSymlinksInPath.path])return;
    localTrackReadStatus=TrackReadReading;
    trackNameWork=[NSOperationQueue new];trackNameWork.maxConcurrentOperationCount=1;
    NSUInteger epoch=generation;
    __weak Cinema *weakSelf=self;
    __weak AVPlayerItem *weakItem=item;
    [trackNameWork addOperationWithBlock:^{
        TrackReadStatus status=TrackReadReading;
        NSArray *evidence=nil;
        NSDictionary *names=[KadrArchiveStore trackNamesAt:file root:root status:&status evidence:&evidence];
        // Only this owned asset is inspected, on the worker (not during playback
        // control updates). IDs tie native metadata to parsed container tracks.
        // A missing native track never authorizes an option through list order.
        if(status==TrackReadDone && evidence.count<=KADR_TRACK_NAME_MAX){
            NSArray *tracks=asset.tracks;
            if(tracks.count<=KADR_TRACK_NAME_MAX){
                NSMutableDictionary *signatures=[NSMutableDictionary new],*kinds=[NSMutableDictionary new];
                NSMutableSet *seen=[NSMutableSet new];
                unsigned nativeCounts[2]={0},parsedCounts[2]={0};
                BOOL duplicate=NO;
                for(NSDictionary *entry in evidence)parsedCounts[[entry[@"kind"] intValue]]++;
                for(AVAssetTrack *track in tracks){
                    NSString *type=track.mediaType;
                    int kind=[type isEqualToString:AVMediaTypeAudio]?0:
                        ([type isEqualToString:AVMediaTypeSubtitle] || [type isEqualToString:AVMediaTypeClosedCaption] ||
                         ([type isEqualToString:AVMediaTypeText] && [track hasMediaCharacteristic:AVMediaCharacteristicLegible]))?1:-1;
                    if(kind<0)continue;
                    nativeCounts[kind]++;
                    if(track.trackID<=0){duplicate=YES;continue;}
                    NSNumber *idKey=@(track.trackID);
                    if([seen containsObject:idKey]){duplicate=YES;continue;}
                    [seen addObject:idKey];kinds[idKey]=@(kind);
                    NSString *signature=assetTrackSignature(track);
                    if(signature)signatures[idKey]=signature;
                }
                NSMutableArray *scanned=[NSMutableArray new];
                for(NSDictionary *entry in evidence){
                    NSMutableDictionary *row=[entry mutableCopy];
                    int kind=[entry[@"kind"] intValue];
                    NSString *signature=signatures[entry[@"id"]];
                    if(!duplicate && nativeCounts[kind]==parsedCounts[kind] &&
                       [kinds[entry[@"id"]] isEqual:entry[@"kind"]] && signature)row[@"signature"]=signature;
                    [scanned addObject:row];
                }
                evidence=scanned;
            }
        }
        dispatch_async(dispatch_get_main_queue(), ^{
            Cinema *owner=weakSelf;
            if(![owner ownsMediaItem:weakItem epoch:epoch] || owner->sourceKind!=LocalImported)return;
            owner->trackNameWork=nil;
            owner->localTrackNamesByID=names;
            owner->localTrackReadStatus=status;owner->localTrackEvidence=evidence;
            if(owner->lens.trackOverlay)[owner refreshLensTracks];
        });
    }];
}
- (void)captureMovie:(BOOL)force {
    if(sourceKind!=LocalImported || !movieKey || clearing || !transport ||
       [self startupLocked] || transport.currentItem.status!=1)return;
    double pos=CMTimeGetSeconds(transport.currentTime), duration=CMTimeGetSeconds(transport.currentItem.duration);
    [archive captureKey:movieKey position:pos duration:duration force:force];
}
- (BOOL)archivePicking { return moviePicker!=nil; }
- (BOOL)archivePresenting { return self.presentedViewController!=nil; }
- (BOOL)archiveVisible { return !sceneInactive && expanded; }
- (NSString*)activeMovieKey { return movieKey; }
- (void)reportMovies:(NSString*)status { [archive reportMovies:status]; }
- (void)archiveCommand:(NSDictionary*)msg {
    if([msg[@"action"] isEqual:@"import"] && moviePicker && !self.presentedViewController && !archive.busy)
        moviePicker=nil;
    [archive archiveCommand:msg];
}
- (void)presentMoviePicker {
    // Providers may advertise only the parent movie type. Validate the
    // extension and container ourselves before publishing an owned copy.
    UTType *movie=[UTType typeWithIdentifier:@"public.movie"];
    if(!movie){[self reportMovies:@"picker"];return;}
    moviePicker=[[UIDocumentPickerViewController alloc] initForOpeningContentTypes:@[movie] asCopy:YES];
    if(!moviePicker){[self reportMovies:@"picker"];return;}
    moviePicker.allowsMultipleSelection=NO;
    moviePicker.delegate=self;
    [self presentViewController:moviePicker animated:YES completion:nil];
}
- (void)documentPickerWasCancelled:(UIDocumentPickerViewController*)picker {
    if(picker && picker==settingsPicker){
        [self cancelSettingsPicker];return;
    }
    if(picker && [retiredSettingsPickers containsObject:picker]){
        [retiredSettingsPickers removeObject:picker];return;
    }
    if(!picker || picker!=moviePicker)return;
    moviePicker=nil;[self reportMovies:@"cancel"];
}
- (void)documentPicker:(UIDocumentPickerViewController*)picker didPickDocumentsAtURLs:(NSArray*)urls {
    if(picker && picker==settingsPicker){
        [self receivedSettingsDocument:urls];return;
    }
    if(picker && [retiredSettingsPickers containsObject:picker]){
        [retiredSettingsPickers removeObject:picker];[self discardRetiredSettingsDocument:urls];return;
    }
    if(!picker || picker!=moviePicker)return;
    moviePicker=nil;
    NSURL *url=urls.count==1?urls[0]:nil;
    [archive importURL:url];
}
- (void)documentPicker:(UIDocumentPickerViewController*)picker didPickDocumentAtURL:(NSURL*)url {
    if(!url){[self documentPickerWasCancelled:picker];return;}
    [self documentPicker:picker didPickDocumentsAtURLs:@[url]];
}

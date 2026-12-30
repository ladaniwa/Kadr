// Registry = regular UUID.mp4 / UUID.mov files in the versioned private directory.
// External paths and bookmarks never survive the security-scoped read.
static NSURL *movieFolder(void) {
    NSURL *dir=KadrStoreURL(@"Archive-v1");
    if(!dir || ![[NSFileManager defaultManager] createDirectoryAtURL:dir withIntermediateDirectories:YES
        attributes:nil error:NULL])return nil;
    return dir;
}
static BOOL validMovieID(NSString *key) {
    return textValue(key,36) && key.length==36 && archiveID(key.UTF8String);
}
static BOOL movieExtension(NSString *ext) {
    return [ext isEqualToString:@"mp4"] || [ext isEqualToString:@"mov"];
}
static AVURLAsset *ownedMovie(NSURL *file) {
    if(!file.isFileURL)return nil;
    return [AVURLAsset URLAssetWithURL:file options:@{
        AVURLAssetReferenceRestrictionsKey:@((NSInteger)AVAssetReferenceRestrictionForbidAll),
        AVURLAssetAllowsCellularAccessKey:@NO,AVURLAssetAllowsExpensiveNetworkAccessKey:@NO}];
}
static NSInteger movieBytes(NSURL *file) {
    if(!file.isFileURL)return 0;
    NSDictionary *attr=[[NSFileManager defaultManager] attributesOfItemAtPath:file.path error:NULL];
    return [attr[NSFileType] isEqual:NSFileTypeRegular]?[attr[NSFileSize] integerValue]:0;
}
// The picker in copy mode grants a temporary copy. Only a canonical private
// temporary descendant, a regular file, and a single hard link may be moved or
// deleted. Other app-owned files can be read but are not moved or removed.
static BOOL movieUnder(NSURL *file,NSString *folder) {
    if(!file.isFileURL || !folder.length)return NO;
    NSURL *root=[NSURL fileURLWithPath:folder].URLByResolvingSymlinksInPath;
    return archiveDescendant(root.path.UTF8String,file.URLByResolvingSymlinksInPath.path.UTF8String);
}
static NSURL *privateMovie(NSURL *file,BOOL temporary) {
    if(!file.isFileURL)return nil;
    NSFileManager *fm=[NSFileManager defaultManager];
    NSDictionary *attr=[fm attributesOfItemAtPath:file.path error:NULL];
    if(![attr[NSFileType] isEqual:NSFileTypeRegular])return nil;
    NSURL *resolved=file.URLByResolvingSymlinksInPath;
    if(!movieUnder(resolved,NSHomeDirectory()))return nil;
    NSDictionary *resolvedAttr=[fm attributesOfItemAtPath:resolved.path error:NULL];
    if(![resolvedAttr[NSFileType] isEqual:NSFileTypeRegular])return nil;
    if(temporary && (!movieUnder(resolved,NSTemporaryDirectory()) ||
       [attr[NSFileReferenceCount] unsignedIntegerValue]!=1 ||
       [resolvedAttr[NSFileReferenceCount] unsignedIntegerValue]!=1))return nil;
    return resolved;
}
static void removeTemporaryMovie(NSURL *file) {
    NSURL *owned=privateMovie(file,YES);
    if(owned)[[NSFileManager defaultManager] removeItemAtURL:owned error:NULL];
}
static NSInteger movieFree(NSURL *folder) {
    NSDictionary *disk=[[NSFileManager defaultManager] attributesOfFileSystemForPath:folder.path error:NULL];
    NSInteger free=[disk[NSFileSystemFreeSize] integerValue];
    return free>0?free:0;
}
// Skip media payloads. Inspect at most 16 MiB of metadata and 4096 top-level boxes.
static BOOL movieStructure(NSFileHandle *input,NSUInteger total) {
    BOOL movie=NO,payload=NO;
    NSUInteger offset=0;
    for(int count=0;count<4096 && offset<total;count++){
        if(total-offset<8 || ![input seekToOffset:offset error:NULL])return NO;
        NSData *head=[input readDataUpToLength:8 error:NULL];
        if(head.length!=8)return NO;
        const unsigned char *p=head.bytes;
        NSUInteger size=archiveWord(p),header=8;
        unsigned tag=archiveWord(p+4);
        if(!count && tag!=0x66747970 && tag!=0x6d6f6f76 && tag!=0x6d646174 && tag!=0x77696465)return NO;
        if(size==1){
            NSData *large=[input readDataUpToLength:8 error:NULL];
            if(large.length!=8)return NO;
            const unsigned char *q=large.bytes;
            size=((NSUInteger)archiveWord(q)<<32)|archiveWord(q+4);header=16;
        }else if(!size)size=total-offset;
        if(size<header || size>total-offset)return NO;
        if(tag==0x6d6f6f76){
            if(movie || size<=header || size>16*1024*1024)return NO;
            NSData *data=[input readDataUpToLength:size-header error:NULL];
            if(data.length!=size-header || !localBoxes(data.bytes,(unsigned)data.length,0))return NO;
            movie=YES;
        }else if(tag==0x6d646174 && size>header)payload=YES;
        else if(tag==0x6d6f6f66 || tag==0x726d7261)return NO;
        offset+=size;
    }
    return offset==total && movie && payload;
}
static NSDictionary *ownedTrackNameTable(NSURL *file,NSURL *root,TrackReadStatus *status,NSArray **evidence) {
    NSURL *owned=privateMovie(file,NO);
    *status=TrackReadOwner;
    if(!owned || !root.isFileURL || !movieUnder(owned,root.path))return nil;
    *status=TrackReadFile;
    NSInteger total=movieBytes(owned);
    if(total<32 || (NSUInteger)total>KADR_MOVIE_LIMIT)return nil;
    *status=TrackReadOpen;
    NSFileHandle *input=[NSFileHandle fileHandleForReadingFromURL:owned error:NULL];
    if(!input)return nil;
    *status=TrackReadMoov;
    NSData *moov=nil;
    NSUInteger offset=0;
    for(unsigned count=0;count<4096 && offset<(NSUInteger)total;count++){
        if((NSUInteger)total-offset<8 || ![input seekToOffset:offset error:NULL])break;
        NSData *head=[input readDataUpToLength:8 error:NULL];
        if(head.length!=8)break;
        const unsigned char *p=head.bytes;NSUInteger size=trackWord(p),header=8;
        unsigned tag=trackWord(p+4);
        if(size==1){
            NSData *large=[input readDataUpToLength:8 error:NULL];
            if(large.length!=8)break;
            const unsigned char *q=large.bytes;
            size=((NSUInteger)trackWord(q)<<32)|trackWord(q+4);header=16;
        }else if(!size)size=(NSUInteger)total-offset;
        if(size<header || size>(NSUInteger)total-offset)break;
        if(tag==0x6d6f6f76){
            if(moov || size<=header || size>16*1024*1024)break;
            moov=[input readDataUpToLength:size-header error:NULL];
            if(moov.length!=size-header)break;
        }
        offset+=size;
    }
    [input closeAndReturnError:NULL];
    if(offset!=(NSUInteger)total || !moov || !localBoxes(moov.bytes,(unsigned)moov.length,0))return nil;
    *status=TrackReadBoxes;
    LocalTrackName rows[KADR_TRACK_NAME_MAX];unsigned count=0;
    if(!trackNames(moov.bytes,(unsigned)moov.length,rows,&count))return nil;
    NSMutableDictionary *result=[NSMutableDictionary new];
    NSMutableArray *diagnostic=[NSMutableArray new];
    for(unsigned i=0;i<count;i++){
        TrackBytes bytes=rows[i].name;
        NSString *title=bytes.p?[[NSString alloc] initWithBytes:bytes.p length:bytes.n
            encoding:rows[i].utf16?NSUTF16StringEncoding:NSUTF8StringEncoding]:nil;
        NSString *accepted=meaningfulTrackTitle(title,nil);
        result[@((NSInteger)rows[i].id)]=accepted?:@"";
        [diagnostic addObject:@{@"id":@((NSInteger)rows[i].id),@"source":@((NSInteger)rows[i].source),
            @"accepted":@(accepted!=nil),@"group":@((NSInteger)rows[i].alternateGroup)}];
    }
    *status=TrackReadDone;*evidence=diagnostic;
    return result;
}
- (void)loadOwnedTrackNames:(AVURLAsset*)asset item:(AVPlayerItem*)item {
    NSURL *file=movies[movieKey],*root=KadrStoreURL(@"Archive-v1");
    localTrackReadStatus=TrackReadRegistry;
    if(!file || !root)return;
    localTrackReadStatus=TrackReadURL;
    // Compare canonical paths inside the own archive; URL spellings may differ
    // (e.g. percent-escaping or /var vs /private/var).
    if(!asset.URL.isFileURL || ![asset.URL.URLByResolvingSymlinksInPath.path
        isEqualToString:file.URLByResolvingSymlinksInPath.path])return;
    localTrackReadStatus=TrackReadReading;
    trackNameWork=[NSOperationQueue new];trackNameWork.maxConcurrentOperationCount=1;
    localTrackInitial=YES;localTrackTarget=-1;
    NSUInteger epoch=generation;
    __weak Cinema *weakSelf=self;
    __weak AVPlayerItem *weakItem=item;
    [trackNameWork addOperationWithBlock:^{
        TrackReadStatus status=TrackReadReading;
        NSArray *evidence=nil;
        NSDictionary *names=ownedTrackNameTable(file,root,&status,&evidence);
        dispatch_async(dispatch_get_main_queue(), ^{
            Cinema *owner=weakSelf;
            if(![owner ownsMediaItem:weakItem epoch:epoch] || owner->sourceKind!=LocalImported)return;
            owner->trackNameWork=nil;
            owner->localTrackNamesByID=names;
            owner->localTrackReadStatus=status;owner->localTrackEvidence=evidence;
            owner->localTrackIDsByOption=[NSMutableDictionary new];
            [owner observeLocalTrackSelection];
            if(owner->trackDiagnosticVisible)[owner refreshLensTracks];
        });
    }];
}
static NSString *copyMovie(NSURL *from,NSURL *to,Cinema *owner) {
    NSFileManager *fm=[NSFileManager defaultManager];
    NSInteger size=movieBytes(from);
    if(size<32 || (NSUInteger)size>KADR_MOVIE_LIMIT)return @"size";
    NSURL *folder=movieFolder();
    if(!folder)return @"disk";
    NSDictionary *disk=[fm attributesOfFileSystemForPath:folder.path error:NULL];
    if(!archiveSpace(size,[disk[NSFileSystemFreeSize] integerValue]))return @"disk";
    NSFileHandle *input=[NSFileHandle fileHandleForReadingFromURL:from error:NULL];
    if(!input)return @"read";
    NSString *result=@"format";
    if(movieStructure(input,size) && [input seekToOffset:0 error:NULL]){
        result=@"disk";
        if([fm createFileAtPath:to.path contents:nil attributes:@{NSFileProtectionKey:NSFileProtectionCompleteUntilFirstUserAuthentication}]){
            NSFileHandle *out=[NSFileHandle fileHandleForWritingToURL:to error:NULL];
            NSInteger remaining=size;
            while(out && remaining>0 && !owner.cancelMovie){
                @autoreleasepool {
                    NSData *chunk=[input readDataUpToLength:remaining>1048576?1048576:remaining error:NULL];
                    if(!chunk.length){result=@"read";break;}
                    if(![out writeData:chunk error:NULL])break;
                    remaining-=chunk.length;
                }
            }
            if([out closeAndReturnError:NULL] && remaining==0 && movieBytes(to)==size)result=@"";
        }
    }
    [input closeAndReturnError:NULL];
    return result;
}
// System already staged this copy, so reuse it instead of requiring space
// for a second copy. Recheck ownership and protection before publishing.
static NSString *stageTemporaryMovie(NSURL *from,NSURL *to,Cinema *owner) {
    NSURL *owned=privateMovie(from,YES);
    if(!owned)return @"read";
    NSInteger size=movieBytes(owned);
    if(size<32 || (NSUInteger)size>KADR_MOVIE_LIMIT)return @"size";
    NSURL *folder=movieFolder();
    if(!folder || !archiveMoveSpace(size,movieFree(folder)))return @"disk";
    NSFileHandle *input=[NSFileHandle fileHandleForReadingFromURL:owned error:NULL];
    if(!input)return @"read";
    BOOL valid=movieStructure(input,size);
    [input closeAndReturnError:NULL];
    if(!valid)return @"format";
    if(owner.cancelMovie)return @"cancel";
    // A selected temp file can disappear before the move. Never fall through
    // to an external move or delete if the ownership check no longer succeeds.
    if(!privateMovie(owned,YES) || movieBytes(owned)!=size)return @"read";
    NSFileManager *fm=[NSFileManager defaultManager];
    if(![fm moveItemAtURL:owned toURL:to error:NULL])return @"disk";
    if(![fm setAttributes:@{NSFileProtectionKey:NSFileProtectionCompleteUntilFirstUserAuthentication}
             ofItemAtPath:to.path error:NULL] || movieBytes(to)!=size)return @"disk";
    return owner.cancelMovie?@"cancel":@"";
}
static BOOL archiveTitle(NSString *title) {
    if(!textValue(title,60))return NO;
    for(NSUInteger i=0;i<title.length;i++){
        unsigned c=[title characterAtIndex:i];
        if(c<32 || (c>=127 && c<=159) || c==47 || c==92 || c==58 ||
           (c>=0x2028 && c<=0x202e) || (c>=0x2066 && c<=0x2069))return NO;
    }
    return YES;
}
static NSMutableDictionary *validatedArchive(NSString *raw,BOOL labels) {
    if(!raw || raw.length>=32768)return nil;
    if(!raw.length)return [NSMutableDictionary new];
    NSDictionary *root=[NSJSONSerialization JSONObjectWithData:[raw dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL];
    if(![root isKindOfClass:[NSDictionary class]] || root.count!=2 || !mediaNumber(root[@"v"],1))return nil;
    NSDictionary *values=root[labels?@"labels":@"positions"];
    if(![values isKindOfClass:[NSDictionary class]] || values.count>128)return nil;
    NSArray *keys=values.allKeys;
    for(NSUInteger i=0;i<keys.count;i++){
        id value=values[keys[i]];
        if(!validMovieID(keys[i]))return nil;
        if(labels){
            if(![value isKindOfClass:[NSDictionary class]] || [value count]!=2 ||
               !archiveTitle(value[@"title"]))return nil;
            value=value[@"duration"];
        }
        if(!numberValue(value) || !archivePosition([value doubleValue]) ||
           !mediaNumber(value,[value doubleValue]))return nil;
    }
    return [NSMutableDictionary dictionaryWithDictionary:values];
}
#import "ArchiveDetails.h"
- (void)saveMovieLabels {
    if(!movieLabels || clearing)return;
    NSData *json=[NSJSONSerialization dataWithJSONObject:@{@"v":@1,@"labels":movieLabels} options:0 error:NULL];
    if(json)[self storeSnapshot:[[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] file:@"archive-labels.json"];
}
- (void)saveMovieTimes {
    if(!movieTimes || clearing)return;
    NSData *json=[NSJSONSerialization dataWithJSONObject:@{@"v":@1,@"positions":movieTimes} options:0 error:NULL];
    if(json)[self storeSnapshot:[[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] file:@"archive-times.json"];
}
- (void)captureMovie:(BOOL)force {
    if(sourceKind!=LocalImported || !movieTimes || !movieKey || clearing || !transport ||
       [self startupLocked] || transport.currentItem.status!=1)return;
    double pos=CMTimeGetSeconds(transport.currentTime), duration=CMTimeGetSeconds(transport.currentItem.duration);
    if(!(duration>0 && duration<31536000 && pos>=0 && pos<=duration))return;
    NSInteger next=pos+1>=duration?0:(NSInteger)pos,old=[movieTimes[movieKey] integerValue];
    if(old==next || (!force && next && __builtin_fabs((double)next-old)<5))return;
    movieTimes[movieKey]=@(next);
    [self saveMovieTimes];
}
- (void)reportMovies:(NSString*)status {
    BOOL unlocked=[UIApplication sharedApplication].protectedDataAvailable;
    NSURL *dir=unlocked?movieFolder():nil;
    NSFileManager *fm=[NSFileManager defaultManager];
    NSArray *names=dir?[fm contentsOfDirectoryAtPath:dir.path error:NULL]:nil;
    NSMutableArray *rows=[NSMutableArray new];
    movies=[NSMutableDictionary new];
    NSString *reason=!unlocked?@"A1":!dir?@"A2":!names?@"A3":@"";
    if(names && !movieTimes){
        NSString *raw=pendingWrites[@"archive-times.json"] ?: KadrStoreRead(@"archive-times.json");
        movieTimes=validatedArchive(raw,NO);
        if(!movieTimes)reason=raw?@"P2":@"P1";
    }
    if(names && !movieLabels){
        NSString *raw=pendingWrites[@"archive-labels.json"] ?: KadrStoreRead(@"archive-labels.json");
        movieLabels=validatedArchive(raw,YES);
        if(!movieLabels && !reason.length)reason=raw?@"L2":@"L1";
    }
    if(names && !movieInfo)movieInfo=validatedMovieInfo(pendingWrites[@"archive-info.json"] ?: KadrStoreRead(@"archive-info.json"));
    BOOL complete=names!=nil && names.count<=66;
    for(NSUInteger i=0;i<names.count && i<66;i++){
        NSString *name=names[i],*key=name.stringByDeletingPathExtension,*ext=name.pathExtension;
        NSURL *file=[dir URLByAppendingPathComponent:name];
        if(!movieBusy && ([name isEqual:@"pending.mp4"] || [name isEqual:@"pending.mov"])){
            [fm removeItemAtURL:file error:NULL];continue;
        }
        if([name isEqual:@"pending.mp4"] || [name isEqual:@"pending.mov"])continue;
        if(!validMovieID(key) || !movieExtension(ext) || movies[key] || rows.count>=64){complete=NO;continue;}
        NSInteger bytes=movieBytes(file);
        if(bytes<=0){complete=NO;continue;}
        movies[key]=file;
        [rows addObject:@{@"key":key,@"ext":ext,@"size":@(bytes),@"pos":movieTimes[key]?:@0,
            @"title":movieLabels[key][@"title"]?:@"",@"duration":movieLabels[key][@"duration"]?:@0,
            @"filename":movieInfo[key][@"filename"]?:@"",@"metadata":movieInfo[key][@"metadata"]?:@""}];
    }
    if(!complete){
        movieTimes=movieLabels=movieInfo=nil;
        if(!reason.length)reason=@"A4";
    }
    if(movieLabels){
        NSArray *keys=movieLabels.allKeys;
        for(NSUInteger i=0;i<keys.count;i++)if(!movies[keys[i]])[movieLabels removeObjectForKey:keys[i]];
    }
    if(movieTimes){
        NSArray *keys=movieTimes.allKeys;
        for(NSUInteger i=0;i<keys.count;i++)if(!movies[keys[i]])[movieTimes removeObjectForKey:keys[i]];
    }
    if(movieInfo){
        NSArray *keys=movieInfo.allKeys;
        for(NSUInteger i=0;i<keys.count;i++)if(!movies[keys[i]])[movieInfo removeObjectForKey:keys[i]];
    }
    if([status isEqual:@"scope"] || [status isEqual:@"picker"]){
        if(!reason.length)reason=[status isEqual:@"scope"]?@"F1":@"F2";
        status=@"read";
    }
    [self emit:@"archive" value:@{@"rows":rows,@"reason":reason,@"status":(!names || !movieTimes || !movieLabels)?@"read":status,
        @"busy":@(movieBusy),@"writable":(names && movieTimes && movieLabels ? @YES : @NO)}];
}
- (void)finishMovie:(NSString*)result {
    movieBusy=NO;movieAsset=nil;movieCoordinator=nil;movieQueue=nil;
    if(movieStage)[[NSFileManager defaultManager] removeItemAtURL:movieStage error:NULL];
    movieStage=nil;
    if(clearing)[self finishClearWhenIdle];else [self reportMovies:self.cancelMovie?@"cancel":result];
}
- (void)cancelMovieImport {
    self.cancelMovie=YES;
    [movieCoordinator cancel];
    if(movieAsset){[movieAsset cancelLoading];[self finishMovie:@"cancel"];}
}
- (void)movieTimeout:(NSNumber*)serial {
    if(movieBusy && mediaNumber(serial,movieSerial))[self cancelMovieImport];
}
- (void)documentPickerWasCancelled:(UIDocumentPickerViewController*)picker {
    if(!picker || picker!=moviePicker)return;
    moviePicker=nil;[self reportMovies:@"cancel"];
}
- (void)documentPicker:(UIDocumentPickerViewController*)picker didPickDocumentsAtURLs:(NSArray*)urls {
    if(!picker || picker!=moviePicker)return;
    moviePicker=nil;
    NSURL *url=urls.count==1?urls[0]:nil;
    NSURL *owned=privateMovie(url,NO), *temp=privateMovie(url,YES);
    NSString *ext=url.pathExtension.lowercaseString;
    if(clearing || movieBusy || !url.isFileURL || !movieExtension(ext)){
        if(temp)removeTemporaryMovie(temp);
        [self reportMovies:@"format"];return;
    }
    NSURL *dir=movieFolder();
    if(!dir){if(temp)removeTemporaryMovie(temp);[self reportMovies:@"read"];return;}
    BOOL scoped=!owned && [url startAccessingSecurityScopedResource];
    if(!owned && !scoped){[self reportMovies:@"scope"];return;}
    // Files may give a temporary copy with a different basename; retain only
    // the actual name the user-selected callback supplied, never its path.
    NSString *filename=archiveName(url.lastPathComponent);
    [self stopMovieThumb];
    self.cancelMovie=NO;movieBusy=YES;movieSerial++;
    [self performSelector:@selector(movieTimeout:) withObject:@((NSInteger)movieSerial) afterDelay:600];
    NSURL *stagingFile=[dir URLByAppendingPathComponent:[NSString stringWithFormat:@"pending.%@",ext]];
    movieStage=stagingFile;
    NSFileCoordinator *coordinator=scoped?[[NSFileCoordinator alloc] initWithFilePresenter:nil]:nil;
    movieCoordinator=coordinator;
    [self reportMovies:@"importing"];
    movieQueue=[NSOperationQueue new];
    [movieQueue addOperationWithBlock:^{
        __block NSString *error=@"read";
        if(temp){
            if(!self.cancelMovie)error=stageTemporaryMovie(temp,stagingFile,self);
            removeTemporaryMovie(temp);
        }else if(owned){
            if(!self.cancelMovie && privateMovie(owned,NO))error=copyMovie(owned,stagingFile,self);
        }else if(scoped){
            [coordinator coordinateReadingItemAtURL:url options:0 error:NULL byAccessor:^(NSURL *file){
                if(!self.cancelMovie)error=copyMovie(file,stagingFile,self);
            }];
            [url stopAccessingSecurityScopedResource];
        }
        dispatch_async(dispatch_get_main_queue(), ^{
            if(error.length || self.cancelMovie || self->clearing){[self finishMovie:error];return;}
            AVURLAsset *asset=ownedMovie(stagingFile);
            if(!asset){[self finishMovie:@"format"];return;}
            self->movieAsset=asset;
            NSArray *keys=@[@"playable",@"tracks",@"duration"];
            [asset loadValuesAsynchronouslyForKeys:keys completionHandler:^{
                dispatch_async(dispatch_get_main_queue(), ^{
                    if(self->movieAsset!=asset)return;
                    for(NSUInteger i=0;i<keys.count;i++){
                        if([asset statusOfValueForKey:keys[i] error:NULL]!=AVKeyValueStatusLoaded){
                            [self finishMovie:@"format"];return;
                        }
                    }
                    double seconds=CMTimeGetSeconds(asset.duration);
                    if(!asset.playable || ![asset tracksWithMediaType:AVMediaTypeVideo].count ||
                       !(seconds>0 && seconds<31536000)){[self finishMovie:@"format"];return;}
                    NSString *name=[NSString stringWithFormat:@"%@.%@",[NSUUID UUID].UUIDString,ext];
                    NSURL *target=[dir URLByAppendingPathComponent:name];
                    BOOL moved=!self.cancelMovie && !self->clearing &&
                        [[NSFileManager defaultManager] moveItemAtURL:stagingFile toURL:target error:NULL];
                    if(moved && self->movieLabels){
                        NSString *key=name.stringByDeletingPathExtension;
                        self->movieLabels[key]=@{@"title":@"",@"duration":@((NSInteger)seconds)};
                        [self saveMovieLabels];
                        if(self->movieInfo){
                            self->movieInfo[key]=@{@"filename":filename,@"metadata":@"",@"checked":@NO};
                            [self saveMovieInfo];
                        }
                    }
                    [self finishMovie:moved?@"added":@"disk"];
                });
            }];
        });
    }];
}
- (void)documentPicker:(UIDocumentPickerViewController*)picker didPickDocumentAtURL:(NSURL*)url {
    if(!url){[self documentPickerWasCancelled:picker];return;}
    [self documentPicker:picker didPickDocumentsAtURLs:@[url]];
}
- (void)archiveCommand:(NSDictionary*)msg {
    NSString *action=msg[@"action"],*key=msg[@"key"];
    if(!textValue(action,12) || clearing)return;
    if([action isEqual:@"list"]){[self reportMovies:@""];return;}
    if([action isEqual:@"thumbnail"]){[self requestMovieThumb:key];return;}
    if([action isEqual:@"cancel"] && movieBusy){[self cancelMovieImport];return;}
    if([action isEqual:@"import"] && moviePicker && !self.presentedViewController && !movieBusy)
        moviePicker=nil;
    if(movieBusy || moviePicker || sceneInactive || !expanded || ![UIApplication sharedApplication].protectedDataAvailable){
        [self reportMovies:@"read"];return;
    }
    if([action isEqual:@"import"]){
        if(!movieTimes || !movieLabels || !movies || movies.count>=64 || self.presentedViewController){[self reportMovies:@"limit"];return;}
        NSURL *folder=movieFolder();
        if(!folder || movieFree(folder)<KADR_DISK_RESERVE){[self reportMovies:@"disk"];return;}
        // Providers may advertise only the parent movie type. Validate the
        // extension and container ourselves before publishing an owned copy.
        UTType *movie=[UTType typeWithIdentifier:@"public.movie"];
        if(!movie){[self reportMovies:@"picker"];return;}
        moviePicker=[[UIDocumentPickerViewController alloc] initForOpeningContentTypes:@[movie] asCopy:YES];
        if(!moviePicker){[self reportMovies:@"picker"];return;}
        moviePicker.allowsMultipleSelection=NO;
        moviePicker.delegate=self;
        [self presentViewController:moviePicker animated:YES completion:nil];return;
    }
    if(!validMovieID(key) || !movies[key]){[self reportMovies:@"read"];return;}
    if(!movieLabels || !movieTimes){[self reportMovies:@"read"];return;}
    if([action isEqual:@"rename"]){
        NSString *title=msg[@"title"];
        if(!archiveTitle(title)){[self reportMovies:@"invalid"];return;}
        movieLabels[key]=@{@"title":title,@"duration":movieLabels[key][@"duration"]?:@0};
        [self saveMovieLabels];[self reportMovies:@""];return;
    }
    NSURL *file=movies[key];
    if([action isEqual:@"delete"] && [key isEqual:movieKey]){[self reportMovies:@"active"];return;}
    if([action isEqual:@"delete"] && movieTimes){
        if([movieThumbKey isEqual:key])[self stopMovieThumb];
        if(![[NSFileManager defaultManager] removeItemAtURL:file error:NULL]){[self reportMovies:@"read"];return;}
        NSURL *thumb=movieThumbURL(key,NO);
        if(thumb)[[NSFileManager defaultManager] removeItemAtURL:thumb error:NULL];
        if(movieInfo){[movieInfo removeObjectForKey:key];[self saveMovieInfo];}
        [movieLabels removeObjectForKey:key];[self saveMovieLabels];
        [movieTimes removeObjectForKey:key];[self saveMovieTimes];[self reportMovies:@"removed"];
    }
}

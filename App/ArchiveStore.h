// Registry = regular UUID.mp4 / UUID.mov files in the versioned private directory.
// No original name or bookmark survives the security-scoped read.
static NSURL *movieFolder(void) {
    NSURL *dir=localURL(@"Archive-v1");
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
    NSURL *dir=movieFolder();
    NSFileManager *fm=[NSFileManager defaultManager];
    NSArray *names=dir?[fm contentsOfDirectoryAtPath:dir.path error:NULL]:nil;
    NSMutableArray *rows=[NSMutableArray new];
    movies=[NSMutableDictionary new];
    if(!movieTimes){
        NSString *raw=pendingWrites[@"archive-times.json"] ?: readStore(@"archive-times.json");
        if(raw && !raw.length)movieTimes=[NSMutableDictionary new];
        else if(raw.length && raw.length<32768){
            id root=[NSJSONSerialization JSONObjectWithData:[raw dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL];
            if([root isKindOfClass:[NSDictionary class]] && mediaNumber(root[@"v"],1) &&
               [root[@"positions"] isKindOfClass:[NSDictionary class]] && [root[@"positions"] count]<=128)
                movieTimes=[NSMutableDictionary dictionaryWithDictionary:root[@"positions"]];
        }
    }
    for(NSUInteger i=0;i<names.count && rows.count<64;i++){
        NSString *name=names[i],*key=name.stringByDeletingPathExtension,*ext=name.pathExtension;
        NSURL *file=[dir URLByAppendingPathComponent:name];
        if(!movieBusy && ([name isEqual:@"pending.mp4"] || [name isEqual:@"pending.mov"])){
            [fm removeItemAtURL:file error:NULL];continue;
        }
        if(!validMovieID(key) || !movieExtension(ext))continue;
        NSInteger bytes=movieBytes(file);
        if(bytes<=0)continue;
        movies[key]=file;
        id value=movieTimes[key];
        if(value && (!numberValue(value) || [value doubleValue]<0 || [value doubleValue]>=31536000))movieTimes=nil;
        [rows addObject:@{@"key":key,@"ext":ext,@"size":@(bytes),@"pos":movieTimes[key]?:@0}];
    }
    [self emit:@"archive" value:@{@"rows":rows,@"status":(!names || !movieTimes)?@"read":status,
        @"busy":@(movieBusy),@"writable":(names && movieTimes ? @YES : @NO)}];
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
    if(picker!=moviePicker)return;
    moviePicker=nil;[self reportMovies:@"cancel"];
}
- (void)documentPicker:(UIDocumentPickerViewController*)picker didPickDocumentsAtURLs:(NSArray*)urls {
    if(picker!=moviePicker)return;
    moviePicker=nil;
    NSURL *url=urls.count==1?urls[0]:nil;
    NSString *ext=url.pathExtension.lowercaseString;
    if(clearing || movieBusy || !url.isFileURL || !movieExtension(ext)){[self reportMovies:@"format"];return;}
    NSURL *dir=movieFolder();
    if(!dir || ![url startAccessingSecurityScopedResource]){[self reportMovies:@"read"];return;}
    self.cancelMovie=NO;movieBusy=YES;movieSerial++;
    [self performSelector:@selector(movieTimeout:) withObject:@((NSInteger)movieSerial) afterDelay:600];
    NSURL *stagingFile=[dir URLByAppendingPathComponent:[NSString stringWithFormat:@"pending.%@",ext]];
    movieStage=stagingFile;
    NSFileCoordinator *coordinator=[[NSFileCoordinator alloc] initWithFilePresenter:nil];
    movieCoordinator=coordinator;
    [self reportMovies:@"importing"];
    movieQueue=[NSOperationQueue new];
    [movieQueue addOperationWithBlock:^{
        __block NSString *error=@"read";
        [coordinator coordinateReadingItemAtURL:url options:0 error:NULL byAccessor:^(NSURL *file){
            if(!self.cancelMovie)error=copyMovie(file,stagingFile,self);
        }];
        [url stopAccessingSecurityScopedResource];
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
                    [self finishMovie:moved?@"added":@"disk"];
                });
            }];
        });
    }];
}
- (void)archiveCommand:(NSDictionary*)msg {
    NSString *action=msg[@"action"],*key=msg[@"key"];
    if(!textValue(action,12) || clearing)return;
    if([action isEqual:@"list"]){[self reportMovies:@""];return;}
    if([action isEqual:@"cancel"] && movieBusy){[self cancelMovieImport];return;}
    if(movieBusy || moviePicker || sceneInactive || !expanded || ![UIApplication sharedApplication].protectedDataAvailable){
        [self reportMovies:@"read"];return;
    }
    if([action isEqual:@"import"]){
        if(!movieTimes || !movies || movies.count>=64 || self.presentedViewController){[self reportMovies:@"limit"];return;}
        moviePicker=[[UIDocumentPickerViewController alloc] initWithDocumentTypes:@[@"public.mpeg-4",@"com.apple.quicktime-movie"] inMode:UIDocumentPickerModeOpen];
        moviePicker.delegate=self;
        [self presentViewController:moviePicker animated:YES completion:nil];return;
    }
    if(!validMovieID(key) || !movies[key]){[self reportMovies:@"read"];return;}
    NSURL *file=movies[key];
    if([action isEqual:@"delete"] && [key isEqual:movieKey]){[self reportMovies:@"active"];return;}
    if([action isEqual:@"delete"] && movieTimes){
        if(![[NSFileManager defaultManager] removeItemAtURL:file error:NULL]){[self reportMovies:@"read"];return;}
        [movieTimes removeObjectForKey:key];[self saveMovieTimes];[self reportMovies:@"removed"];
    }
}

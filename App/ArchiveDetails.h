// Optional local-only display metadata, separate from custom labels and positions.
// A provider basename or embedded title is not a URL or a source capability.
static NSString *archiveName(id value) {
    if(!textValue(value,160) || ![value length])return @"";
    NSString *name=value, *lower=name.lowercaseString;
    if([lower containsString:@"http"] || [lower containsString:@"www."] ||
       [lower containsString:@"bearer "] || [lower containsString:@"ghp_"] ||
       [lower containsString:@"github_pat_"] || [lower hasPrefix:@"sk-"] ||
       [lower hasPrefix:@"eyj"])return @"";
    BOOL visible=NO;unsigned run=0;
    for(NSUInteger i=0;i<name.length;i++){
        unsigned c=[name characterAtIndex:i];
        if(c<32 || (c>=127 && c<=159) || c=='/' || c=='\\' || c==':' || c=='?' || c=='@' || c=='=' || c=='<' || c=='>' || c=='"' ||
           (c>=0x2028 && c<=0x202e) || (c>=0x2066 && c<=0x2069) || (c>=0x200b && c<=0x200f) || c==0xfeff)return @"";
        if(c>32)visible=YES;
        BOOL token=(c>='a' && c<='z') || (c>='A' && c<='Z') || (c>='0' && c<='9') || c=='_' || c=='-';
        run=token?run+1:0;
        if(run>48)return @"";
    }
    return visible?name:@"";
}
static NSMutableDictionary *validatedMovieInfo(NSString *raw) {
    if(!raw || raw.length>=32768)return nil;
    if(!raw.length)return [NSMutableDictionary new];
    NSDictionary *root=[NSJSONSerialization JSONObjectWithData:[raw dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL];
    if(![root isKindOfClass:[NSDictionary class]] || root.count!=2 || !mediaNumber(root[@"v"],1))return nil;
    NSDictionary *entries=root[@"info"];
    if(![entries isKindOfClass:[NSDictionary class]] || entries.count>64)return nil;
    NSArray *keys=entries.allKeys;
    for(NSUInteger i=0;i<keys.count;i++){
        id key=keys[i],value=entries[key];
        if(!validMovieID(key) || ![value isKindOfClass:[NSDictionary class]] || [value count]!=3 ||
           ![value[@"filename"] isKindOfClass:[NSString class]] || ![value[@"metadata"] isKindOfClass:[NSString class]] ||
           ![archiveName(value[@"filename"]) isEqual:value[@"filename"]] ||
           ![archiveName(value[@"metadata"]) isEqual:value[@"metadata"]] ||
           !numberValue(value[@"checked"]) || CFGetTypeID((__bridge CFTypeRef)value[@"checked"])!=CFBooleanGetTypeID())return nil;
    }
    return [NSMutableDictionary dictionaryWithDictionary:entries];
}
static NSURL *movieThumbURL(NSString *key,BOOL create) {
    if(!validMovieID(key))return nil;
    NSURL *folder=KadrStoreURL(@"ArchiveThumbs-v1");
    NSFileManager *fm=[NSFileManager defaultManager];
    if(!folder || (create && ![fm createDirectoryAtURL:folder
        withIntermediateDirectories:YES attributes:nil error:NULL]))return nil;
    NSDictionary *attrs=[fm attributesOfItemAtPath:folder.path error:NULL];
    if(![attrs[NSFileType] isEqual:NSFileTypeDirectory] || !movieUnder(folder,NSHomeDirectory()))return nil;
    return [folder URLByAppendingPathComponent:[NSString stringWithFormat:@"%@.jpg",key]];
}
#define KADR_THUMB_LIMIT 24576U
static BOOL validThumb(NSData *data) {
    if(data.length<4 || data.length>KADR_THUMB_LIMIT)return NO;
    return archiveJpeg(data.bytes,(unsigned)data.length);
}
static NSData *readMovieThumb(NSString *key) {
    NSURL *url=movieThumbURL(key,NO);
    NSInteger bytes=movieBytes(url);
    if(bytes<4 || bytes>KADR_THUMB_LIMIT)return nil;
    NSFileHandle *handle=[NSFileHandle fileHandleForReadingFromURL:url error:NULL];
    NSData *data=[handle readDataUpToLength:KADR_THUMB_LIMIT+1 error:NULL];
    [handle closeAndReturnError:NULL];
    return validThumb(data)?data:nil;
}
static NSData *encodeMovieThumb(CGImageRef frame) {
    if(!frame)return nil;
    UIImage *image=[UIImage imageWithCGImage:frame];
    CGSize size=image.size;
    if(!(size.width>0 && size.width<=320 && size.height>0 && size.height<=180))return nil;
    NSData *data=UIImageJPEGRepresentation(image,0.6);
    if(!validThumb(data))data=UIImageJPEGRepresentation(image,0.35);
    return validThumb(data)?data:nil;
}
- (void)saveMovieInfo {
    if(!movieInfo || clearing)return;
    NSData *json=[NSJSONSerialization dataWithJSONObject:@{@"v":@1,@"info":movieInfo} options:0 error:NULL];
    NSString *raw=json?[[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding]:nil;
    if(raw && raw.length<32768)[self storeSnapshot:raw file:@"archive-info.json"];
}
- (void)stopMovieThumb {
    movieThumbSerial++;
    [movieThumbGenerator cancelAllCGImageGeneration];
    [movieThumbAsset cancelLoading];
    [movieThumbWork cancelAllOperations];
    movieThumbGenerator=nil;movieThumbAsset=nil;movieThumbKey=nil;
}
- (void)emitMovieThumb:(NSString*)key data:(NSData*)data metadata:(NSString*)metadata {
    if(clearing || !validMovieID(key))return;
    [self emit:@"archive" value:@{@"thumb":key,@"jpeg":validThumb(data)?[data base64EncodedStringWithOptions:0]:@"",
        @"metadata":metadata?:@""}];
}
- (void)finishMovieThumb:(NSString*)key serial:(NSUInteger)serial data:(NSData*)image metadata:(NSString*)metadata {
    if(serial!=movieThumbSerial || ![movieThumbKey isEqual:key])return;
    [self stopMovieThumb];
    if(clearing || !movies[key] || ![UIApplication sharedApplication].protectedDataAvailable)return;
    if(validThumb(image)){
        NSURL *target=movieThumbURL(key,YES);
        if(target)[image writeToURL:target options:NSDataWritingAtomic|NSDataWritingFileProtectionComplete error:NULL];
    }
    [self emitMovieThumb:key data:image metadata:metadata];
}
- (void)movieThumbTimeout:(NSNumber*)serial {
    if(movieThumbKey && mediaNumber(serial,movieThumbSerial))
        [self finishMovieThumb:movieThumbKey serial:movieThumbSerial data:nil metadata:movieInfo[movieThumbKey][@"metadata"]];
}
- (void)requestMovieThumb:(NSString*)key {
    if(!validMovieID(key))return;
    NSURL *file=movies[key];
    if(clearing || sceneInactive || !expanded || movieBusy || moviePicker || !file ||
       ![UIApplication sharedApplication].protectedDataAvailable || movieThumbKey){
        [self emitMovieThumb:key data:nil metadata:movieInfo[key][@"metadata"]];return;
    }
    // Only the registry's canonical local copy can feed AVFoundation.
    NSURL *owned=privateMovie(file,NO), *folder=movieFolder();
    if(!owned || !folder || !movieUnder(owned,folder.path) || movieBytes(owned)<=0){
        [self emitMovieThumb:key data:nil metadata:@""];return;
    }
    NSData *cached=readMovieThumb(key);
    NSDictionary *info=movieInfo[key];
    if(cached && [info[@"checked"] isEqual:@YES]){[self emitMovieThumb:key data:cached metadata:info[@"metadata"]];return;}
    AVURLAsset *asset=ownedMovie(owned);
    if(!asset){[self emitMovieThumb:key data:nil metadata:@""];return;}
    movieThumbKey=key;movieThumbAsset=asset;NSUInteger serial=++movieThumbSerial;
    [self performSelector:@selector(movieThumbTimeout:) withObject:@((NSInteger)serial) afterDelay:20];
    if(!movieThumbWork){movieThumbWork=[NSOperationQueue new];movieThumbWork.maxConcurrentOperationCount=1;}
    NSOperationQueue *queue=movieThumbWork;
    __weak Cinema *weakSelf=self;
    [asset loadValuesAsynchronouslyForKeys:@[@"duration",@"commonMetadata"] completionHandler:^{
        dispatch_async(dispatch_get_main_queue(), ^{
            Cinema *current=weakSelf;
            if(!current || current->movieThumbSerial!=serial || current->movieThumbAsset!=asset)return;
            // One serialized metadata worker; timeout cancels queued work.
            [queue addOperationWithBlock:^{
            BOOL checked=[asset statusOfValueForKey:@"commonMetadata" error:NULL]==AVKeyValueStatusLoaded;
            NSString *metadata=@"";
            if(checked){
                NSArray *items=asset.commonMetadata;
                for(NSUInteger i=0;i<items.count && i<128;i++){
                    AVMetadataItem *item=items[i];
                    if([item.identifier isEqual:AVMetadataCommonIdentifierTitle]){
                        metadata=archiveName(item.stringValue);
                        if(metadata.length)break;
                    }
                }
            }
            double duration=[asset statusOfValueForKey:@"duration" error:NULL]==AVKeyValueStatusLoaded?
                CMTimeGetSeconds(asset.duration):0;
            dispatch_async(dispatch_get_main_queue(), ^{
                Cinema *owner=weakSelf;
                if(!owner || owner->movieThumbSerial!=serial || owner->movieThumbAsset!=asset ||
                   ![owner->movieThumbKey isEqual:key] || !owner->movies[key] || owner->clearing)return;
                NSString *title=checked?metadata:owner->movieInfo[key][@"metadata"];
                if(checked && owner->movieInfo){
                    owner->movieInfo[key]=@{@"filename":owner->movieInfo[key][@"filename"]?:@"",
                       @"metadata":metadata,@"checked":@YES};
                    [owner saveMovieInfo];
                }
                if(cached || !(duration>0 && duration<31536000)){
                    [owner finishMovieThumb:key serial:serial data:cached metadata:title];return;
                }
                AVAssetImageGenerator *generator=[[AVAssetImageGenerator alloc] initWithAsset:asset];
                owner->movieThumbGenerator=generator;
                generator.appliesPreferredTrackTransform=YES;
                generator.maximumSize=(CGSize){320,180};
                generator.requestedTimeToleranceBefore=generator.requestedTimeToleranceAfter=CMTimeMakeWithSeconds(0.5,600);
                CMTime time=CMTimeMakeWithSeconds(duration*0.1<5?duration*0.1:5,600);
                [generator generateCGImagesAsynchronouslyForTimes:@[[NSValue valueWithCMTime:time]]
                    completionHandler:^(CMTime requested,CGImageRef frame,CMTime actual,AVAssetImageGeneratorResult result,NSError *error){
                    NSData *image=result==AVAssetImageGeneratorSucceeded?encodeMovieThumb(frame):nil;
                    dispatch_async(dispatch_get_main_queue(), ^{
                        Cinema *current=weakSelf;
                        [current finishMovieThumb:key serial:serial data:image metadata:title];
                    });
                }];
            });
            }];
        });
    }];
}

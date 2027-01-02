#import "KadrArchiveStore.h"
#import "KadrStore.h"
#import "KadrValues.h"
#import "KadrTrackTitle.h"
#import "ArchiveRules.h"
#import <UIKit/UIKit.h>
#include <string.h>

#ifdef KADR_STORE_TEST
#define ARCHIVE_PRIVATE
#else
#define ARCHIVE_PRIVATE static
#endif
@interface KadrArchiveStore ()
#ifndef KADR_STORE_TEST
@property(atomic) BOOL cancelMovie;
#endif
- (void)reportMovies:(NSString*)status;
@end

// Registry = regular UUID.mp4 / UUID.mov files in the versioned private directory.
// External paths and bookmarks never survive the security-scoped read.
ARCHIVE_PRIVATE NSURL *movieFolder(void) {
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
ARCHIVE_PRIVATE NSInteger movieBytes(NSURL *file) {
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
ARCHIVE_PRIVATE NSURL *privateMovie(NSURL *file,BOOL temporary) {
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
ARCHIVE_PRIVATE void removeTemporaryMovie(NSURL *file) {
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
            @"accepted":@(accepted!=nil),@"group":@((NSInteger)rows[i].alternateGroup),@"kind":@((NSInteger)rows[i].kind)}];
    }
    *status=TrackReadDone;*evidence=diagnostic;
    return result;
}
ARCHIVE_PRIVATE NSString *copyMovie(NSURL *from,NSURL *to,KadrArchiveStore *owner) {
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
ARCHIVE_PRIVATE NSString *stageTemporaryMovie(NSURL *from,NSURL *to,KadrArchiveStore *owner) {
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
ARCHIVE_PRIVATE NSMutableDictionary *validatedArchive(NSString *raw,BOOL labels) {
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
// Optional local-only display metadata, separate from custom labels and positions.
// A provider basename or embedded title is not a URL or a source capability.
ARCHIVE_PRIVATE NSString *archiveName(id value) {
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
ARCHIVE_PRIVATE NSMutableDictionary *validatedMovieInfo(NSString *raw) {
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
ARCHIVE_PRIVATE BOOL validThumb(NSData *data) {
    if(data.length<4 || data.length>KADR_THUMB_LIMIT)return NO;
    return archiveJpeg(data.bytes,(unsigned)data.length);
}
ARCHIVE_PRIVATE NSData *readMovieThumb(NSString *key) {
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
@implementation KadrArchiveStore {
    __weak id<KadrArchiveHost> sink;
    KadrStore *snapshots;
    BOOL clearing;
    NSMutableDictionary *movies,*movieTimes,*movieLabels,*movieInfo;
    AVAssetImageGenerator *movieThumbGenerator;
    NSOperationQueue *movieThumbWork;
    AVURLAsset *movieThumbAsset;
    NSString *movieThumbKey;
    NSUInteger movieThumbSerial;
    NSFileCoordinator *movieCoordinator;
    NSOperationQueue *movieQueue;
    AVURLAsset *movieAsset;
    NSURL *movieStage;
    NSUInteger movieSerial;
    BOOL movieBusy;
}
- (instancetype)initWithStore:(KadrStore*)store host:(id<KadrArchiveHost>)host {
    if((self=[super init])){
        snapshots=store;
        sink=host;
    }
    return self;
}
- (BOOL)busy { return movieBusy; }
- (BOOL)needsReload { return !movieTimes || !movieLabels; }
- (NSNumber*)positionFor:(NSString*)key { return movieTimes[key] ?: @0; }
- (NSURL*)ownedURL:(NSString*)key {
    if(!validMovieID(key) || clearing)return nil;
    NSURL *file=privateMovie(movies[key],NO);
    // Validate the canonical location but keep the registry URL for AVFoundation.
    return file && movieUnder(file,movieFolder().path) && movieBytes(file)>0 ? movies[key] : nil;
}
- (AVURLAsset*)playbackAsset:(NSString*)key {
    if(movieBusy)return nil;
    return ownedMovie([self ownedURL:key]);
}
+ (NSDictionary*)trackNamesAt:(NSURL*)file root:(NSURL*)root status:(TrackReadStatus*)status evidence:(NSArray**)evidence {
    return ownedTrackNameTable(file,root,status,evidence);
}
#ifdef KADR_STORE_TEST
- (NSDictionary*)movies { return movies; }
- (NSDictionary*)movieTimes { return movieTimes; }
- (NSDictionary*)movieLabels { return movieLabels; }
- (NSMutableDictionary*)movieInfo { return movieInfo; }
- (NSString*)movieThumbKey { return movieThumbKey; }
- (void)dropIndexes { movieTimes=movieLabels=nil; }
#endif
- (void)saveMovieInfo {
    if(!movieInfo || clearing)return;
    NSData *json=[NSJSONSerialization dataWithJSONObject:@{@"v":@1,@"info":movieInfo} options:0 error:NULL];
    NSString *raw=json?[[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding]:nil;
    if(raw && raw.length<32768)[snapshots storeSnapshot:raw file:@"archive-info.json"];
}
- (void)stopMovieThumb {
    [NSObject cancelPreviousPerformRequestsWithTarget:self selector:@selector(movieThumbTimeout:) object:@((NSInteger)movieThumbSerial)];
    movieThumbSerial++;
    [movieThumbGenerator cancelAllCGImageGeneration];
    [movieThumbAsset cancelLoading];
    [movieThumbWork cancelAllOperations];
    movieThumbGenerator=nil;movieThumbAsset=nil;movieThumbKey=nil;
}
- (void)emitMovieThumb:(NSString*)key data:(NSData*)data metadata:(NSString*)metadata {
    if(clearing || !validMovieID(key))return;
    [sink emit:@"archive" value:@{@"thumb":key,@"jpeg":validThumb(data)?[data base64EncodedStringWithOptions:0]:@"",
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
    if(clearing || ![sink archiveVisible] || movieBusy || [sink archivePicking] || !file ||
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
    __weak KadrArchiveStore *weakSelf=self;
    [asset loadValuesAsynchronouslyForKeys:@[@"duration",@"commonMetadata"] completionHandler:^{
        dispatch_async(dispatch_get_main_queue(), ^{
            KadrArchiveStore *current=weakSelf;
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
                KadrArchiveStore *owner=weakSelf;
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
                        KadrArchiveStore *current=weakSelf;
                        [current finishMovieThumb:key serial:serial data:image metadata:title];
                    });
                }];
            });
            }];
        });
    }];
}
- (void)saveMovieLabels {
    if(!movieLabels || clearing)return;
    NSData *json=[NSJSONSerialization dataWithJSONObject:@{@"v":@1,@"labels":movieLabels} options:0 error:NULL];
    if(json)[snapshots storeSnapshot:[[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] file:@"archive-labels.json"];
}
- (void)saveMovieTimes {
    if(!movieTimes || clearing)return;
    NSData *json=[NSJSONSerialization dataWithJSONObject:@{@"v":@1,@"positions":movieTimes} options:0 error:NULL];
    if(json)[snapshots storeSnapshot:[[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] file:@"archive-times.json"];
}
- (void)captureKey:(NSString*)movieKey position:(double)pos duration:(double)duration force:(BOOL)force {
    if(!movieTimes || !movieKey || clearing)return;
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
        NSString *raw=[snapshots pending:@"archive-times.json"] ?: KadrStoreRead(@"archive-times.json");
        movieTimes=validatedArchive(raw,NO);
        if(!movieTimes)reason=raw?@"P2":@"P1";
    }
    if(names && !movieLabels){
        NSString *raw=[snapshots pending:@"archive-labels.json"] ?: KadrStoreRead(@"archive-labels.json");
        movieLabels=validatedArchive(raw,YES);
        if(!movieLabels && !reason.length)reason=raw?@"L2":@"L1";
    }
    if(names && !movieInfo)movieInfo=validatedMovieInfo([snapshots pending:@"archive-info.json"] ?: KadrStoreRead(@"archive-info.json"));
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
    [sink emit:@"archive" value:@{@"rows":rows,@"reason":reason,@"status":(!names || !movieTimes || !movieLabels)?@"read":status,
        @"busy":@(movieBusy),@"writable":(names && movieTimes && movieLabels ? @YES : @NO)}];
}
- (void)finishMovie:(NSString*)result {
    [NSObject cancelPreviousPerformRequestsWithTarget:self selector:@selector(movieTimeout:) object:@((NSInteger)movieSerial)];
    movieBusy=NO;movieAsset=nil;movieCoordinator=nil;movieQueue=nil;
    if(movieStage)[[NSFileManager defaultManager] removeItemAtURL:movieStage error:NULL];
    movieStage=nil;
    if(clearing)[sink finishClearWhenIdle];else [self reportMovies:self.cancelMovie?@"cancel":result];
}
- (void)cancelMovieImport {
    self.cancelMovie=YES;
    [movieCoordinator cancel];
    if(movieAsset){[movieAsset cancelLoading];[self finishMovie:@"cancel"];}
}
- (void)movieTimeout:(NSNumber*)serial {
    if(movieBusy && mediaNumber(serial,movieSerial))[self cancelMovieImport];
}
- (void)importURL:(NSURL*)url {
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
- (void)archiveCommand:(NSDictionary*)msg {
    NSString *action=msg[@"action"],*key=msg[@"key"];
    if(!textValue(action,12) || clearing)return;
    if([action isEqual:@"list"]){[self reportMovies:@""];return;}
    if([action isEqual:@"thumbnail"]){[self requestMovieThumb:key];return;}
    if([action isEqual:@"cancel"] && movieBusy){[self cancelMovieImport];return;}
    if(movieBusy || [sink archivePicking] || ![sink archiveVisible] || ![UIApplication sharedApplication].protectedDataAvailable){
        [self reportMovies:@"read"];return;
    }
    if([action isEqual:@"import"]){
        if(!movieTimes || !movieLabels || !movies || movies.count>=64 || [sink archivePresenting]){[self reportMovies:@"limit"];return;}
        NSURL *folder=movieFolder();
        if(!folder || movieFree(folder)<KADR_DISK_RESERVE){[self reportMovies:@"disk"];return;}
        [sink presentMoviePicker];return;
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
    if([action isEqual:@"delete"] && [key isEqual:[sink activeMovieKey]]){[self reportMovies:@"active"];return;}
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
- (void)beginClear {
    clearing=YES;
    [self stopMovieThumb];
    movies=movieTimes=movieLabels=movieInfo=nil;
    if(movieBusy)[self cancelMovieImport];
}
- (void)endClear { clearing=NO; }
@end

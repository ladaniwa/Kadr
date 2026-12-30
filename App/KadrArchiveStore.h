#pragma once
#ifndef KADR_CROSS
#import <AVFoundation/AVFoundation.h>
#endif
#import "TrackNames.h"
@class KadrStore;
@protocol KadrArchiveHost
- (void)emit:(NSString*)event value:(id)value;
- (void)finishClearWhenIdle;
- (BOOL)archivePicking;
- (BOOL)archivePresenting;
- (BOOL)archiveVisible;
- (NSString*)activeMovieKey;
- (void)presentMoviePicker;
@end

// Registry, mutations and commit decisions run on main. Only owned local
// assets with network access disabled are offered for playback.
@interface KadrArchiveStore : NSObject
- (instancetype)initWithStore:(KadrStore*)store host:(id<KadrArchiveHost>)host;
@property(nonatomic,readonly) BOOL busy,needsReload;
- (void)reportMovies:(NSString*)status;
- (void)archiveCommand:(NSDictionary*)msg;
- (void)importURL:(NSURL*)url;
- (void)captureKey:(NSString*)key position:(double)pos duration:(double)duration force:(BOOL)force;
- (AVURLAsset*)playbackAsset:(NSString*)key;
- (NSNumber*)positionFor:(NSString*)key;
- (NSURL*)ownedURL:(NSString*)key;
+ (NSDictionary*)trackNamesAt:(NSURL*)file root:(NSURL*)root status:(TrackReadStatus*)status evidence:(NSArray**)evidence;
- (void)beginClear;
- (void)endClear;
#ifdef KADR_STORE_TEST
@property(nonatomic,readonly) NSDictionary *movies,*movieTimes,*movieLabels;
@property(nonatomic,readonly) NSMutableDictionary *movieInfo;
@property(nonatomic,readonly) NSString *movieThumbKey;
@property(atomic) BOOL cancelMovie;
- (void)dropIndexes;
- (void)saveMovieInfo;
- (void)requestMovieThumb:(NSString*)key;
#endif
@end

#ifdef KADR_STORE_TEST
NSURL *movieFolder(void);
NSInteger movieBytes(NSURL *file);
NSURL *privateMovie(NSURL *file,BOOL temporary);
void removeTemporaryMovie(NSURL *file);
NSString *copyMovie(NSURL *from,NSURL *to,KadrArchiveStore *owner);
NSString *stageTemporaryMovie(NSURL *from,NSURL *to,KadrArchiveStore *owner);
NSMutableDictionary *validatedArchive(NSString *raw,BOOL labels);
NSString *archiveName(id value);
NSMutableDictionary *validatedMovieInfo(NSString *raw);
BOOL validThumb(NSData *data);
NSData *readMovieThumb(NSString *key);
#endif

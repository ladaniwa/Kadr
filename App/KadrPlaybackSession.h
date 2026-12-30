#pragma once
#ifdef KADR_CROSS
#if __has_include(<UIKit/UIKit.h>)
#error Use the iOS SDK when available
#endif
#import "../tools/Bindings.h"
#else
#import <AVFoundation/AVFoundation.h>
#import <AVFAudio/AVFAudio.h>
#endif

// Main queue. The delegate owns presentation, policy and persistence.
@protocol KadrPlaybackDelegate
- (BOOL)currentPlaybackAllowed;
- (void)sampleStream;
- (void)invalidatePolicy;
- (void)reachedEnd:(NSNotification*)event;
- (void)unlockStartup;
- (void)failResume;
- (void)failStream;
- (void)startBufferedVideo;
- (void)showPreload:(double)buffer;
- (void)publishPosition:(double)pos duration:(double)duration buffer:(double)buffer;
@end

// One instance per item. Only attach the player to rendering surfaces.
@interface KadrPlaybackSession : NSObject
@property(nonatomic,readonly) AVPlayer *player;
@property(nonatomic,readonly) BOOL observingTime, timerActive, observingInterruptions;
@property(nonatomic,readonly) BOOL pausePending;
@property(nonatomic,readonly) BOOL audioActive;
@property(nonatomic,readonly) BOOL restoringVOD;
@property(nonatomic,readonly) BOOL initialSeekPending;
@property(nonatomic,readonly) BOOL explicitSeekPending;
@property(nonatomic,readonly) double explicitSeekTarget;
@property(nonatomic,readonly) double startPosition;
@property(nonatomic,readonly) double streamStarted;
@property(nonatomic,readonly) double resumeDuration;
@property(nonatomic,readonly) double resumeTarget;
@property(nonatomic,readonly) double preloadGoal;
@property(nonatomic,readonly) NSUInteger generation;
- (instancetype)initWithAsset:(AVURLAsset*)asset delegate:(id<KadrPlaybackDelegate>)delegate
    position:(double)position restoring:(BOOL)restore duration:(double)duration preload:(double)goal paused:(BOOL)paused;
- (void)observeInterruptions:(void (^)(void))interrupted;
- (void)configureBuffer:(double)seconds peakRate:(double)cap resolution:(CGSize)quality;
- (void)start;
- (void)stop;
- (void)play;
- (void)pause;
- (void)seek:(double)target;
- (void)setSpeed:(float)rate;
- (void)setTemporaryRate:(float)rate;
- (void)cancelPreload;
- (void)resetTiming;
- (void)pathOnline:(BOOL)online;
- (NSDictionary*)timing;
- (BOOL)containsPoint:(double)pos item:(AVPlayerItem*)item duration:(double)duration;
- (void)sampleInactive:(BOOL)inactive display:(BOOL)display allowPreload:(BOOL)allow;
@end

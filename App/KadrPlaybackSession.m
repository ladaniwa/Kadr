#import "KadrPlaybackSession.h"
#import "PlaybackMetrics.h"
#import "PlaybackRules.h"

static double playbackClock(void) {
    return CMTimeGetSeconds(CMClockGetTime(CMClockGetHostTimeClock()));
}
static double positive(double n) { return __builtin_isfinite(n) && n>0?n:0; }

// NSTimer retains its target, so the run loop must never own the session.
@interface KadrPlaybackTick : NSObject
@property(nonatomic,weak) KadrPlaybackSession *owner;
- (void)tick:(NSTimer*)timer;
@end
@interface KadrPlaybackSession ()
- (void)streamTimerFired:(NSTimer*)timer;
@end
@implementation KadrPlaybackTick
- (void)tick:(NSTimer*)timer { [self.owner streamTimerFired:timer]; }
@end

@implementation KadrPlaybackSession {
    __weak id<KadrPlaybackDelegate> delegate;
    AVPlayer *transport;
    NSTimer *streamTimer;
    id streamObserver, interruptionToken;
    NSUInteger explicitSeekSerial, boostGeneration;
    __weak AVPlayerItem *boostItem;
    float priorRate;
    double lastNativeSample, streamStarted, seekStarted;
    KadrPreload preloadState;
    PlaybackMetrics metrics;
}
@synthesize player=transport, pausePending=pausePending;
@synthesize audioActive=audioActive;
@synthesize restoringVOD=restoringVOD;
@synthesize initialSeekPending=initialSeekPending;
@synthesize explicitSeekPending=explicitSeekPending;
@synthesize explicitSeekTarget=explicitSeekTarget;
@synthesize startPosition=startPosition;
@synthesize streamStarted=streamStarted;
@synthesize resumeDuration=resumeDuration;
@synthesize resumeTarget=resumeTarget;
@synthesize preloadGoal=preloadGoal;
@synthesize generation=generation;

- (instancetype)initWithAsset:(AVURLAsset*)asset delegate:(id<KadrPlaybackDelegate>)owner
    position:(double)position restoring:(BOOL)restore duration:(double)duration preload:(double)goal paused:(BOOL)paused {
    if(!(self=[super init]))return nil;
    static NSUInteger nextGeneration;
    generation=++nextGeneration;
    delegate=owner;
    pausePending=paused;
    startPosition=position;restoringVOD=restore;resumeDuration=duration;preloadGoal=goal;
    streamStarted=[self milliseconds];
    metrics=beginMetrics(playbackClock());
    AVPlayerItem *item = [AVPlayerItem playerItemWithAsset:asset];
    AVAudioSession *session=[AVAudioSession sharedInstance];
    audioActive=[session setCategory:AVAudioSessionCategoryPlayback mode:AVAudioSessionModeMoviePlayback
                  options:0 error:0] && [session setActive:YES withOptions:0 error:0];
    transport=[AVPlayer playerWithPlayerItem:item];
    return self;
}
- (BOOL)observingTime { return streamObserver!=nil; }
- (BOOL)timerActive { return streamTimer!=nil; }
- (void)stop {
    if(!transport)return;
    delegate=nil;
    generation=boostGeneration=0;boostItem=nil;priorRate=0;
    explicitSeekSerial++;
    initialSeekPending=explicitSeekPending=NO;
    [[NSNotificationCenter defaultCenter] removeObserver:self];
    if(interruptionToken)[[NSNotificationCenter defaultCenter] removeObserver:interruptionToken];
    interruptionToken=nil;
    [streamTimer invalidate];
    streamTimer=nil;
    if(streamObserver){
        [transport removeTimeObserver:streamObserver];
        streamObserver=nil;
    }
    [transport pause];
    [transport replaceCurrentItemWithPlayerItem:nil];
    transport=nil;
    if(audioActive){
        [[AVAudioSession sharedInstance] setActive:NO withOptions:1 error:0];
        audioActive=NO;
    }
}
- (void)dealloc { [self stop]; }
- (void)resetTiming { metricsSeek(&metrics); }
- (void)pathOnline:(BOOL)online { metricsPath(&metrics,playbackClock(),online); }
- (void)cancelPreload { preloadGoal=0;preloadState=(KadrPreload){0}; }
- (BOOL)canControlPlayback {
    return generation && transport.currentItem && [delegate currentPlaybackAllowed];
}
- (void)play {
    if(![self canControlPlayback])return;
    pausePending=NO;
    if(!restoringVOD && !initialSeekPending && startPosition<1 && !preloadGoal)[transport play];
}
- (void)pause { pausePending=YES;[transport pause];[self endBoost]; }
- (void)setSpeed:(float)rate {
    if(![self canControlPlayback])return;
    [self endBoost];
    transport.defaultRate=rate;
    if(transport.rate>0)transport.rate=rate;
}
- (BOOL)beginBoost {
    if(![self canControlPlayback] || boostGeneration || initialSeekPending || restoringVOD ||
       startPosition>=1 || preloadGoal || transport.timeControlStatus!=2 ||
       !(transport.rate>0 && transport.rate<2))return NO;
    priorRate=transport.rate;boostItem=transport.currentItem;boostGeneration=generation;
    transport.rate=2;
    return YES;
}
- (void)endBoost {
    BOOL owns=boostGeneration && boostGeneration==generation && boostItem && boostItem==transport.currentItem;
    float restore=priorRate;
    boostGeneration=0;boostItem=nil;priorRate=0;
    if(!owns)return;
    // While stalled, rate can already be zero with a pending play intent.
    // Denial must cancel that intent before examining the reported rate.
    // A positive rate assignment can resume playback. After a denial just
    // pause the retained item. The user's default speed was never changed.
    if(![self canControlPlayback]){pausePending=YES;[transport pause];return;}
    if(!pausePending && transport.rate==2)transport.rate=restore;
}
- (void)seek:(double)target {
    if(!transport || restoringVOD || initialSeekPending || startPosition>=1 || ![delegate currentPlaybackAllowed])return;
    metricsSeek(&metrics);
    [transport seekToTime:CMTimeMakeWithSeconds(target,600) completionHandler:[self trackSeek:target]];
}
// Track only seeks initiated here. AVKit does not expose a pending scrub destination.
- (void (^)(BOOL))trackSeek:(double)target {
    explicitSeekTarget=target;explicitSeekPending=YES;
    AVPlayerItem *item=transport.currentItem;
    NSUInteger serial=++explicitSeekSerial, epoch=generation;
    __weak KadrPlaybackSession *weakSelf=self;
    return ^(BOOL finished){
        dispatch_async(dispatch_get_main_queue(), ^{
            KadrPlaybackSession *owner=weakSelf;
            if(owner && owner->generation==epoch && owner->transport.currentItem==item && owner->explicitSeekSerial==serial)
                owner->explicitSeekPending=NO;
        });
    };
}
- (BOOL)containsPoint:(double)pos item:(AVPlayerItem*)item duration:(double)duration {
    NSArray *ranges=item.seekableTimeRanges;
    for(NSUInteger i=0;i<ranges.count;i++){
        CMTimeRange r=[(NSValue*)ranges[i] CMTimeRangeValue];
        double a=CMTimeGetSeconds(r.start);
        if(kadrVODPoint(pos,duration,a,a+CMTimeGetSeconds(r.duration)))return YES;
    }
    return NO;
}

- (void)reachedEnd:(NSNotification*)event {
    dispatch_async(dispatch_get_main_queue(), ^{
        if(self->transport && event.object==self->transport.currentItem)[self->delegate reachedEnd:event];
    });
}
- (void)configureBuffer:(double)seconds peakRate:(double)cap resolution:(CGSize)quality {
    AVPlayerItem *item=transport.currentItem;
    item.preferredForwardBufferDuration=seconds;
    item.preferredPeakBitRate=cap;
    item.preferredMaximumResolution=quality;
    item.preferredMaximumResolutionForExpensiveNetworks=quality;
}
- (BOOL)observingInterruptions { return interruptionToken!=nil; }
- (void)observeInterruptions:(void (^)(void))interrupted {
    if(!transport || interruptionToken)return;
    __weak KadrPlaybackSession *weakSelf=self;
    NSUInteger epoch=generation;
    interruptionToken=[[NSNotificationCenter defaultCenter] addObserverForName:AVAudioSessionInterruptionNotification
        object:[AVAudioSession sharedInstance] queue:[NSOperationQueue mainQueue] usingBlock:^(NSNotification *note){
            KadrPlaybackSession *owner=weakSelf;
            if(owner && owner->generation==epoch &&
               [note.userInfo[AVAudioSessionInterruptionTypeKey] integerValue]==AVAudioSessionInterruptionTypeBegan)
                interrupted();
        }];
}
- (void)start {
    if(!transport || streamTimer)return;
    AVPlayerItem *item=transport.currentItem;
    [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(reachedEnd:)
        name:AVPlayerItemDidPlayToEndTimeNotification object:item];
    [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(playbackJumped:)
        name:AVPlayerItemTimeJumpedNotification object:item];
    __weak KadrPlaybackSession *weakSelf=self;
    const NSUInteger observerGeneration=generation;
    streamObserver=[transport addPeriodicTimeObserverForInterval:CMTimeMakeWithSeconds(1,600)
        queue:nil usingBlock:^(CMTime time){
        // A queued tick must not service a replacement item.
        KadrPlaybackSession *owner=weakSelf;
        if(owner && owner->generation==observerGeneration && owner->transport.currentItem==item)[owner serviceStream];
    }];
    // The playback clock cannot advance during startup, pause or a stall.
    KadrPlaybackTick *tick=[KadrPlaybackTick new];
    tick.owner=self;
    streamTimer=[NSTimer scheduledTimerWithTimeInterval:1 target:tick
        selector:@selector(tick:) userInfo:nil repeats:YES];
    if (!pausePending && !restoringVOD && startPosition < 1 && !preloadGoal) {
        [self play];
        metricsSample(&metrics,playbackClock(),CMTimeGetSeconds(transport.currentTime),
                      transport.rate,transport.timeControlStatus,0,0,0,0);
    }
}
- (void)playbackJumped:(NSNotification*)note {
    // AVKit scrubbing also changes time. Notifications can arrive off the main thread.
    AVPlayerItem *item=note.object;
    dispatch_async(dispatch_get_main_queue(), ^{
        if(item && item==self->transport.currentItem){
            metricsSeek(&self->metrics);
            [self->delegate invalidatePolicy];
        }
    });
}
- (void)streamTimerFired:(NSTimer*)timer {
    if(timer==streamTimer)[self serviceStream];
}
- (void)serviceStream {
    const double now=playbackClock()*1000;
    if(!transport || now-lastNativeSample<850)return;
    lastNativeSample=now;
    [delegate sampleStream];
}

- (double)milliseconds { return [NSDate date].timeIntervalSince1970*1000; }
- (void)unlockStartup {
    restoringVOD=NO;
    [delegate unlockStartup];
}
- (void)failResume { [delegate failResume]; }
- (void)sampleInactive:(BOOL)sceneInactive display:(BOOL)display allowPreload:(BOOL)allow {
    AVPlayer *p = transport;
    AVPlayerItem *item = p.currentItem;
    if(!item || ![delegate currentPlaybackAllowed])return;
    if((restoringVOD || initialSeekPending || startPosition>=1) && p.rate!=0)[p pause];
    if (item.status == 2 || kadrStartupExpired(item.status==1,initialSeekPending,[self milliseconds],streamStarted,seekStarted)) {
        [delegate failStream];return;
    }
    // Observe a pending play request without publishing incomplete item data.
    if(item.status==0 && !restoringVOD && !initialSeekPending && startPosition<1 && !preloadGoal && !sceneInactive)
        metricsSample(&metrics,playbackClock(),CMTimeGetSeconds(p.currentTime),p.rate,
                      p.timeControlStatus,0,0,0,0);
    if (item.status != 1 || initialSeekPending) return;
    double duration = positive(CMTimeGetSeconds(item.duration));
    if (restoringVOD || startPosition >= 1) {
        const double target=startPosition;
        startPosition=0;
        if(restoringVOD && (!(duration>target) ||
            (resumeDuration>0 && __builtin_fabs(duration-resumeDuration)>0.5))){
            [self failResume];return;
        }
        if(restoringVOD && target>0 && ![self containsPoint:target item:item duration:duration]){
            // Ranges can arrive after readyToPlay. Do not play from zero while waiting.
            if(!item.seekableTimeRanges.count && [self milliseconds]-streamStarted<45000){
                startPosition=target;return;
            }
            [self failResume];return;
        }
        if((restoringVOD && target>0) || (!restoringVOD && duration>target+1)){
            resumeTarget=target;
            seekStarted=[self milliseconds];
            metricsSeek(&metrics);
            initialSeekPending=YES;
            __weak KadrPlaybackSession *weakSelf=self;
            const NSUInteger expectedGeneration=generation;
            [p seekToTime:CMTimeMakeWithSeconds(target,600)
                toleranceBefore:CMTimeMakeWithSeconds(0,600) toleranceAfter:CMTimeMakeWithSeconds(0,600) completionHandler:^(BOOL finished){
                dispatch_async(dispatch_get_main_queue(), ^{
                    KadrPlaybackSession *owner=weakSelf;
                    if(!owner || owner->generation!=expectedGeneration || owner->transport.currentItem!=item)return;
                    owner->initialSeekPending=NO;
                    double actual=CMTimeGetSeconds(owner->transport.currentTime);
                    if(!finished || !__builtin_isfinite(actual) || __builtin_fabs(actual-target)>0.5){
                        [owner failResume];return;
                    }
                    if(![owner->delegate currentPlaybackAllowed]){
                        owner->startPosition=target;return;
                    }
                    [owner unlockStartup];
                    [owner serviceStream];
                });
            }];
            return;
        }
        if(!restoringVOD){[self failResume];return;}
        [self unlockStartup];
        if(!transport)return;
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
        if(p.timeControlStatus!=0 || pausePending || !allow ||
           kadrPreloadDone(&preloadState,playbackClock(),buffer,preloadGoal,duration-pos))
            [delegate startBufferedVideo];
        else [delegate showPreload:buffer];
    }
    if(!sceneInactive)metricsSample(&metrics,playbackClock(),pos,p.rate,p.timeControlStatus,display,
                  preloadGoal>0,duration,(unsigned)positive(item.presentationSize.height));
    [delegate publishPosition:pos duration:duration buffer:buffer];
}
- (NSDictionary*)timing {
    return @{@"firstFrame":@(metrics.firstFrame),@"start":@(metrics.start),
            @"firstMovement":@(metrics.firstMovement),@"startupWait":@(metrics.startupWait),
            @"preload":@(metrics.preload),@"played":@(metrics.played),@"wait":@(metrics.wait),
            @"stops":@(metrics.stops),@"recovery":@(metrics.lastRecovery),
            @"networkRecovery":@(metrics.networkRecovery),@"changes":@(metrics.changes),
            @"missing":@(metrics.missing)};
}
@end

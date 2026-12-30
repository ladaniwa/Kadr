// One RAM-only, single-use ticket. Never send the request or the URL in a path event.
- (BOOL)containsPoint:(double)pos item:(AVPlayerItem*)item duration:(double)duration {
    NSArray *ranges=item.seekableTimeRanges;
    for(NSUInteger i=0;i<ranges.count;i++){
        CMTimeRange r=[(NSValue*)ranges[i] CMTimeRangeValue];
        double a=CMTimeGetSeconds(r.start);
        if(kadrVODPoint(pos,duration,a,a+CMTimeGetSeconds(r.duration)))return YES;
    }
    return NO;
}
- (void)suspendForPath {
    AVPlayerItem *item=transport.currentItem;
    if(!item || !streamRequest){[self discard];return;}
    BOOL pending=restoringVOD || initialSeekPending || startPosition>=1;
    double pos=initialSeekPending?resumeTarget:pending?startPosition:
        explicitSeekPending?explicitSeekTarget:CMTimeGetSeconds(transport.currentTime);
    double duration=positive(CMTimeGetSeconds(item.duration));
    BOOL valid=pending || (duration>0 && [self containsPoint:pos item:item duration:duration]);
    if(item.status==2 || !__builtin_isfinite(pos) || pos<0)valid=NO;
    BOOL run=kadrHandoffRun(transport.timeControlStatus,pending || preloadGoal>0,
        explicitSeekPending,pausePending,sceneInactive || mediaAlarm || lensAlarm!=nil,
        sleepUntil,[self milliseconds]);
    double rate=deferredRate>0?deferredRate:transport.defaultRate;
    if(transport.rate>=0.5 && transport.rate<=2 && heldRate<=0)rate=transport.rate;
    NSDictionary *saved=@{@"request":streamRequest,@"id":@(streamID),@"token":@((NSInteger)generation+1),
        @"captured":@(restoringVOD?recoveryOrigin:playbackClock()),
        @"valid":@(valid),@"time":@(valid?pos:0),@"duration":@(resumeDuration>0?resumeDuration:duration),
        @"run":@(run),@"rate":@(rate),@"alarm":lensAlarm ?: @{@"none":@1},
        @"deadline":@(sleepUntil),@"end":@(sleepEnd),@"width":@(quality.width),@"height":@(quality.height)};
    carryingNetwork=guard.session;
    replacingLens=lens && online && (!costly || guard.permitted) && valid;
    [self discard];
    replacingLens=carryingNetwork=NO;
    handoff=saved;
}
- (NSDictionary*)takeHandoff:(NSDictionary*)msg {
    NSDictionary *req=handoff[@"request"];
    if(!req || !numberValue(msg[@"resumeToken"]) || !numberValue(msg[@"previousID"]) ||
       [msg[@"resumeToken"] doubleValue]!=generation || [handoff[@"token"] doubleValue]!=generation ||
       [msg[@"previousID"] doubleValue]!=[handoff[@"id"] doubleValue] ||
       [msg[@"id"] doubleValue]!=[handoff[@"id"] doubleValue]+1 ||
       ![req[@"url"] isEqual:msg[@"url"]] || ![req[@"host"] isEqual:msg[@"host"]] ||
       ![(req[@"episode"] ?: @"") isEqual:(msg[@"episode"] ?: @"")] ||
       ![(req[@"pageURL"] ?: @"") isEqual:(msg[@"pageURL"] ?: @"")] ||
       [req[@"lens"] boolValue]!=[msg[@"lens"] boolValue])return nil;
    NSDictionary *saved=handoff;handoff=nil;
    if(!online || (costly && !guard.permitted) || !numberValue(msg[@"pathEpoch"]) ||
       [msg[@"pathEpoch"] doubleValue]!=pathEpoch ||
       !kadrTicketFresh(playbackClock(),[saved[@"captured"] doubleValue]))return nil;
    return saved;
}

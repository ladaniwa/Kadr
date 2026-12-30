// Main-queue adapter. Only the coordinator touches views, resources and AVPlayer.
- (BOOL)meterSavedHost:(NSString*)host {
    return storageReady && [guard savedHost:host pending:[snapshots pending:@"settings.json"]];
}
- (void)endPolicyViewing {
    if(!guard.host)return;
    BOOL pending=episodeDeadline>0 || guard.suspended;
    [guard end];episodeDeadline=0;
    pathEpoch++;[browser invalidateCommands];
    [requests cancelResources];
    [requests finishUpdate:0];
    if(sourceKind==LocalImported)return;
    if(transport && (costly || permissiveAsset))[self suspendForPath];
    if(handoff){
        handoff=nil;generation++;
        if(!lens && lensOrigin)[self returnLensGeometry];
        [self emit:@"resumeFailed" value:@(streamID)];
    }else if((pending || costly || !online || sceneInactive) && (browser.site || browser.waitingURL || pending)){
        [self discard];
        [self emit:@"openRejected" value:@(browser.webSession)];
    }
}
- (void)refreshMeterPolicy {
    if([guard expireIfNeeded]){
        pathEpoch++;[browser invalidateCommands];
        [self endPolicyViewing];
        [self reportNetwork];
    }
}
- (void)meterTimer:(NSNumber*)ticket {
    if(!mediaNumber(ticket,guard.revision))return;
    [self refreshMeterPolicy];
    if(guard.timed && mediaNumber(ticket,guard.revision))
        [self performSelector:@selector(meterTimer:) withObject:ticket afterDelay:1];
}
- (void)startMeterTimer {
    if(guard.timed)
        [self performSelector:@selector(meterTimer:) withObject:@((NSInteger)guard.revision) afterDelay:1];
}
- (void)loadMeterPolicy {
    [guard load];[self startMeterTimer];
}
- (void)retryMeterRevocation {
    if(clearing)return;
    BOOL retried=[guard retryRevocation];
    if([guard reloadAfterUnlock] || retried){
        pathEpoch++;[browser invalidateCommands];
        [self startMeterTimer];
        if(ready)[self reportNetwork];
    }
}
- (void)lockMeterPolicy {
    if([guard lock]){
        pathEpoch++;[browser invalidateCommands];
        [self endPolicyViewing];
        if(ready)[self reportNetwork];
    }
}
- (void)changeMeterPolicy:(NSDictionary*)msg {
    if(sceneInactive || clearing || !ready || ![guard acceptsChange:msg])return;
    pathEpoch++;[browser invalidateCommands];
    [self endPolicyViewing];
    if(![guard change:msg])[self emit:@"meterPolicyError" value:nil];
    [self startMeterTimer];
    [self reportNetwork];
}

- (void)capturePosition {
    [self captureMovie:YES];
    if(transport && playback.startPosition<1 && transport.currentItem.status==1)[self sampleStream];
}
- (void)foreground {
    [self refreshMeterPolicy];
    if(waitingURL && !preparingRules && online && (!costly || guard.permitted))[self finishRules];
    [self refreshPlayerPills];
    [self flushPendingWrites];
    [self capturePosition];
    [self normalizePanel];
    [self applyPageZoom];
    if(sleepUntil>0 && sleepUntil<=[self milliseconds])[self finishSleep];
    if(lockShield)[self revealUnlock];else [self restoreLensChrome];
    if(wideActive)[self setExitVisible:YES];
    if(ready)[self reportNetworkReturning:YES];
}

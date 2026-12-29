- (void)capturePosition {
    if(screen && startPosition<1 && screen.player.currentItem.status==1)[self sampleStream];
}
- (void)foreground {
    [self refreshPlayerPills];
    [self flushPendingWrites];
    [self capturePosition];
    [self normalizePanel];
    [self applyPageZoom];
    if(sleepUntil>0 && sleepUntil<=[self milliseconds])[self finishSleep];
    if(lockShield)[self revealUnlock];
    if(wideActive)[self setExitVisible:YES];
    if(ready)[self reportNetwork];
}

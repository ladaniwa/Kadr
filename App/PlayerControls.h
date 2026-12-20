// Native controls owned by Cinema, one set per AVPlayerItem.
- (double)milliseconds {
    return [NSDate date].timeIntervalSince1970*1000;
}
- (void)cancelSleep {
    [sleepTimer invalidate];sleepTimer=nil;
    sleepUntil=0;sleepEnd=NO;
}
- (void)finishSleep {
    [self cancelSleep];
    pausePending=YES;
    [screen.player pause];
    [self unlockTouches];
    [self emit:@"sleepEnded" value:@{@"id":@(streamID)}];
    [self capturePosition];
}
- (void)sleepFired:(NSTimer*)timer {
    if(timer==sleepTimer)[self finishSleep];
}
- (void)reachedEnd:(NSNotification*)event {
    if(event.object!=screen.player.currentItem)return;
    if(sleepEnd)[self finishSleep];
    else [self capturePosition];
}
- (void)unlockTouches {
    if(!lockShield)return;
    [lockShield removeFromSuperview];lockShield=nil;unlockButton=nil;
    panel.hidden=NO;screen.view.accessibilityElementsHidden=NO;
    [self setExitVisible:YES];
}
- (void)lockTouches {
    if(!screen || lockShield || expanded)return;
    lockShield=[[UIView alloc] initWithFrame:stage.bounds];
    lockShield.accessibilityViewIsModal=YES;
    screen.view.accessibilityElementsHidden=YES;
    panel.hidden=YES;
    unlockButton=[UIButton buttonWithType:0];
    unlockButton.backgroundColor=[UIColor colorWithRed:0.06 green:0.11 blue:0.16 alpha:0.84];
    [unlockButton setImage:[UIImage systemImageNamed:@"lock.open"] forState:0];
    unlockButton.tintColor=[UIColor colorWithRed:1 green:1 blue:1 alpha:1];
    [unlockButton setTitle:playerRU?@"Разблокировать":@"Unlock controls" forState:0];
    [unlockButton addTarget:self action:@selector(unlockTouches) forControlEvents:UIControlEventTouchUpInside];
    [lockShield addSubview:unlockButton];[stage addSubview:lockShield];
    [self.view setNeedsLayout];
}
- (void)clearSeek {
    [seekIndicator removeFromSuperview];seekIndicator=nil;seekMoment=0;
}
// Reject touches before either stage recognizer can delay a control action.
- (BOOL)gestureRecognizer:(UIGestureRecognizer*)gesture shouldReceiveTouch:(UITouch*)touch {
    if(lockShield || expanded || UIAccessibilityIsVoiceOverRunning())return NO;
    for(UIView *view=touch.view;view && view!=stage;view=view.superview)
        if([view isKindOfClass:[UIControl class]])return NO;
    if(gesture==wideTap)return wide;
    if(gesture!=skipTap || !seekStep)return NO;
    CGSize size=stage.bounds.size;
    CGPoint point=[touch locationInView:stage];
    return point.y>size.height*0.26 && point.y<size.height*0.70 &&
           (point.x<size.width*0.32 || point.x>size.width*0.68);
}
- (void)skipVideo:(UITapGestureRecognizer*)gesture {
    AVPlayer *player=screen.player;
    AVPlayerItem *item=player.currentItem;
    if(!seekStep || !item || lockShield || item.status!=1)return;
    double duration=positive(CMTimeGetSeconds(item.duration));
    if(duration<1)return;
    double now=[self milliseconds];
    double from=now>=seekMoment && now-seekMoment<850?seekTarget:positive(CMTimeGetSeconds(player.currentTime));
    BOOL right=[gesture locationInView:stage].x>stage.bounds.size.width/2;
    double target=from+(right?seekStep:-seekStep);
    NSArray *ranges=item.seekableTimeRanges;
    for(NSUInteger i=0;i<ranges.count;i++){
        CMTimeRange r=[(NSValue*)ranges[i] CMTimeRangeValue];
        double a=CMTimeGetSeconds(r.start),b=a+CMTimeGetSeconds(r.duration);
        if(!(a<=from+0.05 && b>=from && b>a))continue;
        if(b>duration)b=duration;
        if(target<a)target=a;
        if(target>b)target=b;
        if(!__builtin_isfinite(target))return;
        [player seekToTime:CMTimeMakeWithSeconds(target,600)];
        seekTarget=target;seekMoment=now;
        [UIButton cancelPreviousPerformRequestsWithTarget:self selector:@selector(clearSeek) object:nil];
        if(!seekIndicator){
            seekIndicator=[UIButton buttonWithType:0];
            seekIndicator.userInteractionEnabled=NO;
            seekIndicator.backgroundColor=[UIColor colorWithRed:0 green:0 blue:0 alpha:0.72];
            [stage addSubview:seekIndicator];[self.view setNeedsLayout];
        }
        [seekIndicator setTitle:[NSString stringWithFormat:@"%+.0f %@",target-from,playerRU?@"с":@"s"] forState:0];
        [self performSelector:@selector(clearSeek) withObject:nil afterDelay:0.9];
        return;
    }
}
- (void)attachControls:(AVPlayerItem*)item {
    pausePending=NO;
    skipTap=[[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(skipVideo:)];
    skipTap.enabled=NO;skipTap.cancelsTouchesInView=NO;
    skipTap.delaysTouchesBegan=NO;skipTap.delaysTouchesEnded=NO;
    skipTap.delegate=self;skipTap.numberOfTapsRequired=2;
    [stage addGestureRecognizer:skipTap];
    [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(reachedEnd:)
        name:AVPlayerItemDidPlayToEndTimeNotification object:item];
}
- (void)detachControls {
    [self cancelSleep];[self unlockTouches];
    [UIButton cancelPreviousPerformRequestsWithTarget:self selector:@selector(clearSeek) object:nil];
    [self clearSeek];
    if(skipTap)[stage removeGestureRecognizer:skipTap];
    skipTap=nil;seekStep=0;
    if(screen)[[NSNotificationCenter defaultCenter] removeObserver:self
        name:AVPlayerItemDidPlayToEndTimeNotification object:screen.player.currentItem];
}
- (void)playerCommand:(NSDictionary*)msg {
    NSString *op=msg[@"op"];
    if(numberValue(msg[@"ru"]))playerRU=[msg[@"ru"] boolValue];
    if([op isEqualToString:@"gestures"] && numberValue(msg[@"step"])){
        NSInteger step=[msg[@"step"] integerValue];
        seekStep=(step==5||step==10||step==15||step==30)?step:0;
        skipTap.enabled=seekStep>0;
    }else if([op isEqualToString:@"lock"]){
        [self lockTouches];
    }else if([op isEqualToString:@"sleep"] && numberValue(msg[@"until"]) && numberValue(msg[@"end"])){
        double deadline=positive([msg[@"until"] doubleValue]);
        double delay=(deadline-[self milliseconds])/1000;
        if(delay>86402)return;
        [self cancelSleep];
        sleepEnd=[msg[@"end"] boolValue];
        if(!sleepEnd && deadline){
            if(delay<=0){[self finishSleep];return;}
            sleepUntil=deadline;
            sleepTimer=[NSTimer scheduledTimerWithTimeInterval:delay target:self selector:@selector(sleepFired:) userInfo:nil repeats:NO];
        }
    }
}

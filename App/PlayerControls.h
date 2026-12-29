// Native controls owned by Cinema, one set per AVPlayerItem.
- (double)milliseconds {
    return [NSDate date].timeIntervalSince1970*1000;
}
- (BOOL)startupLocked {
    return restoringVOD || initialSeekPending || startPosition>=1;
}
- (void)updatePlaybackAccess {
    BOOL locked=[self startupLocked];
    screen.showsPlaybackControls=!locked;
    screen.allowsPictureInPicturePlayback=!locked;
    screen.canStartPictureInPictureAutomaticallyFromInline=!locked && pipAutomatic;
    lensPiP.canStartPictureInPictureAutomaticallyFromInline=!locked && !lensAlarm && pipAutomatic;
}
// Track only seeks initiated here. AVKit does not expose a pending scrub destination.
- (void (^)(BOOL))trackSeek:(double)target {
    explicitSeekTarget=target;explicitSeekPending=YES;
    NSUInteger serial=++explicitSeekSerial, epoch=generation;
    __weak Cinema *weakSelf=self;
    return ^(BOOL finished){
        dispatch_async(dispatch_get_main_queue(), ^{
            Cinema *owner=weakSelf;
            if(owner && owner->generation==epoch && owner->explicitSeekSerial==serial)
                owner->explicitSeekPending=NO;
        });
    };
}
- (void)cancelSleep {
    [sleepTimer invalidate];sleepTimer=nil;
    sleepUntil=0;sleepEnd=NO;
}
- (void)stylePlayerPill:(UIButton*)button {
    button.backgroundColor=[UIColor colorWithRed:0.055 green:0.085 blue:0.10 alpha:(UIAccessibilityIsReduceTransparencyEnabled()?1:0.85)];
    button.tintColor=[UIColor colorWithRed:1 green:1 blue:1 alpha:1];
    [button setTitleColor:button.tintColor forState:0];
    button.layer.cornerRadius=22;
}
// These are the only owned buttons that can survive a transparency change.
// Restyling never replaces a view, changes its hit area or resets a fade.
- (void)refreshPlayerPills {
    if(exitWide)[self stylePlayerPill:exitWide];
    if(wideLock)[self stylePlayerPill:wideLock];
    if(startButton)[self stylePlayerPill:startButton];
    if(undoButton)[self stylePlayerPill:undoButton];
    if(unlockButton)[self stylePlayerPill:unlockButton];
    if(seekIndicator)[self stylePlayerPill:seekIndicator];
}
- (UIButton*)playbackAction:(SEL)action {
    UIButton *button=[UIButton buttonWithType:0];
    [self stylePlayerPill:button];
    [button addTarget:self action:action forControlEvents:UIControlEventTouchUpInside];
    [stage addSubview:button];[self.view setNeedsLayout];
    return button;
}
- (void)cancelPreload {
    preloadGoal=0;preloadState=(KadrPreload){0};
    [startButton removeFromSuperview];startButton=nil;
}
- (void)startBufferedVideo {
    if(!preloadGoal || lensAlarm || [self startupLocked] || ![self currentPlaybackAllowed])return;
    [self cancelPreload];[self configurePlayer];
    if(!pausePending && [self currentPlaybackAllowed] && transport.timeControlStatus==0)
        [transport play];
}
- (void)playNow:(UIButton*)sender {
    if(sender==startButton && !lockShield && !expanded)[self startBufferedVideo];
}
- (void)showPreload:(double)buffer {
    if(!startButton)startButton=[self playbackAction:@selector(playNow:)];
    startButton.hidden=lockShield!=nil;
    [startButton setTitle:[NSString stringWithFormat:playerRU?@"%.0f / %.0f с  ·  Смотреть":@"%.0f / %.0f s  ·  Play now",buffer,preloadGoal] forState:0];
}
- (void)clearUndo {
    [UIButton cancelPreviousPerformRequestsWithTarget:self selector:@selector(clearUndo) object:nil];
    [undoButton removeFromSuperview];undoButton=nil;
}
- (void)finishSleep {
    [self cancelPreload];
    [self cancelSleep];
    pausePending=YES;
    [transport pause];
    [self unlockTouches];
    [self emit:@"sleepEnded" value:@{@"id":@(streamID)}];
    [self capturePosition];
}
- (void)sleepFired:(NSTimer*)timer {
    if(timer==sleepTimer)[self finishSleep];
}
- (void)reachedEnd:(NSNotification*)event {
    if(event.object!=transport.currentItem)return;
    if(sleepEnd)[self finishSleep];
    else [self capturePosition];
}
- (void)fade:(UIView*)view visible:(BOOL)visible {
    [UIView animateWithDuration:UIAccessibilityIsReduceMotionEnabled()?0:0.18 delay:0
        options:UIViewAnimationOptionAllowUserInteraction|UIViewAnimationOptionBeginFromCurrentState
        animations:^{view.alpha=visible?1:0;} completion:nil];
}
- (void)hideUnlock {
    if(lockShield && !UIAccessibilityIsVoiceOverRunning())[self fade:unlockPill visible:NO];
}
- (void)revealUnlock {
    [UIButton cancelPreviousPerformRequestsWithTarget:self selector:@selector(hideUnlock) object:nil];
    [self fade:unlockPill visible:YES];
    if(!UIAccessibilityIsVoiceOverRunning())
        [self performSelector:@selector(hideUnlock) withObject:nil afterDelay:3];
}
- (void)unlockTouches {
    if(!lockShield)return;
    [UIButton cancelPreviousPerformRequestsWithTarget:self selector:@selector(hideUnlock) object:nil];
    [lockShield removeFromSuperview];lockShield=nil;unlockButton=nil;unlockPill=nil;revealTap=nil;
    startButton.hidden=NO;
    panel.hidden=NO;screen.view.accessibilityElementsHidden=NO;
    if(lens){[self showLens];UIAccessibilityPostNotification(UIAccessibilityLayoutChangedNotification,lens.lockButton);}
    [self setExitVisible:YES];
}
- (void)lockTouches {
    if(!transport || lockShield || expanded)return;
    [self closeLensTracks];
    [self endInteraction];
    [self clearUndo];
    // Lock changes access to controls, never the preload decision.
    startButton.hidden=YES;
    lockShield=[[UIView alloc] initWithFrame:stage.bounds];
    lockShield.accessibilityViewIsModal=YES;
    screen.view.accessibilityElementsHidden=YES;
    panel.hidden=YES;
    if(lens)[lens setChrome:NO];
    [self setExitVisible:NO];
    revealTap=[[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(revealUnlock)];
    revealTap.cancelsTouchesInView=NO;revealTap.delaysTouchesEnded=NO;revealTap.delegate=self;
    [lockShield addGestureRecognizer:revealTap];
    unlockPill=[[UIVisualEffectView alloc] initWithEffect:[UIBlurEffect effectWithStyle:UIBlurEffectStyleDark]];
    unlockPill.layer.cornerRadius=24;unlockPill.clipsToBounds=YES;
    unlockButton=[UIButton buttonWithType:0];
    [self stylePlayerPill:unlockButton];
    [unlockButton setImage:[UIImage systemImageNamed:@"lock.open.fill"] forState:0];
    unlockButton.accessibilityLabel=playerRU?@"Разблокировать":@"Unlock";
    [unlockButton setTitle:playerRU?@"  Разблокировать":@"  Unlock" forState:0];
    [unlockButton addTarget:self action:@selector(unlockTouches) forControlEvents:UIControlEventTouchUpInside];
    [unlockPill.contentView addSubview:unlockButton];[lockShield addSubview:unlockPill];[stage addSubview:lockShield];
    [self.view setNeedsLayout];[self revealUnlock];
    if(lens)UIAccessibilityPostNotification(UIAccessibilityLayoutChangedNotification,unlockButton);
}
- (void)clearSeek {
    [seekIndicator removeFromSuperview];seekIndicator=nil;seekMoment=0;
}
- (void)indicator:(NSString*)text symbol:(NSString*)symbol {
    [UIButton cancelPreviousPerformRequestsWithTarget:self selector:@selector(clearSeek) object:nil];
    if(!seekIndicator){
        seekIndicator=[UIButton buttonWithType:0];
        seekIndicator.userInteractionEnabled=NO;
        [self stylePlayerPill:seekIndicator];
        [stage addSubview:seekIndicator];[self.view setNeedsLayout];
        seekIndicator.alpha=0;[self fade:seekIndicator visible:YES];
    }
    [seekIndicator setImage:[UIImage systemImageNamed:symbol] forState:0];
    [seekIndicator setTitle:[NSString stringWithFormat:@"  %@",text] forState:0];
}
- (void)dismissIndicator {
    [UIButton cancelPreviousPerformRequestsWithTarget:self selector:@selector(clearSeek) object:nil];
    [self performSelector:@selector(clearSeek) withObject:nil afterDelay:0.9];
}
- (void)gestureFeedback {
    if(feedback)[[UISelectionFeedbackGenerator new] selectionChanged];
}
// Restrict gesture candidates before they participate in UIKit touch arbitration.
- (BOOL)gestureRecognizer:(UIGestureRecognizer*)gesture shouldReceiveTouch:(UITouch*)touch {
    if(gesture==revealTap)return lockShield && touch.view==lockShield;
    if(lockShield || lens.trackOverlay || expanded || UIAccessibilityIsVoiceOverRunning())return NO;
    UIView *view=touch.view;
    for(;view && view!=stage;view=view.superview){
        if([view isKindOfClass:[UIControl class]] || view==lens.topBar || view==lens.deck)return NO;
    }
    if(lens && gesture==lens.tap)return view==stage && !sceneInactive && !lensAlarm && !panel.alertHeight;
    if(gesture==wideTap)return wideActive;
    if(preloadGoal || [self startupLocked] || ![self currentPlaybackAllowed])return NO;
    CGSize size=stage.bounds.size;
    CGPoint point=[touch locationInView:stage];
    if(point.y<=size.height*0.26 || point.y>=size.height*0.70 || point.x<16 || point.x>size.width-16)return NO;
    if(gesture==swipe || gesture==pinch)return YES;
    return (gesture==hold || (gesture==skipTap && seekStep)) &&
           (point.x<size.width*0.32 || point.x>size.width*0.68);
}
// A preview is restricted to the seekable interval containing the playhead.
- (double)seekPosition:(double)target from:(double)from {
    if(lensAlarm || [self startupLocked] || ![self currentPlaybackAllowed])return -1;
    AVPlayerItem *item=transport.currentItem;
    double duration=positive(CMTimeGetSeconds(item.duration));
    if(item.status!=1 || duration<1 || !__builtin_isfinite(target))return -1;
    NSArray *ranges=item.seekableTimeRanges;
    for(NSUInteger i=0;i<ranges.count;i++){
        CMTimeRange r=[(NSValue*)ranges[i] CMTimeRangeValue];
        double a=CMTimeGetSeconds(r.start),b=a+CMTimeGetSeconds(r.duration);
        double result=seekInRange(target,from,a,b,duration);
        if(result>=0)return result;
    }
    return -1;
}
- (void)undoSeek {
    if(!undoButton || lockShield)return;
    double position=[self seekPosition:undoTime from:positive(CMTimeGetSeconds(transport.currentTime))];
    [self clearUndo];[self endInteraction];
    if(__builtin_fabs(position-undoTime)<0.1 && position>=0){
        metricsSeek(&metrics);
        [transport seekToTime:CMTimeMakeWithSeconds(position,600) completionHandler:[self trackSeek:position]];
    }
}
- (void)offerUndo:(double)from target:(double)target {
    [self clearUndo];
    if(__builtin_fabs(target-from)<5)return;
    undoTime=from;
    undoButton=[self playbackAction:@selector(undoSeek)];
    long t=(long)from;
    [undoButton setTitle:[NSString stringWithFormat:playerRU?@"Вернуть %ld:%02ld":@"Undo to %ld:%02ld",t/60,t%60] forState:0];
    [self performSelector:@selector(clearUndo) withObject:nil afterDelay:6];
}
- (void)skipVideo:(UITapGestureRecognizer*)gesture {
    AVPlayer *player=transport;
    if(!seekStep || !player.currentItem || lockShield || expanded)return;
    double now=[self milliseconds];
    BOOL chain=seekMoment>0 && now>=seekMoment && now-seekMoment<850;
    double from=chain?seekTarget:positive(CMTimeGetSeconds(player.currentTime));
    BOOL right=[gesture locationInView:stage].x>stage.bounds.size.width/2;
    double target=[self seekPosition:from+(right?seekStep:-seekStep) from:from];
    if(target<0)return;
    if(!chain)skipOrigin=from;
    metricsSeek(&metrics);
    [player seekToTime:CMTimeMakeWithSeconds(target,600) completionHandler:[self trackSeek:target]];
    [self offerUndo:skipOrigin target:target];
    seekTarget=target;seekMoment=now;
    [self indicator:[NSString stringWithFormat:@"%ld:%02ld  ·  %+.0f %@",(long)target/60,(long)target%60,target-skipOrigin,playerRU?@"с":@"s"]
        symbol:target>=skipOrigin?@"goforward":@"gobackward"];
    [self gestureFeedback];[self dismissIndicator];
}
- (void)endInteraction {
    if(lens){
        if(heldRate>0 && transport.rate==2)transport.rate=heldRate;
    }else if(heldRate>0 && screen.player.rate==2)screen.player.rate=heldRate;
    heldRate=0;dragMode=DragNone;
    [UIButton cancelPreviousPerformRequestsWithTarget:self selector:@selector(clearSeek) object:nil];
    [self clearSeek];
}
- (void)restoreBrightness {
    UIScreen *display=[UIScreen mainScreen];
    // Respect subsequent changes made in Control Center.
    if(brightnessChanged && __builtin_fabs(display.brightness-lastBrightness)<0.01)
        display.brightness=originalBrightness;
    brightnessChanged=NO;
}
- (void)suspendGestures {
    [self endInteraction];[self clearUndo];[self restoreBrightness];
}
- (void)boostPlayback:(UILongPressGestureRecognizer*)gesture {
    if(gesture.state==UIGestureRecognizerStateBegan){
        if([self startupLocked] || ![self currentPlaybackAllowed])return;
        AVPlayer *p=transport;
        if(lockShield || expanded || p.timeControlStatus!=2 || p.rate<=0 || p.rate>=2)return;
        [self endInteraction];
        heldRate=p.rate;p.rate=2;
        [self indicator:@"2×" symbol:@"forward.fill"];[self gestureFeedback];
    }else if(heldRate && gesture.state!=UIGestureRecognizerStateChanged)[self endInteraction];
}
- (void)zoomVideo:(UIPinchGestureRecognizer*)gesture {
    if(gesture.state!=UIGestureRecognizerStateEnded || lockShield || expanded)return;
    if(gesture.scale<1.08 && gesture.scale>0.92)return;
    BOOL fill=gesture.scale>1;
    if(lens)lens.video.videoGravity=fill?AVLayerVideoGravityResizeAspectFill:AVLayerVideoGravityResizeAspect;
    else screen.videoGravity=fill?AVLayerVideoGravityResizeAspectFill:AVLayerVideoGravityResizeAspect;
    [self indicator:fill?(playerRU?@"Заполнение":@"Fill"):(playerRU?@"По размеру":@"Fit")
        symbol:fill?@"arrow.up.left.and.arrow.down.right":@"arrow.down.right.and.arrow.up.left"];
    [self gestureFeedback];[self dismissIndicator];
}
- (BOOL)gestureRecognizerShouldBegin:(UIGestureRecognizer*)gesture {
    if(gesture==revealTap)return lockShield!=nil;
    if(lockShield || expanded || UIAccessibilityIsVoiceOverRunning())return NO;
    if(gesture==hold)return transport.timeControlStatus==2;
    if(gesture!=swipe)return YES;
    CGPoint delta=[swipe translationInView:stage];
    DragMode axis=dragAxis([swipe locationInView:stage].x,delta.x,delta.y,stage.bounds.size.width);
    if(axis==DragTime)
        return scrubEnabled && [self seekPosition:0 from:positive(CMTimeGetSeconds(transport.currentTime))]>=0;
    return (axis==DragBrightness && brightnessEnabled) || (axis==DragVolume && volumeEnabled);
}
- (void)swipeVideo:(UIPanGestureRecognizer*)gesture {
    if([self startupLocked] || ![self currentPlaybackAllowed])return;
    if(!transport || lockShield || expanded)return;
    AVPlayer *player=transport;
    UIScreen *display=[UIScreen mainScreen];
    CGSize size=stage.bounds.size;
    if(size.width<1 || size.height<1)return;
    CGPoint delta=[gesture translationInView:stage];
    if(gesture.state==UIGestureRecognizerStateBegan){
        [self endInteraction];
        dragMode=dragAxis([gesture locationInView:stage].x,delta.x,delta.y,size.width);
        if(dragMode==DragTime)dragBase=positive(CMTimeGetSeconds(player.currentTime));
        if(dragMode==DragBrightness){
            dragBase=display.brightness;
            if(!brightnessChanged)originalBrightness=dragBase;
        }
        if(dragMode==DragVolume)dragBase=player.volume;
    }
    if(!dragMode)return;
    if(gesture.state==UIGestureRecognizerStateCancelled || gesture.state==UIGestureRecognizerStateFailed){
        [self endInteraction];return;
    }
    double dragTarget=0;
    if(dragMode==DragTime){
        dragTarget=[self seekPosition:dragBase+delta.x*120/size.width from:dragBase];
        if(dragTarget<0){[self endInteraction];return;}
        NSInteger t=(NSInteger)dragTarget;
        [self indicator:[NSString stringWithFormat:@"%ld:%02ld  ·  %+.0f %@",(long)(t/60),(long)(t%60),
            dragTarget-dragBase,playerRU?@"с":@"s"] symbol:@"arrow.left.and.right"];
    }else{
        double level=dragLevel(dragBase,delta.y,size.height,dragMode);
        if(dragMode==DragBrightness){
            display.brightness=level;brightnessChanged=YES;lastBrightness=display.brightness;
        }else player.volume=(float)level;
        NSString *name=dragMode==DragBrightness?(playerRU?@"Яркость":@"Brightness"):(playerRU?@"Громкость":@"Video volume");
        [self indicator:[NSString stringWithFormat:@"%@  ·  %.0f%%",name,level*100]
            symbol:dragMode==DragBrightness?@"sun.max.fill":(level>0?@"speaker.wave.2.fill":@"speaker.slash.fill")];
    }
    if(gesture.state==UIGestureRecognizerStateEnded){
        if(dragMode==DragTime){
            metricsSeek(&metrics);
            [player seekToTime:CMTimeMakeWithSeconds(dragTarget,600) completionHandler:[self trackSeek:dragTarget]];
            [self offerUndo:dragBase target:dragTarget];
        }
        dragMode=DragNone;[self gestureFeedback];[self dismissIndicator];
    }
}
- (void)installGesture:(UIGestureRecognizer*)gesture {
    gesture.delegate=self;gesture.enabled=NO;
    gesture.cancelsTouchesInView=NO;gesture.delaysTouchesBegan=NO;gesture.delaysTouchesEnded=NO;
    [stage addGestureRecognizer:gesture];
}
- (void)attachControls:(AVPlayerItem*)item {
    pausePending=NO;autoHide=YES;
    swipe=[[UIPanGestureRecognizer alloc] initWithTarget:self action:@selector(swipeVideo:)];
    swipe.maximumNumberOfTouches=1;
    hold=[[UILongPressGestureRecognizer alloc] initWithTarget:self action:@selector(boostPlayback:)];
    hold.minimumPressDuration=0.45;
    pinch=[[UIPinchGestureRecognizer alloc] initWithTarget:self action:@selector(zoomVideo:)];
    [self installGesture:swipe];[self installGesture:hold];[self installGesture:pinch];
    skipTap=[[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(skipVideo:)];
    skipTap.enabled=NO;skipTap.cancelsTouchesInView=NO;
    skipTap.delaysTouchesBegan=NO;skipTap.delaysTouchesEnded=NO;
    skipTap.delegate=self;skipTap.numberOfTapsRequired=2;
    [stage addGestureRecognizer:skipTap];
    [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(reachedEnd:)
        name:AVPlayerItemDidPlayToEndTimeNotification object:item];
}
- (void)detachControls {
    [self cancelPreload];[self clearUndo];
    [self cancelSleep];[self unlockTouches];
    [self suspendGestures];
    if(swipe)[stage removeGestureRecognizer:swipe];
    if(hold)[stage removeGestureRecognizer:hold];
    if(pinch)[stage removeGestureRecognizer:pinch];
    swipe=nil;hold=nil;pinch=nil;
    if(skipTap)[stage removeGestureRecognizer:skipTap];
    skipTap=nil;seekStep=0;
    if(transport)[[NSNotificationCenter defaultCenter] removeObserver:self
        name:AVPlayerItemDidPlayToEndTimeNotification object:transport.currentItem];
}
- (void)playerCommand:(NSDictionary*)msg {
    NSString *op=msg[@"op"];
    if(numberValue(msg[@"ru"]))playerRU=[msg[@"ru"] boolValue];
    if([op isEqualToString:@"gestures"] && [self startupLocked]){deferredGestures=msg;return;}
    if([op isEqualToString:@"gestures"] && numberValue(msg[@"step"])){
        NSInteger step=[msg[@"step"] integerValue];
        seekStep=(step==5||step==10||step==15||step==30)?step:0;
        skipTap.enabled=seekStep>0;
        brightnessEnabled=numberValue(msg[@"brightness"]) && [msg[@"brightness"] boolValue];
        volumeEnabled=numberValue(msg[@"volume"]) && [msg[@"volume"] boolValue];
        scrubEnabled=numberValue(msg[@"scrub"]) && [msg[@"scrub"] boolValue];
        autoHide=numberValue(msg[@"autoHide"]) && [msg[@"autoHide"] boolValue];
        feedback=numberValue(msg[@"feedback"]) && [msg[@"feedback"] boolValue];
        swipe.enabled=brightnessEnabled || volumeEnabled || scrubEnabled;
        hold.enabled=numberValue(msg[@"boost"]) && [msg[@"boost"] boolValue];
        pinch.enabled=numberValue(msg[@"pinch"]) && [msg[@"pinch"] boolValue];
        if(lens && !pinch.enabled)lens.video.videoGravity=AVLayerVideoGravityResizeAspect;
        if(!pinch.enabled)screen.videoGravity=AVLayerVideoGravityResizeAspect;
        if(!brightnessEnabled)[self restoreBrightness];
        if(!volumeEnabled)transport.volume=1;
        if(wideActive)[self setExitVisible:YES];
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

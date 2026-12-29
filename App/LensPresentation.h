// Optional surface for the same AVPlayer, attached only at session start.
- (void)restoreLensChrome {
    if(!lens || lockShield || expanded || sceneInactive || lensAlarm || panel.alertHeight)return;
    lensDeadline=playbackClock()+4;
    lens.topBar.hidden=lens.deck.hidden=NO;
    [lens setChrome:YES];
}
- (void)showLens {
    if(!lens || lockShield)return;
    lensDeadline=playbackClock()+4;
    if(!lens.visible || lens.deck.alpha<0.99 || lens.topBar.alpha<0.99 ||
       !lens.deck.userInteractionEnabled || !lens.topBar.userInteractionEnabled)[lens setChrome:YES];
}
- (void)playerAppearanceChanged:(NSNotification*)note {
    [self refreshPlayerPills];
    [lens applyContrast];
    if(UIAccessibilityIsVoiceOverRunning()){
        if(lockShield)[self revealUnlock];else [self showLens];
        if(wideActive)[self setExitVisible:YES];
    }
}
- (void)toggleLens {
    if(!lens || lens.trackOverlay || expanded || lockShield || sceneInactive || lensAlarm || panel.alertHeight)return;
    if(lens.visible && !UIAccessibilityIsVoiceOverRunning())[lens setChrome:NO];
    else [self showLens];
}
// UIInterfaceOrientationMask uses the corresponding orientation as its bit index.
- (void)finishLensReturn:(NSNumber*)serial {
    if(serial.integerValue!=(NSInteger)lensRestoreSerial || lens)return;
    UIWindowScene *scene=lensScene;
    NSUInteger origin=lensOrigin;
    lensScene=nil; lensOrigin=0;
    if(!scene || self.view.window.windowScene!=scene || !origin)return;
    if((NSInteger)origin!=scene.interfaceOrientation)
        [scene requestGeometryUpdateWithPreferences:[[UIWindowSceneGeometryPreferencesIOS alloc]
            initWithInterfaceOrientations:1UL<<origin] errorHandler:^(NSError *error){}];
}
- (void)returnLensGeometry {
    UIWindowScene *scene=lensScene;
    if(!scene || self.view.window.windowScene!=scene || !lensOrigin){
        lensScene=nil; lensOrigin=0; return;
    }
    // Also supersede an in-flight rotate on immediate Back. UIKit may refuse either request.
    [scene requestGeometryUpdateWithPreferences:[[UIWindowSceneGeometryPreferencesIOS alloc]
        initWithInterfaceOrientations:1UL<<lensOrigin] errorHandler:^(NSError *error){}];
    lensRestoreSerial++;
    [self performSelector:@selector(finishLensReturn:) withObject:@((NSInteger)lensRestoreSerial) afterDelay:0.75];
}
- (void)rotateLens {
    if(!lens || lockShield)return;
    [self showLens];
    UIWindowScene *scene=self.view.window.windowScene;
    NSInteger orientation=scene.interfaceOrientation;
    if(!scene || orientation<1 || orientation>4)return;
    if(lensScene!=scene || !lensOrigin){lensScene=scene;lensOrigin=orientation;}
    lensRestoreSerial++;
    CGSize b=self.view.bounds.size;
    UIWindowSceneGeometryPreferencesIOS *request=[[UIWindowSceneGeometryPreferencesIOS alloc]
        initWithInterfaceOrientations:b.width>b.height?UIInterfaceOrientationMaskPortrait:UIInterfaceOrientationMaskLandscape];
    NSUInteger token=generation;
    [self.view.window.windowScene requestGeometryUpdateWithPreferences:request errorHandler:^(NSError *error){
        // No speculative transform. On refusal the actual bounds remain authoritative.
        if(token==self->generation && self->lens)[self showLens];
    }];
}
- (void)lensAction:(UIButton*)button {
    if(!lens || lens.trackOverlay || lockShield || expanded || sceneInactive)return;
    [self showLens];
    if([self startupLocked] && (button==lens.playButton || button==lens.pipButton))return;
    if(lensAlarm && (button==lens.playButton || button==lens.pipButton)){
        [self emit:@"lensUsage" value:lensAlarm];
        return;
    }
    if(button==lens.exitButton)[self emit:@"lensExit" value:@(streamID)];
    else if(button==lens.tracksButton)[self openLensTracks];
    else if(button==lens.settingsButton)[self emit:@"lensSettings" value:@(streamID)];
    else if(button==lens.rotateButton)[self rotateLens];
    else if(button==lens.lockButton)[self lockTouches];
    else if(button==lens.pipButton){
        if(lensPiP.pictureInPictureActive)[lensPiP stopPictureInPicture];
        else if(!lensStarting && lensPiP.pictureInPicturePossible && [self currentPlaybackAllowed]){
            lensStarting=YES;
            [lensPiP startPictureInPicture];
        }
    }else if(button==lens.playButton){
        if(transport.timeControlStatus!=0){
            pausePending=YES;[transport pause];[self capturePosition];
        }else if([self currentPlaybackAllowed] && !restoringVOD && !initialSeekPending && startPosition<1){
            pausePending=NO;
            if(preloadGoal)[self startBufferedVideo];
            else {
                double duration=positive(CMTimeGetSeconds(transport.currentItem.duration));
                if(duration && CMTimeGetSeconds(transport.currentTime)>=duration-0.05)
                    [transport seekToTime:CMTimeMakeWithSeconds(0,600) completionHandler:[self trackSeek:0]];
                [transport play];
            }
        }
        [lens setRunningIcon:transport.timeControlStatus!=0];
    }
}
- (void)lensSeek:(UIControl*)sender {
    if(!lens || lensAlarm || expanded || lockShield || sceneInactive || preloadGoal || initialSeekPending ||
       startPosition>=1 || ![self currentPlaybackAllowed])return;
    double pos=CMTimeGetSeconds(transport.currentTime);
    double duration=positive(CMTimeGetSeconds(transport.currentItem.duration));
    if(!__builtin_isfinite(pos) || !duration)return;
    double target;
    if(sender==lens.timeline)target=duration*lens.timeline.value;
    else if(sender==lens.backButton || sender==lens.aheadButton)target=pos+(sender==lens.backButton?-10:10);
    else return;
    [self showLens];
    double bounded=[self seekPosition:target from:pos];
    if(bounded>=0){
        metricsSeek(&metrics);
        [transport seekToTime:CMTimeMakeWithSeconds(bounded,600) completionHandler:[self trackSeek:bounded]];
    }
}
- (void)updateLens {
    if(lensAlarm && transport.timeControlStatus!=0)[transport pause];
    BOOL running=transport.timeControlStatus!=0;
    if(running!=lens.running){[lens setRunningIcon:running];[self showLens];}
    BOOL active=lensPiP.pictureInPictureActive;
    lens.pipButton.enabled=![self startupLocked] && !lensAlarm && (active || (!lensStarting && lensPiP.pictureInPicturePossible && [self currentPlaybackAllowed]));
    lens.playButton.enabled=running || (!restoringVOD && !initialSeekPending && startPosition<1 && [self currentPlaybackAllowed]);
    double pos=positive(CMTimeGetSeconds(transport.currentTime));
    double duration=positive(CMTimeGetSeconds(transport.currentItem.duration));
    BOOL seekable=!lensAlarm && !preloadGoal && !restoringVOD && !initialSeekPending && startPosition<1 &&
        duration>0 && [self seekPosition:pos from:pos]>=0;
    lens.timeline.enabled=lens.backButton.enabled=lens.aheadButton.enabled=seekable;
    if(!lens.timeline.tracking){
        lens.timeline.value=duration?(float)(pos/duration):0;
        lens.timeline.accessibilityValue=lensTime(pos);
        [lens.elapsed setTitle:lensTime(pos) forState:0];
        [lens.durationLabel setTitle:duration?lensTime(duration):@"–:––" forState:0];
    }
    if(lens.trackOverlay){
        if(![self canLensTracks])[self closeLensTracks];
        else return;
    }
    lens.tracksButton.enabled=[self canLensTracks];
    if(lockShield || expanded)return;
    if(!autoHide || UIAccessibilityIsVoiceOverRunning() || lens.timeline.tracking)[self showLens];
    else if(transport.timeControlStatus==2 && lens.visible && playbackClock()>=lensDeadline)
        [lens setChrome:NO];
}
- (void)interruptLens:(NSUInteger)token {
    if(!lens || generation!=token)return;
    pausePending=YES;
    [self suspendGestures];[transport pause];[self showLens];[self capturePosition];
}
- (void)mountLens {
    lens=[[KadrLensView alloc] initWithFrame:self.view.bounds];
    stage=lens;
    [lens buildChrome:playerRU];
    [self.view insertSubview:stage belowSubview:panel];
    panel.nativeBar=YES;
    lens.video.videoGravity=AVLayerVideoGravityResizeAspect;
    lens.video.player=transport;
    UIButton *actions[]={lens.exitButton,lens.lockButton,lens.rotateButton,lens.pipButton,lens.playButton,lens.settingsButton,lens.tracksButton};
    for(int i=0;i<7;i++)[actions[i] addTarget:self action:@selector(lensAction:) forControlEvents:UIControlEventTouchUpInside];
    [lens.timeline addTarget:self action:@selector(lensSeek:) forControlEvents:UIControlEventValueChanged];
    [lens.backButton addTarget:self action:@selector(lensSeek:) forControlEvents:UIControlEventTouchUpInside];
    [lens.aheadButton addTarget:self action:@selector(lensSeek:) forControlEvents:UIControlEventTouchUpInside];
    lens.tap=[[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(toggleLens)];
    lens.tap.delegate=self;
    [stage addGestureRecognizer:lens.tap];
    if(audioActive && [AVPictureInPictureController isPictureInPictureSupported]){
        lensPiP=[[AVPictureInPictureController alloc] initWithPlayerLayer:lens.video];
        lensPiP.delegate=self;
        lensPiP.canStartPictureInPictureAutomaticallyFromInline=![self startupLocked] && pipAutomatic;
    }
    lens.pipButton.hidden=!lensPiP;
    __weak Cinema *weakSelf=self;
    NSUInteger token=generation;
    interruptionToken=[[NSNotificationCenter defaultCenter] addObserverForName:AVAudioSessionInterruptionNotification
        object:[AVAudioSession sharedInstance] queue:[NSOperationQueue mainQueue] usingBlock:^(NSNotification *note){
            if([note.userInfo[AVAudioSessionInterruptionTypeKey] integerValue]==AVAudioSessionInterruptionTypeBegan)
                [weakSelf interruptLens:token];
        }];
    [self showLens];[self updateLens];
}
- (void)unmountLens {
    lensAlarm=nil;panel.alertHeight=0;
    if(interruptionToken)[[NSNotificationCenter defaultCenter] removeObserver:interruptionToken];
    interruptionToken=nil;
    lensPiP.delegate=nil;
    if(lensPiP.pictureInPictureActive || lensStarting)[lensPiP stopPictureInPicture];
    lensPiP=nil;lensStarting=lensRestored=NO;
    [lens closeTrackPopup];
    lens.video.player=nil;
    returnToTracks=NO;lens=nil;
    if(!replacingLens)[self returnLensGeometry];
    panel.nativeBar=NO;
}
- (void)pictureInPictureControllerWillStartPictureInPicture:(AVPictureInPictureController*)controller {
    if(controller!=lensPiP)return;
    if(lensAlarm || [self startupLocked]){[controller stopPictureInPicture];return;}
    [self closeLensTracks];
    lensStarting=YES;lensRestored=NO;
    [self unlockTouches];[self suspendGestures];
}
- (void)pictureInPictureControllerDidStartPictureInPicture:(AVPictureInPictureController*)controller {
    if(controller!=lensPiP)return;
    lensStarting=NO;
    if(lensAlarm || [self startupLocked]){[controller stopPictureInPicture];return;}
    [lens.pipButton setImage:[UIImage systemImageNamed:@"pip.exit"] forState:0];
    lens.pipButton.accessibilityLabel=lens.russian?@"Вернуть видео":@"Return video";
}
- (void)pictureInPictureController:(AVPictureInPictureController*)controller failedToStartPictureInPictureWithError:(NSError*)error {
    if(controller==lensPiP){lensStarting=NO;[self showLens];}
}
- (void)pictureInPictureControllerDidStopPictureInPicture:(AVPictureInPictureController*)controller {
    if(controller!=lensPiP)return;
    lensStarting=NO;
    [lens.pipButton setImage:[UIImage systemImageNamed:@"pip.enter"] forState:0];
    lens.pipButton.accessibilityLabel=lens.russian?@"Картинка в картинке":@"Picture in Picture";
    [self restoreLensChrome];
}
- (void)pictureInPictureController:(AVPictureInPictureController*)controller
    restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:(void(^)(BOOL))completion {
    BOOL current=controller && controller==lensPiP && lens && transport && ready && self.view.window;
    if(current && !lensRestored){
        lensRestored=YES;
        if(lockShield)[self revealUnlock];else [self restoreLensChrome];
        [self emit:@"restore" value:@(streamID)];
    }
    completion(current);
}

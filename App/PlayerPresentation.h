- (void)layoutPlayer {
    [self.view setNeedsLayout];
    if(UIAccessibilityIsReduceMotionEnabled()) { [self.view layoutIfNeeded]; return; }
    [UIView animateWithDuration:0.32 delay:0 options:UIViewAnimationOptionBeginFromCurrentState|UIViewAnimationOptionAllowUserInteraction
        animations:^{ [self.view layoutIfNeeded]; } completion:nil];
}
// AVKit on iOS does not expose the visibility of its built-in controls.
// Mirror video taps and playback state without inspecting AVKit subviews.
- (void)setExitVisible:(BOOL)visible {
    [UIButton cancelPreviousPerformRequestsWithTarget:self selector:@selector(hideExit) object:nil];
    if(!wideActive || !exitWide)return;
    BOOL voice=UIAccessibilityIsVoiceOverRunning();
    if(voice || !autoHide)visible=YES;
    if(lockShield)visible=NO;
    UIButton *button=exitWide,*lock=wideLock;
    [UIView animateWithDuration:UIAccessibilityIsReduceMotionEnabled()?0:0.19 delay:0
        options:UIViewAnimationOptionAllowUserInteraction|UIViewAnimationOptionBeginFromCurrentState
        animations:^{ button.alpha=lock.alpha=visible?1:0.02; }
        completion:^(BOOL finished){
            // Keep a fading button tappable until the animation actually ends.
            if(finished && !visible && button.alpha<0.5)button.alpha=lock.alpha=0;
        }];
    if(visible && autoHide && !voice && playingWide)
        [self performSelector:@selector(hideExit) withObject:nil afterDelay:3.0];
}
- (void)hideExit {
    if(screen.player.timeControlStatus==2)[self setExitVisible:NO];
}
- (void)toggleExit {
    [self setExitVisible:exitWide.alpha<0.5 || screen.player.timeControlStatus!=2];
}
- (BOOL)gestureRecognizer:(UIGestureRecognizer*)a shouldRecognizeSimultaneouslyWithGestureRecognizer:(UIGestureRecognizer*)b {
    if(a==wideTap || b==wideTap)return YES;
    UIGestureRecognizer *other=a==skipTap?b:a;
    return (a==skipTap || b==skipTap) && [other isKindOfClass:[UITapGestureRecognizer class]] &&
           ((UITapGestureRecognizer*)other).numberOfTapsRequired==1;
}
- (void)leaveWide {
    [UIButton cancelPreviousPerformRequestsWithTarget:self selector:@selector(hideExit) object:nil];
    [self detachGesture:wideTap from:stage];
    wideTap=nil;
    [wideLock removeTarget:self action:NULL forControlEvents:UIControlEventTouchUpInside];
    [wideLock removeFromSuperview];wideLock=nil;
    [self endInteraction];[self clearUndo];
    wideActive=NO;
    [self.view insertSubview:stage belowSubview:panelBackdrop];
    [exitWide removeTarget:self action:NULL forControlEvents:UIControlEventTouchUpInside];
    [exitWide removeFromSuperview];
    exitWide=nil;
    [self layoutPlayer];
    [self setNeedsStatusBarAppearanceUpdate];
    [self setNeedsUpdateOfHomeIndicatorAutoHidden];
}
- (void)showWide:(BOOL)russian {
    if (!screen || wideActive) return;
    wideActive=YES;
    expanded=NO;
    exitWide=[UIButton buttonWithType:0];
    [exitWide setImage:[UIImage systemImageNamed:@"xmark"] forState:0];
    [self stylePlayerPill:exitWide];
    wideTap=[[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(toggleExit)];
    wideTap.cancelsTouchesInView=NO;
    wideTap.delaysTouchesBegan=NO;wideTap.delaysTouchesEnded=NO;
    wideTap.delegate=self;
    [wideTap requireGestureRecognizerToFail:skipTap];
    [stage addGestureRecognizer:wideTap];
    playerRU=russian;
    wideLock=[UIButton buttonWithType:0];
    [wideLock setImage:[UIImage systemImageNamed:@"lock"] forState:0];
    [self stylePlayerPill:wideLock];
    wideLock.accessibilityLabel=russian?@"Блокировка касаний":@"Lock touches";
    [wideLock addTarget:self action:@selector(lockTouches) forControlEvents:UIControlEventTouchUpInside];
    [stage addSubview:wideLock];
    playingWide=screen.player.timeControlStatus==2;
    [self setExitVisible:YES];
    [exitWide setTitleColor:[UIColor colorWithRed:1 green:1 blue:1 alpha:1] forState:0];
    exitWide.accessibilityLabel=russian?@"Выйти из полноэкранного режима":@"Exit full screen";
    [exitWide addTarget:self action:@selector(leaveWide) forControlEvents:UIControlEventTouchUpInside];
    [stage addSubview:exitWide];
    [self.view bringSubviewToFront:stage];
    [self layoutPlayer];
    [self setNeedsStatusBarAppearanceUpdate];
    [self setNeedsUpdateOfHomeIndicatorAutoHidden];
}
- (void)playerViewControllerWillStartPictureInPicture:(AVPlayerViewController*)controller {
    if(![surface current:generation])return;
    if(controller==screen){[self unlockTouches];[self suspendGestures];if(wideActive)[self leaveWide];}
}
- (void)playerViewController:(AVPlayerViewController*)controller
    restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:(void(^)(BOOL))completion {
    // The controller survives a scene disconnect and a panel process restart.
    // Neither can restore controls until the current player and panel are attached.
    BOOL current=controller && controller==screen && [surface current:generation] &&
        ready && negotiated && panelSession && !clearing && transport && controller.player==transport &&
        self.view.window && controller.view.window==self.view.window && panel.window==self.view.window;
    if(current){[self unlockTouches];[self emit:@"restore" value:@(streamID)];}
    completion(current);
}

#import "KadrPlayerSurface.h"
#import "LensView.h"

@interface KadrLensSurface : NSObject <KadrPlayerSurface>
@end
@implementation KadrLensSurface {
    __weak UIViewController<KadrSurfaceHost> *host;
    KadrLensView *lens;
    AVPictureInPictureController *pip;
    NSUInteger token;
    BOOL detached;
}
- (UIView*)stage { return lens; }
- (KadrLensView*)lens { return lens; }
- (AVPlayerViewController*)screen { return nil; }
- (AVPictureInPictureController*)pip { return pip; }
- (BOOL)readyForDisplay { return lens.video.readyForDisplay; }
- (BOOL)current:(NSUInteger)generation { return host && !detached && token==generation; }
- (BOOL)mount:(UIViewController<KadrSurfaceHost>*)owner below:(UIView*)panel player:(AVPlayer*)player
    generation:(NSUInteger)generation russian:(BOOL)russian audio:(BOOL)audio locked:(BOOL)locked {
    if(lens || detached || !player || !owner)return NO;
    lens=[[KadrLensView alloc] initWithFrame:owner.view.bounds];
    [lens buildChrome:russian];
    if(!lens.video)return NO;
    host=owner;token=generation;
    [owner.view insertSubview:lens belowSubview:panel];
    lens.video.videoGravity=AVLayerVideoGravityResizeAspect;
    lens.video.player=player;
    if(audio && [AVPictureInPictureController isPictureInPictureSupported]){
        pip=[[AVPictureInPictureController alloc] initWithPlayerLayer:lens.video];
        pip.delegate=owner;
    }
    lens.pipButton.hidden=!pip;
    [self updateLocked:locked automatic:NO alarm:NO];
    return YES;
}
- (void)updateLocked:(BOOL)locked automatic:(BOOL)automatic alarm:(BOOL)alarm {
    pip.canStartPictureInPictureAutomaticallyFromInline=!locked && !alarm && automatic;
}
- (void)layout:(KadrSurfaceLayout)layout {
    lens.frame=layout.bounds;
    [lens layoutChrome:layout.insets];
}
- (void)detachStartingPiP:(BOOL)starting {
    if(detached)return;
    detached=YES;host=nil;
    pip.delegate=nil;
    if(pip.pictureInPictureActive || starting)[pip stopPictureInPicture];
    pip=nil;
    [lens unbindChrome];
    lens.video.player=nil;
    [lens removeFromSuperview];
    lens=nil;
}
@end

@interface KadrAVKitSurface : NSObject <KadrPlayerSurface>
@end
@implementation KadrAVKitSurface {
    __weak UIViewController<KadrSurfaceHost> *host;
    __weak AVPlayer *player;
    AVPlayerViewController *screen;
    UIView *stage;
    NSUInteger token;
    BOOL detached;
}
- (UIView*)stage { return stage; }
- (KadrLensView*)lens { return nil; }
- (AVPlayerViewController*)screen { return screen; }
- (AVPictureInPictureController*)pip { return nil; }
- (BOOL)readyForDisplay { return screen.readyForDisplay; }
- (BOOL)current:(NSUInteger)generation { return host && !detached && token==generation; }
- (BOOL)mount:(UIViewController<KadrSurfaceHost>*)owner below:(UIView*)panel player:(AVPlayer*)transport
    generation:(NSUInteger)generation russian:(BOOL)russian audio:(BOOL)audio locked:(BOOL)locked {
    if(screen || detached || !transport || !owner)return NO;
    screen=[AVPlayerViewController new];
    stage=[[UIView alloc] initWithFrame:owner.view.bounds];
    if(!stage || !screen)return NO;
    host=owner;token=generation;player=transport;
    screen.videoGravity=AVLayerVideoGravityResizeAspect;
    screen.delegate=owner;
    [self updateLocked:locked automatic:NO alarm:NO];
    [owner addChildViewController:screen];
    [owner.view insertSubview:stage belowSubview:panel];
    [stage addSubview:screen.view];
    [screen didMoveToParentViewController:owner];
    return YES;
}
- (void)updateLocked:(BOOL)locked automatic:(BOOL)automatic alarm:(BOOL)alarm {
    screen.showsPlaybackControls=!locked;
    screen.allowsPictureInPicturePlayback=!locked;
    screen.canStartPictureInPictureAutomaticallyFromInline=!locked && automatic;
    if(!locked && !screen.player)screen.player=player;
}
- (void)layout:(KadrSurfaceLayout)layout {
    stage.transform=layout.turn?(CGAffineTransform){0,1,-1,0,0,0}:(CGAffineTransform){1,0,0,1,0,0};
    [stage setBounds:(CGRect){{0,0},layout.size}];
    stage.center=layout.center;
    screen.view.frame=stage.bounds;
}
- (void)detachStartingPiP:(BOOL)starting {
    if(detached)return;
    detached=YES;host=nil;player=nil;
    screen.delegate=nil;
    screen.player=nil;
    [screen willMoveToParentViewController:nil];
    [screen.view removeFromSuperview];
    [screen removeFromParentViewController];
    screen=nil;
    [stage removeFromSuperview];
    stage=nil;
}
@end

id<KadrPlayerSurface> KadrMakeSurface(BOOL useLens) {
    if(useLens)return [KadrLensSurface new];
    return [KadrAVKitSurface new];
}

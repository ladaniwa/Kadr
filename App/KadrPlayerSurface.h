#pragma once
#import "KadrValues.h"
#ifndef KADR_CROSS
#import <UIKit/UIKit.h>
#import <QuartzCore/QuartzCore.h>
#import <AVKit/AVKit.h>
#import <AVFoundation/AVFoundation.h>
#endif

static inline UIColor *ink(void) {
    return [UIColor colorWithRed:0.047 green:0.059 blue:0.082 alpha:1];
}
static inline NSString *lensTime(double seconds) {
    if(!(seconds>=0 && seconds<360000))return @"–:––";
    int t=(int)seconds;
    return t>=3600?[NSString stringWithFormat:@"%d:%02d:%02d",t/3600,(t/60)%60,t%60]:
        [NSString stringWithFormat:@"%d:%02d",t/60,t%60];
}

// Match the dark canvas of the active theme. Only the backing view changes.
static inline unsigned lensMatteRGB(id mode) {
    if(!textValue(mode,20))return 0;
    if([mode isEqualToString:@"graphite"])return 0x24282e;
    if([mode isEqualToString:@"classicTheme"])return 0x0e1114;
    if([mode isEqualToString:@"winter"])return 0x0c141e;
    if([mode isEqualToString:@"holidayTheme"])return 0x180f17;
    if([mode isEqualToString:@"springTheme"])return 0x0a1913;
    if([mode isEqualToString:@"summerTheme"])return 0x061922;
    if([mode isEqualToString:@"autumnTheme"])return 0x1f130d;
    if([mode isEqualToString:@"halloweenTheme"])return 0x150d23;
    if([mode isEqualToString:@"retroTheme"])return 0x210b13;
    return 0;
}

@interface KadrVideoSurface:UIView
@end
@interface KadrTrackButton:UIButton
@property(strong,nonatomic) UILabel *nameLabel,*detailLabel,*mark;
@property(strong,nonatomic) UIView *separator;
- (double)arrangeForWidth:(double)width;
@end
@interface KadrLensView:UIView
@property(readonly) AVPlayerLayer *video;
@property(strong,nonatomic) KadrVideoSurface *videoSurface;
@property(strong,nonatomic) UIView *topBar,*deck;
@property(strong,nonatomic) UIButton *exitButton,*lockButton,*pipButton,*tracksButton,*qualityButton,*rotateButton,*settingsButton;
@property(strong,nonatomic) UIButton *playButton,*backButton,*aheadButton,*elapsed,*durationLabel;
@property(strong,nonatomic) AVRoutePickerView *route;
@property(strong,nonatomic) UISlider *timeline;
@property(strong,nonatomic) UITapGestureRecognizer *tap;
@property(nonatomic) BOOL visible, running, russian;
@property(strong,nonatomic) UIView *trackOverlay,*trackCard,*trackDivider;
@property(strong,nonatomic) UIVisualEffectView *trackBlur;
@property(strong,nonatomic) UIButton *trackIcon,*trackDismiss;
@property(strong,nonatomic) UIScrollView *trackScroll;
@property(strong,nonatomic) UILabel *trackHeading;
@property(strong,nonatomic) UIButton *trackClose,*trackInfo;
@property(strong,nonatomic) NSArray *trackRows,*qualityHeights;
@property(weak,nonatomic) AVPlayerItem *qualityItem;
@property(nonatomic) NSUInteger qualityEpoch;
@property(nonatomic) BOOL qualityOpen;
- (void)applyContrast;
- (void)setRunningIcon:(BOOL)running;
- (void)applyMatte:(id)mode;
- (void)buildChrome:(BOOL)ru;
- (void)layoutChrome:(UIEdgeInsets)s;
- (void)setChrome:(BOOL)show;
- (void)openTrackPopup:(id)target local:(BOOL)local;
- (void)closeTrackPopup;
- (void)unbindChrome;
- (void)renderTrackRows:(NSArray*)rows target:(id)target;
- (void)layoutTrackPopup:(UIEdgeInsets)s;
@end

typedef struct {
    CGRect bounds;
    UIEdgeInsets insets;
    CGSize size;
    CGPoint center;
    BOOL turn;
} KadrSurfaceLayout;

@protocol KadrSurfaceHost <AVPlayerViewControllerDelegate,AVPictureInPictureControllerDelegate>
@end

// All operations run on main. One surface per generation. The playback
// session remains the sole source of transport and playback decisions.
@protocol KadrPlayerSurface
@property(nonatomic,readonly) UIView *stage;
@property(nonatomic,readonly) KadrLensView *lens;
@property(nonatomic,readonly) AVPlayerViewController *screen;
@property(nonatomic,readonly) AVPictureInPictureController *pip;
@property(nonatomic,readonly) BOOL readyForDisplay;
- (BOOL)mount:(UIViewController<KadrSurfaceHost>*)owner below:(UIView*)panel player:(AVPlayer*)player
    generation:(NSUInteger)generation russian:(BOOL)russian audio:(BOOL)audio locked:(BOOL)locked;
- (BOOL)current:(NSUInteger)generation;
- (void)updateLocked:(BOOL)locked automatic:(BOOL)automatic alarm:(BOOL)alarm;
- (void)layout:(KadrSurfaceLayout)layout;
- (void)detachStartingPiP:(BOOL)starting;
@end

id<KadrPlayerSurface> KadrMakeSurface(BOOL useLens);

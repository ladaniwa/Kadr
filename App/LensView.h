#import "LensLayout.h"

static UIColor *lensWhite(void) { return [UIColor colorWithRed:1 green:1 blue:1 alpha:1]; }
static UIColor *lensAccent(void) { return [UIColor colorWithRed:0.55 green:0.96 blue:0.82 alpha:1]; }
static NSString *lensTime(double seconds) {
    if(!(seconds>=0 && seconds<360000))return @"–:––";
    int t=(int)seconds;
    return t>=3600?[NSString stringWithFormat:@"%d:%02d:%02d",t/3600,(t/60)%60,t%60]:
        [NSString stringWithFormat:@"%d:%02d",t/60,t%60];
}

// This surface is the video layer itself. Only the session owns transport policy.
@interface KadrLensView:UIView
@property(readonly) AVPlayerLayer *video;
@property(strong,nonatomic) UIView *topBar,*deck;
@property(strong,nonatomic) UIButton *exitButton,*lockButton,*pipButton,*tracksButton,*rotateButton,*settingsButton;
@property(strong,nonatomic) UIButton *playButton,*backButton,*aheadButton,*elapsed,*durationLabel;
@property(strong,nonatomic) AVRoutePickerView *route;
@property(strong,nonatomic) UISlider *timeline;
@property(strong,nonatomic) UITapGestureRecognizer *tap;
@property(nonatomic) BOOL visible, running, russian;
@end

@implementation KadrLensView
+ (Class)layerClass {return [AVPlayerLayer class];}
- (AVPlayerLayer*)video {return (AVPlayerLayer*)self.layer;}
- (UIButton*)button:(UIView*)bar symbol:(NSString*)symbol label:(NSString*)label {
    UIButton *b=[UIButton buttonWithType:0];
    b.tintColor=lensWhite();
    [b setTitleColor:b.tintColor forState:0];
    if(symbol)[b setImage:[UIImage systemImageNamed:symbol] forState:0];
    b.accessibilityLabel=label;
    [bar addSubview:b];
    return b;
}
- (void)applyContrast {
    UIColor *glass=[UIColor colorWithRed:0.045 green:0.079 blue:0.105
        alpha:UIAccessibilityIsReduceTransparencyEnabled()?1:0.87];
    self.topBar.backgroundColor=glass;
    self.deck.backgroundColor=glass;
}
- (void)setRunningIcon:(BOOL)running {
    self.running=running;
    [self.playButton setImage:[UIImage systemImageNamed:running?@"pause.fill":@"play.fill"] forState:0];
    self.playButton.accessibilityLabel=running?(self.russian?@"Пауза":@"Pause"):(self.russian?@"Смотреть":@"Play");
}
- (void)buildChrome:(BOOL)ru {
    self.accessibilityIdentifier=@"LensStage";
    self.russian=ru;
    self.visible=YES;
    self.backgroundColor=ink();
    self.topBar=[UIView new];self.deck=[UIView new];
    [self addSubview:self.topBar];[self addSubview:self.deck];
    self.topBar.layer.cornerRadius=26;
    self.deck.layer.cornerRadius=28;
    [self applyContrast];
    self.exitButton=[self button:self.topBar symbol:@"chevron.backward" label:ru?@"Закрыть видео":@"Close video"];
    self.lockButton=[self button:self.topBar symbol:@"lock.fill" label:ru?@"Заблокировать касания":@"Lock touches"];
    self.tracksButton=[self button:self.topBar symbol:@"captions.bubble" label:ru?@"Звук и субтитры":@"Audio and subtitles"];
    self.pipButton=[self button:self.topBar symbol:@"pip.enter" label:ru?@"Картинка в картинке":@"Picture in Picture"];
    self.route=[AVRoutePickerView new];
    self.route.tintColor=lensWhite();self.route.activeTintColor=lensAccent();
    self.route.prioritizesVideoDevices=YES;
    [self.topBar addSubview:self.route];
    self.elapsed=[self button:self.deck symbol:nil label:nil];
    self.durationLabel=[self button:self.deck symbol:nil label:nil];
    UIFont *clockFont=[UIFont monospacedDigitSystemFontOfSize:13 weight:0.23];
    self.elapsed.titleLabel.font=clockFont;self.durationLabel.titleLabel.font=clockFont;
    self.elapsed.userInteractionEnabled=NO;self.durationLabel.userInteractionEnabled=NO;
    self.timeline=[UISlider new];self.timeline.continuous=NO;
    self.timeline.minimumTrackTintColor=lensAccent();
    self.timeline.accessibilityLabel=ru?@"Позиция видео":@"Playback position";
    [self.deck addSubview:self.timeline];
    self.rotateButton=[self button:self.deck symbol:@"rotate.right" label:nil];
    self.backButton=[self button:self.deck symbol:@"gobackward.10" label:ru?@"Назад на 10 секунд":@"Back 10 seconds"];
    self.playButton=[self button:self.deck symbol:nil label:nil];
    self.exitButton.accessibilityIdentifier=@"LensBack";
    self.playButton.accessibilityIdentifier=@"LensPlayPause";
    self.rotateButton.accessibilityIdentifier=@"LensRotate";
    self.pipButton.accessibilityIdentifier=@"LensPiP";
    self.playButton.layer.cornerRadius=24;
    self.playButton.tintColor=ink();self.playButton.backgroundColor=lensAccent();
    [self setRunningIcon:NO];
    self.aheadButton=[self button:self.deck symbol:@"goforward.10" label:ru?@"Вперёд на 10 секунд":@"Forward 10 seconds"];
    self.settingsButton=[self button:self.deck symbol:@"slider.horizontal.3"
        label:ru?@"Настройки, скорость, качество и диагностика":@"Settings, speed, quality and diagnostics"];
}
- (void)layoutChrome:(UIEdgeInsets)s {
    CGSize size=self.bounds.size;
    double w=size.width-s.left-s.right;
    LensLayout l=lensLayout(w);
    double x=s.left+w/2;
    self.topBar.frame=(CGRect){{x-l.topWidth/2,s.top+8},{l.topWidth,54}};
    self.exitButton.frame=(CGRect){{8,5},{44,44}};
    [self.lockButton setTitle:l.lockWidth>44?(self.russian?@"  Замок":@"  Lock"):nil forState:0];
    self.lockButton.frame=(CGRect){{52+l.gap,5},{l.lockWidth,44}};
    self.tracksButton.frame=(CGRect){{52+l.lockWidth+2*l.gap,5},{44,44}};
    self.pipButton.frame=(CGRect){{96+l.lockWidth+3*l.gap,5},{44,44}};
    self.route.frame=(CGRect){{l.topWidth-52,5},{44,44}};
    self.deck.frame=(CGRect){{x-l.bottomWidth/2,size.height-s.bottom-116},{l.bottomWidth,108}};
    self.elapsed.frame=(CGRect){{4,3},{70,44}};
    self.timeline.frame=(CGRect){{76,3},{l.track,44}};
    self.durationLabel.frame=(CGRect){{l.bottomWidth-74,3},{70,44}};
    UIButton *row[]={self.rotateButton,self.backButton,self.playButton,self.aheadButton,self.settingsButton};
    for(int i=0;i<5;i++)row[i].frame=(CGRect){{8+(i+0.5)*l.rail-24,51},{48,48}};
    BOOL wide=size.width>size.height;
    self.rotateButton.accessibilityLabel=wide?(self.russian?@"Вертикально":@"Portrait"):(self.russian?@"Горизонтально":@"Landscape");
}
- (void)setChrome:(BOOL)show {
    self.visible=show;
    self.topBar.userInteractionEnabled=self.deck.userInteractionEnabled=show;
    self.topBar.accessibilityElementsHidden=self.deck.accessibilityElementsHidden=!show;
    [UIView animateWithDuration:UIAccessibilityIsReduceMotionEnabled()?0:0.18 delay:0
        options:UIViewAnimationOptionAllowUserInteraction|UIViewAnimationOptionBeginFromCurrentState
        animations:^{self.topBar.alpha=self.deck.alpha=show?1:0;} completion:nil];
}
@end

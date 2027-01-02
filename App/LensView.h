#import "LensLayout.h"

static UIColor *lensWhite(void) { return [UIColor colorWithRed:1 green:1 blue:1 alpha:1]; }
static UIColor *lensAccent(void) { return [UIColor colorWithRed:0.55 green:0.96 blue:0.82 alpha:1]; }
// PiP owns only the video presentation. Keep chrome on sibling views.
@implementation KadrVideoSurface
+ (Class)layerClass {return [AVPlayerLayer class];}
@end

// A single accessible control, with an independent text column and selection mark.
static UIFont *trackFont(double size,double weight) {
    return [[UIFontMetrics defaultMetrics] scaledFontForFont:[UIFont systemFontOfSize:size weight:weight]
        maximumPointSize:size+8];
}
@implementation KadrTrackButton
- (double)arrangeForWidth:(double)width {
    double textWidth=lensMax(0,width-44);
    CGSize fit={textWidth,4096};
    double title=[self.nameLabel sizeThatFits:fit].height+1;
    double detail=self.detailLabel.text.length?[self.detailLabel sizeThatFits:fit].height+5:0;
    double height=title+detail+14;
    if(height<44)height=44;
    double y=(height-title-detail)/2;
    self.nameLabel.frame=(CGRect){{4,y},{textWidth,title}};
    self.detailLabel.frame=(CGRect){{4,y+title+4},{textWidth,detail?detail-4:0}};
    self.mark.frame=(CGRect){{width-30,(height-26)/2},{26,26}};
    self.separator.frame=(CGRect){{4,height-0.5},{width-8,0.5}};
    return height;
}
@end

@implementation KadrLensView
- (AVPlayerLayer*)video {return (AVPlayerLayer*)self.videoSurface.layer;}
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
    BOOL solid=UIAccessibilityIsReduceTransparencyEnabled();
    self.trackBlur.hidden=solid;
    self.trackCard.backgroundColor=[UIColor colorWithRed:0.13 green:0.13 blue:0.14 alpha:solid?1:0.42];
}
- (void)setRunningIcon:(BOOL)running {
    self.running=running;
    [self.playButton setImage:[UIImage systemImageNamed:running?@"pause.fill":@"play.fill"] forState:0];
    self.playButton.accessibilityLabel=running?(self.russian?@"Пауза":@"Pause"):(self.russian?@"Смотреть":@"Play");
}
- (void)applyMatte:(id)mode {
    unsigned rgb=lensMatteRGB(mode);
    self.backgroundColor=[UIColor colorWithRed:(rgb>>16)/255.0 green:((rgb>>8)&255)/255.0 blue:(rgb&255)/255.0 alpha:1];
}
- (void)buildChrome:(BOOL)ru {
    self.accessibilityIdentifier=@"LensStage";
    self.russian=ru;
    self.visible=YES;
    [self applyMatte:@"oled"];
    self.videoSurface=[KadrVideoSurface new];
    self.videoSurface.opaque=NO;
    self.videoSurface.backgroundColor=[UIColor colorWithRed:0 green:0 blue:0 alpha:0];
    self.videoSurface.userInteractionEnabled=NO;
    self.videoSurface.accessibilityElementsHidden=YES;
    [self addSubview:self.videoSurface];
    self.topBar=[UIView new];self.deck=[UIView new];
    [self addSubview:self.topBar];[self addSubview:self.deck];
    self.topBar.layer.cornerRadius=26;
    self.deck.layer.cornerRadius=28;
    [self applyContrast];
    self.exitButton=[self button:self.topBar symbol:@"chevron.backward" label:ru?@"Закрыть видео":@"Close video"];
    self.lockButton=[self button:self.topBar symbol:@"lock.fill" label:ru?@"Заблокировать касания":@"Lock touches"];
    self.tracksButton=[self button:self.topBar symbol:@"captions.bubble" label:ru?@"Звук и субтитры":@"Audio and subtitles"];
    self.pipButton=[self button:self.topBar symbol:@"pip.enter" label:ru?@"Картинка в картинке":@"Picture in Picture"];
    self.qualityButton=[self button:self.topBar symbol:@"slider.horizontal.below.rectangle" label:ru?@"Качество видео":@"Video quality"];
    self.qualityButton.hidden=YES;
    self.qualityButton.accessibilityIdentifier=@"LensQuality";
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
    self.timeline.accessibilityIdentifier=@"LensTimeline";
    [self.deck addSubview:self.timeline];
    self.settingsButton=[self button:self.deck symbol:@"slider.horizontal.3"
        label:ru?@"Настройки, скорость, качество и диагностика":@"Settings, speed, quality and diagnostics"];
    self.settingsButton.accessibilityIdentifier=@"LensSettings";
    self.backButton=[self button:self.deck symbol:@"gobackward.10" label:ru?@"Назад на 10 секунд":@"Back 10 seconds"];
    self.playButton=[self button:self.deck symbol:nil label:nil];
    self.tracksButton.accessibilityIdentifier=@"LensTracks";
    self.exitButton.accessibilityIdentifier=@"LensBack";
    self.playButton.accessibilityIdentifier=@"LensPlayPause";
    self.pipButton.accessibilityIdentifier=@"LensPiP";
    self.playButton.layer.cornerRadius=24;
    self.playButton.tintColor=ink();self.playButton.backgroundColor=lensAccent();
    [self setRunningIcon:NO];
    self.aheadButton=[self button:self.deck symbol:@"goforward.10" label:ru?@"Вперёд на 10 секунд":@"Forward 10 seconds"];
    self.rotateButton=[self button:self.deck symbol:@"arrow.up.left.and.arrow.down.right" label:ru?@"На весь экран":@"Full screen"];
    self.rotateButton.accessibilityIdentifier=@"LensRotate";
    self.deck.accessibilityElements=@[self.elapsed,self.timeline,self.durationLabel,self.settingsButton,
        self.backButton,self.playButton,self.aheadButton,self.rotateButton];
}
- (void)layoutChrome:(UIEdgeInsets)s {
    self.videoSurface.frame=self.bounds;
    CGSize size=self.bounds.size;
    double w=size.width-s.left-s.right;
    LensLayout l=lensChromeLayout(w,!self.pipButton.hidden,!self.qualityButton.hidden);
    double x=s.left+w/2;
    self.topBar.frame=(CGRect){{x-l.topWidth/2,s.top+8},{l.topWidth,l.topHeight}};
    [self.lockButton setTitle:l.lockWidth>44?(self.russian?@"  Замок":@"  Lock"):nil forState:0];
    UIView *top[]={self.exitButton,self.lockButton,self.tracksButton,self.pipButton,self.qualityButton,self.route};
    for(int i=0,j=0;i<6;i++){
        if(top[i].hidden)continue;
        LensRect r=lensTopTarget(l,j++);
        top[i].frame=(CGRect){{r.x,r.y},{r.width,r.height}};
    }
    self.deck.frame=(CGRect){{x-l.bottomWidth/2,size.height-s.bottom-116},{l.bottomWidth,108}};
    self.elapsed.frame=(CGRect){{4,3},{l.clockWidth,44}};
    self.timeline.frame=(CGRect){{6+l.clockWidth,3},{l.track,44}};
    self.durationLabel.frame=(CGRect){{l.bottomWidth-4-l.clockWidth,3},{l.clockWidth,44}};
    UIButton *row[]={self.settingsButton,self.backButton,self.playButton,self.aheadButton,self.rotateButton};
    for(int i=0;i<5;i++){
        LensRect r=lensDeckTarget(l,i);
        row[i].frame=(CGRect){{r.x,r.y},{r.width,r.height}};
    }
    BOOL wide=size.width>size.height;
    [self layoutTrackPopup:s];
    NSString *label=wide?(self.russian?@"Выйти из полного экрана":@"Exit full screen"):
        (self.russian?@"На весь экран":@"Full screen");
    if(![self.rotateButton.accessibilityLabel isEqualToString:label]){
        [self.rotateButton setImage:[UIImage systemImageNamed:wide?@"arrow.down.right.and.arrow.up.left":
            @"arrow.up.left.and.arrow.down.right"] forState:0];
        self.rotateButton.accessibilityLabel=label;
    }
}
- (void)setChrome:(BOOL)show {
    self.visible=show;
    self.topBar.userInteractionEnabled=self.deck.userInteractionEnabled=show;
    self.topBar.accessibilityElementsHidden=self.deck.accessibilityElementsHidden=!show || self.trackOverlay!=nil;
    [UIView animateWithDuration:UIAccessibilityIsReduceMotionEnabled()?0:0.18 delay:0
        options:UIViewAnimationOptionAllowUserInteraction|UIViewAnimationOptionBeginFromCurrentState
        animations:^{self.topBar.alpha=self.deck.alpha=show?1:0;} completion:nil];
}
// A compact scrollable card is a sibling of the video surface, never part of
// the AVPlayerLayer and never a full-page WebKit panel.
- (void)openTrackPopup:(id)target local:(BOOL)local {
    if(self.trackOverlay)return;
    self.trackOverlay=[UIView new];
    self.trackOverlay.backgroundColor=[UIColor colorWithRed:0 green:0 blue:0 alpha:0.32];
    self.trackOverlay.accessibilityViewIsModal=YES;
    [self addSubview:self.trackOverlay];
    self.trackDismiss=[self button:self.trackOverlay symbol:nil label:@""];
    self.trackDismiss.accessibilityElementsHidden=YES;
    [self.trackDismiss addTarget:target action:@selector(closeLensTracks) forControlEvents:UIControlEventTouchUpInside];
    self.trackCard=[UIView new];self.trackCard.layer.cornerRadius=30;
    self.trackCard.clipsToBounds=YES;[self.trackOverlay addSubview:self.trackCard];
    self.trackBlur=[[UIVisualEffectView alloc] initWithEffect:[UIBlurEffect effectWithStyle:UIBlurEffectStyleDark]];
    [self.trackCard addSubview:self.trackBlur];
    self.trackDivider=[UIView new];
    self.trackDivider.backgroundColor=[UIColor colorWithRed:1 green:1 blue:1 alpha:0.2];
    [self.trackCard addSubview:self.trackDivider];
    self.trackIcon=[self button:self.trackCard symbol:@"captions.bubble" label:@""];
    self.trackIcon.userInteractionEnabled=NO;
    self.trackIcon.accessibilityElementsHidden=YES;
    self.trackHeading=[UILabel new];self.trackHeading.textAlignment=1;
    self.trackHeading.text=self.russian?@"Звук и субтитры":@"Audio and subtitles";
    self.trackHeading.textColor=lensWhite();self.trackHeading.font=trackFont(16,0.4);
    self.trackHeading.numberOfLines=0;
    self.trackHeading.accessibilityTraits=UIAccessibilityTraitHeader;
    [self.trackCard addSubview:self.trackHeading];
    self.trackClose=[self button:self.trackCard symbol:@"xmark" label:self.russian?@"Закрыть выбор дорожек":@"Close tracks"];
    self.trackClose.accessibilityIdentifier=@"LensTracksClose";
    self.trackClose.tintColor=[UIColor colorWithRed:0.84 green:0.84 blue:0.86 alpha:1];
    [self.trackClose addTarget:target action:@selector(closeLensTracks) forControlEvents:UIControlEventTouchUpInside];
    if(local){
        self.trackInfo=[self button:self.trackCard symbol:@"info.circle" label:self.russian?@"Диагностика дорожек":@"Track diagnostics"];
        self.trackInfo.accessibilityIdentifier=@"LensTrackDiagnostics";
        [self.trackInfo addTarget:target action:@selector(toggleLensTrackDiagnostic) forControlEvents:UIControlEventTouchUpInside];
    }
    self.trackScroll=[UIScrollView new];self.trackScroll.contentInsetAdjustmentBehavior=UIScrollViewContentInsetAdjustmentNever;
    [self.trackCard addSubview:self.trackScroll];
    self.topBar.accessibilityElementsHidden=self.deck.accessibilityElementsHidden=YES;
    [self applyContrast];[self layoutTrackPopup:self.safeAreaInsets];
    self.trackCard.alpha=0;
    [UIView animateWithDuration:UIAccessibilityIsReduceMotionEnabled()?0:0.16 delay:0
        options:UIViewAnimationOptionBeginFromCurrentState animations:^{self.trackCard.alpha=1;} completion:nil];
}
// Only app-owned controls are unbound. Leave the system route picker alone.
- (void)unbindChrome {
    UIButton *buttons[]={self.exitButton,self.lockButton,self.rotateButton,self.pipButton,
        self.playButton,self.settingsButton,self.tracksButton,self.qualityButton,self.backButton,self.aheadButton};
    for(NSUInteger i=0;i<sizeof(buttons)/sizeof(buttons[0]);i++)
        [buttons[i] removeTarget:nil action:NULL forControlEvents:UIControlEventTouchUpInside];
    [self.timeline removeTarget:nil action:NULL forControlEvents:UIControlEventValueChanged];
    if(self.tap){
        [self.tap removeTarget:nil action:NULL];
        self.tap.delegate=nil;
        [self removeGestureRecognizer:self.tap];
        self.tap=nil;
    }
    [self closeTrackPopup];
}
- (void)removeTrackRows {
    for(NSUInteger i=0;i<self.trackRows.count;i++){
        UIView *row=self.trackRows[i];
        if([row isKindOfClass:[KadrTrackButton class]])
            [(KadrTrackButton*)row removeTarget:nil action:NULL forControlEvents:UIControlEventTouchUpInside];
        [row removeFromSuperview];
    }
    self.trackRows=nil;
}
- (void)closeTrackPopup {
    self.qualityOpen=NO;
    [self.trackClose removeTarget:nil action:NULL forControlEvents:UIControlEventTouchUpInside];
    [self.trackDismiss removeTarget:nil action:NULL forControlEvents:UIControlEventTouchUpInside];
    [self.trackInfo removeTarget:nil action:NULL forControlEvents:UIControlEventTouchUpInside];
    [self removeTrackRows];
    [self.trackOverlay removeFromSuperview];
    self.trackOverlay=nil;self.trackCard=nil;self.trackScroll=nil;self.trackHeading=nil;self.trackClose=nil;self.trackInfo=nil;
    self.trackBlur=nil;self.trackIcon=nil;self.trackDivider=nil;self.trackDismiss=nil;
    self.topBar.accessibilityElementsHidden=self.deck.accessibilityElementsHidden=!self.visible;
}
- (void)renderTrackRows:(NSArray*)rows target:(id)target {
    if(!self.trackOverlay)return;
    CGPoint offset=self.trackScroll.contentOffset;
    [self removeTrackRows];
    NSMutableArray *views=[NSMutableArray new];
    for(NSUInteger n=0;n<rows.count;n++){
        NSDictionary *row=rows[n];NSString *label=row[@"label"];
        UIView *view;
        if(row[@"choice"]){
            BOOL selected=[row[@"selected"] boolValue];
            KadrTrackButton *b=[KadrTrackButton new];
            [self.trackScroll addSubview:b];
            b.accessibilityLabel=label;
            b.accessibilityIdentifier=row[@"identifier"];b.tag=[row[@"choice"] integerValue];
            b.accessibilityTraits=UIAccessibilityTraitButton|(selected?UIAccessibilityTraitSelected:0);
            b.accessibilityValue=selected?(self.russian?@"Выбрано":@"Selected"):@"";
            b.nameLabel=[UILabel new];b.detailLabel=[UILabel new];b.mark=[UILabel new];
            [b addSubview:b.nameLabel];[b addSubview:b.detailLabel];[b addSubview:b.mark];
            b.nameLabel.text=row[@"title"]?:label;
            b.nameLabel.font=trackFont(16,0);
            b.nameLabel.textColor=lensWhite();
            b.detailLabel.text=row[@"detail"];
            b.detailLabel.font=trackFont(13,0);
            b.detailLabel.textColor=[UIColor colorWithRed:0.82 green:0.82 blue:0.84 alpha:1];
            b.nameLabel.numberOfLines=b.detailLabel.numberOfLines=0;
            b.mark.text=selected?@"✓":@"";
            b.mark.textAlignment=1;
            b.mark.font=[UIFont systemFontOfSize:19 weight:0.2];
            b.mark.textColor=lensWhite();
            if(n+1<rows.count){
                b.separator=[UIView new];b.separator.userInteractionEnabled=NO;
                b.separator.backgroundColor=[UIColor colorWithRed:1 green:1 blue:1 alpha:0.16];
                [b addSubview:b.separator];
            }
            b.enabled=![row[@"disabled"] boolValue];
            [b addTarget:target action:@selector(lensTrackChoice:) forControlEvents:UIControlEventTouchUpInside];
            view=b;
        }else{
            UILabel *l=[UILabel new];l.text=label;l.numberOfLines=0;
            BOOL heading=[row[@"header"] boolValue];
            l.font=trackFont(heading?13:14,heading?0.3:0);
            l.textColor=heading?[UIColor colorWithRed:0.8 green:0.8 blue:0.82 alpha:1]:lensWhite();
            if(heading)l.accessibilityTraits=UIAccessibilityTraitHeader;
            [self.trackScroll addSubview:l];view=l;
        }
        [views addObject:view];
    }
    self.trackRows=views;[self layoutTrackPopup:self.safeAreaInsets];
    double max=self.trackScroll.contentSize.height-self.trackScroll.bounds.size.height;
    self.trackScroll.contentOffset=(CGPoint){0,offset.y<0?0:offset.y>(max>0?max:0)?(max>0?max:0):offset.y};
}
- (void)layoutTrackPopup:(UIEdgeInsets)s {
    if(!self.trackOverlay)return;
    CGSize size=self.bounds.size;
    double w=size.width-s.left-s.right,h=size.height-s.top-s.bottom;
    double width=lensTrackLayout(w,h,0,0).width;
    double textWidth=lensMax(0,width-24);
    double headingWidth=lensMax(0,width-112);
    // Fit the actual localized title at the preferred text size, while leaving
    // separate 44-point close/info targets and a scrollable list beneath it.
    self.trackHeading.font=trackFont(16,0.4);
    double headingHeight=lensMax(24,[self.trackHeading sizeThatFits:(CGSize){headingWidth,4096}].height+1);
    double headerHeight=30+headingHeight+10;
    double maxHeight=lensTrackLayout(w,h,4096,0).height;
    headerHeight=lensMin(headerHeight,lensMax(0,maxHeight-48));
    headingHeight=lensMax(0,lensMin(headingHeight,headerHeight-34));
    double total=6;
    for(NSUInteger i=0;i<self.trackRows.count;i++){
        UIView *v=self.trackRows[i];
        BOOL button=[v isKindOfClass:[UIButton class]];
        double rh=button?[(KadrTrackButton*)v arrangeForWidth:textWidth]:
            [v sizeThatFits:(CGSize){textWidth,4096}].height+12;
        v.frame=(CGRect){{0,total},{textWidth,rh}};
        total+=rh+(button?1:0);
    }
    total+=8;
    double height=lensTrackLayout(w,h,total,headerHeight+4).height;
    self.trackOverlay.frame=self.bounds;
    self.trackDismiss.frame=self.trackOverlay.bounds;
    self.trackCard.frame=(CGRect){{s.left+(w-width)/2,s.top+(h-height)/2},{width,height}};
    self.trackBlur.frame=self.trackCard.bounds;
    self.trackIcon.frame=(CGRect){{(width-28)/2,6},{28,24}};
    self.trackHeading.frame=(CGRect){{56,30},{headingWidth,headingHeight}};
    self.trackInfo.frame=(CGRect){{6,7},{44,44}};
    self.trackClose.frame=(CGRect){{width-50,7},{44,44}};
    self.trackDivider.frame=(CGRect){{0,headerHeight},{width,0.5}};
    self.trackScroll.frame=(CGRect){{12,headerHeight+1},{textWidth,lensMax(0,height-headerHeight-4)}};
    self.trackScroll.contentSize=(CGSize){textWidth,total};
}
@end

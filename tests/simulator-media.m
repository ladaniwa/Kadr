// Simulator-only executable, disposable app sandbox, local assets and loopback HLS.
#define KADR_SIM_TEST 1
#define KADR_MEDIA_TEST 1
#import "../App/main.m"
#if !TARGET_OS_SIMULATOR
#error Simulator only
#endif

@implementation Cinema (MediaSmoke)
- (NSDictionary*)trackCommand:(NSString*)kind index:(NSNumber*)index {
    return @{@"id":@(streamID),@"epoch":@((NSInteger)generation),@"revision":@(mediaRevision),
             @"kind":kind,@"index":index};
}
- (BOOL)rejectInvalidTracks {
    NSDictionary *valid=[self trackCommand:@"audio" index:@0];
    for(NSString *key in @[@"id",@"epoch",@"revision",@"index"]){
        for(NSNumber *number in @[@YES,@0.5,@999999,@(__builtin_nan(""))]){
            NSMutableDictionary *bad=[NSMutableDictionary dictionaryWithDictionary:valid];
            bad[key]=number;
            if([self selectTrack:bad])return NO;
        }
    }
    if([self selectTrack:[self trackCommand:@"audio" index:@(-2)]] ||
       [self selectTrack:[self trackCommand:@"subtitle" index:@64]] ||
       [self selectTrack:[self trackCommand:@"other" index:@0]])return NO;
    BOOL oldCost=costly,oldPermission=permission;
    costly=YES;permission=NO;
    BOOL accepted=[self selectTrack:valid];
    costly=oldCost;permission=oldPermission;
    mediaAlarm=YES;
    accepted|=[self selectTrack:valid];
    mediaAlarm=NO;
    return !accepted;
}
+ (void)load {
    dispatch_async(dispatch_get_main_queue(), ^{
        __block int phase=0,pass=0;
        __block BOOL busy=NO;
        __block AVPlayer *player=nil;
        __block AVPlayerItem *item=nil;
        __block NSDictionary *stale=nil;
        __block NSUInteger epoch=0;
        __block NSInteger revision=0;
        __block double position=0;
        [NSTimer scheduledTimerWithTimeInterval:0.25 repeats:YES block:^(NSTimer *timer){
            Cinema *app=((AppDelegate*)UIApplication.sharedApplication.delegate).controller;
            if(!app || busy || !app->ready || app->sceneInactive)return;
            void (^finish)(NSString*)=^(NSString *result){
                [timer invalidate];
                [result writeToURL:localURL(@"media.txt") atomically:YES encoding:NSUTF8StringEncoding error:NULL];
            };
#define REQUIRE(ok) do {if(!(ok)){finish([NSString stringWithFormat:@"FAIL media pass %d phase %d line %d",pass,phase,__LINE__]);return;}}while(0)
            if(phase==0){
                if(!app->online || app->costly)return;
                busy=YES;
                NSString *code=[NSString stringWithFormat:
                    @"(()=>{if(!net.allowed||!installation)return false;"
                     "if(mode==='intro')action('intro-skip');prefs.lens=%@;"
                     "NativeStream.open('https://example.org/%@',false);show('settings');return opened})()",
                     pass==2?@"true":@"false",pass?@"master.m3u8":@"fixture.mp4"];
                [app->panel evaluateJavaScript:code completionHandler:^(id value,NSError *error){
                    if(error)finish(@"FAIL media init");
                    else if([value isEqual:@YES])phase=1;
                    busy=NO;
                }];
                return;
            }
            if(phase==1){
                if(!app->mediaOptions[0] || !app->mediaOptions[1] || app->transport.currentItem.status!=1 ||
                   !(CMTimeGetSeconds(app->transport.currentTime)>0.25))return;
                if(item)REQUIRE(![app ownsMediaItem:item epoch:epoch]);
                if(stale)REQUIRE(![app selectTrack:stale]);
                epoch=app->generation;player=app->transport;item=player.currentItem;
                REQUIRE(app->mediaObserver && app->mediaItem==item);
                REQUIRE(pass==2 ? (app->lens.video.player==player && !app->screen) :
                                  (app->screen.player==player && !app->lens));
                if(!pass){
                    REQUIRE(!app->mediaGroups[0] && !app->mediaGroups[1]);
                    REQUIRE(![app selectTrack:[app trackCommand:@"audio" index:@0]]);
                    phase=10;
                }else{
                    REQUIRE(app->mediaOptions[0].count==2 && app->mediaOptions[1].count==1);
                    REQUIRE(app->mediaGroups[1].allowsEmptySelection);
                    [player pause];player.defaultRate=1.25;
                    position=CMTimeGetSeconds(player.currentTime);
                    REQUIRE([app rejectInvalidTracks]);
                    // Exercise the real WK select/change command before direct API checks.
                    NSInteger next=[[app mediaSnapshot:0][@"selected"] integerValue]==0?1:0;
                    stale=[app trackCommand:@"audio" index:@(next)];
                    phase=12;
                }
                return;
            }
            if(phase==12){
                busy=YES;
                [app->panel evaluateJavaScript:[NSString stringWithFormat:
                    @"(()=>{const a=document.getElementById('track-audio');if(!a)return false;"
                     "a.value='%ld';a.dispatchEvent(new Event('change',{bubbles:true}));return true})()",
                     (long)[stale[@"index"] integerValue]]
                    completionHandler:^(id value,NSError *error){
                        if(error)finish(@"FAIL dispatching track selection");
                        else if([value isEqual:@YES])phase=13;
                        busy=NO;
                    }];
                return;
            }
            if(phase==13){
                if([[app mediaSnapshot:0][@"selected"] integerValue]!=[stale[@"index"] integerValue])return;
                phase=2;
            }
            if(phase>=2 && phase<=10 && pass){
                REQUIRE(app->transport==player && player.currentItem==item && epoch==app->generation);
                REQUIRE(player.rate==0 && player.defaultRate==1.25);
                REQUIRE(__builtin_fabs(CMTimeGetSeconds(player.currentTime)-position)<0.5);
            }
            if(phase>=2 && phase<=7){
                // Explicit A, B, Auto, subtitle On, Off, Auto. Wait for actual selection.
                int choices[]={0,1,-1,0,-2,-1};
                int n=phase-2;
                if(n>0 && choices[n-1]!=-1 &&
                   [[app mediaSnapshot:n-1<3?0:1][@"selected"] integerValue]!=choices[n-1])return;
                NSString *kind=n<3?@"audio":@"subtitle";
                stale=[app trackCommand:kind index:@(choices[n])];
                REQUIRE([app selectTrack:stale]);
                REQUIRE(![app selectTrack:stale]);
                phase++;
            }else if(phase==8){
                // Simulate AVKit changing a selection outside the panel.
                NSInteger current=[[app mediaSnapshot:0][@"selected"] integerValue];
                revision=app->mediaRevision;
                NSInteger next=current==0?1:0;
                stale=[app trackCommand:@"audio" index:@(next)];
                [item selectMediaOption:app->mediaOptions[0][next] inMediaSelectionGroup:app->mediaGroups[0]];
                phase=9;
            }else if(phase==9){
                if(app->mediaRevision<=revision ||
                   [[app mediaSnapshot:0][@"selected"] integerValue]!=[stale[@"index"] integerValue])return;
                busy=YES;
                [app->panel evaluateJavaScript:[NSString stringWithFormat:
                    @"document.getElementById('track-audio')?.value==='%ld'",(long)[stale[@"index"] integerValue]]
                    completionHandler:^(id value,NSError *error){
                        if(error)finish(@"FAIL reading media panel");
                        else if([value isEqual:@YES])phase=10;
                        busy=NO;
                    }];
            }else if(phase==10){
                [app->panel evaluateJavaScript:@"NativeStream.returnToSite()" completionHandler:nil];
                phase=11;
            }else if(phase==11 && !app->transport){
                REQUIRE(!app->mediaItem && !app->mediaObserver && !app->mediaGroups[0] && !app->mediaGroups[1]);
                if(++pass==3)finish(@"PASS media MP4 empty, AVKit and Lens HLS A/B/Auto, WebVTT On/Off/Auto, observer, item, pause, rate, stale and gate");
                else phase=0;
            }
#undef REQUIRE
        }];
    });
}
@end

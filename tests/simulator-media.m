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
    BOOL oldCost=costly;KadrNetworkGuard *oldGuard=guard;
    costly=YES;guard=[KadrNetworkGuard new];
    BOOL accepted=[self selectTrack:valid];
    costly=oldCost;guard=oldGuard;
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
                [result writeToURL:KadrStoreURL(@"media.txt") atomically:YES encoding:NSUTF8StringEncoding error:NULL];
            };
#define REQUIRE(ok) do {if(!(ok)){finish([NSString stringWithFormat:@"FAIL media pass %d phase %d line %d",pass,phase,__LINE__]);return;}}while(0)
            if(phase==0){
                if(!app->online || app->costly)return;
                if(pass==3){
                    if(!app->expanded)return;
                    NSString *key=@"12345678-ABCD-ABCD-ABCD-123456789ABD";
                    NSURL *fixture=[[NSBundle mainBundle] URLForResource:@"titled-tracks" withExtension:@"mp4"];
                    NSURL *copy=[movieFolder() URLByAppendingPathComponent:[key stringByAppendingString:@".mp4"]];
                    REQUIRE([copyMovie(fixture,copy,app->archive) isEqual:@""]);
                    [app reportMovies:@""];
                    [app->panel evaluateJavaScript:@"prefs.lens=true;show('archive');action('movie-play-12345678-ABCD-ABCD-ABCD-123456789ABD')" completionHandler:nil];
                    phase=20;return;
                }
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
            if(phase==20){
                if(!app->lens || !app->mediaOptions[0] || !app->mediaOptions[1] ||
                   app->transport.currentItem.status!=1 || CMTimeGetSeconds(app->transport.currentTime)<0.25 ||
                   app->trackNameWork)return;
                REQUIRE(app->sourceKind==LocalImported && app->mediaOptions[0].count==2);
                REQUIRE(app->localTrackReadStatus==TrackReadDone && app->localTrackNamesByID.count==2);
                REQUIRE([safeLocalTrackTitle(@"LostFilm") isEqual:@"LostFilm"] && [safeLocalTrackTitle(@"NovaFilm") isEqual:@"NovaFilm"]);
                REQUIRE(!safeLocalTrackTitle(@"https://example.org/token") && !safeLocalTrackTitle(@"secret key") &&
                        !safeLocalTrackTitle(@"D:\\private\\name") && !safeLocalTrackTitle(@"a\u202eb") &&
                        !safeLocalTrackTitle(@"abcdefghijklmnopqrstuvwx"));
                player=app->transport;item=player.currentItem;epoch=app->generation;
                [player pause];player.defaultRate=1.25;position=CMTimeGetSeconds(player.currentTime);
                REQUIRE(!app->expanded);
                [app->lens.tracksButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                REQUIRE(app->lens.trackOverlay && app->lens.trackOverlay.superview==app->lens &&
                        app->lens.videoSurface.superview==app->lens && !app->expanded);
                REQUIRE([app->lens.trackRows count]>=4);
                // Same-language, same-codec fixture: do not assign parser names
                // by position. Show actual titles either from the option's own
                // metadata or as non-selectable container information.
                unsigned matched[KADR_TRACK_NAME_MAX]={0};
                localOptionMatches(app->localTrackEvidence,app->mediaOptions[0],0,matched);
                REQUIRE(!matched[0] && !matched[1]);
                for(NSString *title in @[@"LostFilm",@"NovaFilm"]){
                    BOOL visible=NO;
                    for(UIView *row in app->lens.trackRows){
                        if([row isKindOfClass:[UILabel class]] && [((UILabel*)row).text isEqual:title]){
                            REQUIRE(!(row.accessibilityTraits & UIAccessibilityTraitButton)); visible=YES;
                        }else if([row isKindOfClass:[KadrTrackButton class]] && [row.accessibilityLabel containsString:title]){
                            NSInteger index=row.tag-3;
                            REQUIRE(index>=0 && index<2);
                            REQUIRE([localTrackTitle(app->mediaOptions[0][index]) containsString:title]); visible=YES;
                        }
                    }
                    REQUIRE(visible);
                }
                REQUIRE(app->lens.trackInfo && !app->trackDiagnosticEnabled && !app->trackDiagnosticSelections);
                [app->lens.trackInfo sendActionsForControlEvents:UIControlEventTouchUpInside];
                REQUIRE(app->trackDiagnosticVisible && app->trackDiagnosticEnabled);
                phase=22;return;
            }
            if(phase==22){
                if(app->trackNameWork)return;
                REQUIRE([app->localTrackNamesByID[@2] isEqual:@"LostFilm"] &&
                        [app->localTrackNamesByID[@3] isEqual:@"NovaFilm"]);
                REQUIRE(app->localTrackReadStatus==TrackReadDone && app->localTrackEvidence.count==2);
                REQUIRE([app->localTrackEvidence[0][@"source"] integerValue]==TrackNameName &&
                        [app->localTrackEvidence[1][@"source"] integerValue]==TrackNameName);
                NSString *diag=[[app trackDiagnosticRows] description];
                REQUIRE(![diag containsString:@"LostFilm"] && ![diag containsString:@"NovaFilm"] &&
                        ![diag containsString:@"file:"] && ![diag containsString:@"https:"]);
                [app->lens.trackInfo sendActionsForControlEvents:UIControlEventTouchUpInside];
                REQUIRE(!app->trackDiagnosticVisible && app->trackDiagnosticEnabled);
                NSInteger next=[[app mediaSnapshot:0][@"selected"] integerValue]==0?1:0;
                NSString *ident=[NSString stringWithFormat:@"Track-0-%ld",(long)next];
                UIButton *button=nil;
                for(UIView *row in app->lens.trackRows){
                    if([row.accessibilityIdentifier isEqual:ident])button=(UIButton*)row;
                }
                REQUIRE(button && button.bounds.size.height>=44);
                // The indistinguishable options must not receive a parsed
                // name by array position. Their metadata remains visible in
                // separate informational rows unless public option titles exist.
                NSString *actual=localTrackTitle(app->mediaOptions[0][next]);
                if(actual.length)REQUIRE([button.accessibilityLabel containsString:actual]);
                else
                    REQUIRE(![button.accessibilityLabel containsString:@"LostFilm"] &&
                            ![button.accessibilityLabel containsString:@"NovaFilm"]);
                REQUIRE(([button.accessibilityLabel hasPrefix:[NSString stringWithFormat:@"%ld ·",(long)next+1]]));
                AVMediaSelectionOption *first=app->mediaOptions[0][0],*second=app->mediaOptions[0][1];
                REQUIRE([first.locale.languageCode isEqual:second.locale.languageCode]);
                [button sendActionsForControlEvents:UIControlEventTouchUpInside];
                stale=[app trackCommand:@"audio" index:@(next)];
                phase=21;return;
            }
            if(phase==21){
                if([[app mediaSnapshot:0][@"selected"] integerValue]!=[stale[@"index"] integerValue])return;
                NSInteger selected=[stale[@"index"] integerValue];
                REQUIRE(app->trackDiagnosticSelections[@(selected)]!=nil);
                // Even a repeated observed ID must not supply the label.
                app->trackDiagnosticSelections[@0]=@{@"id":@5};
                app->trackDiagnosticSelections[@1]=@{@"id":@5};
                [app refreshLensTracks];
                NSString *ident=[NSString stringWithFormat:@"Track-0-%ld",(long)selected];
                BOOL found=NO;
                for(UIView *row in app->lens.trackRows)if([row.accessibilityIdentifier isEqual:ident]){
                    found=YES;
                    NSString *direct=localTrackTitle(app->mediaOptions[0][selected]);
                    if(direct)REQUIRE([row.accessibilityLabel containsString:direct]);
                    else REQUIRE(![row.accessibilityLabel containsString:@"LostFilm"] &&
                                 ![row.accessibilityLabel containsString:@"NovaFilm"]);
                    REQUIRE(row.accessibilityTraits & UIAccessibilityTraitSelected);
                }
                REQUIRE(found);
                // Duplicate the actual selected AVFoundation option in the
                // registry for one synchronous read, without changing audio.
                NSArray *originalOptions=app->mediaOptions[0];
                AVMediaSelectionOption *actual=[item.currentMediaSelection
                    selectedMediaOptionInMediaSelectionGroup:app->mediaGroups[0]];
                REQUIRE(actual && [actual isEqual:originalOptions[selected]]);
                app->mediaOptions[0]=@[actual,actual];
                NSInteger ambiguous=[[app mediaSnapshot:0][@"selected"] integerValue];
                NSInteger identity=[app selectedLocalAudio];
                app->mediaOptions[0]=originalOptions;
                REQUIRE(ambiguous==-3 && identity==-1);
                REQUIRE([[app mediaSnapshot:0][@"selected"] integerValue]==selected);
                KadrLensView *probe=[[KadrLensView alloc] initWithFrame:CGRectMake(0,0,320,240)];
                [probe buildChrome:YES];
                REQUIRE(lensMatteRGB(nil)==0 && lensMatteRGB(@"oled")==0 && lensMatteRGB(@"invalid")==0);
                REQUIRE(lensMatteRGB(@"graphite")==0x24282e && lensMatteRGB(@"springTheme")==0x0a1913);
                CALayer *surface=probe.videoSurface.layer;
                [probe applyMatte:@"graphite"];
                REQUIRE(probe.videoSurface.layer==surface && !probe.videoSurface.opaque);
                [probe openTrackPopup:app local:YES];
                NSString *title=@"Киностудия художественного перевода и многоголосого дубляжа (полная версия)";
                [probe renderTrackRows:@[@{@"label":title,@"title":title,@"detail":@"Русский · 1 · Тифлокомментарий",
                    @"choice":@3,@"selected":@YES},@{@"label":@"Выключены",@"choice":@102}] target:app];
                KadrTrackButton *row=(KadrTrackButton*)probe.trackRows[0];
                REQUIRE(row.nameLabel.numberOfLines==0 && [row.nameLabel.text isEqual:title]);
                REQUIRE(row.nameLabel.bounds.size.height>row.nameLabel.font.lineHeight*2);
                REQUIRE(CGRectGetMaxX(row.nameLabel.frame)<CGRectGetMinX(row.mark.frame));
                REQUIRE(CGRectGetMaxY(row.nameLabel.frame)<CGRectGetMinY(row.detailLabel.frame));
                REQUIRE(CGRectGetMaxY(row.detailLabel.frame)<=row.bounds.size.height);
                REQUIRE(CGRectGetMaxY(row.frame)<CGRectGetMinY(((UIView*)probe.trackRows[1]).frame));
                REQUIRE(probe.trackScroll.contentSize.height>probe.trackScroll.bounds.size.height);
                REQUIRE(CGRectContainsRect(probe.bounds,probe.trackCard.frame) && probe.trackClose.bounds.size.width>=44);
                REQUIRE(row.bounds.size.height>=44 && [row.mark.text isEqual:@"✓"] && row.separator);
                REQUIRE(!((KadrTrackButton*)probe.trackRows[1]).mark.text.length);
                REQUIRE(probe.trackHeading.textAlignment==NSTextAlignmentCenter && probe.trackIcon && probe.trackDismiss);
                REQUIRE(probe.trackBlur.hidden==UIAccessibilityIsReduceTransparencyEnabled());
                REQUIRE(!CGRectIntersectsRect(probe.trackHeading.frame,probe.trackClose.frame));
                REQUIRE(!CGRectIntersectsRect(probe.trackHeading.frame,probe.trackInfo.frame));
                NSMutableArray *many=[NSMutableArray new];
                for(int j=0;j<120;j++)[many addObject:@{@"label":title,@"choice":@(j+3)}];
                probe.frame=CGRectMake(0,0,844,390);
                [probe renderTrackRows:many target:app];
                REQUIRE(probe.trackCard.bounds.size.width<=344 && probe.trackRows.count==120);
                REQUIRE(probe.trackScroll.contentSize.height>probe.trackScroll.bounds.size.height);
                [probe closeTrackPopup];
                REQUIRE(!probe.trackOverlay && !probe.trackDismiss && !probe.trackBlur);
                REQUIRE(![app selectTrack:[app trackCommand:@"audio" index:@999]]);
                REQUIRE([[app mediaSnapshot:0][@"selected"] integerValue]==selected);
                REQUIRE(app->transport==player && player.currentItem==item && epoch==app->generation &&
                        player.rate==0 && player.defaultRate==1.25 && !app->expanded &&
                        __builtin_fabs(CMTimeGetSeconds(player.currentTime)-position)<0.5);
                [app->lens.trackClose sendActionsForControlEvents:UIControlEventTouchUpInside];
                REQUIRE(!app->lens.trackOverlay && !app->expanded);
                [app->panel evaluateJavaScript:@"NativeStream.returnToSite()" completionHandler:nil];
                phase=11;return;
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
            }else if(phase==10 && pass==2){
                [app->panel evaluateJavaScript:@"show('watch')" completionHandler:nil];
                phase=14;
            }else if(phase==14){
                if(app->expanded || !app->resolutions || ![app canLensTracks])return;
                AVPlayerLayer *layer=app->lens.video;
                REQUIRE(layer.player==player && app->lens.qualityHeights.count==2);
                REQUIRE(!app->lens.qualityButton.hidden && app->lens.qualityButton.enabled);
                // Real AVAsset variants. The limit is a preference, not an instant format change.
                for(NSNumber *height in @[@720,@0]){
                    [app->lens.qualityButton sendActionsForControlEvents:UIControlEventTouchUpInside];
                    REQUIRE(app->lens.qualityOpen && app->lens.trackRows.count==4);
                    UIButton *row=(UIButton*)app->lens.trackRows[height.integerValue?2:1];
                    REQUIRE(row.tag==height.integerValue);
                    [row sendActionsForControlEvents:UIControlEventTouchUpInside];
                    REQUIRE(!app->lens.trackOverlay && !app->expanded);
                    REQUIRE(item.preferredMaximumResolution.height==height.integerValue);
                    REQUIRE(item.preferredMaximumResolution.width==(height.integerValue?1280:0));
                    REQUIRE(app->generation==epoch && app->lens.video==layer && layer.player==player);
                    REQUIRE(app->transport==player && player.currentItem==item && !player.rate &&
                        player.defaultRate==1.25 && __builtin_fabs(CMTimeGetSeconds(player.currentTime)-position)<0.5);
                }
                phase=15;
            }else if(phase==15 || phase==10){
                if(pass==2)REQUIRE(app->transport==player && player.currentItem==item && !player.rate &&
                    !item.preferredMaximumResolution.height && __builtin_fabs(CMTimeGetSeconds(player.currentTime)-position)<0.5);
                [app->panel evaluateJavaScript:@"NativeStream.returnToSite()" completionHandler:nil];
                phase=11;
            }else if(phase==11 && !app->transport){
                REQUIRE(!app->mediaItem && !app->mediaObserver && !app->mediaGroups[0] && !app->mediaGroups[1]);
                if(++pass==4)finish(@"PASS media MP4 empty, AVKit and Lens HLS A/B/Auto, WebVTT On/Off/Auto, local titled tracks popup, observer, item, pause, rate, stale and gate");
                else phase=0;
            }
#undef REQUIRE
        }];
    });
}
@end

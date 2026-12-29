// Cinema owns both registries on the main queue. Only bounded descriptions and
// indices cross the bridge. -1 requests automatic selection, -2 disables captions.
static BOOL mediaNumber(id value, double expected) {
    return numberValue(value) && CFGetTypeID((__bridge CFTypeRef)value)!=CFBooleanGetTypeID() &&
        [value doubleValue]==expected;
}
static NSString *mediaLabel(AVMediaSelectionOption *option) {
    // A manifest can put arbitrary URLs or secrets into displayName. Only expose
    // a system-localized language, never a free-form title or language tag.
    NSString *code=option.locale.languageCode;
    if(code.length<2 || code.length>3)return @"";
    for(NSUInteger i=0;i<code.length;i++){
        unsigned c=[code characterAtIndex:i];
        if(c<'a' || c>'z')return @"";
    }
    NSString *language=[[NSLocale currentLocale] localizedStringForLanguageCode:code];
    if(!textValue(language,48) || [language isEqualToString:code])return @"";
    return language;
}
// Only local file metadata may supply a free-form label. Exclude URLs,
// filesystem paths, credential-like tokens and invisible/bidi controls.
static NSString *safeLocalTrackTitle(NSString *title) {
    if(!textValue(title,52) || !title.length)return nil;
    unsigned run=0;
    BOOL letter=NO;
    for(NSUInteger i=0;i<title.length;i++){
        unsigned c=[title characterAtIndex:i];
        BOOL asciiLetter=(c>='A'&&c<='Z')||(c>='a'&&c<='z');
        BOOL digit=c>='0'&&c<='9';
        if(asciiLetter || digit){if(++run>=24)return nil;}
        else run=0;
        // Explicitly allow common Latin/Cyrillic, Greek and East Asian text.
        BOOL text=asciiLetter || digit || (c>=0x00c0&&c<=0x02af) ||
            (c>=0x0370&&c<=0x052f) || (c>=0x3040&&c<=0x30ff) ||
            (c>=0x3400&&c<=0x9fff) || (c>=0xac00&&c<=0xd7af);
        if(text){if(!digit)letter=YES;continue;}
        if(c=='.' && i>0 && i+1<title.length){
            unsigned before=[title characterAtIndex:i-1],after=[title characterAtIndex:i+1];
            if(before>='0' && before<='9' && after>='0' && after<='9')continue;
        }
        if(c!=' ' && c!='-' && c!='(' && c!=')' && c!='+' && c!=',' && c!='&' && c!='\'')return nil;
    }
    if(!letter)return nil;
    NSString *lower=title.lowercaseString;
    NSArray *markers=@[@"http", @"www", @"token", @"password", @"bearer", @"secret", @"apikey", @"api key",
                        @"cookie", @"credential", @"sessionid", @"authorization"];
    for(NSUInteger i=0;i<markers.count;i++)if([lower containsString:markers[i]])return nil;
    return title;
}
static NSString *meaningfulTrackTitle(NSString *title,NSString *language) {
    title=safeLocalTrackTitle(title);
    if(!title || [title isEqualToString:language])return nil;
    NSString *lower=title.lowercaseString;
    NSArray *generic=@[@"soundhandler",@"audiohandler",@"subtitlehandler",@"audio handler",@"sound handler",@"video handler",@"audio",@"sound",@"track",@"subtitles"];
    for(NSUInteger i=0;i<generic.count;i++)if([lower isEqualToString:generic[i]])return nil;
    return title;
}
static NSString *localMetadataTrackTitle(NSArray *metadata,NSString *language) {
    for(NSUInteger i=0;i<metadata.count && i<32;i++){
        AVMetadataItem *item=metadata[i];
        if(![item.commonKey isEqualToString:@"title"] &&
           ![item.identifier isEqualToString:AVMetadataCommonIdentifierTitle] &&
           ![item.identifier isEqualToString:AVMetadataIdentifierQuickTimeUserDataTrackName] &&
           ![item.identifier isEqualToString:AVMetadataIdentifierQuickTimeMetadataTitle])continue;
        NSString *title=meaningfulTrackTitle(item.stringValue,language);
        if(title)return title;
    }
    return nil;
}
static NSString *localTrackTitle(AVMediaSelectionOption *option) {
    NSString *language=mediaLabel(option);
    NSString *title=localMetadataTrackTitle(option.commonMetadata,language);
    if(title)return title;
    NSArray *formats=option.availableMetadataFormats;
    for(NSUInteger i=0;i<formats.count && i<8;i++){
        if(!textValue(formats[i],64))continue;
        title=localMetadataTrackTitle([option metadataForFormat:formats[i]],language);
        if(title)return title;
    }
    return meaningfulTrackTitle(option.displayName,language);
}
- (void)clearMediaSelection {
    [self closeLensTracks];
    [trackNameWork cancelAllOperations];trackNameWork=nil;
    localTrackNamesByID=nil;localTrackIDsByOption=nil;
    localTrackTarget=-1;localTrackBeforeID=localTrackCandidate=0;
    localTrackDeadline=localTrackCandidateAt=0;localTrackInitial=localTrackUnsafe=NO;
    localTrackReadStatus=TrackReadIdle;localTrackEvidence=nil;
    trackDiagnosticVisible=trackDiagnosticEnabled=NO;trackDiagnosticSelections=nil;
    if(mediaObserver)[[NSNotificationCenter defaultCenter] removeObserver:mediaObserver];
    mediaObserver=nil;mediaItem=nil;mediaAlarm=NO;
    for(int i=0;i<2;i++){
        mediaGroups[i]=nil;mediaOptions[i]=nil;mediaNames[i]=nil;
    }
}
- (BOOL)ownsMediaItem:(AVPlayerItem*)item epoch:(NSUInteger)epoch {
    return item && generation==epoch && item==mediaItem && item==transport.currentItem;
}
- (NSDictionary*)mediaSnapshot:(int)slot {
    if(!mediaOptions[slot])return @{@"loading":@YES};
    AVMediaSelectionGroup *group=mediaGroups[slot];
    AVMediaSelectionOption *current=group?[mediaItem.currentMediaSelection selectedMediaOptionInMediaSelectionGroup:group]:nil;
    BOOL off=slot==1 && group.allowsEmptySelection;
    NSInteger selected=!current && off?-2:-3; // -3 means unknown, never a selectable value.
    NSMutableArray *roles=[NSMutableArray new];
    for(NSUInteger i=0;i<mediaOptions[slot].count;i++){
        AVMediaSelectionOption *option=mediaOptions[slot][i];
        if([current isEqual:option])selected=(NSInteger)i;
        int role=0;
        if(!slot && [option hasMediaCharacteristic:AVMediaCharacteristicDescribesVideoForAccessibility])role=1;
        else if(slot && [option hasMediaCharacteristic:AVMediaCharacteristicContainsOnlyForcedSubtitles])role=2;
        else if(slot && [option hasMediaCharacteristic:AVMediaCharacteristicTranscribesSpokenDialogForAccessibility])role=3;
        [roles addObject:@(role)];
    }
    return @{@"error":(mediaNames[slot]?@NO:@YES),@"roles":roles,
             @"names":mediaNames[slot]?:[NSArray new],@"off":@(off),@"selected":@(selected)};
}
- (void)reportMediaSelection {
    if(!ready || !mediaItem || mediaItem!=transport.currentItem)return;
    [self emit:@"mediaTracks" value:@{@"id":@(streamID),@"epoch":@((NSInteger)generation),
        @"revision":@(++mediaRevision),@"audio":[self mediaSnapshot:0],@"subtitle":[self mediaSnapshot:1]}];
    [self refreshLensTracks];
}
- (void)loadMediaSelection:(AVURLAsset*)asset item:(AVPlayerItem*)item {
    mediaItem=item;
    if(sourceKind==LocalImported)[self loadOwnedTrackNames:asset item:item];
    NSUInteger epoch=generation;
    __weak Cinema *weakSelf=self;
    __weak AVPlayerItem *weakItem=item;
    mediaObserver=[[NSNotificationCenter defaultCenter] addObserverForName:AVPlayerItemMediaSelectionDidChangeNotification
        object:item queue:[NSOperationQueue mainQueue] usingBlock:^(NSNotification *note){
            Cinema *owner=weakSelf;
            if([owner ownsMediaItem:note.object epoch:epoch])[owner reportMediaSelection];
        }];
    [self reportMediaSelection];
    for(int slot=0;slot<2;slot++){
        [asset loadMediaSelectionGroupForMediaCharacteristic:slot?AVMediaCharacteristicLegible:AVMediaCharacteristicAudible
            completionHandler:^(AVMediaSelectionGroup *group,NSError *error){
            dispatch_async(dispatch_get_main_queue(), ^{
                Cinema *owner=weakSelf;
                if(![owner ownsMediaItem:weakItem epoch:epoch] || owner->mediaOptions[slot])return;
                NSMutableArray *options=[NSMutableArray new],*names=[NSMutableArray new];
                NSArray *all=error?nil:group.options;
                for(NSUInteger i=0;i<all.count && i<256 && options.count<64;i++){
                    AVMediaSelectionOption *option=all[i];
                    if(!option.playable)continue;
                    [options addObject:option];
                    [names addObject:mediaLabel(option)];
                }
                owner->mediaGroups[slot]=options.count?group:nil;
                owner->mediaOptions[slot]=options;
                owner->mediaNames[slot]=error?nil:names;
                [owner reportMediaSelection];
            });
        }];
    }
}
// Observe only the actual current local item. Never select a different option
// for discovery, create a second player, or infer identity from list order.
- (NSInteger)selectedLocalAudio {
    AVMediaSelectionOption *selected=mediaGroups[0]?[mediaItem.currentMediaSelection
        selectedMediaOptionInMediaSelectionGroup:mediaGroups[0]]:nil;
    if(!selected)return -1;
    NSInteger found=-1;
    for(NSUInteger i=0;i<mediaOptions[0].count;i++)if([selected isEqual:mediaOptions[0][i]]){
        if(found>=0)return -1;
        found=(NSInteger)i;
    }
    return found;
}
- (unsigned)enabledLocalAudioID {
    if(sourceKind!=LocalImported || ![self ownsMediaItem:mediaItem epoch:generation] || mediaItem.status!=1)return 0;
    NSArray *tracks=mediaItem.tracks;
    if(!tracks.count || tracks.count>KADR_TRACK_NAME_MAX)return 0;
    unsigned result=0;
    for(NSUInteger i=0;i<tracks.count;i++){
        AVPlayerItemTrack *track=tracks[i];
        if(!track.enabled)continue;
        AVAssetTrack *assetTrack=track.assetTrack;
        if(!assetTrack)return 0;
        if(![assetTrack.mediaType isEqualToString:AVMediaTypeAudio])continue;
        int id=assetTrack.trackID;
        if(result || id<=0 || !localTrackNamesByID[@(id)])return 0;
        result=(unsigned)id;
    }
    return result;
}
- (void)armLocalAudioSelection:(NSInteger)target {
    if(sourceKind!=LocalImported)return;
    localTrackInitial=NO;localTrackTarget=-1;localTrackCandidate=0;
    if(target<0 || localTrackUnsafe || !localTrackNamesByID)return;
    NSInteger previous=[self selectedLocalAudio];
    unsigned before=[self enabledLocalAudioID];
    if(previous<0 || !before)return;
    // Rapid/ambiguous changes cannot map a new option. Require a verified old
    // ID before switching, or allow a tap of the already selected option.
    if(previous!=target && [localTrackIDsByOption[@(previous)] integerValue]!=before)return;
    localTrackTarget=target;localTrackBeforeID=previous==target?0:before;
    localTrackDeadline=playbackClock()+4;
}
// Public player-track evidence before any parser lookup. Counts and IDs only.
- (NSDictionary*)localAudioEvidence {
    unsigned audio=0,enabled=0,unknown=0,unique=0;
    NSMutableArray *ids=[NSMutableArray new];
    NSArray *tracks=mediaItem.tracks;
    if(tracks.count>KADR_TRACK_NAME_MAX)return @{@"total":@(KADR_TRACK_NAME_MAX+1),@"audio":@0,@"enabled":@0,@"unknown":@1,@"id":@0,@"ids":ids};
    for(NSUInteger i=0;i<tracks.count;i++){
        AVPlayerItemTrack *track=tracks[i];
        AVAssetTrack *assetTrack=track.assetTrack;
        if(!assetTrack){if(track.enabled)unknown++;continue;}
        if(![assetTrack.mediaType isEqualToString:AVMediaTypeAudio])continue;
        audio++;
        int id=assetTrack.trackID;
        if(track.enabled){
            enabled++;
            if(id>0)unique=(unsigned)id;else unknown++;
        }
        if(ids.count<8)[ids addObject:@{@"id":@(id>0?id:0),@"on":@(track.enabled)}];
    }
    if(enabled!=1 || unknown)unique=0;
    return @{@"total":@((NSInteger)tracks.count),@"audio":@((NSInteger)audio),@"enabled":@((NSInteger)enabled),
        @"unknown":@((NSInteger)unknown),@"id":@((NSInteger)unique),@"ids":ids};
}
- (void)captureLocalTrackDiagnostic {
    if(!trackDiagnosticEnabled || sourceKind!=LocalImported || ![self ownsMediaItem:mediaItem epoch:generation])return;
    NSInteger selected=[self selectedLocalAudio];
    if(selected<0)return;
    trackDiagnosticSelections[@(selected)]=[self localAudioEvidence];
}
- (NSArray*)trackDiagnosticRows {
    BOOL ru=lens.russian;
    NSMutableArray *rows=[NSMutableArray new];
    [rows addObject:@{@"header":@YES,@"label":ru?@"Диагностика · только числа":@"Diagnostics · numbers only"}];
    NSArray *statuses=ru?@[@"не начат",@"нет файла в архиве",@"адрес не совпал",@"читается",@"файл вне архива",
        @"размер или файл",@"не удалось открыть",@"нет корректного moov",@"не удалось разобрать дорожки",@"готов"]:
        @[@"not started",@"registry unavailable",@"URL mismatch",@"reading",@"ownership rejected",@"file or size",
        @"open failed",@"invalid moov",@"track parse failed",@"complete"];
    NSString *status=localTrackReadStatus<statuses.count?statuses[localTrackReadStatus]:@"?";
    [rows addObject:@{@"label":[NSString stringWithFormat:@"%@ %ld · %@",ru?@"Контейнер:":@"Container:",(long)localTrackReadStatus,status]}];
    unsigned named=0;
    for(NSUInteger i=0;i<localTrackEvidence.count;i++)if([localTrackEvidence[i][@"accepted"] boolValue])named++;
    [rows addObject:@{@"label":[NSString stringWithFormat:ru?@"Дорожки %lu · имён %u":@"Tracks %lu · names %u",(unsigned long)localTrackEvidence.count,named]}];
    NSArray *sources=@[@"—",@"hdlr",@"tnam",@"name",@"titl",@"©nam",@"meta"];
    for(NSUInteger i=0;i<localTrackEvidence.count && i<8;i++){
        NSDictionary *entry=localTrackEvidence[i];NSInteger source=[entry[@"source"] integerValue];
        [rows addObject:@{@"label":[NSString stringWithFormat:@"ID %@ · %@ · %@ · G%@",entry[@"id"],
            source>=0 && source<(NSInteger)sources.count?sources[(NSUInteger)source]:@"?",
            [entry[@"accepted"] boolValue]?@"✓":@"—",entry[@"group"]]}];
    }
    unsigned direct=0;
    for(NSUInteger i=0;i<mediaOptions[0].count;i++)if(localTrackTitle(mediaOptions[0][i]))direct++;
    [rows addObject:@{@"header":@YES,@"label":[NSString stringWithFormat:ru?@"AVFoundation: %lu · имён %u":@"AVFoundation: %lu · names %u",
        (unsigned long)mediaOptions[0].count,direct]}];
    NSDictionary *now=[self localAudioEvidence];
    [rows addObject:@{@"label":[NSString stringWithFormat:ru?@"Native: все %@ · звук %@ · вкл. %@ / ?%@":@"Native: all %@ · audio %@ · enabled %@ / ?%@",
        now[@"total"],now[@"audio"],now[@"enabled"],now[@"unknown"]]}];
    NSArray *ids=now[@"ids"];
    NSString *line=@"IDs:";
    for(NSUInteger i=0;i<ids.count;i++)line=[NSString stringWithFormat:@"%@ %@%@",line,ids[i][@"id"],[ids[i][@"on"] boolValue]?@"+":@"-"];
    [rows addObject:@{@"label":line}];
    [rows addObject:@{@"label":[NSString stringWithFormat:ru?@"Выбран %ld · ID %@ · сопоставлено %lu":@"Selected %ld · ID %@ · mapped %lu",
        (long)[self selectedLocalAudio]+1,now[@"id"],(unsigned long)localTrackIDsByOption.count]}];
    [rows addObject:@{@"label":[NSString stringWithFormat:@"Map: %@ · T%ld / B%u / C%u",localTrackUnsafe?@"conflict":@"ok",
        (long)localTrackTarget+1,localTrackBeforeID,localTrackCandidate]}];
    [rows addObject:@{@"header":@YES,@"label":ru?@"Наблюдения выбора":@"Selection observations"}];
    for(NSUInteger i=0;i<mediaOptions[0].count && i<8;i++){
        NSDictionary *seen=trackDiagnosticSelections[@((NSInteger)i)];
        if(!seen)continue;
        [rows addObject:@{@"label":[NSString stringWithFormat:@"#%lu · ID %@ · +%@ / ?%@",(unsigned long)i+1,seen[@"id"],seen[@"enabled"],seen[@"unknown"]]}];
    }
    [rows addObject:@{@"label":ru?@"Нажмите i, выберите дорожки по очереди, снова откройте i.":@"Tap i, select tracks in turn, then reopen i."}];
    return rows;
}
- (void)toggleLensTrackDiagnostic {
    if(![self canLensTracks] || sourceKind!=LocalImported || !lens.trackOverlay)return;
    if(!trackDiagnosticEnabled){trackDiagnosticEnabled=YES;trackDiagnosticSelections=[NSMutableDictionary new];}
    trackDiagnosticVisible=!trackDiagnosticVisible;
    [self captureLocalTrackDiagnostic];
    [self refreshLensTracks];
    UIAccessibilityPostNotification(UIAccessibilityLayoutChangedNotification,lens.trackInfo);
}
- (void)observeLocalTrackSelection {
    [self captureLocalTrackDiagnostic];
    if(sourceKind!=LocalImported || localTrackUnsafe || !localTrackNamesByID || sceneInactive || !mediaGroups[0] ||
       ![self ownsMediaItem:mediaItem epoch:generation] || mediaItem.status!=1)return;
    double now=playbackClock();
    NSInteger selected=[self selectedLocalAudio];
    unsigned enabled=[self enabledLocalAudioID];
    if(localTrackInitial && selected>=0 && enabled){
        localTrackInitial=NO;localTrackTarget=selected;localTrackBeforeID=localTrackCandidate=0;
        localTrackDeadline=now+4;
    }
    if(localTrackTarget<0)return;
    if(now>localTrackDeadline){localTrackTarget=-1;localTrackCandidate=0;return;}
    if(selected!=localTrackTarget || !enabled || (localTrackBeforeID && enabled==localTrackBeforeID)){
        localTrackCandidate=0;return;
    }
    if(localTrackCandidate!=enabled){
        localTrackCandidate=enabled;localTrackCandidateAt=now;return;
    }
    if(!trackAssociation((int)selected,(int)localTrackTarget,enabled,localTrackBeforeID,localTrackCandidate,now-localTrackCandidateAt))return;
    NSNumber *option=@(selected),*trackID=@((NSInteger)enabled);
    NSNumber *old=localTrackIDsByOption[option];
    BOOL conflict=old && old.integerValue!=trackID.integerValue;
    NSArray *keys=localTrackIDsByOption.allKeys;
    for(NSUInteger i=0;i<keys.count;i++)
        if(![keys[i] isEqual:option] && [localTrackIDsByOption[keys[i]] isEqual:trackID])conflict=YES;
    localTrackTarget=-1;localTrackCandidate=0;
    if(conflict){[localTrackIDsByOption removeAllObjects];localTrackUnsafe=YES;}
    else localTrackIDsByOption[option]=trackID;
    [self refreshLensTracks]; // no bridge, persistence, logging, or telemetry
}
- (BOOL)selectTrack:(NSDictionary*)msg {
    if([self startupLocked] || !ready || sceneInactive || clearing || lockShield || lensAlarm || mediaAlarm ||
       ![self currentPlaybackAllowed] || ![self ownsMediaItem:mediaItem epoch:generation] ||
       !mediaNumber(msg[@"id"],streamID) || !mediaNumber(msg[@"epoch"],generation) ||
       !mediaNumber(msg[@"revision"],mediaRevision) || !textValue(msg[@"kind"],8))return NO;
    NSString *kind=msg[@"kind"];
    int slot=[kind isEqualToString:@"audio"]?0:[kind isEqualToString:@"subtitle"]?1:-1;
    if(slot<0 || !mediaGroups[slot])return NO;
    AVMediaSelectionGroup *group=mediaGroups[slot];
    id choice=msg[@"index"];
    if(mediaNumber(choice,-1)){
        if(!slot)[self armLocalAudioSelection:-1];
        [mediaItem selectMediaOptionAutomaticallyInMediaSelectionGroup:group];
    }else if(slot==1 && group.allowsEmptySelection && mediaNumber(choice,-2)){
        [mediaItem selectMediaOption:nil inMediaSelectionGroup:group];
    }else{
        if(!numberValue(choice))return NO;
        double index=[choice doubleValue];
        if(!(index>=0 && index<mediaOptions[slot].count) || !mediaNumber(choice,(NSInteger)index))return NO;
        AVMediaSelectionOption *option=mediaOptions[slot][(NSUInteger)index];
        if(!option.playable)return NO;
        if(!slot)[self armLocalAudioSelection:(NSInteger)index];
        [mediaItem selectMediaOption:option inMediaSelectionGroup:group];
    }
    // Read back actual state. A later AVKit or system change arrives via notification.
    [self reportMediaSelection];
    return YES;
}


// Existing media registry remains the sole owner of track selection.
- (BOOL)canLensTracks {
    return lens && ready && !expanded && !sceneInactive && !lockShield && !clearing &&
        !lensAlarm && !mediaAlarm && !panel.alertHeight && ![self startupLocked] &&
        !lensStarting && !lensPiP.pictureInPictureActive && [self currentPlaybackAllowed] &&
        [self ownsMediaItem:mediaItem epoch:generation];
}
- (void)openLensTracks {
    if(![self canLensTracks])return;
    [self endInteraction];
    [lens openTrackPopup:self local:sourceKind==LocalImported];[self refreshLensTracks];
    UIAccessibilityPostNotification(UIAccessibilityLayoutChangedNotification,lens.trackClose);
}
- (void)closeLensTracks {
    if(!lens.trackOverlay)return;
    trackDiagnosticVisible=NO;
    [lens closeTrackPopup];
    if([self canLensTracks]){
        [self showLens];
        UIAccessibilityPostNotification(UIAccessibilityLayoutChangedNotification,lens.tracksButton);
    }
}
- (void)refreshLensTracks {
    if(!lens.trackOverlay)return;
    if(![self canLensTracks]){[self closeLensTracks];return;}
    if(trackDiagnosticVisible){
        lens.trackInfo.accessibilityLabel=lens.russian?@"Вернуться к дорожкам":@"Return to tracks";
        [lens renderTrackRows:[self trackDiagnosticRows] target:self];return;
    }
    lens.trackInfo.accessibilityLabel=lens.russian?@"Диагностика дорожек":@"Track diagnostics";
    NSMutableArray *rows=[NSMutableArray new];
    BOOL ru=lens.russian;
    for(int slot=0;slot<2;slot++){
        [rows addObject:@{@"header":@YES,@"label":slot?(ru?@"Субтитры":@"Subtitles"):(ru?@"Звуковая дорожка":@"Audio track")}];
        NSDictionary *group=[self mediaSnapshot:slot];
        NSArray *names=group[@"names"],*roles=group[@"roles"];
        if([group[@"loading"] boolValue] || !names.count){
            NSString *label=[group[@"loading"] boolValue]?(ru?@"Ищем дорожки…":@"Looking for tracks…"):
                [group[@"error"] boolValue]?(ru?@"Не удалось прочитать дорожки":@"Could not load tracks"):
                (ru?@"Нет доступных дорожек":@"No tracks available");
            [rows addObject:@{@"label":label}];continue;
        }
        NSInteger selected=[group[@"selected"] integerValue];
        // Auto resolves to the actual selected option; never show speculative checkmarks.
        if(selected==-3)[rows addObject:@{@"label":ru?@"Выбор системы":@"System selection"}];
        [rows addObject:@{@"label":ru?@"Автоматически":@"Automatic",@"choice":@(slot*100+1),
            @"identifier":[NSString stringWithFormat:@"Track-%d-auto",slot],@"selected":@NO}];
        if([group[@"off"] boolValue])
            [rows addObject:@{@"label":ru?@"Выключены":@"Off",@"choice":@(slot*100+2),
                @"identifier":[NSString stringWithFormat:@"Track-%d-off",slot],@"selected":@(selected==-2)}];
        for(NSUInteger i=0;i<names.count;i++){
            NSString *language=names[i];
            NSString *name=sourceKind==LocalImported?localTrackTitle(mediaOptions[slot][i]):nil;
            if([name isEqualToString:language])name=nil;
            if(!name && !slot && sourceKind==LocalImported && !localTrackUnsafe){
                NSNumber *trackID=localTrackIDsByOption[@((NSInteger)i)];
                if(trackID)name=meaningfulTrackTitle(localTrackNamesByID[trackID],language);
            }
            NSString *base=language.length?language:(slot?(ru?@"Субтитры":@"Subtitles"):(ru?@"Дорожка":@"Track"));
            NSInteger role=[roles[i] integerValue];
            NSString *suffix=role==1?(ru?@"Тифлокомментарий":@"Audio description"):
                role==2?(ru?@"Форсированные":@"Forced"):
                role==3?(ru?@"Текст диалогов":@"Dialogue transcription"):@"";
            NSString *label=[NSString stringWithFormat:@"%lu · %@%@%@%@",(unsigned long)i+1,
                name.length?name:base,name.length?@" · ":@"",name.length?base:@"",suffix.length?[NSString stringWithFormat:@" · %@",suffix]:@""];
            [rows addObject:@{@"label":label,@"choice":@((NSInteger)(slot*100+3+i)),
                @"identifier":[NSString stringWithFormat:@"Track-%d-%lu",slot,(unsigned long)i],@"selected":@(selected==(NSInteger)i)}];
        }
    }
    [lens renderTrackRows:rows target:self];
}
- (void)lensTrackChoice:(UIButton*)sender {
    if(![self canLensTracks] || !lens.trackOverlay || sender.superview!=lens.trackScroll)return;
    NSInteger tag=sender.tag,slot=tag/100,choice=tag%100;
    if(slot<0 || slot>1 || choice<1 || choice>66)return;
    NSInteger index=choice==1?-1:choice==2?-2:choice-3;
    NSString *identifier=sender.accessibilityIdentifier;
    if(![self selectTrack:@{@"id":@(streamID),@"epoch":@((NSInteger)generation),@"revision":@(mediaRevision),
        @"kind":slot?@"subtitle":@"audio",@"index":@(index)}])return;
    for(NSUInteger i=0;i<lens.trackRows.count;i++){
        UIView *row=lens.trackRows[i];
        if([row.accessibilityIdentifier isEqualToString:identifier]){
            UIAccessibilityPostNotification(UIAccessibilityLayoutChangedNotification,row);break;
        }
    }
}

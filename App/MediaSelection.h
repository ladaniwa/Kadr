// Cinema owns both registries on the main queue. Only bounded descriptions and
// indices cross the bridge. -1 requests automatic selection, -2 disables captions.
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
#import "KadrTrackTitle.h"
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
// A public, exact signature used only on a validated local file. An
// AVMediaSelectionOption does not expose an AVAssetTrack.trackID; propertyList
// identifies an option in its own group and its implementation is opaque.
#import "TrackIdentity.h"
static NSString *trackSignature(NSString *type,NSString *language,unsigned codec,unsigned roles) {
    if(!codec || !textValue(language,32) || !language.length ||
       !( [type isEqualToString:AVMediaTypeAudio] || [type isEqualToString:AVMediaTypeSubtitle] ||
          [type isEqualToString:AVMediaTypeText] || [type isEqualToString:AVMediaTypeClosedCaption]))return nil;
    language=language.lowercaseString;
    if([language isEqualToString:@"und"] || [language isEqualToString:@"zxx"])return nil;
    for(NSUInteger i=0;i<language.length;i++){
        unsigned c=[language characterAtIndex:i];
        if(!((c>='a'&&c<='z') || (i && c>='0'&&c<='9') || (i && c=='-')))return nil;
    }
    return [NSString stringWithFormat:@"%@/%@/%u/%u",type,language,codec,roles];
}
static unsigned optionRole(AVMediaSelectionOption *option) {
    return ([option hasMediaCharacteristic:AVMediaCharacteristicDescribesVideoForAccessibility]?1U:0U) |
           ([option hasMediaCharacteristic:AVMediaCharacteristicContainsOnlyForcedSubtitles]?2U:0U) |
           ([option hasMediaCharacteristic:AVMediaCharacteristicTranscribesSpokenDialogForAccessibility]?4U:0U);
}
static NSString *optionSignature(AVMediaSelectionOption *option) {
    NSArray *types=option.mediaSubTypes;
    if(!types.count || types.count>16)return nil;
    unsigned codec=0;
    for(NSNumber *type in types){
        if(!numberValue(type) || CFGetTypeID((__bridge CFTypeRef)type)==CFBooleanGetTypeID() || type.doubleValue<=0 || type.doubleValue>0xffffffffU ||
           type.doubleValue!=(double)type.unsignedIntValue)return nil;
        unsigned next=type.unsignedIntValue;
        if(codec && codec!=next)return nil;
        codec=next;
    }
    return trackSignature(option.mediaType,option.extendedLanguageTag?:option.locale.languageCode,codec,optionRole(option));
}
static NSString *assetTrackSignature(AVAssetTrack *track) {
    if(!track.playable)return nil;
    NSArray *formats=track.formatDescriptions;
    if(!formats.count || formats.count>16)return nil;
    unsigned codec=0;
    for(id value in formats){
        CMFormatDescriptionRef format=(__bridge CMFormatDescriptionRef)value;
        if(CFGetTypeID(format)!=CMFormatDescriptionGetTypeID())return nil;
        unsigned next=CMFormatDescriptionGetMediaSubType(format);
        if(!next || (codec && codec!=next))return nil;
        codec=next;
    }
    unsigned roles=([track hasMediaCharacteristic:AVMediaCharacteristicDescribesVideoForAccessibility]?1U:0U) |
                   ([track hasMediaCharacteristic:AVMediaCharacteristicContainsOnlyForcedSubtitles]?2U:0U) |
                   ([track hasMediaCharacteristic:AVMediaCharacteristicTranscribesSpokenDialogForAccessibility]?4U:0U);
    return trackSignature(track.mediaType,track.extendedLanguageTag?:track.languageCode,codec,roles);
}
// Caller keeps the NSArray members alive while passing their bounded UTF-8
// representations to the C matcher. Missing metadata or an incomplete
// inventory makes all associations unavailable; equal signatures stay generic.
static void localOptionMatches(NSArray *evidence,NSArray *options,int slot,unsigned result[KADR_TRACK_NAME_MAX]) {
    memset(result,0,KADR_TRACK_NAME_MAX*sizeof(*result));
    if(options.count>KADR_TRACK_NAME_MAX || evidence.count>KADR_TRACK_NAME_MAX || !options.count)return;
    unsigned ids[KADR_TRACK_NAME_MAX],count=0;
    const char *native[KADR_TRACK_NAME_MAX],*choices[KADR_TRACK_NAME_MAX];
    __attribute__((objc_precise_lifetime)) NSMutableArray *retained=[NSMutableArray new];
    for(NSDictionary *entry in evidence){
        if([entry[@"kind"] intValue]!=slot)continue;
        NSString *signature=entry[@"signature"];
        if(!signature.length)return;
        ids[count]=[entry[@"id"] unsignedIntValue];
        native[count++]=signature.UTF8String;
        [retained addObject:signature];
    }
    if(count!=options.count)return;
    for(NSUInteger i=0;i<options.count;i++){
        NSString *signature=optionSignature(options[i]);
        if(!signature)return;
        [retained addObject:signature];choices[i]=signature.UTF8String;
    }
    trackUniqueMatches(ids,native,count,choices,(unsigned)options.count,result);
    // Explicitly keep the strings alive through strcmp even with ARC optimization.
    (void)retained.count;
}
- (void)clearMediaSelection {
    [self closeLensTracks];
    [trackNameWork cancelAllOperations];trackNameWork=nil;
    localTrackNamesByID=nil;localDiagnosticAsset=nil;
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
    BOOL ambiguous=NO;
    NSMutableArray *roles=[NSMutableArray new];
    for(NSUInteger i=0;i<mediaOptions[slot].count;i++){
        AVMediaSelectionOption *option=mediaOptions[slot][i];
        if([current isEqual:option]){
            if(selected>=0)ambiguous=YES;
            else selected=(NSInteger)i;
        }
        int role=0;
        if(!slot && [option hasMediaCharacteristic:AVMediaCharacteristicDescribesVideoForAccessibility])role=1;
        else if(slot && [option hasMediaCharacteristic:AVMediaCharacteristicContainsOnlyForcedSubtitles])role=2;
        else if(slot && [option hasMediaCharacteristic:AVMediaCharacteristicTranscribesSpokenDialogForAccessibility])role=3;
        [roles addObject:@(role)];
    }
    if(ambiguous)selected=-3; // Ambiguous equality cannot identify an option.
    return @{@"error":(mediaNames[slot]?@NO:@YES),@"roles":roles,
             @"names":mediaNames[slot]?:[NSArray new],@"off":@(off),@"selected":@(selected)};
}
- (void)reportMediaSelection {
    if(!ready || !mediaItem || mediaItem!=transport.currentItem)return;
    if(trackDiagnosticEnabled)[self captureLocalTrackDiagnostic];
    [self emit:@"mediaTracks" value:@{@"id":@(streamID),@"epoch":@((NSInteger)generation),
        @"revision":@(++mediaRevision),@"audio":[self mediaSnapshot:0],@"subtitle":[self mediaSnapshot:1]}];
    [self refreshLensTracks];
}
- (void)loadMediaSelection:(AVURLAsset*)asset item:(AVPlayerItem*)item {
    mediaItem=item;
    if(sourceKind==LocalImported){
        localDiagnosticAsset=asset;
        [self loadOwnedTrackNames:asset item:item];
    }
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
    [rows addObject:@{@"label":ru?@"ID плеера не определяет название дорожки.":@"A player ID cannot identify an option title."}];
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
    if(!trackDiagnosticEnabled){
        trackDiagnosticEnabled=YES;trackDiagnosticSelections=[NSMutableDictionary new];
        // The bounded catalog was started when this owned item loaded;
        // diagnostics only observes it and never changes selection.
    }
    trackDiagnosticVisible=!trackDiagnosticVisible;
    lens.trackScroll.contentOffset=(CGPoint){0,0};
    [self captureLocalTrackDiagnostic];
    [self refreshLensTracks];
    UIAccessibilityPostNotification(UIAccessibilityLayoutChangedNotification,lens.trackInfo);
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
        [mediaItem selectMediaOptionAutomaticallyInMediaSelectionGroup:group];
    }else if(slot==1 && group.allowsEmptySelection && mediaNumber(choice,-2)){
        [mediaItem selectMediaOption:nil inMediaSelectionGroup:group];
    }else{
        if(!numberValue(choice))return NO;
        double index=[choice doubleValue];
        if(!(index>=0 && index<mediaOptions[slot].count) || !mediaNumber(choice,(NSInteger)index))return NO;
        AVMediaSelectionOption *option=mediaOptions[slot][(NSUInteger)index];
        if(!option.playable)return NO;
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
// Limits refer only to variants of this asset. Switching a page source
// would replace the player and belongs to the full source picker.
- (BOOL)hasLensSources {
    if(![streamRequest[@"fromPage"] boolValue])return NO;
    NSArray *choices=streamRequest[@"choices"];
    BOOL current=NO,other=NO;
    for(NSUInteger i=0;i<choices.count;i++){
        if([choices[i][@"url"] isEqual:streamRequest[@"url"]])current=YES;
        else other=YES;
    }
    return current && other;
}
- (BOOL)canLensQuality {
    return (lens.qualityHeights.count>1 || [self hasLensSources]) && sourceKind==RemoteHTTPS &&
        [self ownsMediaItem:lens.qualityItem epoch:lens.qualityEpoch] && [self canLensTracks];
}
- (void)prepareLensQuality {
    if(!lens)return;
    if(lens.qualityOpen)[self closeLensTracks];
    NSInteger sorted[256];
    NSUInteger count=0;
    for(NSUInteger i=0;i<resolutions.count && i<256;i++){
        NSInteger h=[resolutions[i][@"height"] integerValue];
        if(h<144 || h>4320)continue;
        NSUInteger j=0;
        while(j<count && sorted[j]>h)j++;
        if(j<count && sorted[j]==h)continue;
        for(NSUInteger k=count;k>j;k--)sorted[k]=sorted[k-1];
        sorted[j]=h;count++;
    }
    NSMutableArray *heights=[NSMutableArray new];
    for(NSUInteger i=0;i<count;i++)[heights addObject:@(sorted[i])];
    lens.qualityHeights=heights;
    lens.qualityItem=mediaItem;lens.qualityEpoch=generation;
    lens.qualityButton.hidden=(count<2 && ![self hasLensSources]) || sourceKind!=RemoteHTTPS;
    lens.qualityButton.enabled=[self canLensQuality];
    [self.view setNeedsLayout];
}
- (void)openLensQuality {
    if(![self canLensQuality] || lens.trackOverlay)return;
    [self endInteraction];
    if(lens.qualityHeights.count<2){
        [self emit:@"controlsQuality" value:@(streamID)];
        return;
    }
    [lens openTrackPopup:self local:NO];
    lens.qualityOpen=YES;
    BOOL ru=lens.russian;
    lens.trackHeading.text=ru?@"Качество":@"Quality";
    lens.trackClose.accessibilityLabel=ru?@"Закрыть выбор качества":@"Close quality menu";
    lens.trackClose.accessibilityIdentifier=@"LensQualityClose";
    [lens.trackIcon setImage:[UIImage systemImageNamed:@"slider.horizontal.below.rectangle"] forState:0];
    NSInteger actual=(NSInteger)positive(mediaItem.presentationSize.height);
    NSString *now=actual?[NSString stringWithFormat:@"%ldp",(long)actual]:@"—";
    NSMutableArray *rows=[NSMutableArray new];
    [rows addObject:@{@"header":@YES,@"label":[NSString stringWithFormat:ru?@"Сейчас: %@":@"Playing at: %@",now]}];
    for(NSUInteger i=0;i<=lens.qualityHeights.count;i++){
        NSInteger h=i?[lens.qualityHeights[i-1] integerValue]:0;
        NSString *label=h?[NSString stringWithFormat:ru?@"До %ldp":@"Up to %ldp",(long)h]:(ru?@"Авто":@"Auto");
        [rows addObject:@{@"label":label,@"choice":@(h),@"selected":@(quality.height==h),
            @"identifier":[NSString stringWithFormat:@"LensLimit-%ld",(long)h]}];
    }
    [lens renderTrackRows:rows target:self];
    UIAccessibilityPostNotification(UIAccessibilityLayoutChangedNotification,lens.trackClose);
}
- (void)openLensTracks {
    if(![self canLensTracks])return;
    [self endInteraction];
    [lens openTrackPopup:self local:sourceKind==LocalImported];[self refreshLensTracks];
    UIAccessibilityPostNotification(UIAccessibilityLayoutChangedNotification,lens.trackClose);
}
- (void)closeLensTracks {
    if(!lens.trackOverlay)return;
    BOOL wasQuality=lens.qualityOpen;
    trackDiagnosticVisible=NO;
    [lens closeTrackPopup];
    if([self canLensTracks]){
        [self showLens];
        UIAccessibilityPostNotification(UIAccessibilityLayoutChangedNotification,wasQuality?lens.qualityButton:lens.tracksButton);
    }
}
- (void)appendUnmatchedTrackTitles:(NSMutableArray*)rows slot:(int)slot matches:(const unsigned*)matches count:(NSUInteger)count displayed:(NSSet*)shown {
    if(sourceKind!=LocalImported || localTrackReadStatus!=TrackReadDone)return;
    NSMutableArray *titles=[NSMutableArray new];
    for(NSDictionary *entry in localTrackEvidence){
        if([entry[@"kind"] intValue]!=slot)continue;
        unsigned id=[entry[@"id"] unsignedIntValue];BOOL linked=NO;
        for(NSUInteger i=0;i<count && i<KADR_TRACK_NAME_MAX;i++)if(matches[i]==id)linked=YES;
        NSString *title=localTrackNamesByID[@(id)];
        if(!linked && title.length && ![shown containsObject:title] && ![titles containsObject:title])[titles addObject:title];
    }
    if(!titles.count)return;
    BOOL ru=lens.russian;
    [rows addObject:@{@"header":@YES,@"label":ru?@"Названия из файла":@"Titles in the file"}];
    [rows addObject:@{@"label":ru?@"Не удалось однозначно сопоставить их с вариантами выше.":@"These could not be matched reliably to the options above."}];
    // Plain information only, not fake rows users could select.
    for(NSString *title in titles)[rows addObject:@{@"label":title}];
}
- (void)refreshLensTracks {
    if(!lens.trackOverlay)return;
    if(![self canLensTracks]){[self closeLensTracks];return;}
    if(lens.qualityOpen)return;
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
        unsigned matches[KADR_TRACK_NAME_MAX]={0};
        if(sourceKind==LocalImported)localOptionMatches(localTrackEvidence,mediaOptions[slot],slot,matches);
        NSMutableSet *shown=[NSMutableSet new];
        if([group[@"loading"] boolValue] || !names.count){
            NSString *label=[group[@"loading"] boolValue]?(ru?@"Ищем дорожки…":@"Looking for tracks…"):
                [group[@"error"] boolValue]?(ru?@"Не удалось прочитать дорожки":@"Could not load tracks"):
                (ru?@"Нет доступных дорожек":@"No tracks available");
            [rows addObject:@{@"label":label}];
            if(![group[@"loading"] boolValue])[self appendUnmatchedTrackTitles:rows slot:slot matches:matches count:0 displayed:nil];
            continue;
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
            if(!name.length && i<KADR_TRACK_NAME_MAX && matches[i])
                name=meaningfulTrackTitle(localTrackNamesByID[@(matches[i])],language);
            if(name.length)[shown addObject:name];
            // Only the system language fallback follows the panel locale.
            AVMediaSelectionOption *option=mediaOptions[slot][i];
            NSString *code=option.locale.languageCode;
            if([code isEqual:@"ru"] || [code isEqual:@"rus"])language=ru?@"Русский":@"Russian";
            NSString *base=language.length?language:(slot?(ru?@"Субтитры":@"Subtitles"):(ru?@"Дорожка":@"Track"));
            NSInteger role=[roles[i] integerValue];
            NSString *suffix=role==1?(ru?@"Тифлокомментарий":@"Audio description"):
                role==2?(ru?@"Форсированные":@"Forced"):
                role==3?(ru?@"Текст диалогов":@"Dialogue transcription"):@"";
            NSString *label=[NSString stringWithFormat:@"%lu · %@%@%@%@",(unsigned long)i+1,
                name.length?name:base,name.length?@" · ":@"",name.length?base:@"",suffix.length?[NSString stringWithFormat:@" · %@",suffix]:@""];
            NSString *detail=[NSString stringWithFormat:@"%@%lu%@%@",name.length?[NSString stringWithFormat:@"%@  ·  ",base]:@"№ ",
                (unsigned long)i+1,suffix.length?@"  ·  ":@"",suffix];
            [rows addObject:@{@"label":label,@"title":name.length?name:base,@"detail":detail,@"choice":@((NSInteger)(slot*100+3+i)),
                @"identifier":[NSString stringWithFormat:@"Track-%d-%lu",slot,(unsigned long)i],@"selected":@(selected==(NSInteger)i)}];
        }
        [self appendUnmatchedTrackTitles:rows slot:slot matches:matches count:names.count displayed:shown];
    }
    [lens renderTrackRows:rows target:self];
}
- (void)lensTrackChoice:(UIButton*)sender {
    if(![self canLensTracks] || !lens.trackOverlay || sender.superview!=lens.trackScroll)return;
    if(lens.qualityOpen){
        if(![self canLensQuality])return;
        NSInteger h=sender.tag;
        if(h && ![lens.qualityHeights containsObject:@(h)])return;
        [self applyHeight:h];
        if(quality.height==h)[self emit:@"variants" value:@{@"id":@(streamID),@"sizes":resolutions,@"selectedHeight":@(h)}];
        return;
    }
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

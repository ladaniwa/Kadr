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
- (void)clearMediaSelection {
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
}
- (void)loadMediaSelection:(AVURLAsset*)asset item:(AVPlayerItem*)item {
    mediaItem=item;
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
- (BOOL)selectTrack:(NSDictionary*)msg {
    if([self startupLocked] || !ready || sceneInactive || clearing || lockShield || lensAlarm || mediaAlarm ||
       !online || (costly && !permission) || ![self ownsMediaItem:mediaItem epoch:generation] ||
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

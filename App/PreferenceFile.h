// Private, explicit user-driven transfer of an allowlisted subset of settings.
#ifndef KADR_CROSS
- (void)settingsFileStatus:(NSString*)status {
    [self emit:@"preferencesFileResult" value:@{@"status":status}];
}
- (void)clearSettingsCandidate {
    settingsCandidate=nil;settingsCandidateToken=nil;settingsCandidateBase=nil;
    settingsCandidatePanel=nil;settingsCandidateFence=0;
}
- (BOOL)settingsFileIdle {
    return storageReady && !clearing && !transport && !browser.site && !browser.waitingURL &&
        !guard.suspended && !handoff && !failedStreamRequest;
}
- (BOOL)settingsFilePanelCurrent {
    return [settingsCandidatePanel isEqual:panelSession] && settingsCandidateFence==clearFence && !clearing;
}
- (BOOL)settingsFileCurrent {
    return [self settingsFilePanelCurrent] && [self settingsFileIdle];
}
- (void)cancelSettingsPicker {
    BOOL current=[self settingsFilePanelCurrent];
    settingsPicker=nil;[self clearSettingsCandidate];
    if(current)[self settingsFileStatus:@"cancelled"];
}
// A stale picker may still call its delegate after the panel has been reset.
// Keep only a weak picker identity, never its snapshot or raw contents.
- (void)invalidateSettingsTransfer {
    [self clearSettingsCandidate];
    if(!settingsPicker)return;
    if(!retiredSettingsPickers)retiredSettingsPickers=[NSHashTable weakObjectsHashTable];
    [retiredSettingsPickers addObject:settingsPicker];
    if(self.presentedViewController==settingsPicker)[settingsPicker dismissViewControllerAnimated:NO completion:nil];
    settingsPicker=nil;
}
- (void)discardRetiredSettingsDocument:(NSArray*)urls {
    NSArray *selection=[urls copy];
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{ preferenceConsumeDocument(selection,NO); });
}
- (void)receivedSettingsDocument:(NSArray*)urls {
    settingsPicker=nil;
    BOOL current=[self settingsFileCurrent] && !preferenceReadsFull();
    if(!current){
        BOOL samePanel=[self settingsFilePanelCurrent];
        [self clearSettingsCandidate];[self discardRetiredSettingsDocument:urls];
        if(samePanel)[self settingsFileStatus:@"busy"];
        return;
    }
    // Copy-mode picker results usually live in the app's private temporary
    // directory. A scoped/provider result may need coordinated asynchronous IO.
    // The raw bytes stay in RAM and all owned temporary copies are drained.
    NSArray *selection=[urls copy];
    NSString *readToken=settingsCandidateToken,*session=settingsCandidatePanel;
    NSUInteger fence=settingsCandidateFence;
    __weak Cinema *owner=self;
    [preferenceReads() addOperationWithBlock:^{
        NSData *data=preferenceConsumeDocument(selection,YES);
        dispatch_async(dispatch_get_main_queue(),^{
            [owner finishSettingsRead:data token:readToken panel:session fence:fence];
        });
    }];
}
- (void)finishSettingsRead:(NSData*)data token:(NSString*)readToken panel:(NSString*)session fence:(NSUInteger)fence {
    if(![readToken isEqual:settingsCandidateToken] || ![session isEqual:settingsCandidatePanel] ||
       fence!=settingsCandidateFence || settingsCandidate)return;
    if(![self settingsFileCurrent]){
        BOOL samePanel=[self settingsFilePanelCurrent];
        [self clearSettingsCandidate];if(samePanel)[self settingsFileStatus:@"busy"];
        return;
    }
    NSError *error=nil;
    id document=data?[NSJSONSerialization JSONObjectWithData:data options:0 error:&error]:nil;
    if(error || !bridgeMatches(@"preferenceDocument",document)){
        [self clearSettingsCandidate];[self settingsFileStatus:@"failed"];return;
    }
    settingsCandidate=document;
    [self emit:@"preferencesFileResult" value:@{@"status":@"preview",@"token":readToken,@"document":document}];
}
- (void)preferencesFileCommand:(NSDictionary*)msg {
    NSString *action=msg[@"action"];
    if([action isEqual:@"export"]){
        __weak Cinema *owner=self;
        NSString *session=panelSession;
        NSUInteger fence=clearFence;
        [self shareKadrJSON:msg[@"document"] filename:@"Kadr-preferences.json" result:^(NSString *status){
            Cinema *current=owner;
            if(current && [current->panelSession isEqual:session] && current->clearFence==fence)
                [current settingsFileStatus:status];
        }];
        return;
    }
    if([action isEqual:@"cancel"]){
        if([msg[@"token"] isEqual:settingsCandidateToken]){[self invalidateSettingsTransfer];[self settingsFileStatus:@"cancelled"];}
        return;
    }
    // A duplicate tap during the picker or its background read belongs to
    // the same pending operation. Never invalidate its token/base or emit a
    // second result that would release the panel's pending gate.
    if([action isEqual:@"import"] && (settingsPicker || (settingsCandidateToken && !settingsCandidate)))return;
    if(([action isEqual:@"import"] && preferenceReadsFull()) || sceneInactive || self.presentedViewController || ![self settingsFileIdle]){
        // An apply rejected after a verified preview is terminal for that
        // token. Keep the pending picker/read only when no preview exists.
        if([action isEqual:@"apply"] && settingsCandidate && [msg[@"token"] isEqual:settingsCandidateToken])
            [self clearSettingsCandidate];
        [self settingsFileStatus:@"busy"];return;
    }
    if([action isEqual:@"import"]){
        [self clearSettingsCandidate];
        NSString *base=KadrStoreRead(@"settings.json");
        if(!base){[self settingsFileStatus:@"failed"];return;}
        settingsCandidateToken=preferenceImportToken(commandSequence);
        settingsCandidateBase=base;
        settingsCandidatePanel=panelSession;settingsCandidateFence=clearFence;
        settingsPicker=[[UIDocumentPickerViewController alloc] initForOpeningContentTypes:@[UTTypeJSON] asCopy:YES];
        if(!settingsPicker){[self clearSettingsCandidate];[self settingsFileStatus:@"failed"];return;}
        settingsPicker.allowsMultipleSelection=NO;settingsPicker.delegate=self;
        [self presentViewController:settingsPicker animated:YES completion:nil];
        return;
    }
    if(![action isEqual:@"apply"] || ![self settingsFileCurrent] ||
       ![msg[@"token"] isEqual:settingsCandidateToken] ||
       !bridgeMatches(@"preferenceDocument",settingsCandidate)) {
        [self clearSettingsCandidate];[self settingsFileStatus:@"failed"];return;
    }
    NSDictionary *document=settingsCandidate;
    NSString *token=settingsCandidateToken,*expected=settingsCandidateBase;
    [self clearSettingsCandidate];
    // Retain every unrelated field exactly as stored. No full imported snapshot
    // can enter this write path (including site or paid-network grants).
    id existing=expected.length?[NSJSONSerialization JSONObjectWithData:[expected dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL]:@{@"hosts":@[]};
    if(![existing isKindOfClass:NSDictionary.class] || ![existing[@"hosts"] isKindOfClass:NSArray.class]){
        [self settingsFileStatus:@"failed"];return;
    }
    NSMutableDictionary *next=[existing mutableCopy];
    NSDictionary *incoming=document[@"preferences"];
    for(NSString *key in incoming){
        if([key isEqual:@"playerBackground"]){next[@"lensMatte"]=incoming[key];continue;}
        if([@[@"player",@"gestures",@"comfort"] containsObject:key] && [next[key] isKindOfClass:NSDictionary.class]){
            NSMutableDictionary *section=[next[key] mutableCopy];
            [section addEntriesFromDictionary:incoming[key]];next[key]=section;
        }else next[key]=incoming[key];
    }
    NSString *theme=incoming[@"theme"];
    next[@"winter"]=@([theme isEqual:@"winter"]);next[@"newYear"]=@([theme isEqual:@"holidayTheme"]);
    NSData *data=[NSJSONSerialization dataWithJSONObject:next options:0 error:NULL];
    NSString *raw=data?[[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding]:nil;
    // The store rejects concurrent/pending writes and changed base. UI only
    // changes after this atomic write succeeds; a failure preserves old settings.
    if(!raw || ![snapshots replaceSettings:raw ifCurrent:expected]){
        [self settingsFileStatus:@"failed"];return;
    }
    [self emit:@"preferencesFileResult" value:@{@"status":@"applied",@"token":token,@"document":document}];
}
#endif

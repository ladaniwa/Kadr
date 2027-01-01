// The controls bridge exists only in the bundled, non-navigable panel.
- (void)userContentController:(WKUserContentController*)uc didReceiveScriptMessage:(WKScriptMessage*)m {
    if(!panelSession || !bridgeSource(panel,m.webView,m.frameInfo.isMainFrame,m.name,panel.URL.absoluteString))return;
    NSDictionary *packet=m.body;
    if(!bridgeIngress(packet,panelSession,&commandSequence,clearFence,bridgeCapabilities(),
                      negotiated,ready,clearing))return;
    [self applyPanelPacket:packet];
    if([bridgeSchema()[@"bindings"][@"transitions"] containsObject:packet[@"op"]]){
        NSDictionary *owner=[NSDictionary new];
        if(transport || handoff || failedStreamRequest)owner=@{@"id":@(streamID)};
        else if(browser.site || browser.waitingURL || guard.suspended)
            owner=@{@"webSession":@(browser.webSession),@"documentID":@((NSInteger)browser.documentID)};
        [self emit:@"ownership" value:@{@"requestSeq":packet[@"seq"],@"owner":owner}];
    }
}
// A missing poll or different group (even with equal counts) is not a delta.
- (void)publishInterfaceCounters:(const struct ifaddrs*)head {
    NSMutableDictionary *members=[NSMutableDictionary new];
    NSDictionary *stats=readCounters(head,[link isEqual:@"cell"],members);
    BOOL available=[stats[@"found"] unsignedIntegerValue]!=0;
    if(available && counterMembers && ![counterMembers isEqual:members])
        [self emit:@"counters" value:@{@"kind":link,@"stats":noInterfaceCounters()}];
    counterMembers=available?members:nil;
    [self emit:@"counters" value:@{@"kind":link,@"stats":stats}];
}
- (void)applyPanelPacket:(NSDictionary*)packet {
    NSString *op=packet[@"op"];
    KadrCommand command=panelCommand(op,KadrIdle);
    BOOL handshake=command==KadrOp_ready;
    NSDictionary *target=packet[@"value"];
    BOOL owned=[bridgeSchema()[@"bindings"][@"owned"] containsObject:op];
    BOOL document=[bridgeSchema()[@"bindings"][@"document"] containsObject:op];
    if(owned && !bridgeOwns(target,(transport || handoff || failedStreamRequest)?streamID:0,
        (browser.site || browser.waitingURL || guard.suspended)?browser.webSession:0,browser.documentID,generation,streamRequest ?: handoff[@"request"] ?: failedStreamRequest,handoff))return;
    if(document && (!mediaNumber(target[@"documentID"],browser.documentID) ||
       !mediaNumber(target[@"webSession"],browser.webSession)))return;
    if(([op isEqual:@"stream"] || [op isEqual:@"playLocal"]) && [target[@"id"] integerValue]<=highestPlayerID)return;
    BOOL playerScope=[bridgeSchema()[@"commands"][op][@"scope"] isEqual:@"Player"];
    if(panelCommand(op,kadrPhase(clearing,transport!=nil,browser.site!=nil,browser.waitingURL!=nil))==KadrUnknown ||
       (playerScope && !mediaNumber(packet[@"value"][@"id"],streamID)))return;
    if(handshake){
        negotiated=YES;
        [self initializePanel];
        return;
    }
    NSMutableDictionary *msg=[NSMutableDictionary dictionaryWithDictionary:packet[@"value"]];
    if(msg[@"customControls"]){msg[@"lens"]=msg[@"customControls"];[msg removeObjectForKey:@"customControls"];}
    if(msg[@"lang"]){msg[@"ru"]=@([msg[@"lang"] isEqual:@"ru"]);[msg removeObjectForKey:@"lang"];}
    msg[@"op"]=op;
    [self refreshMeterPolicy];
    KadrPhase phase=kadrPhase(clearing,transport!=nil,browser.site!=nil,browser.waitingURL!=nil);
    command=panelCommand(op,phase);
    if(command==KadrUnknown)return;
    if(owned && !bridgeOwns(target,(transport || handoff || failedStreamRequest)?streamID:0,
        (browser.site || browser.waitingURL || guard.suspended)?browser.webSession:0,browser.documentID,generation,streamRequest ?: handoff[@"request"] ?: failedStreamRequest,handoff))return;
    if(document && (!mediaNumber(target[@"documentID"],browser.documentID) ||
       !mediaNumber(target[@"webSession"],browser.webSession)))return;
    if(playerScope && !mediaNumber(msg[@"id"],streamID))return;
    if(sceneInactive && (command==KadrOp_open || command==KadrOp_policyOpen || command==KadrOp_permit ||
        command==KadrOp_networkSession || command==KadrOp_reloadPage || command==KadrOp_back ||
        command==KadrOp_command || command==KadrOp_stream))return;
    if(command==KadrOp_meterPolicy){[self changeMeterPolicy:msg];return;}
    if(command==KadrOp_policyOpen){
        BOOL current=online && mediaNumber(msg[@"pathEpoch"],pathEpoch) &&
            mediaNumber(msg[@"revision"],guard.revision);
        BOOL payload=textValue(msg[@"url"],8192) && textValue(msg[@"host"],150) &&
            allowed([NSURL URLWithString:msg[@"url"]],msg[@"host"]) &&
            numberValue(msg[@"webSession"]) && [msg[@"webSession"] doubleValue]>browser.webSession &&
            numberValue(msg[@"block"]) && numberValue(msg[@"privateMode"]);
        BOOL saved=[self meterSavedHost:msg[@"host"]];
        BOOL returning=msg[@"returnToken"]!=nil;
        if(returning){
            if(!guard.suspended || !mediaNumber(msg[@"returnToken"],generation))return;
            payload=payload && [guard canReturn:generation webSession:browser.webSession] &&
                mediaNumber(msg[@"returnToken"],generation) && mediaNumber(msg[@"webSession"],browser.webSession+1) &&
                [msg[@"host"] isEqual:guard.host] && [msg[@"url"] isEqual:guard.page] &&
                [msg[@"frame"] isEqual:guard.frame] &&
                [msg[@"episode"] isEqual:guard.episode] && [msg[@"requireGesture"] isEqual:@YES] &&
                browser.privateMode==[msg[@"privateMode"] boolValue];
        }
        BOOL launch=!clearing && [guard canLaunchSaved:saved current:current valid:payload];
        if(!launch){
            if(returning){
                if(guard.suspended && mediaNumber(msg[@"returnToken"],generation))[self endPolicyViewing];
                [self emit:@"openRejected" value:msg[@"webSession"]];[self reportNetwork];return;
            }
            // Newly chosen site may not be durable yet. Free Wi-Fi can still open it without a paid grant.
            if(!returning && !clearing && [guard freeFallback:saved current:current valid:payload costly:costly]){
                [self open:msg];[self reportNetwork];return;
            }
            [self reportNetwork];if(numberValue(msg[@"webSession"]))[self emit:@"openRejected" value:msg[@"webSession"]];return;
        }
        meterLaunching=YES;[self open:msg];meterLaunching=NO;return;
    }
    if(command==KadrOp_preferencesFile){
        [self preferencesFileCommand:target];
        return;
    }
    if(command==KadrOp_diagnosticExport){
        [self exportDiagnostics:target];
        return;
    }
    if(command==KadrOp_archive){[self archiveCommand:msg];return;}
    if(command==KadrOp_playLocal){[self playLocal:msg];return;}
    if(sourceKind==LocalImported && (command==KadrOp_networkSession || command==KadrOp_counters ||
       command==KadrOp_buffer || command==KadrOp_quality || command==KadrOp_checkpointOn ||
       command==KadrOp_checkpointOff || command==KadrOp_limit || command==KadrOp_pauseUsage ||
       command==KadrOp_resumeUsage))return;
    if(episodeDeadline && (command==KadrOp_command || command==KadrOp_stream ||
       command==KadrOp_back || command==KadrOp_reloadPage))return;
    if((command==KadrOp_buffer || command==KadrOp_quality || command==KadrOp_limit ||
        command==KadrOp_wifi) && (!online || (costly && !guard.permitted)))return;
    if(command==KadrOp_open || command==KadrOp_command || command==KadrOp_back ||
       command==KadrOp_probe || command==KadrOp_poster || command==KadrOp_checkUpdates){
        if(guard.suspended || !online || (costly && !guard.permitted) || !mediaNumber(msg[@"pathEpoch"],pathEpoch)){
            if((command==KadrOp_poster || command==KadrOp_checkUpdates) &&
               numberValue(msg[@"id"]) && numberValue(msg[@"pathEpoch"])){
                [self emit:command==KadrOp_poster?@"posterResult":@"updateResult"
                     value:@{@"id":msg[@"id"],@"pathEpoch":msg[@"pathEpoch"],@"cancelled":@YES,@"status":@0}];
            }else if(command==KadrOp_probe && textValue(msg[@"host"],150) && numberValue(msg[@"id"])){
                [self emit:@"probeResult" value:@{@"host":msg[@"host"],@"id":msg[@"id"],@"pathEpoch":msg[@"pathEpoch"],@"status":@0,@"reason":@"network"}];
            }else if(command==KadrOp_open){
                [self reportNetwork];
                if(numberValue(msg[@"webSession"]))[self emit:@"openRejected" value:msg[@"webSession"]];
            }
            return;
        }
        if(command==KadrOp_open && (!numberValue(msg[@"webSession"]) ||
           [msg[@"webSession"] doubleValue]<=browser.webSession))return;
        if((command==KadrOp_command || command==KadrOp_back) &&
           !mediaNumber(msg[@"webSession"],browser.webSession))return;
    }
    if ((command==KadrOp_stream || command==KadrOp_open) &&
        (!textValue(msg[@"url"],8192) || !textValue(msg[@"host"],150))) return;
    if (command==KadrOp_open && (!numberValue(msg[@"block"]) || !numberValue(msg[@"privateMode"]))) return;
    if (command==KadrOp_stream && (!numberValue(msg[@"id"]) || !numberValue(msg[@"time"]) ||
        !numberValue(msg[@"limit"]) || !textValue(msg[@"wifi"],8))) return;
    if (command==KadrOp_poster || command==KadrOp_probe) {
        [requests requestResource:msg image:command==KadrOp_poster];
    } else if (command==KadrOp_cancelPoster) {
        [requests cancelPoster:msg];
    } else if (command==KadrOp_checkUpdates && numberValue(msg[@"wifiOnly"]) && numberValue(msg[@"id"])) {
        [requests checkUpdates:msg];
    } else if (command==KadrOp_releaseLink && numberValue(msg[@"download"])) {
        [self releaseLink:msg[@"tag"] download:[msg[@"download"] boolValue]];
    } else if (command==KadrOp_learning) {
        if(!learningReady){[self emit:@"storageError" value:nil];return;}
        NSArray *scores=msg[@"scores"];
        if(![scores isKindOfClass:[NSArray class]] || (scores.count && scores.count!=5))return;
        unsigned values[5]={0};
        for(NSUInteger i=0;i<scores.count;i++){
            if(!numberValue(scores[i]))return;
            double n=[scores[i] doubleValue];
            if(!(n>=0 && n<=101) || (unsigned)n!=n)return;
            values[i]=(unsigned)n;
        }
        NSString *snapshot=scores.count?[NSString stringWithFormat:@"[1,%u,%u,%u,%u,%u]",
            values[0],values[1],values[2],values[3],values[4]]:@"";
        if(![self storeSnapshot:snapshot file:@"learning.json"])[self emit:@"storageError" value:nil];
    } else if (command==KadrOp_updates) {
        if(!updatesReady || !textValue(msg[@"data"],48000) || ![self storeSnapshot:msg[@"data"] file:@"updates.json"])
            [self emit:@"storageError" value:nil];
    } else if (command==KadrOp_haptic) {
        [[UISelectionFeedbackGenerator new] selectionChanged];
    } else if (command==KadrOp_sessionPresence && browser.site && mediaNumber(msg[@"webSession"],browser.webSession) &&
               numberValue(msg[@"id"]) && [msg[@"id"] integerValue]>0) {
        [browser checkSessionPresence:msg[@"id"] savedHost:nil];
    } else if(command==KadrOp_savedPresence && numberValue(msg[@"id"]) && [msg[@"id"] integerValue]>0 &&
              textValue(msg[@"host"],150) && msg[@"host"]){
        [browser checkSessionPresence:msg[@"id"] savedHost:msg[@"host"]];
    } else if (command==KadrOp_resetZoom && browser.site) {
        browser.site.pageZoom=1;
        [browser.site.scrollView setZoomScale:browser.site.scrollView.minimumZoomScale animated:!UIAccessibilityIsReduceMotionEnabled()];
    } else if (command==KadrOp_library || command==KadrOp_traffic) {
        NSString *file=command==KadrOp_library?@"library.json":@"traffic.json";
        if(!(command==KadrOp_library?libraryReady:trafficReady) || !textValue(msg[@"data"],command==KadrOp_library?1000000:512000) ||
           ![self storeSnapshot:msg[@"data"] file:file]) [self emit:@"storageError" value:nil];
    } else if (command==KadrOp_zoom && numberValue(msg[@"enabled"])) {
        zoomAllowed=[msg[@"enabled"] boolValue];
        [self applyPageZoom];
    } else if (command==KadrOp_alertArea && numberValue(msg[@"height"])) {
        double height=positive([msg[@"height"] doubleValue]);
        panel.alertHeight=height<=230?height:230;
        if(height)[self closeLensTracks];
        if(!height && screen)mediaAlarm=NO;
        [networkNotice removeFromSuperview];networkNotice=nil;
        if(height && (wideActive || lockShield) && textValue(msg[@"text"],160)){
            networkNotice=[UIButton buttonWithType:0];
            networkNotice.userInteractionEnabled=NO;
            networkNotice.backgroundColor=[UIColor colorWithRed:0.13 green:0.12 blue:0.09 alpha:0.88];
            [networkNotice setTitle:msg[@"text"] forState:0];[stage addSubview:networkNotice];
            [self.view setNeedsLayout];
        }
    } else if (command==KadrOp_pauseUsage) {
        if(lens){
            if(!numberValue(msg[@"id"]) || [msg[@"id"] doubleValue]!=streamID ||
               !numberValue(msg[@"ticket"]) || !numberValue(msg[@"ask"]))return;
            NSInteger ticket=[msg[@"ticket"] integerValue];
            if(ticket<=0 || [msg[@"ticket"] doubleValue]!=ticket ||
               ticket<=[lensAlarm[@"ticket"] integerValue])return;
            lensAlarm=@{@"id":@(streamID),@"ticket":@(ticket),@"ask":@([msg[@"ask"] boolValue])};
            [self updatePlaybackAccess];
            if(lensStarting || lensPiP.pictureInPictureActive)[lensPiP stopPictureInPicture];
            [self endInteraction];[self clearUndo];
            [lens.timeline cancelTrackingWithEvent:nil];
        }else if(msg[@"ticket"])return;
        if(screen)mediaAlarm=YES;
        [self cancelPreload];
        [playback pause];[browser.site pauseAllMediaPlaybackWithCompletionHandler:nil];
        if(lens)[self updateLens];
        [self unlockTouches];
        if(wideActive)[self leaveWide];
    } else if (command==KadrOp_resumeUsage && transport && online && (!costly || guard.permitted)) {
        if(lens){
            if(!lensAlarm || !numberValue(msg[@"id"]) || [msg[@"id"] doubleValue]!=streamID ||
               !numberValue(msg[@"ticket"]) || [msg[@"ticket"] doubleValue]!=[lensAlarm[@"ticket"] doubleValue] ||
               !numberValue(msg[@"manual"]))return;
            BOOL manual=[msg[@"manual"] boolValue];
            if(manual==[lensAlarm[@"ask"] boolValue])return;
            lensAlarm=nil;
            [self updatePlaybackAccess];
            [self showLens];[self updateLens];
            if(manual)return; // Pause was acknowledged. Only an explicit Play starts it.
        }else if(msg[@"ticket"])return;
        mediaAlarm=NO;[playback play];
    } else if ((command==KadrOp_gestures || command==KadrOp_lock || command==KadrOp_sleep) &&
               transport && numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        [self playerCommand:msg];
    } else if (command==KadrOp_buffer && transport && numberValue(msg[@"seconds"]) &&
               numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        double goal=positive([msg[@"seconds"] doubleValue]);
        BOOL current=numberValue(msg[@"epoch"]) && [msg[@"epoch"] doubleValue]==policyEpoch;
        if(goal<=120 && (current || (!goal && !msg[@"epoch"]))){
            double cap=numberValue(msg[@"cap"])?positive([msg[@"cap"] doubleValue]):0;
            adaptiveCap=current && !sceneInactive && !policyPaused && !quality.height &&
                cap>=250000 && cap<=100000000?cap:0;
            double manual=numberValue(msg[@"manual"])?[msg[@"manual"] doubleValue]:0;
            if(current)manualGoal=manual>=10 && manual<=90 && manual==(int)manual?manual:0;
            bufferGoal=goal;[self configurePlayer];
        }
    } else if (command==KadrOp_speed && transport && numberValue(msg[@"rate"]) &&
               numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        double speed=[msg[@"rate"] doubleValue];
        if([self currentPlaybackAllowed] && speed>=0.5 && speed<=2){
            if([self startupLocked]){
                if(!playback.restoringVOD)deferredRate=speed;
                return;
            }
            if(transport.defaultRate!=(float)speed)[self invalidatePolicy];
            [playback setSpeed:(float)speed];
        }
    } else if (command==KadrOp_save) {
        NSString *s = msg[@"data"];
        if (!storageReady || !textValue(s,64000) || ![self storeSnapshot:s file:@"settings.json"]) [self emit:@"storageError" value:nil];
    } else if (command==KadrOp_backup && numberValue(msg[@"enabled"])) {
        BOOL enabled=[msg[@"enabled"] boolValue];
        if(!storageReady){[self emit:@"backupResult" value:@NO];return;}
        if(enabled && (!textValue(msg[@"data"],64000) || ![msg[@"data"] length]))return;
        [self storeSnapshot:enabled?msg[@"data"]:@"" file:@"keychain"];
    } else if (command==KadrOp_clear) {
        [self clearLocalData];
    } else if (command==KadrOp_wide && transport && numberValue(msg[@"ru"])) {
        if(lens)[self rotateLens];else [self showWide:[msg[@"ru"] boolValue]];
    } else if (command==KadrOp_pip && numberValue(msg[@"auto"])) {
        pipAutomatic=[msg[@"auto"] boolValue];
        [self updatePlaybackAccess];
    } else if (command==KadrOp_selectTrack) {
        [self selectTrack:msg];
    } else if (command==KadrOp_quality && transport && numberValue(msg[@"height"]) &&
               numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        [self applyHeight:[msg[@"height"] integerValue]];
    } else if (command==KadrOp_panel) {
        if (!numberValue(msg[@"full"])) return;
        expanded = [msg[@"full"] boolValue];
        if(expanded)[self closeLensTracks];
        panel.toolbarOnly=!expanded;
        [self normalizePanel];
        if(expanded)[self suspendGestures];
        if(lens){
            stage.accessibilityElementsHidden=expanded;
            [self showLens];
            // Variants can arrive while Settings covers a paused item.
            // Restore the menu immediately, without waiting for a clock tick.
            lens.qualityButton.enabled=[self canLensQuality];
        }
        if(!expanded && returnToTracks){
            returnToTracks=NO;
            if(lens && !lockShield && !lensAlarm)UIAccessibilityPostNotification(UIAccessibilityLayoutChangedNotification,lens.tracksButton);
        }
        if (expanded && wideActive) [self leaveWide];
        [self.view setNeedsLayout];
    } else if (command==KadrOp_stream) {
        [self playStream:msg];
    } else if (command==KadrOp_checkpointConsumed) {
        if(libraryReady && storageReady && textValue(msg[@"snapshot"],4096) && [msg[@"snapshot"] length] &&
           [[self playbackCheckpoint] isEqualToString:msg[@"snapshot"]]){
            acknowledgedCheckpoint=msg[@"snapshot"];
            [self consumeAcknowledgedPosition];
        }
    } else if (command==KadrOp_checkpointOn && transport && numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        [self setPlaybackCheckpointEntry:msg[@"checkpoint"]];
        if(checkpointEntry){
            NSMutableDictionary *request=[NSMutableDictionary dictionaryWithDictionary:streamRequest];
            [request removeObjectForKey:@"noProgress"];
            streamRequest=request;
        }
    } else if (command==KadrOp_checkpointOff && numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        checkpointEntry=nil;
        if(streamRequest){
            NSMutableDictionary *request=[NSMutableDictionary dictionaryWithDictionary:streamRequest];
            [request removeObjectForKey:@"checkpoint"];
            request[@"noProgress"]=@YES;
            streamRequest=request;
        }
        [self clearPlaybackCheckpoint];
    } else if (command==KadrOp_stop) {
        [self discard];
    } else if (command==KadrOp_limit && transport && numberValue(msg[@"limit"])) {
        cellularLimit = positive([msg[@"limit"] doubleValue]);
        [self configurePlayer];
    } else if (command==KadrOp_wifi && textValue(msg[@"wifi"],8)) {
        slowWiFi = [msg[@"wifi"] isEqualToString:@"adsl"];
        dataSaver=[msg[@"wifi"] isEqualToString:@"save"];
        if (transport) [self invalidatePolicy];
    } else if (command==KadrOp_counters && (browser.site || transport) && online &&
               ([link isEqualToString:@"cell"] || [link isEqualToString:@"wifi"])) {
        struct ifaddrs *head=NULL;
        if(getifaddrs(&head)==0){
            [self publishInterfaceCounters:head];
            if(head)freeifaddrs(head);
        }else [self publishInterfaceCounters:NULL];
    } else if (command==KadrOp_networkSession) {
        BOOL matches=(browser.site && allowed(browser.site.URL,browser.domain) && [browser.site.URL.absoluteString isEqual:msg[@"pageURL"]] &&
                      textValue(msg[@"episode"],48) && mediaNumber(msg[@"webSession"],browser.webSession)) ||
                     (transport && mediaNumber(msg[@"streamID"],streamID));
        if(matches && online && !sceneInactive && !guard.session && mediaNumber(msg[@"pathEpoch"],pathEpoch) &&
           [link isEqual:msg[@"kind"]] && pathEpoch){
            [guard beginHost:nil page:browser.site?browser.site.URL.absoluteString:streamRequest[@"pageURL"]
                     episode:browser.site?msg[@"episode"]:streamRequest[@"episode"] costly:costly];
            pathEpoch++;
            [browser invalidateCommands];
        }
        [self reportNetwork];
    } else if (command==KadrOp_permit && textValue(msg[@"kind"],12)) {
        if(mediaNumber(msg[@"pathEpoch"],pathEpoch) && kadrPermit(online,costly,[msg[@"kind"] isEqualToString:link],
            [msg[@"pathEpoch"] doubleValue],pathEpoch))[guard permitPath];
        [self reportNetwork];
    } else if (command==KadrOp_revoke) {
        if(guard.host){[self endPolicyViewing];[self reportNetwork];return;}
        if(episodeDeadline){[self expireEpisode:@((NSInteger)generation)];return;}
        [guard end];pathEpoch++;[browser invalidateCommands];
        [requests cancelResources];
        [requests finishUpdate:0];
        if(sourceKind==RemoteHTTPS && transport && (costly || permissiveAsset))[self suspendForPath];
        else if((costly || !online) && (browser.site || browser.waitingURL))[self discard];
        [self reportNetwork];
    } else if(command==KadrOp_reloadPage){
        if(online && (!costly || guard.permitted) && mediaNumber(msg[@"pathEpoch"],pathEpoch) &&
           mediaNumber(msg[@"webSession"],browser.webSession) && allowed(browser.site.URL,browser.domain)){
            // Refresh the committed HTTPS page with a GET, never resubmit a POST.
            [browser invalidateCommands];
            [browser.site loadRequest:[NSURLRequest requestWithURL:browser.site.URL]];
        }
    } else if (command==KadrOp_open) [self open:msg];
    else if (command==KadrOp_back && online && (!costly || guard.permitted) && browser.site.canGoBack) [browser.site goBack];
    else if (command==KadrOp_command && browser.site && textValue(msg[@"id"],48)) {
        BOOL seek=[msg[@"action"] isEqual:@"seek"] && numberValue(msg[@"time"]) && positive([msg[@"time"] doubleValue])>0;
        BOOL fill=[msg[@"action"] isEqual:@"fill"] && ([msg[@"target"] isEqual:@10] || [msg[@"target"] isEqual:@25]);
        BOOL restore=[msg[@"action"] isEqual:@"restore"] && mediaNumber(msg[@"webSession"],browser.webSession) &&
            textValue(msg[@"page"],1024) && [msg[@"page"] isEqual:browser.site.URL.absoluteString] &&
            [msg[@"page"] isEqual:bridgeDocument(browser.site.URL,browser.domain)] &&
            textValue(msg[@"episode"],48) && numberValue(msg[@"paused"]) && numberValue(msg[@"time"]) &&
            numberValue(msg[@"duration"]) && [msg[@"time"] doubleValue]>0 &&
            [msg[@"time"] doubleValue]<[msg[@"duration"] doubleValue];
        if(!online || (costly && !guard.permitted) || (!seek && !fill && !restore))return;
        if(restore && msg[@"rate"] && (!numberValue(msg[@"rate"]) ||
           !([msg[@"rate"] doubleValue]>=0.5 && [msg[@"rate"] doubleValue]<=2)))return;
        [browser enqueue:msg generation:generation now:playbackClock()];
    }
}

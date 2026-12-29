// The controls bridge exists only in the bundled, non-navigable panel.
- (void)userContentController:(WKUserContentController*)uc didReceiveScriptMessage:(WKScriptMessage*)m {
    if (m.webView != panel || ![m.name isEqualToString:@"controls"] || !m.frameInfo.isMainFrame || ![m.body isKindOfClass:[NSDictionary class]]) return;
    NSDictionary *msg = m.body;
    NSString *op = msg[@"op"];
    if(!textValue(op,24))return;
    KadrPhase phase=kadrPhase(clearing,screen!=nil,site!=nil,waitingURL!=nil);
    KadrCommand command=panelCommand(op,phase);
    if(command==KadrUnknown)return;
    if ((command==KadrOp_stream || command==KadrOp_open) &&
        (!textValue(msg[@"url"],8192) || !textValue(msg[@"host"],150))) return;
    if (command==KadrOp_open && (!numberValue(msg[@"block"]) || !numberValue(msg[@"privateMode"]))) return;
    if (command==KadrOp_stream && (!numberValue(msg[@"id"]) || !numberValue(msg[@"time"]) ||
        !numberValue(msg[@"limit"]) || !textValue(msg[@"wifi"],8))) return;
    if (command==KadrOp_ready) {
        [self initializePanel];
    } else if (command==KadrOp_poster || command==KadrOp_probe) {
        [self requestResource:msg image:command==KadrOp_poster];
    } else if (command==KadrOp_cancelPoster) {
        [self finishResource:imageSession status:0];
    } else if (command==KadrOp_checkUpdates && numberValue(msg[@"wifiOnly"])) {
        [self checkUpdates:[msg[@"wifiOnly"] boolValue]];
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
    } else if (command==KadrOp_resetZoom && site) {
        site.pageZoom=1;
        [site.scrollView setZoomScale:site.scrollView.minimumZoomScale animated:!UIAccessibilityIsReduceMotionEnabled()];
    } else if (command==KadrOp_library || command==KadrOp_traffic) {
        NSString *file=command==KadrOp_library?@"library.json":@"traffic.json";
        if(!(command==KadrOp_library?storageReady:trafficReady) || !textValue(msg[@"data"],command==KadrOp_library?1000000:512000) ||
           ![self storeSnapshot:msg[@"data"] file:file]) [self emit:@"storageError" value:nil];
    } else if (command==KadrOp_zoom && numberValue(msg[@"enabled"])) {
        zoomAllowed=[msg[@"enabled"] boolValue];
        [self applyPageZoom];
    } else if (command==KadrOp_alertArea && numberValue(msg[@"height"])) {
        double height=positive([msg[@"height"] doubleValue]);
        panel.alertHeight=height<=230?height:230;
        [networkNotice removeFromSuperview];networkNotice=nil;
        if(height && (wideActive || lockShield) && textValue(msg[@"text"],160)){
            networkNotice=[UIButton buttonWithType:0];
            networkNotice.userInteractionEnabled=NO;
            networkNotice.backgroundColor=[UIColor colorWithRed:0.13 green:0.12 blue:0.09 alpha:0.88];
            [networkNotice setTitle:msg[@"text"] forState:0];[stage addSubview:networkNotice];
            [self.view setNeedsLayout];
        }
    } else if (command==KadrOp_pauseUsage) {
        pausePending=YES;[self cancelPreload];
        [screen.player pause];[site pauseAllMediaPlaybackWithCompletionHandler:nil];
        [self unlockTouches];
        if(wideActive)[self leaveWide];
    } else if (command==KadrOp_resumeUsage && screen && online && (!costly || permission)) {
        pausePending=NO;[screen.player play];
    } else if ((command==KadrOp_gestures || command==KadrOp_lock || command==KadrOp_sleep) &&
               screen && numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        [self playerCommand:msg];
    } else if (command==KadrOp_buffer && screen && numberValue(msg[@"seconds"]) &&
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
    } else if (command==KadrOp_speed && screen && numberValue(msg[@"rate"]) &&
               numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        double speed=[msg[@"rate"] doubleValue];
        if(speed>=0.5 && speed<=2){
            if(screen.player.defaultRate!=(float)speed)[self invalidatePolicy];
            screen.player.defaultRate=(float)speed;
            if(screen.player.rate>0)screen.player.rate=(float)speed;
        }
    } else if (command==KadrOp_save) {
        NSString *s = msg[@"data"];
        if (!storageReady || !textValue(s,64000) || ![self storeSnapshot:s file:@"settings.json"]) [self emit:@"storageError" value:nil];
    } else if (command==KadrOp_backup && numberValue(msg[@"enabled"])) {
        BOOL enabled=[msg[@"enabled"] boolValue];
        if(enabled && !textValue(msg[@"data"],64000))return;
        [self storeSnapshot:enabled?msg[@"data"]:@"" file:@"keychain"];
    } else if (command==KadrOp_clear) {
        [self clearLocalData];
    } else if (command==KadrOp_wide && screen && numberValue(msg[@"ru"])) {
        [self showWide:[msg[@"ru"] boolValue]];
    } else if (command==KadrOp_pip && numberValue(msg[@"auto"])) {
        pipAutomatic=[msg[@"auto"] boolValue];
        if (screen) screen.canStartPictureInPictureAutomaticallyFromInline=pipAutomatic;
    } else if (command==KadrOp_quality && screen && numberValue(msg[@"height"]) &&
               numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
        [self applyHeight:[msg[@"height"] integerValue]];
    } else if (command==KadrOp_panel) {
        if (!numberValue(msg[@"full"])) return;
        expanded = [msg[@"full"] boolValue];
        panel.toolbarOnly=!expanded;
        [self normalizePanel];
        if(expanded)[self suspendGestures];
        if (expanded && wideActive) [self leaveWide];
        [self.view setNeedsLayout];
    } else if (command==KadrOp_stream) {
        [self playStream:msg];
    } else if (command==KadrOp_checkpointConsumed) {
        if(textValue(msg[@"snapshot"],4096) && [msg[@"snapshot"] length] &&
           [[self playbackCheckpoint] isEqualToString:msg[@"snapshot"]]){
            acknowledgedCheckpoint=msg[@"snapshot"];
            [self consumeAcknowledgedPosition];
        }
    } else if (command==KadrOp_checkpointOn && screen && numberValue(msg[@"id"]) && [msg[@"id"] integerValue]==streamID) {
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
    } else if (command==KadrOp_limit && screen && numberValue(msg[@"limit"])) {
        cellularLimit = positive([msg[@"limit"] doubleValue]);
        [self configurePlayer];
    } else if (command==KadrOp_wifi && textValue(msg[@"wifi"],8)) {
        slowWiFi = [msg[@"wifi"] isEqualToString:@"adsl"];
        dataSaver=[msg[@"wifi"] isEqualToString:@"save"];
        if (screen) [self invalidatePolicy];
    } else if (command==KadrOp_counters && (site || screen) && online &&
               ([link isEqualToString:@"cell"] || [link isEqualToString:@"wifi"])) {
        NSDictionary *stats = readCounters([link isEqualToString:@"cell"]);
        if (stats) [self emit:@"counters" value:@{@"kind":link,@"stats":stats}];
    } else if (command==KadrOp_permit && textValue(msg[@"kind"],12)) {
        if (online && costly && [msg[@"kind"] isEqualToString:link]) permission = YES;
        [self reportNetwork];
    } else if (command==KadrOp_revoke) {
        permission = NO;
        if (costly) [self discard];
        [self reportNetwork];
    } else if (command==KadrOp_open) [self open:msg];
    else if (command==KadrOp_back && site.canGoBack) [site goBack];
    else if (command==KadrOp_command && site && textValue(msg[@"id"],48)) {
        BOOL seek=[msg[@"action"] isEqual:@"seek"] && numberValue(msg[@"time"]) && positive([msg[@"time"] doubleValue])>0;
        BOOL fill=[msg[@"action"] isEqual:@"fill"] && ([msg[@"target"] isEqual:@10] || [msg[@"target"] isEqual:@25]);
        if(!seek && !fill)return;
        if(!webCommands)webCommands=[NSMutableArray new];
        if(webCommands.count>=32)[webCommands removeObjectAtIndex:0];
        [webCommands addObject:@{@"command":msg,@"expires":@([self milliseconds]+5000)}];
    }
}

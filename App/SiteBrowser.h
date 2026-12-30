// Shared with the two-launch simulator fixture. A fresh private store never
// borrows website data from the persistent profile.
static WKWebViewConfiguration *websiteConfiguration(BOOL privateMode, BOOL requireGesture){
    WKWebViewConfiguration *config=[WKWebViewConfiguration new];
    config.allowsInlineMediaPlayback=YES;
    if(requireGesture)config.mediaTypesRequiringUserActionForPlayback=WKAudiovisualMediaTypeAll;
    config.websiteDataStore=privateMode?[WKWebsiteDataStore nonPersistentDataStore]:[WKWebsiteDataStore defaultDataStore];
    config.allowsPictureInPictureMediaPlayback=YES;
    return config;
}
// Keep the mode a JSON boolean and the two tri-state indicators numeric.
static NSDictionary *sessionPresencePayload(WKWebsiteDataStore *store, NSNumber *ticket,
                                            NSInteger session, int cookies, int storage) {
    return @{@"id":ticket,@"webSession":@(session),@"temporary":(store.isPersistent ? @NO : @YES),
             @"cookies":@(cookies),@"storage":@(storage)};
}
// A presence mask, never counts or identifiers. No evidence of server authorization.
static int cookieLifetimeMask(NSArray *cookies, NSString *host) {
    if(!cookies || cookies.count>2048 || !host.length)return 4;
    int mask=0;
    double now=[NSDate date].timeIntervalSince1970;
    for(NSUInteger i=0;i<cookies.count;i++){
        NSHTTPCookie *cookie=cookies[i];
        NSString *domain=cookie.domain.lowercaseString;
        if(domain.length && [domain characterAtIndex:0]=='.')domain=[domain substringFromIndex:1];
        if(!domain.length){mask|=4;continue;}
        if(![domain isEqualToString:host]){
            if([host hasSuffix:[NSString stringWithFormat:@".%@",domain]])mask|=8;
            continue;
        }
        if([cookie isSessionOnly])mask|=1;
        else mask|=cookie.expiresDate.timeIntervalSince1970>now?2:4;
    }
    return mask;
}
// Website lifetime and isolated sensor messages. The controls panel stays in the coordinator.
// User-initiated local snapshot. WebKit display names may group several origins.
- (BOOL)storedStandardHost:(NSString*)host {
    if(!storageReady || !host.length)return NO;
    NSString *raw=[snapshots pending:@"settings.json"] ?: KadrStoreRead(@"settings.json");
    if(!raw.length || raw.length>64000)return NO;
    id root=[NSJSONSerialization JSONObjectWithData:[raw dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL];
    if(![root isKindOfClass:[NSDictionary class]])return NO;
    NSArray *hosts=root[@"hosts"];
    if(![hosts isKindOfClass:[NSArray class]])return NO;
    BOOL known=NO;
    for(NSUInteger i=0;i<hosts.count;i++)if([host isEqual:hosts[i]]){known=YES;break;}
    if(!known)return NO;
    id node=root;
    NSArray *keys=@[@"sources",@"items",host];
    for(NSUInteger i=0;i<keys.count;i++){
        node=node[keys[i]];
        if(!node)return YES;
        if(![node isKindOfClass:[NSDictionary class]])return NO;
    }
    return !node[@"privateMode"] || [node[@"privateMode"] isEqual:@NO];
}
- (void)checkSessionPresence:(NSNumber*)ticket savedHost:(NSString*)saved {
    if(clearing || (saved ? ![self storedStandardHost:saved] : !allowed(site.URL,domain)))return;
    WKWebsiteDataStore *store=saved?[WKWebsiteDataStore defaultDataStore]:site.configuration.websiteDataStore;
    NSString *host=saved ?: domain;
    NSUInteger epoch=generation, revision=++presenceRevision;
    NSInteger session=webSession;
    __weak Cinema *weakSelf=self;
    NSSet *types=[NSSet setWithArray:@[WKWebsiteDataTypeCookies,WKWebsiteDataTypeLocalStorage]];
    [store fetchDataRecordsOfTypes:types completionHandler:^(NSArray *records){
        Cinema *owner=weakSelf;
        if(!owner || owner->clearing || epoch!=owner->generation || revision!=owner->presenceRevision ||
           session!=owner->webSession)return;
        if(saved){
            if(!store.isPersistent || ![owner storedStandardHost:host])return;
        }else if(owner->site.configuration.websiteDataStore!=store ||
                 ![host isEqualToString:owner->domain] || !allowed(owner->site.URL,host))return;
        int cookies=0,storage=0;
        BOOL uncertain=!records || records.count>512;
        for(NSUInteger i=0;!uncertain && i<records.count;i++){
            WKWebsiteDataRecord *record=records[i];
            NSString *name=record.displayName.lowercaseString;
            if([name isEqualToString:host]){
                cookies|=[record.dataTypes containsObject:WKWebsiteDataTypeCookies];
                storage|=[record.dataTypes containsObject:WKWebsiteDataTypeLocalStorage];
            }else if(name.length && [host hasSuffix:[NSString stringWithFormat:@".%@",name]]){
                uncertain=YES;
            }
        }
        NSDictionary *summary=sessionPresencePayload(store,ticket,saved?-1:session,
            uncertain?-1:cookies,uncertain?-1:storage);
        if(!saved){[owner emit:@"sessionPresence" value:summary];return;}
        // Only the explicit saved-mirror check can request this local classification.
        [store.httpCookieStore getAllCookies:^(NSArray *items){
            Cinema *current=weakSelf;
            if(!current || current->clearing || current->sceneInactive || current->generation!=epoch ||
               current->presenceRevision!=revision || current->webSession!=session ||
               !store.isPersistent || ![current storedStandardHost:host])return;
            NSMutableDictionary *result=[NSMutableDictionary dictionaryWithDictionary:summary];
            result[@"lifetime"]=@(cookieLifetimeMask(items,host));
            [current emit:@"sessionPresence" value:result];
        }];
    }];
}
- (void)closeSite {
    presenceRevision++;
    webCommands = nil;
    [site pauseAllMediaPlaybackWithCompletionHandler:0];
    [site.configuration.userContentController removeScriptMessageHandlerForName:@"sensor" contentWorld:[WKContentWorld defaultClientWorld]];
    [site stopLoading];
    site.navigationDelegate = nil;
    [site removeFromSuperview];
    site = nil;
}
- (void)applyPageZoom {
    if(!site || !online || (costly && !guard.permitted))return;
    site.scrollView.pinchGestureRecognizer.enabled=zoomAllowed;
    if(!zoomAllowed && site.scrollView.minimumZoomScale>0 && site.scrollView.zoomScale>site.scrollView.minimumZoomScale)
        [site.scrollView setZoomScale:site.scrollView.minimumZoomScale animated:NO];
    // Suppress double-tap zoom without replacing the website's viewport layout.
    NSString *code=zoomAllowed?@"document.getElementById('kadr-zoom-policy')?.remove()":
        @"(()=>{if(!document.documentElement||document.getElementById('kadr-zoom-policy'))return;const s=document.createElement('style');s.id='kadr-zoom-policy';s.textContent='html, body {touch-action:manipulation!important}';document.documentElement.appendChild(s)})()";
    [site evaluateJavaScript:code completionHandler:0];
}
// Called only after the view has installed the current list and started loading.
- (void)pruneRules:(WKContentRuleList*)list hosts:(BOOL)hosts {
    NSString *key=list.identifier;
    NSString *digest=[[NSBundle mainBundle] objectForInfoDictionaryKey:hosts?@"KadrHostsDigest":@"KadrCoreDigest"];
    NSString *current=[NSString stringWithFormat:@"Kadr-%@-%@",hosts?@"hosts":@"rules",digest];
    if(!ownRuleKey(key,hosts) || ![key isEqualToString:current])return;
    WKContentRuleListStore *store=[WKContentRuleListStore defaultStore];
    NSUInteger epoch=generation;
    __weak Cinema *weakSelf=self;
    [store getAvailableContentRuleListIdentifiers:^(NSArray *ids){
        Cinema *owner=weakSelf;
        if(!owner || owner->generation!=epoch || owner->clearing || !owner->site ||
           (hosts?owner->hostFilter:owner->filter)!=list)return;
        NSUInteger removed=0;
        for(NSUInteger i=0;i<ids.count && i<256 && removed<8;i++){
            NSString *candidate=ids[i];
            if([candidate isEqualToString:current] || !ownRuleKey(candidate,hosts))continue;
            [store removeContentRuleListForIdentifier:candidate completionHandler:^(NSError *error){}];
            removed++;
        }
    }];
}
- (void)presentURL:(NSURL*)url {
    NSUInteger owner=generation;
    [self refreshMeterPolicy];
    if(owner!=generation)return;
    if (guard.suspended || (sceneInactive && (!guard.session || guard.host)) ||
        !online || (costly && !guard.permitted)) { [self reportNetwork]; return; }
    WKWebViewConfiguration *config=websiteConfiguration(privateMode,requireWebGesture);
    WKUserContentController *uc = config.userContentController;
    WKContentWorld *world = [WKContentWorld defaultClientWorld];
    [uc addScriptMessageHandlerWithReply:self contentWorld:world name:@"sensor"];
    if (blocking) {
        if (filter) [uc addContentRuleList:filter];
        if (hostFilter) [uc addContentRuleList:hostFilter];
        [uc addUserScript:[[WKUserScript alloc] initWithSource:resource(@"ads",@"js")
            injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:NO inContentWorld:world]];
    }
    NSString *source=resource(@"sensor",@"js");
    if(loginHints){
        NSData *json=[NSJSONSerialization dataWithJSONObject:@[domain] options:0 error:0];
        NSString *hosts=[[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
        if(hosts)source=[NSString stringWithFormat:@"globalThis.kadrLoginHost=%@[0];%@",hosts,source];
    }
    if(episodeAdapter)source=[NSString stringWithFormat:@"globalThis.kadrEpisodes=true;%@",source];
    [uc addUserScript:[[WKUserScript alloc] initWithSource:source
        injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:NO inContentWorld:world]];
    [self emit:@"filter" value:@{@"core":@(blocking && filter!=nil),@"hosts":@(blocking && hostFilter!=nil)}];
    paidSite=costly && guard.permitted;
    site = [[WKWebView alloc] initWithFrame:self.view.bounds configuration:config];
    if(episodeDeadline)[site setAllMediaPlaybackSuspended:YES completionHandler:nil];
    site.navigationDelegate = self;
    site.scrollView.pinchGestureRecognizer.enabled=zoomAllowed;
    site.allowsBackForwardNavigationGestures = YES;
    [self.view insertSubview:site belowSubview:panel];
    [self.view setNeedsLayout];
#if defined(KADR_SITE_FIXTURE) && TARGET_OS_SIMULATOR
    // The disposable test executable supplies local HTML instead of a network load.
    [site loadHTMLString:kadrSiteFixture() baseURL:url];
#else
    [site loadRequest:[NSURLRequest requestWithURL:url]];
#endif
    if(blocking && filter)[self pruneRules:filter hosts:NO];
    if(blocking && hostFilter)[self pruneRules:hostFilter hosts:YES];
}
- (void)didReceiveMemoryWarning {
    [super didReceiveMemoryWarning];
    // Active web views own their attached lists independently.
    if (!preparingRules) { filter=nil; hostFilter=nil; }
}
- (void)finishRules {
    preparingRules=NO;
    if(sceneInactive && !guard.session)return;
    NSURL *url=waitingURL;
    waitingURL=nil;
    if (url) [self presentURL:url];
}
- (void)prepareHosts {
    if (hostFilter || !waitingURL) { [self finishRules]; return; }
    loadRules(@"hosts",@"KadrHostsDigest",^(WKContentRuleList *list){
        self->hostFilter=list;
        [self finishRules];
    });
}
- (void)expireEpisode:(NSNumber*)ticket {
    if(!episodeDeadline || !mediaNumber(ticket,generation))return;
    [self discard];
    [self emit:@"openRejected" value:@(webSession)];
}
- (void)open:(NSDictionary*)msg {
    NSURL *url = [NSURL URLWithString:msg[@"url"]];
    if (!allowed(url,msg[@"host"]) || !online || (costly && !guard.permitted && !meterLaunching)) {
        [self reportNetwork]; return;
    }
    carryingNetwork=!meterLaunching && guard.session && transport && mediaNumber(msg[@"returning"],streamID) &&
        [guard.page isEqual:msg[@"url"]] && [streamRequest[@"fromPage"] isEqual:@YES] &&
        [msg[@"host"] isEqual:streamRequest[@"siteHost"]] && [msg[@"url"] isEqual:streamRequest[@"pageURL"]];
    [self discard];
    carryingNetwork=NO;
    if(meterLaunching){
        [guard beginHost:msg[@"host"] page:msg[@"url"] episode:msg[@"returnToken"]?msg[@"episode"]:nil costly:costly];
        pathEpoch++;webCommands=nil;
        if(!guard.session){[self reportNetwork];[self emit:@"openRejected" value:msg[@"webSession"]];return;}
    }
    if(costly && !guard.permitted)return;
    webSession=numberValue(msg[@"webSession"])?[msg[@"webSession"] integerValue]:0;
    requireWebGesture=numberValue(msg[@"requireGesture"]) && [msg[@"requireGesture"] boolValue];
    if(guard.session && (guard.episode.length || msg[@"returnToken"])){
        episodeDeadline=playbackClock()+8;
        episodePath=pathEpoch;
        requireWebGesture=YES;
        [self performSelector:@selector(expireEpisode:) withObject:@((NSInteger)generation) afterDelay:8];
    }
    domain = msg[@"host"];
    privateMode = [msg[@"privateMode"] boolValue];
    blocking = [msg[@"block"] boolValue];
    loginHints=numberValue(msg[@"loginHints"]) && [msg[@"loginHints"] boolValue];
    episodeAdapter=textValue(msg[@"adapter"],24) && [msg[@"adapter"] isEqualToString:@"episodes"];
    if (!blocking) { [self presentURL:url]; if(meterLaunching)[self reportNetwork]; return; }
    // Coalesce reloads. Only the most recent non-cancelled page may open.
    waitingURL=url;
    if(meterLaunching)[self reportNetwork];
    if (preparingRules) return;
    preparingRules=YES;
    if (filter) { [self prepareHosts]; return; }
    loadRules(@"rules",@"KadrCoreDigest",^(WKContentRuleList *list){
        self->filter=list;
        [self prepareHosts];
    });
}
// A separate isolated world sees only the one-shot commands for its own player.
- (void)userContentController:(WKUserContentController*)uc didReceiveScriptMessage:(WKScriptMessage*)m
    replyHandler:(void (^)(id,NSString*))reply {
    [self refreshMeterPolicy];
    if (!online || (costly && !guard.permitted) || !site || m.webView != site || ![m.name isEqualToString:@"sensor"] || ![m.body isKindOfClass:[NSDictionary class]] ||
        !textValue(m.body[@"id"],48) || (m.body[@"direct"] && !textValue(m.body[@"direct"],8192))) {
        reply(@{@"op":@""},nil); return;
    }
    NSDictionary *v = m.body;
    if(episodeDeadline){
        NSString *part=m.frameInfo.isMainFrame && textValue(v[@"episode"],48)?v[@"episode"]:nil;
        BOOL movie=guard.episode && !guard.episode.length && part && !part.length && [v[@"kind"] isEqual:@"movie"];
        KadrEpisodeResult decision=kadrEpisode(guard.session && episodePath==pathEpoch &&
            [guard.page isEqual:site.URL.absoluteString],movie || part.length>0,[guard.episode isEqual:part],
            playbackClock(),episodeDeadline);
        if(decision!=EpisodeMatch){
            reply(@{@"op":@""},nil);
            if(decision==EpisodeReject)[self expireEpisode:@((NSInteger)generation)];
            return;
        }
        episodeDeadline=0;
        [site setAllMediaPlaybackSuspended:NO completionHandler:nil];
    }
    if(guard.host && allowed(site.URL,guard.host) && m.frameInfo.isMainFrame && textValue(v[@"episode"],48)){
        if(![guard.page isEqual:site.URL.absoluteString]){
            [guard observeFrame:nil];webCommands=nil;
        }
        if(![guard.episode isEqual:v[@"episode"]]){
            [guard observeFrame:nil];webCommands=nil;
        }
        [guard observePage:site.URL.absoluteString episode:v[@"episode"]];
        // Tie the panel checkpoint to this exact top-level player. No stream
        // URL or arbitrary sample dictionary enters the continuation ticket.
        BOOL known=[v[@"single"] isEqual:@YES] && textValue(v[@"id"],48) &&
            (guard.episode.length || [v[@"kind"] isEqual:@"movie"]);
        if(known)[guard observeFrame:v[@"id"]];
        else if([v[@"video"] isEqual:@YES])[guard observeFrame:nil];
    }else if(guard.session && m.frameInfo.isMainFrame && textValue(v[@"episode"],48) &&
       ![guard.episode isEqual:v[@"episode"]])[guard observePage:nil episode:guard.episode];
    if(![self allowDocument:site.URL]){reply(@{@"op":@""},nil);return;}
    [self emit:@"sample" value:@{@"frame":v,@"webSession":@(webSession),@"pathEpoch":@((NSInteger)pathEpoch),@"top":@(m.frameInfo.isMainFrame),@"url":site.URL.absoluteString ?: @""}];
    // Preserve FIFO order per player. Never deliver a stale seek to a different frame.
    NSMutableArray *batch=nil;
    double now=playbackClock();
    for(NSUInteger i=0;i<webCommands.count;){
        NSDictionary *row=webCommands[i], *command=row[@"command"];
        if([row[@"expires"] doubleValue]<now || !mediaNumber(row[@"generation"],generation) ||
           !mediaNumber(command[@"pathEpoch"],pathEpoch) || !mediaNumber(command[@"webSession"],webSession)){
            [webCommands removeObjectAtIndex:i];
        }else if([command[@"action"] isEqual:@"restore"] &&
                 (!m.frameInfo.isMainFrame || ![site.URL.absoluteString isEqual:command[@"page"]])){
            if(m.frameInfo.isMainFrame)[webCommands removeObjectAtIndex:i];else i++;
        }else if([command[@"id"] isEqualToString:v[@"id"]]){
            if(!batch)batch=[NSMutableArray new];
            if([command[@"action"] isEqual:@"restore"] && guard.host){
                if([guard canRestoreFrame:v[@"id"] episode:command[@"episode"]] &&
                   [v[@"single"] isEqual:@YES] && [v[@"episode"] isEqual:command[@"episode"]]){
                    NSMutableDictionary *seek=[NSMutableDictionary dictionaryWithDictionary:command];
                    seek[@"paused"]=@YES;
                    [seek removeObjectForKey:@"continuePlaying"];
                    [batch addObject:seek];
                }
            }else if(!command[@"continuePlaying"])[batch addObject:command];
            [webCommands removeObjectAtIndex:i];
        }else i++;
    }
    if(batch.count)reply(@{@"id":v[@"id"],@"commands":batch},nil);
    else reply(@{@"op":@""},nil);
}
// A navigation or SPA transition cannot inherit a different viewing grant.
- (BOOL)allowDocument:(NSURL*)url {
    if(!guard.session || [guard.page isEqual:url.absoluteString])return YES;
    if(guard.host && !episodeDeadline && allowed(url,guard.host)){
        [guard observeFrame:nil];
        [guard observePage:url.absoluteString episode:nil];webCommands=nil;
        return YES;
    }
    [guard end];
    pathEpoch++;webCommands=nil;
    if(costly)[self discard];
    [self reportNetwork];
    return !costly;
}
- (void)webView:(WKWebView*)view decidePolicyForNavigationAction:(WKNavigationAction*)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))decide {
    if(view==site)[self refreshMeterPolicy];
    NSURL *url = action.request.URL;
    BOOL ok = NO;
    if (view == panel) ok = [url.absoluteString isEqualToString:@"about:blank"];
    else if (site && view == site && online && (!costly || guard.permitted)) {
        if (!action.targetFrame) {
            if (blocking) [self emit:@"popup" value:nil];
            else if (action.navigationType == 0 && allowed(url,domain)) [view loadRequest:action.request];
        } else if (!action.targetFrame.isMainFrame) {
            ok = [url.scheme.lowercaseString isEqualToString:@"https"] || [url.scheme.lowercaseString isEqualToString:@"about"] ||
                 [url.scheme.lowercaseString isEqualToString:@"blob"] || [url.scheme.lowercaseString isEqualToString:@"data"];
        } else {
            ok = allowed(url,domain) && [self allowDocument:url];
            if (!ok) [self emit:@"blocked" value:url.host ?: @""];
        }
    }
    decide(ok ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView*)view decidePolicyForNavigationResponse:(WKNavigationResponse*)r
    decisionHandler:(void (^)(WKNavigationResponsePolicy))decide {
    if(view==site)[self refreshMeterPolicy];
    if (view==site && (!online || (costly && !guard.permitted))){decide(WKNavigationResponsePolicyCancel);return;}
    if (view != site && view != panel) { decide(WKNavigationResponsePolicyCancel); return; }
    if (view == site && r.isForMainFrame && (!allowed(r.response.URL,domain) || ![self allowDocument:r.response.URL])) {
        [self emit:@"blocked" value:r.response.URL.host ?: @""];
        decide(WKNavigationResponsePolicyCancel);
        return;
    }
    if (view == site && r.isForMainFrame && [r.response isKindOfClass:[NSHTTPURLResponse class]]) {
        [self emit:@"http" value:@(((NSHTTPURLResponse*)r.response).statusCode)];
    }
    decide(WKNavigationResponsePolicyAllow);
}
- (void)webView:(WKWebView*)view didStartProvisionalNavigation:(WKNavigation*)n {
    if(view==site)presenceRevision++;
    if (view == site && online && (!costly || guard.permitted)) { webCommands = nil; [self emit:@"start" value:nil]; }
}
- (void)webView:(WKWebView*)view didCommitNavigation:(WKNavigation*)n {
    if (view == site && online && (!costly || guard.permitted)) { [self applyPageZoom]; [self emit:@"page" value:view.URL.absoluteString]; }
}
- (void)webView:(WKWebView*)view didFinishNavigation:(WKNavigation*)n {
    if (view == panel) [self normalizePanel];
    if (view == site && online && (!costly || guard.permitted)) {
        [self applyPageZoom];
        [self emit:@"finish" value:view.URL.absoluteString];
    }
}
- (void)webView:(WKWebView*)view didFailProvisionalNavigation:(WKNavigation*)n withError:(NSError*)e {
    if (view == site && online && (!costly || guard.permitted) && e.code != -999 && e.code != 102)
        [self emit:@"error" value:@{@"code":@(e.code),@"message":e.localizedDescription}];
}
- (void)webView:(WKWebView*)view didFailNavigation:(WKNavigation*)n withError:(NSError*)e {
    [self webView:view didFailProvisionalNavigation:n withError:e];
}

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
- (void)applyPageZoom {
    if(!browser.site || !online || (costly && !guard.permitted))return;
    browser.site.scrollView.pinchGestureRecognizer.enabled=zoomAllowed;
    if(!zoomAllowed && browser.site.scrollView.minimumZoomScale>0 && browser.site.scrollView.zoomScale>browser.site.scrollView.minimumZoomScale)
        [browser.site.scrollView setZoomScale:browser.site.scrollView.minimumZoomScale animated:NO];
    // Suppress double-tap zoom without replacing the website's viewport layout.
    NSString *code=zoomAllowed?@"document.getElementById('kadr-zoom-policy')?.remove()":
        @"(()=>{if(!document.documentElement||document.getElementById('kadr-zoom-policy'))return;const s=document.createElement('style');s.id='kadr-zoom-policy';s.textContent='html, body {touch-action:manipulation!important}';document.documentElement.appendChild(s)})()";
    [browser.site evaluateJavaScript:code completionHandler:0];
}
- (void)presentURL:(NSURL*)url {
    NSUInteger owner=generation;
    [self refreshMeterPolicy];
    if(owner!=generation)return;
    if (guard.suspended || (sceneInactive && (!guard.session || guard.host)) ||
        !online || (costly && !guard.permitted)) { [self reportNetwork]; return; }
    paidSite=costly && guard.permitted;
    [browser createView:self.view.bounds];
    if(episodeDeadline)[browser.site setAllMediaPlaybackSuspended:YES completionHandler:nil];
    browser.site.scrollView.pinchGestureRecognizer.enabled=zoomAllowed;
    browser.site.allowsBackForwardNavigationGestures = YES;
    [self.view insertSubview:browser.site belowSubview:panel];
    [self.view setNeedsLayout];
#if defined(KADR_SITE_FIXTURE) && TARGET_OS_SIMULATOR
    // The disposable test executable supplies local HTML instead of a network load.
    [browser.site loadHTMLString:kadrSiteFixture() baseURL:url];
#else
    [browser.site loadRequest:[NSURLRequest requestWithURL:url]];
#endif
    [browser didLoad];
}
- (void)didReceiveMemoryWarning {
    [super didReceiveMemoryWarning];
    [browser releaseIdleRules];
}
- (NSUInteger)siteGeneration { return generation; }
- (BOOL)siteClearing { return clearing; }
- (BOOL)siteInactive { return sceneInactive; }
- (BOOL)deferSite { return sceneInactive && !guard.session; }
- (void)expireEpisode:(NSNumber*)ticket {
    if(!episodeDeadline || !mediaNumber(ticket,generation))return;
    [self discard];
    [self emit:@"openRejected" value:@(browser.webSession)];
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
        pathEpoch++;[browser invalidateCommands];
        if(!guard.session){[self reportNetwork];[self emit:@"openRejected" value:msg[@"webSession"]];return;}
    }
    if(costly && !guard.permitted)return;
    BOOL requireWebGesture=numberValue(msg[@"requireGesture"]) && [msg[@"requireGesture"] boolValue];
    if(guard.session && (guard.episode.length || msg[@"returnToken"])){
        episodeDeadline=playbackClock()+8;
        episodePath=pathEpoch;
        requireWebGesture=YES;
        [self performSelector:@selector(expireEpisode:) withObject:@((NSInteger)generation) afterDelay:8];
    }
    [browser begin:msg url:url gesture:requireWebGesture];
    if(meterLaunching)[self reportNetwork];
}
- (void)consumeSensor:(WKScriptMessage*)m reply:(void (^)(id,NSString*))reply {
    [self refreshMeterPolicy];
    if (!online || (costly && !guard.permitted) || m.webView!=browser.site) {
        reply(@{@"op":@""},nil); return;
    }
    id document=bridgeDocument(browser.site.URL,browser.domain);
    if(!document){reply(@{@"op":@""},nil);return;}
    NSDictionary *v = m.body;
    if(episodeDeadline && !m.frameInfo.isMainFrame){reply(@{@"op":@""},nil);return;}
    if(episodeDeadline){
        NSString *part=m.frameInfo.isMainFrame && textValue(v[@"episode"],48)?v[@"episode"]:nil;
        BOOL movie=guard.episode && !guard.episode.length && part && !part.length && [v[@"kind"] isEqual:@"movie"];
        KadrEpisodeResult decision=kadrEpisode(guard.session && episodePath==pathEpoch &&
            [guard.page isEqual:browser.site.URL.absoluteString],movie || part.length>0,[guard.episode isEqual:part],
            playbackClock(),episodeDeadline);
        if(decision!=EpisodeMatch){
            reply(@{@"op":@""},nil);
            if(decision==EpisodeReject)[self expireEpisode:@((NSInteger)generation)];
            return;
        }
        episodeDeadline=0;
        [browser.site setAllMediaPlaybackSuspended:NO completionHandler:nil];
    }
    if(guard.host && allowed(browser.site.URL,guard.host) && m.frameInfo.isMainFrame && textValue(v[@"episode"],48)){
        if(![guard.page isEqual:browser.site.URL.absoluteString]){
            [guard observeFrame:nil];[browser invalidateCommands];
        }
        if(![guard.episode isEqual:v[@"episode"]]){
            [guard observeFrame:nil];[browser invalidateCommands];
        }
        [guard observePage:browser.site.URL.absoluteString episode:v[@"episode"]];
        // Tie the panel checkpoint to this exact top-level player. No stream
        // URL or arbitrary sample dictionary enters the continuation ticket.
        BOOL known=[document isKindOfClass:[NSString class]] && [v[@"single"] isEqual:@YES] && textValue(v[@"id"],48) &&
            (guard.episode.length || [v[@"kind"] isEqual:@"movie"]);
        if(known)[guard observeFrame:v[@"id"]];
        else if([v[@"video"] isEqual:@YES])[guard observeFrame:nil];
    }else if(guard.session && m.frameInfo.isMainFrame && textValue(v[@"episode"],48) &&
       ![guard.episode isEqual:v[@"episode"]])[guard observePage:nil episode:guard.episode];
    if(![self allowDocument:browser.site.URL]){reply(@{@"op":@""},nil);return;}
    NSDictionary *frame=v;
    if(![document isKindOfClass:[NSString class]]){
        // An untitled page can display its own signed address as a title.
        NSMutableDictionary *safe=[NSMutableDictionary dictionaryWithDictionary:v];
        [safe removeObjectForKey:@"title"];frame=safe;
    }
    [self emit:@"sample" value:@{@"frame":frame,@"webSession":@(browser.webSession),@"pathEpoch":@((NSInteger)pathEpoch),@"top":@(m.frameInfo.isMainFrame),@"url":document}];
    NSArray *batch=[browser commandsFor:v top:m.frameInfo.isMainFrame guard:guard
        generation:generation epoch:pathEpoch now:playbackClock()];
    if(batch.count)reply(@{@"id":v[@"id"],@"commands":batch},nil);
    else reply(@{@"op":@""},nil);
}
// A separate isolated world sees only the one-shot commands for its own player.
- (void)userContentController:(WKUserContentController*)uc didReceiveScriptMessage:(WKScriptMessage*)m
    replyHandler:(void (^)(id,NSString*))reply {
    if(!browser.site || m.webView!=browser.site || ![m.name isEqual:@"sensor"] || !bridgeMatches(@"frame",m.body)){
        reply(@{@"op":@""},nil);return;
    }
    NSUInteger owner=generation, route=pathEpoch;
    __weak Cinema *weakSelf=self;
    [browser verifyFrame:m completion:^(BOOL ok){
        Cinema *current=weakSelf;
        if(!ok || !current || current->generation!=owner || current->pathEpoch!=route ||
           current->clearing || current->browser.site!=m.webView){reply(@{@"op":@""},nil);return;}
        [current consumeSensor:m reply:reply];
    }];
}
// A navigation or SPA transition cannot inherit a different viewing grant.
- (BOOL)allowDocument:(NSURL*)url {
    if(!guard.session || [guard.page isEqual:url.absoluteString])return YES;
    if(guard.host && !episodeDeadline && allowed(url,guard.host)){
        [guard observeFrame:nil];
        [guard observePage:url.absoluteString episode:nil];[browser invalidateCommands];
        return YES;
    }
    [guard end];
    pathEpoch++;[browser invalidateCommands];
    if(costly)[self discard];
    [self reportNetwork];
    return !costly;
}
- (void)webView:(WKWebView*)view decidePolicyForNavigationAction:(WKNavigationAction*)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))decide {
    if(view==browser.site)[self refreshMeterPolicy];
    NSURL *url = action.request.URL;
    BOOL ok = NO;
    if (view == panel) ok = [url.absoluteString isEqualToString:@"about:blank"];
    else if (browser.site && view == browser.site && online && (!costly || guard.permitted)) {
        if (!action.targetFrame) {
            if (browser.blocking) [self emit:@"popup" value:nil];
            else if (action.navigationType == 0 && allowed(url,browser.domain)) [view loadRequest:action.request];
        } else if (!action.targetFrame.isMainFrame) {
            ok = [url.scheme.lowercaseString isEqualToString:@"https"] || [url.scheme.lowercaseString isEqualToString:@"about"] ||
                 [url.scheme.lowercaseString isEqualToString:@"blob"] || [url.scheme.lowercaseString isEqualToString:@"data"];
        } else {
            ok = allowed(url,browser.domain) && [self allowDocument:url];
            if (!ok) [self emit:@"blocked" value:url.host ?: @""];
        }
    }
    decide(ok ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView*)view decidePolicyForNavigationResponse:(WKNavigationResponse*)r
    decisionHandler:(void (^)(WKNavigationResponsePolicy))decide {
    if(view==browser.site)[self refreshMeterPolicy];
    if (view==browser.site && (!online || (costly && !guard.permitted))){decide(WKNavigationResponsePolicyCancel);return;}
    if (view != browser.site && view != panel) { decide(WKNavigationResponsePolicyCancel); return; }
    if (view == browser.site && r.isForMainFrame && (!allowed(r.response.URL,browser.domain) || ![self allowDocument:r.response.URL])) {
        [self emit:@"blocked" value:r.response.URL.host ?: @""];
        decide(WKNavigationResponsePolicyCancel);
        return;
    }
    if (view == browser.site && r.isForMainFrame && [r.response isKindOfClass:[NSHTTPURLResponse class]]) {
        [self emit:@"http" value:@(((NSHTTPURLResponse*)r.response).statusCode)];
    }
    decide(WKNavigationResponsePolicyAllow);
}
- (void)webView:(WKWebView*)view didStartProvisionalNavigation:(WKNavigation*)n {
    if(view==browser.site)[browser navigationStarted:n];
    if (view == browser.site && online && (!costly || guard.permitted)) { [browser invalidateCommands]; [self emit:@"start" value:nil]; }
}
- (void)webView:(WKWebView*)view didCommitNavigation:(WKNavigation*)n {
    if(view!=browser.site || ![browser currentNavigation:n])return;
    [browser committedDocument];
    if (view == browser.site && online && (!costly || guard.permitted)) {
        [self applyPageZoom];
        id document=bridgeDocument(view.URL,browser.domain);
        if(document)[self emit:@"page" value:document];
    }
}
- (void)webView:(WKWebView*)view didFinishNavigation:(WKNavigation*)n {
    if(view==panel){
        [self normalizePanel];
        if(!panelSession && [view.URL.absoluteString isEqual:@"about:blank"]){
            panelSession=[NSUUID UUID].UUIDString;
            commandSequence=eventSequence=clearFence=0;negotiated=NO;
            highestPlayerID=(transport || failedStreamRequest)?streamID:0;
            [self emit:@"hello" value:@{@"capabilities":bridgeSchema()[@"capabilities"],
                @"releaseSuffix":@"-unsigned.ipa",@"formats":@[@"mp4",@"mov"]}];
        }
    }
    if (view == browser.site && [browser currentNavigation:n] && online && (!costly || guard.permitted)) {
        [self applyPageZoom];
        id document=bridgeDocument(view.URL,browser.domain);
        if(document)[self emit:@"finish" value:document];
    }
}
- (void)webView:(WKWebView*)view didFailProvisionalNavigation:(WKNavigation*)n withError:(NSError*)e {
    if(view!=browser.site || ![browser currentNavigation:n])return;
    __weak Cinema *weakSelf=self;
    [browser recoverProvisional:n completion:^(BOOL retained){
        Cinema *owner=weakSelf;
        if(!owner || owner->browser.site!=view || owner->clearing || !owner->online ||
           (owner->costly && !owner->guard.permitted))return;
        id visible=retained && [owner allowDocument:view.URL]?bridgeDocument(view.URL,owner->browser.domain):nil;
        if(visible){
            [owner emit:@"page" value:visible];
            [owner emit:@"finish" value:visible];
        }else if(e.code!=-999 && e.code!=102)
            [owner emit:@"error" value:@{@"reason":bridgeReason(e.code),@"code":@(e.code)}];
    }];
}
- (void)webView:(WKWebView*)view didFailNavigation:(WKNavigation*)n withError:(NSError*)e {
    [self webView:view didFailProvisionalNavigation:n withError:e];
}

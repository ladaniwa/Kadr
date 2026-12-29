// Website lifetime and isolated sensor messages. The controls panel stays in the coordinator.
- (void)closeSite {
    webCommands = nil;
    [site pauseAllMediaPlaybackWithCompletionHandler:0];
    [site.configuration.userContentController removeScriptMessageHandlerForName:@"sensor" contentWorld:[WKContentWorld defaultClientWorld]];
    [site stopLoading];
    site.navigationDelegate = nil;
    [site removeFromSuperview];
    site = nil;
}
- (void)applyPageZoom {
    if(!site || !online || (costly && !permission))return;
    site.scrollView.pinchGestureRecognizer.enabled=zoomAllowed;
    if(!zoomAllowed && site.scrollView.minimumZoomScale>0 && site.scrollView.zoomScale>site.scrollView.minimumZoomScale)
        [site.scrollView setZoomScale:site.scrollView.minimumZoomScale animated:NO];
    // Suppress double-tap zoom without replacing the website's viewport layout.
    NSString *code=zoomAllowed?@"document.getElementById('kadr-zoom-policy')?.remove()":
        @"(()=>{if(!document.documentElement||document.getElementById('kadr-zoom-policy'))return;const s=document.createElement('style');s.id='kadr-zoom-policy';s.textContent='html, body {touch-action:manipulation!important}';document.documentElement.appendChild(s)})()";
    [site evaluateJavaScript:code completionHandler:0];
}
- (void)presentURL:(NSURL*)url {
    if (!online || (costly && !permission)) { [self reportNetwork]; return; }
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.allowsInlineMediaPlayback = YES;
    if(requireWebGesture)config.mediaTypesRequiringUserActionForPlayback=WKAudiovisualMediaTypeAll;
    config.websiteDataStore=privateMode?[WKWebsiteDataStore nonPersistentDataStore]:[WKWebsiteDataStore defaultDataStore];
    config.allowsPictureInPictureMediaPlayback=YES;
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
    paidSite=costly && permission;
    site = [[WKWebView alloc] initWithFrame:self.view.bounds configuration:config];
    site.navigationDelegate = self;
    site.scrollView.pinchGestureRecognizer.enabled=zoomAllowed;
    site.allowsBackForwardNavigationGestures = YES;
    [self.view insertSubview:site belowSubview:panel];
    [self.view setNeedsLayout];
    [site loadRequest:[NSURLRequest requestWithURL:url]];
}
- (void)didReceiveMemoryWarning {
    [super didReceiveMemoryWarning];
    // Active web views own their attached lists independently.
    if (!preparingRules) { filter=nil; hostFilter=nil; }
}
- (void)finishRules {
    preparingRules=NO;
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
- (void)open:(NSDictionary*)msg {
    NSURL *url = [NSURL URLWithString:msg[@"url"]];
    if (!allowed(url,msg[@"host"]) || !online || (costly && !permission)) {
        [self reportNetwork]; return;
    }
    [self discard];
    webSession=numberValue(msg[@"webSession"])?[msg[@"webSession"] integerValue]:0;
    requireWebGesture=numberValue(msg[@"requireGesture"]) && [msg[@"requireGesture"] boolValue];
    domain = msg[@"host"];
    privateMode = [msg[@"privateMode"] boolValue];
    blocking = [msg[@"block"] boolValue];
    loginHints=numberValue(msg[@"loginHints"]) && [msg[@"loginHints"] boolValue];
    episodeAdapter=textValue(msg[@"adapter"],24) && [msg[@"adapter"] isEqualToString:@"episodes"];
    if (!blocking) { [self presentURL:url]; return; }
    // Coalesce reloads. Only the most recent non-cancelled page may open.
    waitingURL=url;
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
    if (!online || (costly && !permission) || !site || m.webView != site || ![m.name isEqualToString:@"sensor"] || ![m.body isKindOfClass:[NSDictionary class]] ||
        !textValue(m.body[@"id"],48) || (m.body[@"direct"] && !textValue(m.body[@"direct"],8192))) {
        reply(@{@"op":@""},nil); return;
    }
    NSDictionary *v = m.body;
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
            [batch addObject:command];
            [webCommands removeObjectAtIndex:i];
        }else i++;
    }
    if(batch)reply(@{@"id":v[@"id"],@"commands":batch},nil);
    else reply(@{@"op":@""},nil);
}
- (void)webView:(WKWebView*)view decidePolicyForNavigationAction:(WKNavigationAction*)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))decide {
    NSURL *url = action.request.URL;
    BOOL ok = NO;
    if (view == panel) ok = [url.absoluteString isEqualToString:@"about:blank"];
    else if (site && view == site && online && (!costly || permission)) {
        if (!action.targetFrame) {
            if (blocking) [self emit:@"popup" value:nil];
            else if (action.navigationType == 0 && allowed(url,domain)) [view loadRequest:action.request];
        } else if (!action.targetFrame.isMainFrame) {
            ok = [url.scheme.lowercaseString isEqualToString:@"https"] || [url.scheme.lowercaseString isEqualToString:@"about"] ||
                 [url.scheme.lowercaseString isEqualToString:@"blob"] || [url.scheme.lowercaseString isEqualToString:@"data"];
        } else {
            ok = allowed(url,domain);
            if (!ok) [self emit:@"blocked" value:url.host ?: @""];
        }
    }
    decide(ok ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView*)view decidePolicyForNavigationResponse:(WKNavigationResponse*)r
    decisionHandler:(void (^)(WKNavigationResponsePolicy))decide {
    if (view==site && (!online || (costly && !permission))){decide(WKNavigationResponsePolicyCancel);return;}
    if (view != site && view != panel) { decide(WKNavigationResponsePolicyCancel); return; }
    if (view == site && r.isForMainFrame && !allowed(r.response.URL,domain)) {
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
    if (view == site && online && (!costly || permission)) { webCommands = nil; [self emit:@"start" value:nil]; }
}
- (void)webView:(WKWebView*)view didCommitNavigation:(WKNavigation*)n {
    if (view == site && online && (!costly || permission)) { [self applyPageZoom]; [self emit:@"page" value:view.URL.absoluteString]; }
}
- (void)webView:(WKWebView*)view didFinishNavigation:(WKNavigation*)n {
    if (view == panel) [self normalizePanel];
    if (view == site && online && (!costly || permission)) {
        [self applyPageZoom];
        [self emit:@"finish" value:view.URL.absoluteString];
    }
}
- (void)webView:(WKWebView*)view didFailProvisionalNavigation:(WKNavigation*)n withError:(NSError*)e {
    if (view == site && online && (!costly || permission) && e.code != -999 && e.code != 102)
        [self emit:@"error" value:@{@"code":@(e.code),@"message":e.localizedDescription}];
}
- (void)webView:(WKWebView*)view didFailNavigation:(WKNavigation*)n withError:(NSError*)e {
    [self webView:view didFailProvisionalNavigation:n withError:e];
}

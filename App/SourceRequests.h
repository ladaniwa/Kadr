// Separate from both the browsing store and release metadata. At most one
// manual HEAD request and one lazy image request. No credentials or redirects.
- (BOOL)canLoadResource:(BOOL)wifiOnly {
    return !sceneInactive && !guard.suspended && online && (!costly || (guard.permitted && !guard.session)) && (!wifiOnly || (!costly && [link isEqualToString:@"wifi"]));
}
// reportNetwork cancels HEAD before sending path. Attach the native decision
// while it is authoritative, even if the panel still sees the previous Wi-Fi.
- (void)emitProbeForHost:(NSString*)host token:(NSNumber*)token status:(NSInteger)status {
    NSString *reason = status == 0 && (![self canLoadResource:NO] || (probeEpoch && !mediaNumber(probeEpoch,pathEpoch))) ? @"network" : @"";
    [self emit:@"probeResult" value:@{@"host":host, @"id":token, @"status":@(status), @"reason":reason}];
}
- (void)finishResource:(NSURLSession*)session status:(NSInteger)status {
    if(!session)return;
    [session invalidateAndCancel];
    if(session==probeSession){
        probeSession=nil;
        if(!clearing)[self emitProbeForHost:(probeURL.host?:@"") token:probeID status:status];
        probeURL=nil;probeID=nil;probeEpoch=nil;
    }else if(session==imageSession){
        imageSession=nil;
        NSString *data=status==200?[imageBody base64EncodedStringWithOptions:0]:nil;
        if(!clearing)[self emit:@"posterResult" value:@{@"id":imageID,@"pathEpoch":imageEpoch,
            @"cancelled":@(!mediaNumber(imageEpoch,pathEpoch)),@"data":data?:@""}];
        imageURL=nil;imageID=nil;imageEpoch=nil;imageBody=nil;
    }
}
- (void)cancelResources {
    [self finishResource:probeSession status:0];
    [self finishResource:imageSession status:0];
}
- (void)requestResource:(NSDictionary*)msg image:(BOOL)image {
    NSString *host=msg[@"host"];
    NSNumber *token=msg[@"id"];
    if(!textValue(host,150)||!numberValue(token))return;
    if(image && (!textValue(msg[@"url"],512)||!numberValue(msg[@"wifiOnly"])))return;
    BOOL wifi=image && [msg[@"wifiOnly"] boolValue];
    NSURL *url=[NSURL URLWithString:image?msg[@"url"]:[NSString stringWithFormat:@"https://%@/",host]];
    if(!allowed(url,host)||url.query||url.fragment||![self canLoadResource:wifi]){
        if(image)[self emit:@"posterResult" value:@{@"id":token,@"pathEpoch":msg[@"pathEpoch"],@"status":@0,@"host":host}];
        else [self emitProbeForHost:host token:token status:0];
        return;
    }
    [self finishResource:image?imageSession:probeSession status:0];
    NSURLSessionConfiguration *config=[NSURLSessionConfiguration ephemeralSessionConfiguration];
    config.HTTPShouldSetCookies=NO;
    config.HTTPCookieStorage=nil;config.URLCredentialStorage=nil;config.URLCache=nil;
    config.allowsCellularAccess=!wifi && guard.permitted && [link isEqualToString:@"cell"];
    config.allowsExpensiveNetworkAccess=!wifi && guard.permitted && costly;
    config.timeoutIntervalForRequest=7;config.timeoutIntervalForResource=12;
    NSMutableURLRequest *request=[NSMutableURLRequest requestWithURL:url];
    request.HTTPMethod=image?@"GET":@"HEAD";
    NSURLSession *session=[NSURLSession sessionWithConfiguration:config delegate:self delegateQueue:[NSOperationQueue mainQueue]];
    if(image){
        imageSession=session;imageURL=url;imageID=token;imageEpoch=msg[@"pathEpoch"];
        imageWiFi=wifi;imageBody=[NSMutableData new];
    }else{
        probeSession=session;probeURL=url;probeID=token;probeEpoch=msg[@"pathEpoch"];
    }
    [[session dataTaskWithRequest:request] resume];
}
- (void)completeResource:(NSURLSession*)session response:(NSURLResponse*)response error:(NSError*)error {
    BOOL image=session==imageSession;
    if(!image && session!=probeSession)return;
    NSURL *url=image?imageURL:probeURL;
    BOOL valid=!error && [self canLoadResource:image && imageWiFi] &&
        [response isKindOfClass:[NSHTTPURLResponse class]] && [response.URL.absoluteString isEqualToString:url.absoluteString];
    if(image && ![response.MIMEType isEqualToString:@"image/jpeg"] && ![response.MIMEType isEqualToString:@"image/png"] &&
       ![response.MIMEType isEqualToString:@"image/webp"])valid=NO;
    [self finishResource:session status:valid?((NSHTTPURLResponse*)response).statusCode:0];
}

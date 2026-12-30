#pragma once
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

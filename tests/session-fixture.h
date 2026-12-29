// Disposable simulator only. Two launches use the same loopback port and sandbox.
@interface LocalSessionFixture : NSObject<WKNavigationDelegate>
@property(nonatomic,strong) WKWebView *web;
@property(nonatomic,copy) NSString *port;
@property(nonatomic) BOOL relaunch;
@property(nonatomic) NSInteger step;
@end
@implementation LocalSessionFixture
- (void)next {
    if(self.step==9){
        self.step++;
        NSString *path=[NSString stringWithFormat:@"http://127.0.0.1:%@/session-read",self.port];
        [self.web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:path]]];
        return;
    }
    self.web.navigationDelegate=nil;
    self.web=nil;
    NSInteger i=self.step++;
    recordProbe(@"fixture-stage.json",@{@"stage":@(i),@"operation":@"begin",@"relaunch":@(self.relaunch)});
    if(!self.relaunch && i==2){
        [@"seeded" writeToURL:localURL(@"session.txt") atomically:YES encoding:NSUTF8StringEncoding error:NULL];
        return;
    }
    // Recreate the default store on launch 2. Each temporary view owns a new store.
    // A fresh temporary store must be empty after writing T and default must still be D.
    if(i==10){
        [Cinema purgeWebsiteData:^{[self next];}];
        return;
    }
    if(i==12){
        [@"cleared" writeToURL:localURL(@"session.txt") atomically:YES encoding:NSUTF8StringEncoding error:NULL];
        return;
    }
    WKWebViewConfiguration *config=websiteConfiguration(i>=1 && i<=3 && self.relaunch,NO);
    // Round-trip the actual production payload for both stores, including numeric zero/one.
    NSDictionary *payload=sessionPresencePayload(config.websiteDataStore,@7,9,1,0);
    NSData *encoded=[NSJSONSerialization dataWithJSONObject:payload options:0 error:NULL];
    NSDictionary *decoded=encoded?[NSJSONSerialization JSONObjectWithData:encoded options:0 error:NULL]:nil;
    NSNumber *mode=decoded[@"temporary"];
    if(decoded.count!=5 || !mode || CFGetTypeID((__bridge CFTypeRef)mode)!=CFBooleanGetTypeID() ||
       mode.boolValue!=((i>=1 && i<=3) && self.relaunch) ||
       !mediaNumber(decoded[@"id"],7) || !mediaNumber(decoded[@"webSession"],9) ||
       !mediaNumber(decoded[@"cookies"],1) || !mediaNumber(decoded[@"storage"],0)){
        recordProbe(@"fixture-failure.json",@{@"stage":@(i),@"reason":@"presence-json-types"});
        return;
    }
    self.web=[[WKWebView alloc] initWithFrame:CGRectMake(0,0,320,480) configuration:config];
    self.web.navigationDelegate=self;
    NSString *path=!self.relaunch && !i ? @"default" : self.relaunch && i==2 ? @"temporary" : @"read";
    if(i==6)path=@"revoke";
    if(i==8)path=@"session";
    NSString *host=i==4?@"localhost":@"127.0.0.1";
    NSURL *url=[NSURL URLWithString:[NSString stringWithFormat:@"http://%@:%@/%@",host,self.port,path]];
    [self.web loadRequest:[NSURLRequest requestWithURL:url]];
}
- (void)webView:(WKWebView *)view didFinishNavigation:(WKNavigation *)nav {
    NSInteger i=self.step-1;
    NSString *expected=!self.relaunch || i==0 || i==5 ? @"D" : i==2 ? @"T" : @"empty";
    if(i>=6 && i<=8)expected=@"revoked";
    if(i==9)expected=@"session";
    [view evaluateJavaScript:@"document.title" completionHandler:^(id v,NSError *e){
        if(e||![expected isEqual:v]){
            recordProbe(@"fixture-failure.json",@{@"stage":@(i),@"reason":e?@"javascript":@"unexpected-store-state",
                @"expected":expected,@"code":@(e.code)});
            return;
        }
        [self next];
    }];
}
- (void)webView:(WKWebView *)view didFailProvisionalNavigation:(WKNavigation *)nav withError:(NSError *)error {
    recordProbe(@"fixture-failure.json",@{@"stage":@(self.step-1),@"reason":@"provisional-navigation",@"code":@(error.code)});
}
- (void)webView:(WKWebView *)view didFailNavigation:(WKNavigation *)nav withError:(NSError *)error {
    recordProbe(@"fixture-failure.json",@{@"stage":@(self.step-1),@"reason":@"navigation",@"code":@(error.code)});
}
@end

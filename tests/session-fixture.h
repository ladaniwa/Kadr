// Disposable simulator only. Two launches use the same loopback port and sandbox.
@interface LocalSessionFixture : NSObject<WKNavigationDelegate>
@property(nonatomic,strong) WKWebView *web;
@property(nonatomic,copy) NSString *port;
@property(nonatomic) BOOL relaunch;
@property(nonatomic) NSInteger step;
@end
@implementation LocalSessionFixture
- (void)next {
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
    if(i==6){
        [Cinema purgeWebsiteData:^{[self next];}];
        return;
    }
    if(i==8){
        [@"cleared" writeToURL:localURL(@"session.txt") atomically:YES encoding:NSUTF8StringEncoding error:NULL];
        return;
    }
    WKWebViewConfiguration *config=[WKWebViewConfiguration new];
    config.websiteDataStore=(i>=1 && i<=3) && self.relaunch ?
      [WKWebsiteDataStore nonPersistentDataStore] : [WKWebsiteDataStore defaultDataStore];
    self.web=[[WKWebView alloc] initWithFrame:CGRectMake(0,0,320,480) configuration:config];
    self.web.navigationDelegate=self;
    NSString *path=!self.relaunch && !i ? @"default" : self.relaunch && i==2 ? @"temporary" : @"read";
    NSString *host=i==4?@"localhost":@"127.0.0.1";
    NSURL *url=[NSURL URLWithString:[NSString stringWithFormat:@"http://%@:%@/%@",host,self.port,path]];
    [self.web loadRequest:[NSURLRequest requestWithURL:url]];
}
- (void)webView:(WKWebView *)view didFinishNavigation:(WKNavigation *)nav {
    NSInteger i=self.step-1;
    NSString *expected=!self.relaunch || i==0 || i==5 ? @"D" : i==2 ? @"T" : @"empty";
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

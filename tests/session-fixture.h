#import "../App/KadrSiteData.h"
// Disposable simulator only. Two launches use the same loopback port and sandbox.
@interface LocalSessionFixture : NSObject<WKNavigationDelegate>
@property(nonatomic,strong) WKWebView *web;
@property(nonatomic,copy) NSString *port;
@property(nonatomic) BOOL relaunch;
@property(nonatomic) NSInteger step;
@property(nonatomic) BOOL observingLifetime;
@property(nonatomic) int coldMask;
@property(nonatomic) NSUInteger coldSamples;
@end
@implementation LocalSessionFixture
// Local metadata only, same ordering as the production saved-site diagnostic.
// A freshly recreated WebKit process may not have materialized cookies yet.
// The bounded observation never sends an HTTP request or changes website data.
- (void)observeLifetime:(WKWebView*)view step:(NSInteger)step attempt:(NSUInteger)attempt
                  done:(void (^)(int,NSUInteger))done {
    if(view!=self.web || self.step!=step)return;
    WKWebsiteDataStore *store=view.configuration.websiteDataStore;
    NSSet *types=[NSSet setWithArray:@[WKWebsiteDataTypeCookies,WKWebsiteDataTypeLocalStorage]];
    [store fetchDataRecordsOfTypes:types completionHandler:^(NSArray *records){
        (void)records; // Intentionally no host-specific records or cookie details in logs.
        if(view!=self.web || self.step!=step)return;
        [store.httpCookieStore getAllCookies:^(NSArray *items){
            if(view!=self.web || self.step!=step)return;
            int mask=cookieLifetimeMask(items,@"127.0.0.1");
            if((mask&2) || attempt>=8){done(mask,attempt);return;}
            dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(int64_t)(0.5*NSEC_PER_SEC)),
                dispatch_get_main_queue(),^{[self observeLifetime:view step:step attempt:attempt+1 done:done];});
        }];
    }];
}
- (void)next {
    if(self.step==9){
        self.step++;
        NSString *path=[NSString stringWithFormat:@"%@:%@/session-read",@"http://127.0.0.1",self.port];
        [self.web.configuration.websiteDataStore.httpCookieStore getAllCookies:^(NSArray *items){
            if((cookieLifetimeMask(items,@"127.0.0.1")&3)!=3){
                recordProbe(@"fixture-failure.json",@{@"stage":@9,@"reason":@"session-only"});
                return;
            }
            [self.web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:path]]];
        }];
        return;
    }
    self.web.navigationDelegate=nil;
    self.web=nil;
    NSInteger i=self.step++;
    recordProbe(@"fixture-stage.json",@{@"stage":@(i),@"operation":@"begin",@"relaunch":@(self.relaunch)});
    if(!self.relaunch && i==2){
        [@"seeded" writeToURL:KadrStoreURL(@"session.txt") atomically:YES encoding:NSUTF8StringEncoding error:NULL];
        return;
    }
    // Recreate the default store on launch 2. Each temporary view owns a new store.
    // A fresh temporary store must be empty after writing T and default must still be D.
    if(i==10){
        [Cinema purgeWebsiteData:^{[self next];}];
        return;
    }
    if(i==12){
        [@"cleared" writeToURL:KadrStoreURL(@"session.txt") atomically:YES encoding:NSUTF8StringEncoding error:NULL];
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
    NSURL *url=[NSURL URLWithString:[NSString stringWithFormat:@"%@%@:%@/%@",@"http://",host,self.port,path]];
    // Observe cold metadata before navigation, but verify authentication using
    // the original read-only request regardless of lazy metadata initialization.
    // It has no Set-Cookie or client-side write; no lifetime is refreshed.
    if(self.relaunch && i==0){
        WKWebView *view=self.web;
        self.observingLifetime=YES;
        [self observeLifetime:view step:self.step attempt:1 done:^(int mask,NSUInteger samples){
            self.observingLifetime=NO;
            self.coldMask=mask;self.coldSamples=samples;
            NSLog(@"Kadr fixture cold cookie metadata: mask=%d samples=%lu",mask,(unsigned long)samples);
            recordProbe(@"fixture-stage.json",@{@"stage":@0,@"operation":@"cold-cookie-metadata",
                @"mask":@(mask),@"samples":@(samples),@"relaunch":@YES});
            [view loadRequest:[NSURLRequest requestWithURL:url]];
        }];
        return;
    }
    // The other metadata checks are unchanged.
    if(self.relaunch && (i==7 || i==8 || i==11)){
        [config.websiteDataStore.httpCookieStore getAllCookies:^(NSArray *items){
            int mask=cookieLifetimeMask(items,host);
            if(i==11 ? mask!=0 : !(mask&2)){
                recordProbe(@"fixture-failure.json",@{@"stage":@(i),@"reason":@"cookie-lifetime"});
                return;
            }
            [self.web loadRequest:[NSURLRequest requestWithURL:url]];
        }];
    }else [self.web loadRequest:[NSURLRequest requestWithURL:url]];
}
- (void)webView:(WKWebView *)view didFinishNavigation:(WKNavigation *)nav {
    if(view!=self.web || self.observingLifetime)return;
    NSInteger i=self.step-1;
    NSString *expected=!self.relaunch || i==0 || i==5 ? @"D" : i==2 ? @"T" : @"empty";
    if(i>=6 && i<=8)expected=@"revoked";
    if(i==9)expected=@"session";
    [view evaluateJavaScript:@"document.title" completionHandler:^(id v,NSError *e){
        if(view!=self.web || self.step!=i+1 || self.observingLifetime)return;
        if(e||![expected isEqual:v]){
            recordProbe(@"fixture-failure.json",@{@"stage":@(i),@"reason":e?@"javascript":@"unexpected-store-state",
                @"expected":expected,@"code":@(e.code)});
            return;
        }
        if((self.relaunch && i==0) || (!self.relaunch && i==1)){
            // D is a hard requirement above: server and client state survived.
            // On relaunch require persistent metadata AFTER that read too.
            // On the first launch do not publish "seeded" before verifying it.
            self.observingLifetime=YES;
            NSString *phase=self.relaunch?@"post-read-cookie-metadata":@"seed-cookie-metadata";
            [self observeLifetime:view step:i+1 attempt:1 done:^(int mask,NSUInteger samples){
                self.observingLifetime=NO;
                NSLog(@"Kadr fixture cookie metadata %@: mask=%d samples=%lu",phase,mask,(unsigned long)samples);
                recordProbe(@"fixture-stage.json",@{@"stage":@(i),@"operation":phase,
                    @"mask":@(mask),@"samples":@(samples),@"relaunch":@(self.relaunch),
                    @"coldMask":@(self.coldMask),@"coldSamples":@(self.coldSamples)});
                if(!(mask&2)){
                    recordProbe(@"fixture-failure.json",@{@"stage":@(i),@"reason":@"cookie-lifetime",
                        @"operation":phase,@"mask":@(mask),@"samples":@(samples),
                        @"coldMask":@(self.coldMask),@"coldSamples":@(self.coldSamples)});
                    return;
                }
                [self next];
            }];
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

#import "KadrRequestClient.h"
#import "KadrValues.h"

static NSString *const KadrLatest=@"https://api.github.com/repos/ladaniwa/Kadr/releases/latest";

// Separate ephemeral HEAD, poster and release slots. All callbacks are on main.
@implementation KadrRequestClient {
    __weak id<KadrRequestPolicy> sink;
    NSURLSession *imageSession,*probeSession;
    NSURL *imageURL,*probeURL;
    NSNumber *imageID,*probeID,*probeEpoch,*imageEpoch,*releaseID,*releaseEpoch;
    NSMutableData *imageBody;
    BOOL imageWiFi;
    NSURLSession *releaseSession;
    NSMutableData *releaseBody;
    BOOL updatesWiFi;
}
- (instancetype)initWithPolicy:(id<KadrRequestPolicy>)policy {
    if((self=[super init]))sink=policy;
    return self;
}
- (BOOL)canLoadResource:(BOOL)wifiOnly { return [sink canLoadResource:wifiOnly]; }
- (void)emitProbeForHost:(NSString*)host token:(NSNumber*)token status:(NSInteger)status epoch:(NSNumber*)epoch {
    NSString *reason = status == 0 && (![self canLoadResource:NO] || !mediaNumber(epoch,[sink requestEpoch])) ? @"network" : @"";
    [sink emit:@"probeResult" value:@{@"host":host, @"pathEpoch":epoch, @"id":token, @"status":@(status), @"reason":reason}];
}
- (void)finishResource:(NSURLSession*)session status:(NSInteger)status {
    if(!session)return;
    [session invalidateAndCancel];
    if(session==probeSession){
        probeSession=nil;
        if(![sink requestClearing])[self emitProbeForHost:(probeURL.host?:@"") token:probeID status:status epoch:probeEpoch];
        probeURL=nil;probeID=nil;probeEpoch=nil;
    }else if(session==imageSession){
        imageSession=nil;
        NSString *data=status==200?[imageBody base64EncodedStringWithOptions:0]:nil;
        if(![sink requestClearing])[sink emit:@"posterResult" value:@{@"id":imageID,@"pathEpoch":imageEpoch,
            @"cancelled":@((BOOL)(!mediaNumber(imageEpoch,[sink requestEpoch]))),@"data":data?:@""}];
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
        if(image)[sink emit:@"posterResult" value:@{@"id":token,@"pathEpoch":msg[@"pathEpoch"],@"status":@0,@"host":host}];
        else [self emitProbeForHost:host token:token status:0 epoch:msg[@"pathEpoch"]];
        return;
    }
    [self finishResource:image?imageSession:probeSession status:0];
    NSURLSessionConfiguration *config=[NSURLSessionConfiguration ephemeralSessionConfiguration];
    config.HTTPShouldSetCookies=NO;
    config.HTTPCookieStorage=nil;config.URLCredentialStorage=nil;config.URLCache=nil;
    config.allowsCellularAccess=!wifi && [sink requestCellular];
    config.allowsExpensiveNetworkAccess=!wifi && [sink requestExpensive];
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
    BOOL valid=!error && mediaNumber(image?imageEpoch:probeEpoch,[sink requestEpoch]) && [self canLoadResource:image && imageWiFi] &&
        [response isKindOfClass:[NSHTTPURLResponse class]] && [response.URL.absoluteString isEqualToString:url.absoluteString];
    if(image && ![response.MIMEType isEqualToString:@"image/jpeg"] && ![response.MIMEType isEqualToString:@"image/png"] &&
       ![response.MIMEType isEqualToString:@"image/webp"])valid=NO;
    [self finishResource:session status:valid?((NSHTTPURLResponse*)response).statusCode:0];
}
- (void)finishUpdate:(NSInteger)status {
    if(!releaseSession)return;
    [releaseSession invalidateAndCancel];
    releaseSession=nil;
    NSString *body=status==200?[[NSString alloc] initWithData:releaseBody encoding:NSUTF8StringEncoding]:nil;
    releaseBody=nil;
    if(![sink requestClearing])[sink emit:@"updateResult" value:@{@"id":releaseID,@"pathEpoch":releaseEpoch,
        @"status":@(status),@"body":body?:@"",@"cancelled":@((BOOL)(!mediaNumber(releaseEpoch,[sink requestEpoch])))}];
    releaseID=nil;releaseEpoch=nil;
}
- (BOOL)canCheck {
    return [self canLoadResource:updatesWiFi] && mediaNumber(releaseEpoch,[sink requestEpoch]);
}
- (void)checkUpdates:(NSDictionary*)msg {
    BOOL wifi=[msg[@"wifiOnly"] boolValue];
    if(releaseSession || ![self canLoadResource:wifi]){
        [sink emit:@"updateResult" value:@{@"id":msg[@"id"],@"pathEpoch":msg[@"pathEpoch"],@"status":@0}];
        return;
    }
    releaseID=msg[@"id"];releaseEpoch=msg[@"pathEpoch"];updatesWiFi=wifi;
    NSURLSessionConfiguration *config=[NSURLSessionConfiguration ephemeralSessionConfiguration];
    config.HTTPShouldSetCookies=NO;
    config.HTTPCookieStorage=nil;
    config.URLCredentialStorage=nil;
    config.URLCache=nil;
    config.allowsCellularAccess=!wifi && [sink requestCellular];
    config.allowsExpensiveNetworkAccess=!wifi && [sink requestExpensive];
    config.timeoutIntervalForRequest=10;
    config.timeoutIntervalForResource=18;
    config.HTTPAdditionalHeaders=@{@"Accept":@"application/vnd.github+json",@"User-Agent":@"Kadr-iOS"};
    releaseBody=[NSMutableData new];
    releaseSession=[NSURLSession sessionWithConfiguration:config delegate:self delegateQueue:[NSOperationQueue mainQueue]];
    [[releaseSession dataTaskWithURL:[NSURL URLWithString:KadrLatest]] resume];
}
- (void)URLSession:(NSURLSession*)session task:(NSURLSessionTask*)task willPerformHTTPRedirection:(NSHTTPURLResponse*)response
        newRequest:(NSURLRequest*)request completionHandler:(void(^)(NSURLRequest*))done {
    done(nil);
}
- (void)URLSession:(NSURLSession*)session dataTask:(NSURLSessionDataTask*)task didReceiveData:(NSData*)data {
    if(session==imageSession){
        if(!mediaNumber(imageEpoch,[sink requestEpoch]) || ![self canLoadResource:imageWiFi] || data.length>262144-imageBody.length){
            [self finishResource:session status:0];return;
        }
        [imageBody appendData:data];return;
    }
    if(session!=releaseSession)return;
    if(![self canCheck] || data.length>524288-releaseBody.length){[self finishUpdate:0];return;}
    [releaseBody appendData:data];
}
- (void)URLSession:(NSURLSession*)session task:(NSURLSessionTask*)task didCompleteWithError:(NSError*)error {
    if(session!=releaseSession){[self completeResource:session response:task.response error:error];return;}
    NSURLResponse *response=task.response;
    BOOL valid=!error && [self canCheck] && [response isKindOfClass:[NSHTTPURLResponse class]] &&
        [response.URL.absoluteString isEqualToString:KadrLatest];
    [self finishUpdate:valid?((NSHTTPURLResponse*)response).statusCode:0];
}
- (void)cancelPoster:(NSDictionary*)msg {
        if(imageSession && mediaNumber(msg[@"id"],imageID.doubleValue) && mediaNumber(msg[@"pathEpoch"],imageEpoch.doubleValue))
            [self finishResource:imageSession status:0];
}
- (void)revalidate {
    if(imageSession && (!mediaNumber(imageEpoch,[sink requestEpoch]) || ![self canLoadResource:imageWiFi]))[self finishResource:imageSession status:0];
    if(probeSession && (!mediaNumber(probeEpoch,[sink requestEpoch]) || ![self canLoadResource:NO]))[self finishResource:probeSession status:0];
    if(releaseSession && (!mediaNumber(releaseEpoch,[sink requestEpoch]) || ![self canCheck]))[self finishUpdate:0];
}
- (void)invalidate {
    sink=nil;
    [self cancelResources];
    [self finishUpdate:0];
}
#ifdef KADR_STORE_TEST
- (BOOL)probing { return probeSession!=nil; }
- (BOOL)loadingImage { return imageSession!=nil; }
#endif
@end
